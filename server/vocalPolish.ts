import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type VocalPolishMode = "suno" | "khmer_classic" | "natural";

const SAMPLE_RATE = 48000;

/**
 * Decodes a 16-bit PCM WAV buffer into mono/stereo Float32Arrays at 48 kHz using FFmpeg if needed.
 */
async function decodeTo48kStereoPcm(inputWav: Buffer): Promise<{
  left: Float32Array;
  right: Float32Array;
}> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaravox-vp-dec-"));
  const inPath = path.join(tmpDir, "in.wav");
  const outPath = path.join(tmpDir, "out_48k.wav");
  try {
    fs.writeFileSync(inPath, inputWav);
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inPath, "-vn", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", outPath],
      { timeout: 30000 }
    );
    const wav = fs.readFileSync(outPath);
    const dataIdx = wav.indexOf(Buffer.from("data"));
    const headerOffset = dataIdx >= 0 ? dataIdx + 8 : 44;
    const totalFrames = Math.floor((wav.length - headerOffset) / 4);
    const left = new Float32Array(totalFrames);
    const right = new Float32Array(totalFrames);
    let offset = headerOffset;
    for (let i = 0; i < totalFrames; i++) {
      left[i] = wav.readInt16LE(offset) / 32768;
      right[i] = wav.readInt16LE(offset + 2) / 32768;
      offset += 4;
    }
    return { left, right };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function encode48kStereoWav(left: Float32Array, right: Float32Array): Buffer {
  const numSamples = left.length;
  const dataBytes = numSamples * 4;
  const buf = Buffer.allocUnsafe(44 + dataBytes);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.tanh(left[i] * 0.94);
    const r = Math.tanh(right[i] * 0.94);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(l * 32767))), offset);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(r * 32767))), offset + 2);
    offset += 4;
  }
  return buf;
}

function readInterp(buf: Float32Array, indexFloat: number): number {
  if (indexFloat <= 0 || indexFloat >= buf.length - 1) return 0;
  const i0 = Math.floor(indexFloat);
  const frac = indexFloat - i0;
  return buf[i0] * (1 - frac) + buf[i0 + 1] * frac;
}

/**
 * Applies Suno-style "ចុងជូនទឹកដម" vocal ornamentation & studio mastering:
 * 1. Phrase-ending detector (finds syllable/line endings before pauses & final ending)
 * 2. Natural vocal vibrato & gentle soulful pitch inflection blooming on sustained vowels & phrase endings
 * 3. Silky Suno stereo vocal doubler (wide warm ADT chorus sheen)
 * 4. Phrase-tail triggered stereo ping-pong echo throw + lush vocal plate reverb
 * 5. FFmpeg vocal presence EQ, warm chest body, vocal air, and smooth leveling compression
 */
export async function applySunoVocalPolish(
  rawWav: Buffer,
  mode: VocalPolishMode = "suno"
): Promise<Buffer> {
  if (mode === "natural" || rawWav.length <= 44) {
    return rawWav;
  }

  const { left: srcL, right: srcR } = await decodeTo48kStereoPcm(rawWav);
  const srcLen = srcL.length;
  if (srcLen < SAMPLE_RATE * 0.3) {
    return rawWav;
  }

  // Add 1.35s tail pad so phrase-ending echo & reverb bloom naturally at the end of the song
  const tailSamples = Math.round(SAMPLE_RATE * 1.35);
  const totalLen = srcLen + tailSamples;
  const mono = new Float32Array(totalLen);
  for (let i = 0; i < srcLen; i++) {
    mono[i] = (srcL[i] + srcR[i]) * 0.5;
  }

  // 1. Short-time RMS envelope (10ms frames) for voiced & phrase-tail detection
  const hop = 480; // 10ms @ 48kHz
  const numFrames = Math.ceil(totalLen / hop);
  const frameRms = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    const end = Math.min(totalLen, start + hop);
    let sum = 0;
    for (let i = start; i < end; i++) {
      sum += mono[i] * mono[i];
    }
    frameRms[f] = Math.sqrt(sum / Math.max(1, end - start));
  }

  // Dynamic adaptive noise floor -> voiced activity threshold
  let maxRms = 0;
  for (let f = 0; f < numFrames; f++) {
    if (frameRms[f] > maxRms) maxRms = frameRms[f];
  }
  const activeThresh = Math.max(0.012, maxRms * 0.11);

  // Compute phraseTailWeight[f] in [0..1]:
  // Rises smoothly during sustained vocal segments and blooms highest on the last ~450ms before any pause!
  const phraseTailWeight = new Float32Array(numFrames);
  const sustainWeight = new Float32Array(numFrames);
  let consecutiveVoiced = 0;
  for (let f = 0; f < numFrames; f++) {
    if (frameRms[f] >= activeThresh) {
      consecutiveVoiced++;
    } else {
      consecutiveVoiced = Math.max(0, consecutiveVoiced - 2);
    }
    // Ramps up after ~180ms of sustained singing
    sustainWeight[f] = Math.min(1, Math.max(0, (consecutiveVoiced - 14) / 22));
  }

  // Backward scan: detect silence/pause gaps (>= 160ms) or clip end and mark preceding 45 frames (450ms) as phrase endings
  let silentFrames = 0;
  let endActiveFrame = numFrames - 1;
  while (endActiveFrame > 0 && frameRms[endActiveFrame] < activeThresh) {
    endActiveFrame--;
  }

  for (let f = numFrames - 1; f >= 0; f--) {
    if (frameRms[f] < activeThresh) {
      silentFrames++;
    } else {
      if (silentFrames >= 16 || f >= endActiveFrame - 4) {
        // Mark the preceding 48 frames (480ms) as a phrase ending tail ("ចុងឃ្លា")
        for (let k = 0; k < 48 && f - k >= 0; k++) {
          const shape = 1 - k / 48;
          const tailVal = Math.pow(shape, 0.7);
          if (tailVal > phraseTailWeight[f - k]) {
            phraseTailWeight[f - k] = tailVal;
          }
        }
      }
      silentFrames = 0;
    }
  }

  // Smooth phraseTailWeight & sustainWeight
  for (let pass = 0; pass < 2; pass++) {
    for (let f = 1; f < numFrames - 1; f++) {
      phraseTailWeight[f] =
        (phraseTailWeight[f - 1] + phraseTailWeight[f] * 2 + phraseTailWeight[f + 1]) * 0.25;
      sustainWeight[f] =
        (sustainWeight[f - 1] + sustainWeight[f] * 2 + sustainWeight[f + 1]) * 0.25;
    }
  }

  const isKhmerClassic = mode === "khmer_classic";
  const vibratoRateHz = isKhmerClassic ? 5.65 : 5.25;
  const baseVibratoDepthMs = isKhmerClassic ? 0.55 : 0.36;
  const tailVibratoBoostMs = isKhmerClassic ? 0.85 : 0.62;
  const tailPitchDropMs = isKhmerClassic ? 1.45 : 0.95; // Gentle downward soulful inflection at phrase endings
  const centerDelaySamples = Math.round(SAMPLE_RATE * 0.004); // 4ms lookahead center

  const vibratoVoice = new Float32Array(totalLen);
  const doubleL = new Float32Array(totalLen);
  const doubleR = new Float32Array(totalLen);
  const tailSend = new Float32Array(totalLen);

  const twoPi = Math.PI * 2;
  for (let i = 0; i < totalLen; i++) {
    const fIdx = Math.min(numFrames - 1, Math.floor(i / hop));
    const tailW = phraseTailWeight[fIdx];
    const sustW = sustainWeight[fIdx];

    const t = i / SAMPLE_RATE;
    // Expressive vibrato only on sustained vowels & phrase endings so speech/consonants remain crisp
    const vibDepthSec =
      (baseVibratoDepthMs * sustW + tailVibratoBoostMs * tailW) * 0.001;
    // Gentle pitch-drop lilt on the very end of phrases (slightly stretches wave = soothing vocal sigh)
    const tailInflectionSec = tailPitchDropMs * 0.001 * tailW * tailW;

    const vibModSamples =
      Math.sin(twoPi * vibratoRateHz * t) * vibDepthSec * SAMPLE_RATE +
      tailInflectionSec * SAMPLE_RATE * 0.5;

    const readIdx = i - centerDelaySamples - vibModSamples;
    const vSample = readInterp(mono, Math.max(0, readIdx));

    // Gentle tube-warmth saturation on voiced core
    const warmSample = vSample * 0.92 + Math.tanh(vSample * 1.8) * 0.08;
    vibratoVoice[i] = warmSample;

    // Silky Suno stereo vocal doubler (slightly detuned L/R micro-chorus)
    const dModL = Math.sin(twoPi * 1.15 * t) * 0.0012 * SAMPLE_RATE;
    const dModR = Math.cos(twoPi * 1.35 * t) * 0.0014 * SAMPLE_RATE;
    doubleL[i] = readInterp(mono, Math.max(0, i - 0.011 * SAMPLE_RATE - dModL));
    doubleR[i] = readInterp(mono, Math.max(0, i - 0.016 * SAMPLE_RATE - dModR));

    // Phrase-ending throw send: low during verses (0.12), blooms warmly on phrase endings (up to 0.72!)
    const sendAmt = 0.12 + tailW * (isKhmerClassic ? 0.65 : 0.55);
    tailSend[i] = warmSample * sendAmt;
  }

  // 2. Filtered Ping-Pong Phrase-Tail Echo + Smooth Stereo Vocal Plate
  const echoDelayL = Math.round(SAMPLE_RATE * 0.255); // 255ms
  const echoDelayR = Math.round(SAMPLE_RATE * 0.39);  // 390ms
  const plateD1 = Math.round(SAMPLE_RATE * 0.029);
  const plateD2 = Math.round(SAMPLE_RATE * 0.053);
  const plateD3 = Math.round(SAMPLE_RATE * 0.089);

  const echoBufL = new Float32Array(totalLen);
  const echoBufR = new Float32Array(totalLen);
  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < totalLen; i++) {
    const tapL =
      (i >= echoDelayL ? tailSend[i - echoDelayL] * 0.42 : 0) +
      (i >= echoDelayR ? echoBufR[i - echoDelayR] * 0.34 : 0);
    const tapR =
      (i >= echoDelayR ? tailSend[i - echoDelayR] * 0.38 : 0) +
      (i >= echoDelayL ? echoBufL[i - echoDelayL] * 0.32 : 0);

    // Warm 3.4 kHz low-pass damping on echo repeats so repeats feel dreamy & lush
    lpL = lpL * 0.62 + tapL * 0.38;
    lpR = lpR * 0.62 + tapR * 0.38;
    echoBufL[i] = lpL;
    echoBufR[i] = lpR;
  }

  const outL = new Float32Array(totalLen);
  const outR = new Float32Array(totalLen);

  for (let i = 0; i < totalLen; i++) {
    const core = vibratoVoice[i];
    // Subtle lush plate reflections from both core & phrase tail
    const plateIn = core * 0.28 + tailSend[i] * 0.55;
    const plateL =
      (i >= plateD1 ? vibratoVoice[i - plateD1] * 0.14 : 0) +
      (i >= plateD2 ? tailSend[i - plateD2] * 0.22 : 0) +
      (i >= plateD3 ? echoBufR[i - plateD3] * 0.18 : 0);
    const plateR =
      (i >= plateD1 ? vibratoVoice[i - plateD1] * 0.12 : 0) +
      (i >= plateD2 ? tailSend[i - plateD2] * 0.2 : 0) +
      (i >= plateD3 ? echoBufL[i - plateD3] * 0.18 : 0);

    // Combine Center Lead + Stereo Doubler (15%) + Lush Plate + Phrase-Tail Echo Bloom
    const doubGain = isKhmerClassic ? 0.12 : 0.17;
    const echoGain = isKhmerClassic ? 0.52 : 0.46;
    const plateGain = isKhmerClassic ? 0.65 : 0.55;

    outL[i] =
      core * 0.94 +
      doubleL[i] * doubGain +
      plateL * plateGain +
      echoBufL[i] * echoGain +
      plateIn * 0.05;
    outR[i] =
      core * 0.94 +
      doubleR[i] * doubGain +
      plateR * plateGain +
      echoBufR[i] * echoGain +
      plateIn * 0.05;
  }

  const preMasterWav = encode48kStereoWav(outL, outR);

  // 3. Pro Studio Vocal Mastering via FFmpeg (Warm chest, silky presence, airy sheen, gentle leveling)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaravox-vp-mst-"));
  const inPath = path.join(tmpDir, "pre.wav");
  const outPath = path.join(tmpDir, "polished.wav");

  try {
    fs.writeFileSync(inPath, preMasterWav);
    const tailFadeStart = Math.max(0.5, totalLen / SAMPLE_RATE - 0.8);
    const afChain = [
      "highpass=f=82",
      "equalizer=f=220:t=q:w=1.1:g=1.4",
      "equalizer=f=3200:t=q:w=1.4:g=2.4",
      "equalizer=f=9200:t=q:w=0.9:g=2.0",
      "acompressor=threshold=-18dB:ratio=2.8:attack=12:release=140:makeup=2.2",
      `afade=t=out:st=${tailFadeStart.toFixed(2)}:d=0.75`,
      "alimiter=limit=0.95",
    ].join(",");

    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inPath, "-af", afChain, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", outPath],
      { timeout: 30000 }
    );
    return fs.readFileSync(outPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
