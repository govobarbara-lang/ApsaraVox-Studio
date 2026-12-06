import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  generateMusicTrackWav,
  type MusicStyleId,
  type MusicalKeyId,
  type SunoVarietyMode,
} from "./server/musicSynth.ts";
import {
  applySunoVocalPolish,
  type VocalPolishMode,
} from "./server/vocalPolish.ts";

dotenv.config();

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === "production";

const VOXCPM_PRIMARY_URL =
  process.env.VOXCPM_BASE_URL?.replace(/\/+$/, "") ||
  "https://openbmb-voxcpm-demo.hf.space";
const VOXCPM_FALLBACK_URL = "https://hugging-apps-tcg-voxcpm2.hf.space";

interface ManifestVoice {
  id: string;
  name: string;
  language?: string;
  gender?: string;
  filePath?: string;
  refText?: string;
}

interface GradioFileData {
  path: string;
  meta: { _type: "gradio.FileData" };
}

const uploadedRefCache = new Map<string, GradioFileData>();

const EMOTION_DIRECTIONS: Record<string, string> = {
  natural:
    "Speak in a relaxed, genuine everyday conversational Cambodian tone with warm human presence and soft audible breaths between phrases",
  happy_laugh:
    "Speak with genuine joy, bright audible smile, cheerful upbeat warmth, and natural light laughter",
  sad_tearful:
    "Speak with deep sadness and heartache, low tender trembling tone, heavy audible sighs, and slow fragile pauses",
  crying_sobbing:
    "Speak with a breaking, tear-filled voice as if actively crying with quivering pitch, choked breath catches, and heartfelt grief",
  angry_intense:
    "Speak with sharp, intense genuine anger and frustration, forceful delivery, sharp audible exhales, and urgent emphasis",
  surprised_gasp:
    "Speak with sudden genuine astonishment, quick audible gasp, lifted expressive pitch, and spontaneous breathless reaction",
  whisper_secret:
    "Speak in a close-mic, airy, breathy whisper with delicate consonants, gentle audible breathiness, and hushed intimacy",
  empathetic_comfort:
    "Speak with deep tenderness, gentle compassion, and soothing reassurance with soft warm breaths",
  singing_sweet:
    "Sing softly and melodiously in a sweet, soulful Cambodian ballad singing voice with smooth flowing pitch melody, rich melismatic phrase endings, sustained vowel vibrato, tender poetic phrasing, and soft musical breaths",
};

const BREATH_DIRECTIONS: Record<string, string> = {
  subtle: "Include light subtle natural breathing between clauses",
  natural:
    "Include realistic audible human breathing, soft inhales before phrases, and lifelike conversational micro-pauses",
  expressive:
    "Make human breath sounds vivid and emotionally expressive with audible inhales, sighs, and airy vocal texture",
};

function sanitizeTextForVoxCpm(input: string, isSinging = false): string {
  // Translate XML vocal cue tags into natural prosody pauses so literal English words inside <...> are never spoken aloud
  let cleaned = input
    .replace(/<(?:breath|sigh|cry|sob)>/gi, " ... ")
    .replace(/<(?:laugh|gasp)>/gi, ", ")
    .replace(/\|[^|]+\|/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  if (isSinging) {
    // Encourage VoxCPM2 to sustain final vowels smoothly at the end of sung lines ("ចុងជូនទឹកដម")
    cleaned = cleaned
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => (/(\.\.\.|[។?!,])$/.test(line) ? line : `${line}...`))
      .join(" ");
  }

  return cleaned.replace(/\s{2,}/g, " ").trim();
}

function buildAgeVoiceDirection(
  ageGroup?: string,
  ageYears?: number,
  gender?: string
): string | null {
  const isFemale = gender === "female";
  if (
    typeof ageYears === "number" &&
    Number.isFinite(ageYears) &&
    ageYears >= 5 &&
    ageYears <= 18
  ) {
    if (ageYears <= 7) {
      return isFemale
        ? `Authentic ${ageYears}-year-old Cambodian little girl child voice (not an adult woman), high bright pediatric pitch, sweet innocent playful kid tone, light airy childlike cadence`
        : `Authentic ${ageYears}-year-old Cambodian young boy child voice (not an adult man), bright pediatric schoolboy pitch, energetic playful boyish tone`;
    }
    if (ageYears <= 11) {
      return isFemale
        ? `${ageYears}-year-old Cambodian pre-teen girl voice, bright clear youthful treble pitch, lively schoolkid intonation`
        : `${ageYears}-year-old Cambodian boy voice, male child schoolboy timbre, lively boyish intonation`;
    }
    if (ageYears <= 13) {
      return isFemale
        ? `${ageYears}-year-old Cambodian early-teen girl voice, bright clear youthful treble pitch, lively natural intonation`
        : `${ageYears}-to-13-year-old Cambodian boy voice, clear pre-teen and early-teen boyish pitch lighter than an adult man, confident articulate youthful cadence`;
    }
    return `${ageYears}-year-old Cambodian ${isFemale ? "teenage girl" : "teenage boy"} voice, fresh vibrant adolescent timbre and natural teenage cadence`;
  }
  if (
    typeof ageYears === "number" &&
    Number.isFinite(ageYears) &&
    ageYears >= 60 &&
    ageYears <= 100
  ) {
    if (ageYears <= 69) {
      return isFemale
        ? `Warm mature ${ageYears}-year-old Cambodian woman voice, clear feminine auntie timbre, gentle warmth and calm breaths`
        : `Warm mature ${ageYears}-year-old Cambodian senior uncle voice, seasoned male depth and calm breaths`;
    }
    if (ageYears <= 79) {
      return isFemale
        ? `Authentic ${ageYears}-year-old Cambodian grandmother woman voice, feminine gentle aged vocal texture, unhurried storytelling rhythm`
        : `Authentic ${ageYears}-year-old Cambodian grandfather male voice, gentle aged vocal grain, unhurried storytelling rhythm`;
    }
    if (ageYears <= 89) {
      return isFemale
        ? `Very elderly ${ageYears}-year-old Cambodian great-grandmother woman voice, gentle feminine tremor, slower deliberate phrasing`
        : `Very elderly ${ageYears}-year-old Cambodian great-grandfather male voice, gentle age tremor, weathered tone, slower deliberate phrasing`;
    }
    return isFemale
      ? `Authentic frail ${ageYears}-year-old Cambodian great-great-grandmother elderly woman voice (not a young woman), very soft airy trembling aged timbre, slow gentle unhurried pacing with warm audible breath catches`
      : `Authentic frail ${ageYears}-year-old Cambodian great-grandfather elderly man voice (not a young man), very soft airy quivering aged timbre, slow gentle pacing with frequent audible breaths`;
  }
  if (ageGroup === "child") {
    return "High bright Cambodian child voice ages 5-12, innocent playful tone";
  }
  if (ageGroup === "teen") {
    return "Fresh vibrant Cambodian teenager voice ages 13-18, natural youth timbre";
  }
  if (ageGroup === "senior") {
    return "Authentic elderly Cambodian grandparent voice ages 60-100, gentle aged grain and unhurried cadence";
  }
  if (ageGroup === "singer") {
    return isFemale
      ? "Singing a cappella Cambodian female ballad voice, sweet gentle soprano singing timbre, sustained lyrical musical notes"
      : "Singing a cappella Cambodian male ballad voice, warm soulful singing timbre, sustained lyrical musical notes";
  }
  return null;
}

function isSingingRequest(params: {
  preset?: string;
  emotion?: string;
  ageGroup?: string;
}): boolean {
  return (
    params.emotion === "singing_sweet" ||
    params.preset === "singing" ||
    params.ageGroup === "singer"
  );
}

function buildVoxCpmControlInstruction(params: {
  style?: string;
  sunoStyle?: string;
  persona?: string;
  conversationalMode?: boolean;
  mood?: string;
  emotion?: string;
  breathLevel?: string;
  ageGroup?: string;
  ageYears?: number;
  gender?: string;
  preset?: string;
  referenceVoiceName?: string;
  styleInfluence?: number;
  weirdness?: number;
  personalize?: string;
}): string {
  const parts: string[] = [];
  const singing = isSingingRequest(params);
  const ageDir = buildAgeVoiceDirection(
    params.ageGroup,
    params.ageYears,
    params.gender
  );
  if (ageDir) parts.push(ageDir);

  if (singing) {
    parts.push(EMOTION_DIRECTIONS.singing_sweet);
    if (params.sunoStyle?.trim() && (params.styleInfluence ?? 55) >= 20) {
      parts.push(`Singing vocal arrangement matching Suno style: ${params.sunoStyle.trim()}`);
    }
    if (params.personalize?.trim()) {
      parts.push(`Personalized vocal signature: ${params.personalize.trim()}`);
    }
    if ((params.weirdness ?? 20) >= 55) {
      parts.push("Adventurous experimental vocal intervals and expressive runs");
    }
    if (params.referenceVoiceName?.trim()) {
      parts.push(
        `Singing vocal timbre inspired by Apsara voice ${params.referenceVoiceName.trim()}`
      );
    }
    if (params.persona?.trim()) parts.push(params.persona.trim());
    if (params.style?.trim()) parts.push(params.style.trim());
    if (params.mood?.trim() && !/podcast|conversation/i.test(params.mood)) {
      parts.push(params.mood.trim());
    }
    parts.push(
      "Slow expressive Suno-style Cambodian Khmer singing melody, soulful melismatic phrase endings, lingering sustained final vowels, warm vibrato, soft musical breaths"
    );
    return parts.join(", ").slice(0, 650);
  }

  if (params.emotion && EMOTION_DIRECTIONS[params.emotion]) {
    parts.push(EMOTION_DIRECTIONS[params.emotion]);
  }
  if (params.breathLevel && BREATH_DIRECTIONS[params.breathLevel]) {
    parts.push(BREATH_DIRECTIONS[params.breathLevel]);
  } else if (params.conversationalMode !== false) {
    parts.push(BREATH_DIRECTIONS.natural);
  }
  if (params.persona?.trim()) parts.push(params.persona.trim());
  if (params.style?.trim()) parts.push(params.style.trim());
  if (params.mood?.trim()) parts.push(params.mood.trim());
  if (params.conversationalMode !== false) {
    parts.push(
      "Authentic spoken Cambodian Khmer with lifelike human intonation and natural cadence"
    );
  }
  return parts.join(", ").slice(0, 650);
}

function computeCfgValue(
  preset?: string,
  emotion?: string,
  ageGroup?: string,
  styleInfluence?: number
): number {
  const baseByPreset: Record<string, number> = {
    news_anchor: 2.0,
    storyteller: 1.85,
    short_reel: 1.95,
    teacher: 1.9,
    singing: 2.2,
  };
  const deltaByEmotion: Record<string, number> = {
    natural: 0,
    happy_laugh: 0.1,
    sad_tearful: -0.1,
    crying_sobbing: -0.15,
    angry_intense: 0.2,
    surprised_gasp: 0.15,
    whisper_secret: -0.2,
    empathetic_comfort: -0.05,
    singing_sweet: 0.15,
  };
  const ageDelta = ageGroup === "child" || ageGroup === "senior" ? 0.15 : 0;
  const influenceDelta =
    typeof styleInfluence === "number" && Number.isFinite(styleInfluence)
      ? ((styleInfluence - 50) / 50) * 0.35
      : 0;
  const base = baseByPreset[preset ?? ""] ?? 1.9;
  const delta = deltaByEmotion[emotion ?? ""] ?? 0;
  return Math.min(3.5, Math.max(1.2, Number((base + delta + ageDelta + influenceDelta).toFixed(2))));
}

function loadApsaraManifestVoices(assetsDir: string): ManifestVoice[] {
  try {
    const manifestPath = path.join(assetsDir, "voices-manifest_0c1e0dff.json");
    const data = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
    return Array.isArray(data?.voices) ? data.voices : [];
  } catch {
    return [];
  }
}

function resolveVoiceReferenceOnDisk(params: {
  assetsDir: string;
  samplesDir: string;
  voiceName?: string;
  filePath?: string;
  refText?: string;
  referenceVoiceName?: string;
  referenceFilePath?: string;
  referenceRefText?: string;
}): { absPath?: string; refText?: string } {
  const manifestVoices = loadApsaraManifestVoices(params.assetsDir);
  const lookupName = params.referenceVoiceName || params.voiceName;
  const byName = lookupName
    ? manifestVoices.find(
        (v) => v.name.toLowerCase() === lookupName.trim().toLowerCase()
      )
    : undefined;

  const candidateNames = [
    params.referenceFilePath ? path.basename(params.referenceFilePath) : "",
    byName?.filePath ? path.basename(byName.filePath) : "",
    params.filePath ? path.basename(params.filePath) : "",
  ].filter(Boolean);

  const effectiveRefText =
    params.referenceRefText || byName?.refText || params.refText;

  for (const fname of candidateNames) {
    // 1. Exact match in original Apsara studio assets
    const assetCandidate = path.join(params.assetsDir, fname);
    if (fs.existsSync(assetCandidate) && fs.statSync(assetCandidate).size > 44) {
      return {
        absPath: assetCandidate,
        refText: effectiveRefText,
      };
    }
    // 2. Hashed Apsara master filenames like Sota_ecba1938.wav or Maly_bc7fab0a.mp3
    const base = path.parse(fname).name.toLowerCase();
    const ext = path.parse(fname).ext.toLowerCase();
    if (fs.existsSync(params.assetsDir)) {
      const files = fs.readdirSync(params.assetsDir);
      const matched = files.find((f) => {
        const lower = f.toLowerCase();
        return (
          lower.startsWith(`${base}_`) &&
          (lower.endsWith(".wav") || lower.endsWith(".mp3")) &&
          (!ext || lower.endsWith(ext))
        );
      });
      if (matched) {
        return {
          absPath: path.join(params.assetsDir, matched),
          refText: effectiveRefText,
        };
      }
    }
    // 3. Generated youth/senior voice samples in public/assets/samples
    const sampleCandidate = path.join(params.samplesDir, fname);
    if (fs.existsSync(sampleCandidate) && fs.statSync(sampleCandidate).size > 44) {
      return {
        absPath: sampleCandidate,
        refText: effectiveRefText,
      };
    }
  }

  return { refText: effectiveRefText };
}

async function uploadAudioToGradioSpace(
  spaceUrl: string,
  absFilePath: string
): Promise<GradioFileData> {
  const cacheKey = `${spaceUrl}::${absFilePath}`;
  const cached = uploadedRefCache.get(cacheKey);
  if (cached) return cached;

  const bytes = fs.readFileSync(absFilePath);
  const ext = path.extname(absFilePath).toLowerCase();
  const mime = ext === ".mp3" ? "audio/mpeg" : "audio/wav";
  const form = new FormData();
  form.append(
    "files",
    new Blob([bytes], { type: mime }),
    path.basename(absFilePath)
  );

  const upRes = await fetch(`${spaceUrl}/gradio_api/upload`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(25000),
  });
  if (!upRes.ok) {
    throw new Error(
      `Failed uploading reference voice to VoxCPM2 (${upRes.status})`
    );
  }
  const uploaded = (await upRes.json()) as string[];
  if (!Array.isArray(uploaded) || !uploaded[0]) {
    throw new Error("VoxCPM2 upload returned an empty file reference.");
  }
  const fileData: GradioFileData = {
    path: uploaded[0],
    meta: { _type: "gradio.FileData" },
  };
  uploadedRefCache.set(cacheKey, fileData);
  return fileData;
}

function parseGradioSseResult(sseText: string): { url?: string; path?: string } {
  const lines = sseText.split(/\r?\n/);
  let currentEvent = "";
  for (const line of lines) {
    if (line.startsWith("event:")) {
      currentEvent = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      const payload = line.slice(5).trim();
      if (currentEvent === "error") {
        throw new Error(`VoxCPM2 synthesis error: ${payload}`);
      }
      if (currentEvent === "complete") {
        const parsed = JSON.parse(payload);
        const first = Array.isArray(parsed) ? parsed[0] : parsed;
        if (first && (first.url || first.path)) {
          return { url: first.url, path: first.path };
        }
      }
    }
  }
  throw new Error("VoxCPM2 stream ended without an audio output.");
}

async function convertAudioBufferTo48kWav(inputBuffer: Buffer, extHint: string): Promise<Buffer> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaravox-"));
  const inPath = path.join(tmpDir, `in${extHint}`);
  const outPath = path.join(tmpDir, "out.wav");
  try {
    fs.writeFileSync(inPath, inputBuffer);
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inPath, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", outPath],
      { timeout: 25000 }
    );
    return fs.readFileSync(outPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function stitchWavsWithPause(wavBuffers: Buffer[], pauseMs = 150): Promise<Buffer> {
  if (wavBuffers.length === 1) return wavBuffers[0];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaravox-dlg-"));
  try {
    const gapPath = path.join(tmpDir, "gap.wav");
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=48000:cl=mono",
        "-t",
        (pauseMs / 1000).toFixed(3),
        "-c:a",
        "pcm_s16le",
        gapPath,
      ],
      { timeout: 15000 }
    );

    const listLines: string[] = [];
    wavBuffers.forEach((buf, idx) => {
      const p = path.join(tmpDir, `turn_${idx}.wav`);
      fs.writeFileSync(p, buf);
      listLines.push(`file '${p.replace(/'/g, "'\\''")}'`);
      if (idx < wavBuffers.length - 1) {
        listLines.push(`file '${gapPath.replace(/'/g, "'\\''")}'`);
      }
    });

    const listPath = path.join(tmpDir, "concat.txt");
    const mergedPath = path.join(tmpDir, "merged.wav");
    fs.writeFileSync(listPath, listLines.join("\n"), "utf-8");

    await execFileAsync(
      "ffmpeg",
      ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", mergedPath],
      { timeout: 25000 }
    );
    return fs.readFileSync(mergedPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function probeAudioDurationSec(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ],
      { timeout: 10000 }
    );
    const val = Number.parseFloat(stdout.trim());
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

async function mixVocalWithBackingTrack(params: {
  vocalBuffer: Buffer;
  vocalExt: string;
  backingBuffer: Buffer;
  backingExt: string;
  vocalVolume: number;
  musicVolume: number;
  vocalDelaySec: number;
  outroSec: number;
  fadeOutSec: number;
  durationMode: "fit_vocal" | "full_music";
  loopMusic: boolean;
  autoDuck: boolean;
  reverb: boolean;
  vocalEqPresence?: boolean;
  instrumentProfile?: string;
  backingPitchSemitones?: number;
}): Promise<{ wavBuffer: Buffer; durationSec: number }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaravox-mix-"));
  const rawVocalPath = path.join(tmpDir, `vocal_raw${params.vocalExt || ".wav"}`);
  const rawBackingPath = path.join(tmpDir, `backing_raw${params.backingExt || ".mp3"}`);
  const vocal48kPath = path.join(tmpDir, "vocal_48k.wav");
  const backing48kPath = path.join(tmpDir, "backing_48k.wav");
  const outPath = path.join(tmpDir, "mixed_song.wav");

  try {
    fs.writeFileSync(rawVocalPath, params.vocalBuffer);
    fs.writeFileSync(rawBackingPath, params.backingBuffer);

    await Promise.all([
      execFileAsync(
        "ffmpeg",
        ["-y", "-i", rawVocalPath, "-vn", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", vocal48kPath],
        { timeout: 45000 }
      ),
      execFileAsync(
        "ffmpeg",
        ["-y", "-i", rawBackingPath, "-vn", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", backing48kPath],
        { timeout: 60000 }
      ),
    ]);

    const [vocalDur, backingDur] = await Promise.all([
      probeAudioDurationSec(vocal48kPath),
      probeAudioDurationSec(backing48kPath),
    ]);

    if (vocalDur <= 0 || backingDur <= 0) {
      throw new Error("Could not decode uploaded audio duration. Please use a valid MP3, WAV, M4A, or OGG file.");
    }

    const vocalVol = Math.min(2.5, Math.max(0.1, params.vocalVolume));
    const musicVol = Math.min(1.5, Math.max(0.05, params.musicVolume));
    const delaySec = Math.min(30, Math.max(0, params.vocalDelaySec));
    const outroSec = Math.min(15, Math.max(0.5, params.outroSec));
    const fadeOutSec = Math.min(10, Math.max(0, params.fadeOutSec));
    const delayMs = Math.round(delaySec * 1000);

    const rawTargetDuration =
      params.durationMode === "full_music"
        ? Math.max(backingDur, delaySec + vocalDur + 1.0)
        : delaySec + vocalDur + outroSec;
    const targetDuration = Math.min(600, Math.max(1.5, rawTargetDuration));

    const shouldLoopMusic = params.loopMusic && backingDur < targetDuration;
    const actualMusicDur = shouldLoopMusic ? targetDuration : Math.min(backingDur, targetDuration);
    const effectiveFade = Math.min(fadeOutSec, actualMusicDur * 0.8);
    const fadeStart = Math.max(0, actualMusicDur - effectiveFade);

    const vocalFilters = [
      "aformat=sample_rates=48000:channel_layouts=stereo",
      ...(params.vocalEqPresence ? ["highpass=f=85", "equalizer=f=3200:t=q:w=1.4:g=2.5"] : []),
      ...(params.reverb ? ["aecho=0.8:0.88:35|55:0.18|0.12"] : []),
      `volume=${vocalVol.toFixed(3)}`,
      ...(delayMs > 0 ? [`adelay=${delayMs}|${delayMs}`] : []),
      `apad=whole_dur=${targetDuration.toFixed(3)}`,
      `atrim=0:${targetDuration.toFixed(3)}`,
      "asetpts=PTS-STARTPTS",
      "aformat=sample_rates=48000:channel_layouts=stereo",
    ];

    const instrumentEqFilters: string[] = [];
    if (params.instrumentProfile === "acoustic_warm") {
      instrumentEqFilters.push(
        "equalizer=f=180:t=q:w=1.1:g=2.0",
        "equalizer=f=2600:t=q:w=1.4:g=-2.5"
      );
    } else if (params.instrumentProfile === "khmer_strings") {
      instrumentEqFilters.push(
        "equalizer=f=1800:t=q:w=1.3:g=-2.5",
        "equalizer=f=5000:t=q:w=1.2:g=2.0"
      );
    } else if (params.instrumentProfile === "piano_ballad") {
      instrumentEqFilters.push(
        "equalizer=f=240:t=q:w=1.2:g=2.0",
        "equalizer=f=2400:t=q:w=1.4:g=-2.0"
      );
    } else if (params.instrumentProfile === "lofi_vinyl") {
      instrumentEqFilters.push(
        "lowpass=f=6800",
        "equalizer=f=160:t=q:w=1.0:g=2.5"
      );
    } else if (params.instrumentProfile === "synth_punch") {
      instrumentEqFilters.push(
        "equalizer=f=95:t=q:w=1.1:g=2.5",
        "equalizer=f=2200:t=q:w=1.4:g=-2.5"
      );
    }

    const pitchSemis =
      typeof params.backingPitchSemitones === "number" && Number.isFinite(params.backingPitchSemitones)
        ? Math.min(5, Math.max(-5, Math.round(params.backingPitchSemitones)))
        : 0;
    const pitchRatio = pitchSemis !== 0 ? Math.pow(2, pitchSemis / 12) : 1;

    const backingFilters = [
      "aformat=sample_rates=48000:channel_layouts=stereo",
      ...(pitchSemis !== 0 ? [`rubberband=pitch=${pitchRatio.toFixed(6)}`] : []),
      ...instrumentEqFilters,
      `volume=${musicVol.toFixed(3)}`,
      `atrim=0:${actualMusicDur.toFixed(3)}`,
      "asetpts=PTS-STARTPTS",
      ...(effectiveFade > 0.1
        ? [`afade=t=out:st=${fadeStart.toFixed(3)}:d=${effectiveFade.toFixed(3)}`]
        : []),
      `apad=whole_dur=${targetDuration.toFixed(3)}`,
      `atrim=0:${targetDuration.toFixed(3)}`,
      "asetpts=PTS-STARTPTS",
      "aformat=sample_rates=48000:channel_layouts=stereo",
    ];

    let filterComplex = "";
    if (params.autoDuck) {
      filterComplex = [
        `[0:a]${vocalFilters.join(",")},asplit=2[voc_mix][voc_sc]`,
        `[1:a]${backingFilters.join(",")}[mus_base]`,
        `[mus_base][voc_sc]sidechaincompress=threshold=0.025:ratio=3.5:attack=40:release=350:makeup=1,aformat=sample_rates=48000:channel_layouts=stereo[mus_ducked]`,
        `[voc_mix][mus_ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[out]`,
      ].join(";");
    } else {
      filterComplex = [
        `[0:a]${vocalFilters.join(",")}[voc_mix]`,
        `[1:a]${backingFilters.join(",")}[mus_base]`,
        `[voc_mix][mus_base]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[out]`,
      ].join(";");
    }

    const ffmpegArgs: string[] = ["-y", "-i", vocal48kPath];
    if (shouldLoopMusic) {
      ffmpegArgs.push("-stream_loop", "-1");
    }
    ffmpegArgs.push(
      "-i",
      backing48kPath,
      "-filter_complex",
      filterComplex,
      "-map",
      "[out]",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-c:a",
      "pcm_s16le",
      outPath
    );

    await execFileAsync("ffmpeg", ffmpegArgs, { timeout: 90000 });
    const wavBuffer = fs.readFileSync(outPath);
    const outDuration = await probeAudioDurationSec(outPath);
    return {
      wavBuffer,
      durationSec: outDuration > 0 ? outDuration : targetDuration,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

interface DetectedAudioPhrase {
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  wavBase64?: string;
}

async function detectAndSplitAudioPhrases(params: {
  audioBuffer: Buffer;
  extHint: string;
  noiseDb: number;
  minSilenceSec: number;
  minPhraseSec: number;
  paddingSec: number;
  includeClips: boolean;
}): Promise<{
  durationSec: number;
  silenceCount: number;
  phrases: DetectedAudioPhrase[];
}> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaravox-split-"));
  const rawPath = path.join(tmpDir, `input${params.extHint || ".wav"}`);
  const wav48kPath = path.join(tmpDir, "norm_48k.wav");

  try {
    fs.writeFileSync(rawPath, params.audioBuffer);
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", rawPath, "-vn", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav48kPath],
      { timeout: 60000 }
    );

    const totalDuration = await probeAudioDurationSec(wav48kPath);
    if (totalDuration <= 0) {
      throw new Error("មិនអាចអានប្រវែងឯកសារសំឡេងបានទេ។");
    }

    const noiseDb = Math.max(-55, Math.min(-10, params.noiseDb));
    const minSilenceSec = Math.max(0.15, Math.min(2.5, params.minSilenceSec));
    const minPhraseSec = Math.max(0.25, Math.min(3.0, params.minPhraseSec));
    const paddingSec = Math.max(0, Math.min(0.25, params.paddingSec));

    // Note: ffmpeg writes silencedetect logs to stderr; capture stderr cleanly
    const { stderr } = await execFileAsync(
      "ffmpeg",
      [
        "-i",
        wav48kPath,
        "-af",
        `silencedetect=noise=${noiseDb}dB:d=${minSilenceSec}`,
        "-f",
        "null",
        "-",
      ],
      { timeout: 60000, maxBuffer: 10 * 1024 * 1024 }
    );

    const silences: Array<{ start: number; end: number }> = [];
    let openStart: number | null = null;
    for (const line of String(stderr || "").split(/\r?\n/)) {
      const startMatch = line.match(/silence_start:\s*([0-9.+-]+)/);
      if (startMatch) {
        const val = Number.parseFloat(startMatch[1]);
        if (Number.isFinite(val)) {
          openStart = Math.max(0, val);
        }
        continue;
      }
      const endMatch = line.match(/silence_end:\s*([0-9.+-]+)/);
      if (endMatch) {
        const val = Number.parseFloat(endMatch[1]);
        if (Number.isFinite(val)) {
          const sStart = openStart ?? Math.max(0, val - minSilenceSec);
          silences.push({ start: sStart, end: Math.min(totalDuration, val) });
          openStart = null;
        }
      }
    }
    if (openStart !== null && openStart < totalDuration) {
      silences.push({ start: openStart, end: totalDuration });
    }

    // Derive active non-silent phrase intervals
    const rawIntervals: Array<{ start: number; end: number }> = [];
    let cursor = 0;
    for (const s of silences) {
      if (s.start > cursor) {
        rawIntervals.push({ start: cursor, end: s.start });
      }
      cursor = Math.max(cursor, s.end);
    }
    if (cursor < totalDuration) {
      rawIntervals.push({ start: cursor, end: totalDuration });
    }

    // Filter out tiny clicks and apply gentle padding
    let mergedIntervals: Array<{ start: number; end: number }> = [];
    for (const seg of rawIntervals) {
      const dur = seg.end - seg.start;
      if (dur < minPhraseSec) continue;
      const paddedStart = Math.max(0, seg.start - paddingSec);
      const paddedEnd = Math.min(totalDuration, seg.end + paddingSec);
      const prev = mergedIntervals[mergedIntervals.length - 1];
      if (prev && paddedStart - prev.end < 0.08) {
        prev.end = Math.max(prev.end, paddedEnd);
      } else {
        mergedIntervals.push({ start: paddedStart, end: paddedEnd });
      }
    }

    if (mergedIntervals.length === 0) {
      mergedIntervals = [{ start: 0, end: totalDuration }];
    }

    // Cap exported inline WAV clips at 45 segments to keep HTTP response crisp
    const phrases: DetectedAudioPhrase[] = [];
    const maxClipCount = 45;
    for (let i = 0; i < mergedIntervals.length; i++) {
      const seg = mergedIntervals[i];
      const startSec = Number(seg.start.toFixed(2));
      const endSec = Number(seg.end.toFixed(2));
      const durationSec = Number(Math.max(0.1, endSec - startSec).toFixed(2));
      let wavBase64: string | undefined;

      if (params.includeClips && i < maxClipCount) {
        const clipPath = path.join(tmpDir, `phrase_${i}.wav`);
        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-ss",
            startSec.toFixed(3),
            "-to",
            endSec.toFixed(3),
            "-i",
            wav48kPath,
            "-af",
            "afade=t=in:st=0:d=0.015",
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            clipPath,
          ],
          { timeout: 25000 }
        );
        if (fs.existsSync(clipPath)) {
          wavBase64 = fs.readFileSync(clipPath).toString("base64");
        }
      }

      phrases.push({
        index: i + 1,
        startSec,
        endSec,
        durationSec,
        wavBase64,
      });
    }

    return {
      durationSec: Number(totalDuration.toFixed(2)),
      silenceCount: silences.length,
      phrases,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function callVoxCpm2Primary(params: {
  text: string;
  controlInstruction: string;
  refAbsPath?: string;
  refText?: string;
  cfgValue: number;
}): Promise<Buffer> {
  let fileData: GradioFileData | null = null;
  if (params.refAbsPath) {
    fileData = await uploadAudioToGradioSpace(VOXCPM_PRIMARY_URL, params.refAbsPath);
  }

  const usePromptText = Boolean(fileData && params.refText && params.refText.trim());
  const promptText = usePromptText ? params.refText!.trim() : "";

  const runPredict = async (refObj: GradioFileData | null) => {
    const callRes = await fetch(`${VOXCPM_PRIMARY_URL}/gradio_api/call/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: [
          params.text,
          params.controlInstruction,
          refObj,
          Boolean(refObj && promptText),
          promptText,
          params.cfgValue,
          false,
          false,
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!callRes.ok) {
      throw new Error(`VoxCPM2 primary request failed (${callRes.status})`);
    }
    const { event_id } = (await callRes.json()) as { event_id?: string };
    if (!event_id) {
      throw new Error("VoxCPM2 primary did not return an event_id.");
    }
    const sseRes = await fetch(
      `${VOXCPM_PRIMARY_URL}/gradio_api/call/generate/${event_id}`,
      { signal: AbortSignal.timeout(75000) }
    );
    if (!sseRes.ok) {
      throw new Error(`VoxCPM2 stream failed (${sseRes.status})`);
    }
    const sseText = await sseRes.text();
    return parseGradioSseResult(sseText);
  };

  let result: { url?: string; path?: string };
  try {
    result = await runPredict(fileData);
  } catch (err) {
    // If cached uploaded path expired on remote Gradio instance, invalidate and retry once
    if (fileData && params.refAbsPath) {
      uploadedRefCache.delete(`${VOXCPM_PRIMARY_URL}::${params.refAbsPath}`);
      fileData = await uploadAudioToGradioSpace(VOXCPM_PRIMARY_URL, params.refAbsPath);
      result = await runPredict(fileData);
    } else {
      throw err;
    }
  }

  const audioUrl =
    result.url ||
    (result.path ? `${VOXCPM_PRIMARY_URL}/gradio_api/file=${result.path}` : "");
  if (!audioUrl) {
    throw new Error("VoxCPM2 returned no downloadable audio URL.");
  }

  const audioRes = await fetch(audioUrl, { signal: AbortSignal.timeout(30000) });
  if (!audioRes.ok) {
    throw new Error(`Failed downloading VoxCPM2 audio (${audioRes.status})`);
  }
  const rawBuf = Buffer.from(await audioRes.arrayBuffer());
  if (rawBuf.length <= 44) {
    throw new Error("VoxCPM2 returned an empty audio file.");
  }
  const extHint = audioUrl.toLowerCase().includes(".mp3") ? ".mp3" : ".wav";
  return convertAudioBufferTo48kWav(rawBuf, extHint);
}

async function callVoxCpm2Fallback(params: {
  text: string;
  controlInstruction: string;
  cfgValue: number;
}): Promise<Buffer> {
  const prompt = params.controlInstruction
    ? `(${params.controlInstruction}) ${params.text}`
    : params.text;

  const callRes = await fetch(`${VOXCPM_FALLBACK_URL}/gradio_api/call/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      data: [prompt, 0, params.cfgValue, 12, 700],
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!callRes.ok) {
    throw new Error(`VoxCPM2 fallback request failed (${callRes.status})`);
  }
  const { event_id } = (await callRes.json()) as { event_id?: string };
  if (!event_id) {
    throw new Error("VoxCPM2 fallback did not return an event_id.");
  }
  const sseRes = await fetch(
    `${VOXCPM_FALLBACK_URL}/gradio_api/call/generate/${event_id}`,
    { signal: AbortSignal.timeout(75000) }
  );
  if (!sseRes.ok) {
    throw new Error(`VoxCPM2 fallback stream failed (${sseRes.status})`);
  }
  const result = parseGradioSseResult(await sseRes.text());
  const audioUrl =
    result.url ||
    (result.path ? `${VOXCPM_FALLBACK_URL}/gradio_api/file=${result.path}` : "");
  if (!audioUrl) {
    throw new Error("VoxCPM2 fallback returned no audio URL.");
  }
  const audioRes = await fetch(audioUrl, { signal: AbortSignal.timeout(30000) });
  if (!audioRes.ok) {
    throw new Error(`Failed downloading VoxCPM2 fallback audio (${audioRes.status})`);
  }
  const rawBuf = Buffer.from(await audioRes.arrayBuffer());
  if (rawBuf.length <= 44) {
    throw new Error("VoxCPM2 fallback returned an empty audio file.");
  }
  const extHint = audioUrl.toLowerCase().includes(".mp3") ? ".mp3" : ".wav";
  return convertAudioBufferTo48kWav(rawBuf, extHint);
}

let voxCpmQueueTail: Promise<void> = Promise.resolve();

function enqueueVoxCpmTask<T>(fn: () => Promise<T>): Promise<T> {
  const run = voxCpmQueueTail.then(fn, fn);
  voxCpmQueueTail = run.then(
    () => new Promise<void>((r) => setTimeout(r, 400)),
    () => new Promise<void>((r) => setTimeout(r, 400))
  );
  return run;
}

async function synthesizeWithApsaraVoxCpm2(params: {
  assetsDir: string;
  samplesDir: string;
  text: string;
  voiceName?: string;
  filePath?: string;
  refText?: string;
  referenceVoiceName?: string;
  referenceFilePath?: string;
  referenceRefText?: string;
  gender?: string;
  preset?: string;
  style?: string;
  sunoStyle?: string;
  persona?: string;
  mood?: string;
  emotion?: string;
  breathLevel?: string;
  ageGroup?: string;
  ageYears?: number;
  conversationalMode?: boolean;
  vocalPolishMode?: VocalPolishMode;
  styleInfluence?: number;
  weirdness?: number;
  personalize?: string;
}): Promise<Buffer> {
  const singing = isSingingRequest({
    preset: params.preset,
    emotion: params.emotion,
    ageGroup: params.ageGroup,
  });
  const cleanText = sanitizeTextForVoxCpm(params.text, singing);
  if (!cleanText) {
    throw new Error("Text is empty after sanitization.");
  }
  const controlInstruction = buildVoxCpmControlInstruction({
    style: params.style,
    sunoStyle: params.sunoStyle,
    persona: params.persona,
    conversationalMode: params.conversationalMode,
    mood: params.mood,
    emotion: params.emotion,
    breathLevel: params.breathLevel,
    ageGroup: params.ageGroup,
    ageYears: params.ageYears,
    gender: params.gender,
    preset: params.preset,
    referenceVoiceName: params.referenceVoiceName,
    styleInfluence: params.styleInfluence,
    weirdness: params.weirdness,
    personalize: params.personalize,
  });
  const cfgValue = computeCfgValue(
    params.preset,
    params.emotion,
    params.ageGroup,
    params.styleInfluence
  );

  // Spoken Apsara reference audio forces VoxCPM2 into spoken prose cadence instead of singing;
  // for child (5-12y) and senior (60-100y) voices linked to adult Apsara refs, omit prompt_text
  // continuation so VoxCPM2 keeps Apsara timbre/accent while shifting vocal age & pitch naturally.
  const resolvedRef = singing
    ? { absPath: undefined, refText: undefined }
    : resolveVoiceReferenceOnDisk({
        assetsDir: params.assetsDir,
        samplesDir: params.samplesDir,
        voiceName: params.voiceName,
        filePath: params.filePath,
        refText: params.refText,
        referenceVoiceName: params.referenceVoiceName,
        referenceFilePath: params.referenceFilePath,
        referenceRefText: params.referenceRefText,
      });

  const isAgeTransformedFromAdultRef =
    (params.ageGroup === "child" || params.ageGroup === "senior") &&
    Boolean(resolvedRef.absPath?.startsWith(params.assetsDir));
  const ref = isAgeTransformedFromAdultRef
    ? { absPath: resolvedRef.absPath, refText: undefined }
    : resolvedRef;

  const rawBuffer = await enqueueVoxCpmTask(async () => {
    let lastPrimaryErr: unknown = null;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        return await callVoxCpm2Primary({
          text: cleanText,
          controlInstruction,
          refAbsPath: ref.absPath,
          refText: ref.refText,
          cfgValue,
        });
      } catch (err) {
        lastPrimaryErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const retryable = /busy|queue|timeout|aborted|502|503|429|fetch failed/i.test(
          msg
        );
        if (!retryable || attempt === 4) {
          break;
        }
        await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
    }

    const firstMsg =
      lastPrimaryErr instanceof Error
        ? lastPrimaryErr.message
        : String(lastPrimaryErr);
    try {
      return await callVoxCpm2Fallback({
        text: cleanText,
        controlInstruction,
        cfgValue,
      });
    } catch (fallbackErr) {
      const fMsg =
        fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      throw new Error(
        `VoxCPM2 synthesis failed (Primary: ${firstMsg}; Fallback: ${fMsg})`
      );
    }
  });

  const polishMode: VocalPolishMode = params.vocalPolishMode || "suno";
  if (singing && polishMode !== "natural") {
    return applySunoVocalPolish(rawBuffer, polishMode);
  }
  return rawBuffer;
}

function localConversationalizeSingle(text: string, emotion: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const prefixMap: Record<string, string> = {
    happy_laugh: "អូហូ! <laugh> <breath> ",
    sad_tearful: "ហ៊ឹម... <breath> ",
    crying_sobbing: "ហ្អឺ... <breath> ",
    angry_intense: "បានហើយ! <breath> ",
    surprised_gasp: "អ្ហា៎! <gasp> <breath> ",
    whisper_secret: "ស៊ូ... <breath> ",
    empathetic_comfort: "កុំបារម្ភអីណា៎... <breath> ",
    singing_sweet: "ឱ... <breath> ",
    natural: "ចាស <breath> ",
  };
  const suffixMap: Record<string, string> = {
    happy_laugh: " ណា៎! <laugh>",
    sad_tearful: "...",
    crying_sobbing: "...",
    angry_intense: "!",
    surprised_gasp: "?!",
    whisper_secret: " ណា៎...",
    empathetic_comfort: " ណា៎។",
    singing_sweet: "...",
    natural: " ណា៎។",
  };
  let out = trimmed;
  if (!/^<(?:laugh|gasp|breath)>|^អូ|^ហ៊ឹម|^ចាស|^បាទ|^ស៊ូ/i.test(out)) {
    out = `${prefixMap[emotion] ?? "ចាស <breath> "}${out}`;
  }
  out = out.replace(/([។?!])\s+/g, "$1 <breath> ");
  if (!/[។?!.]$/.test(out)) {
    out = `${out}${suffixMap[emotion] ?? "។"}`;
  }
  return out;
}

function localConversationalizeDialogue(
  topic: string,
  speakerAName: string,
  speakerBName: string,
  emotion: string
) {
  const cleanTopic = topic.trim() || "រឿងប្រចាំថ្ងៃ";
  return [
    {
      speakerKey: "A" as const,
      emotion,
      text: `អេ ${speakerBName}! <breath> តោះនិយាយគ្នាបន្តិចអំពី «${cleanTopic}» បានទេ?`,
    },
    {
      speakerKey: "B" as const,
      emotion: emotion === "crying_sobbing" || emotion === "sad_tearful" ? "empathetic_comfort" : "natural",
      text: `បានតើ ${speakerAName}! <breath> ខ្ញុំកំពុងស្តាប់យ៉ាងយកចិត្តទុកដាក់ តើមានរឿងអ្វីខ្លះដែរ?`,
    },
    {
      speakerKey: "A" as const,
      emotion,
      text: `ចាស... <breath> គឺរឿង ${cleanTopic} នេះពិតជាសំខាន់សម្រាប់ពួកយើងណាស់ ហើយខ្ញុំចង់ដោះស្រាយឱ្យល្អបំផុត។`,
    },
    {
      speakerKey: "B" as const,
      emotion: "happy_laugh",
      text: `ហ្នឹងហើយ! <laugh> <breath> កុំបារម្ភអី យើងជួយគ្នាធ្វើឱ្យសម្រេចទាំងអស់គ្នាណា៎!`,
    },
  ];
}

async function createApp() {
  const app = express();
  const jsonDefault = express.json({ limit: "8mb" });
  const jsonLargeAudio = express.json({ limit: "120mb" });
  app.use((req, res, next) => {
    if (req.path === "/api/audio/mix" || req.path === "/api/audio/split-phrases") {
      return jsonLargeAudio(req, res, next);
    }
    return jsonDefault(req, res, next);
  });

  const assetsDir = path.resolve(__dirname, "public", "assets", "aistudio");
  const samplesDir = path.resolve(__dirname, "public", "assets", "samples");
  const clonedDir = path.resolve(__dirname, "public", "assets", "cloned");
  fs.mkdirSync(samplesDir, { recursive: true });
  fs.mkdirSync(clonedDir, { recursive: true });
  app.use("/assets/samples", express.static(samplesDir));
  app.use("/assets/cloned", express.static(clonedDir));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      mode: "apsaravox-voxcpm2-auto",
      engine: "ApsaraVox Studio + VoxCPM2 (48 kHz)",
      geminiConnected: false,
      ttsPreviewReady: true,
    });
  });

  app.get("/api/catalog", (_req, res) => {
    try {
      const voicesManifest = JSON.parse(
        fs.readFileSync(path.join(assetsDir, "voices-manifest_0c1e0dff.json"), "utf-8")
      );
      const voicePresets = JSON.parse(
        fs.readFileSync(path.join(assetsDir, "voice_presets_d9d76a60.json"), "utf-8")
      );
      const sampleStoryboard = JSON.parse(
        fs.readFileSync(path.join(assetsDir, "sample_storyboard_e156eaf0.json"), "utf-8")
      );

      const generatedSamples: Record<string, string> = {};
      if (fs.existsSync(samplesDir)) {
        for (const fname of fs.readdirSync(samplesDir)) {
          if (/\.(wav|mp3)$/i.test(fname)) {
            const fullPath = path.join(samplesDir, fname);
            const stat = fs.statSync(fullPath);
            if (stat.isFile() && stat.size > 44) {
              generatedSamples[fname] = `/assets/samples/${fname}`;
            }
          }
        }
      }

      const clonedSamples: Record<string, string> = {};
      if (fs.existsSync(clonedDir)) {
        for (const fname of fs.readdirSync(clonedDir)) {
          if (/\.(wav|mp3)$/i.test(fname)) {
            const fullPath = path.join(clonedDir, fname);
            const stat = fs.statSync(fullPath);
            if (stat.isFile() && stat.size > 44) {
              clonedSamples[fname] = `/assets/cloned/${fname}`;
            }
          }
        }
      }

      res.json({
        voicesManifest,
        voicePresets,
        sampleStoryboard,
        generatedSamples,
        clonedSamples,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "Failed to load unified catalog.",
      });
    }
  });

  interface ParsedSunoTrack {
    id: string;
    title: string;
    tags: string;
    displayTags?: string;
    lyrics: string;
    duration?: number;
    audioUrl?: string;
    detectedInstruments?: string[];
    sourceUrl: string;
  }

  function extractInstrumentsFromSunoText(text: string): string[] {
    if (!text) return [];
    const patterns: Array<{ label: string; regex: RegExp }> = [
      { label: "Acoustic Guitar", regex: /\bacoustic\s+(?:fingerpicking\s+)?guitar\b/i },
      { label: "Electric Guitar", regex: /\b(?:electric|interlocking|palm-muted|clean)\s+guitar(?:\s+lines|\s+harmonics)?\b|\bguitar\b/i },
      { label: "Acoustic Ukulele", regex: /\bukulele\b/i },
      { label: "Grand Piano", regex: /\b(?:grand\s+|soft\s+|emotional\s+)?piano\b/i },
      { label: "Rhodes Electric Piano", regex: /\brhodes(?:\s+piano)?\b|\belectric piano\b/i },
      { label: "Hammond B3 Organ", regex: /\borgan\b|\bhammond\b/i },
      { label: "Concert Harp", regex: /\bharp\b/i },
      { label: "Analog Synth & Pads", regex: /\b(?:analog\s+)?synthesizer\b|\bsynth(?:\s+pads?)?\b/i },
      { label: "Synth Arpeggio & Bells", regex: /\barpeggio\b|\bsynth\s+bells?\b/i },
      { label: "Fingerstyle Electric Bass", regex: /\bfingerstyle.*bass\b|\belectric\s+bass\b|\bupright\s+bass\b/i },
      { label: "Distorted Synth Bass", regex: /\b(?:distorted\s+)?synth\s+bass\b|\bbass\s+pulse\b|\bsub-bass\b|\bbassline\b|\blog\s+drum\s+bass\b/i },
      { label: "Strings & Cello", regex: /\b(?:sweeping\s+|lush\s+)?strings\b|\bcello\b|\bviolin\b/i },
      { label: "Drums & Kick/Snare", regex: /\bdrum\s+machine\b|\b(?:metallic|punchy)\s+kick\b|\b(?:metallic|clipped|gated reverb)\s+snare\b|\bdrums\b/i },
      { label: "Conga & Shaker Percussion", regex: /\bconga\b|\bbongo\b|\bshaker\b|\btambourine\b/i },
      { label: "Hand Percussion", regex: /\bhand\s+percussion\b|\bpercussion\b/i },
      { label: "Trombone & Brass", regex: /\btrombone(?:\s+stabs)?\b|\bbrass\b|\btrumpet\b|\bhorn\b/i },
      { label: "Saxophone", regex: /\bsaxophone\b|\bsax\b/i },
      { label: "Traditional Tro Strings", regex: /\btro\b|\berhu\b|\bfiddle\b/i },
      { label: "Takhe Zither", regex: /\btakhe\b|\bzither\b/i },
      { label: "Kong Vong & Gongs", regex: /\bkong\s+vong\b|\bgong\b|\bchimes\b/i },
      { label: "Flute & Winds", regex: /\bflute\b|\bkhloy\b|\bsralai\b|\bwoodwind\b/i },
      { label: "Choir Pads", regex: /\bchoir\b/i },
    ];
    const found: string[] = [];
    for (const p of patterns) {
      if (p.regex.test(text)) {
        found.push(p.label);
      }
    }
    return found;
  }

  interface ParsedSunoStudioTrack {
    id: string;
    title: string;
    audioUrl: string;
    imageUrl?: string;
    sourceUrl: string;
  }

  function extractRscStreamFromHtml(html: string): string {
    const pushes: string[] = [];
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) {
      try {
        pushes.push(JSON.parse(`"${m[1]}"`));
      } catch {
        // ignore malformed push chunk
      }
    }
    return pushes.join("");
  }

  function extractRscRefTexts(stream: string, refIds: string[]): Record<string, string> {
    const map: Record<string, string> = {};
    for (const rid of refIds) {
      if (!rid) continue;
      const escaped = rid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`${escaped}:T([0-9a-fA-F]{1,6}),`, "g");
      for (const m of stream.matchAll(re)) {
        const byteLen = Number.parseInt(m[1], 16);
        if (!Number.isFinite(byteLen) || byteLen <= 0 || byteLen > 120000) continue;
        const start = (m.index ?? 0) + m[0].length;
        const slice = stream.slice(start, start + byteLen + 512);
        const buf = Buffer.from(slice, "utf8");
        if (buf.length >= byteLen) {
          map[rid] = buf.subarray(0, byteLen).toString("utf8");
          break;
        }
      }
    }
    return map;
  }

  function extractBalancedObject(text: string, openBraceIndex: number): string | null {
    if (openBraceIndex < 0 || text[openBraceIndex] !== "{") return null;
    let depth = 0;
    let inString = false;
    let escaped = false;
    const limit = Math.min(text.length, openBraceIndex + 24000);
    for (let i = openBraceIndex; i < limit; i++) {
      const ch = text[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\" && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          return text.slice(openBraceIndex, i + 1);
        }
      }
    }
    return null;
  }

  function decodeJsonStringLiteral(rawInner: string): string {
    try {
      return JSON.parse(`"${rawInner}"`);
    } catch {
      return rawInner;
    }
  }

  function parseSunoSongsFromHtml(html: string): {
    tracks: ParsedSunoTrack[];
    liveTags: string[];
    liveInstruments: string[];
  } {
    const stream = extractRscStreamFromHtml(html);
    const refIds = Array.from(
      new Set(
        Array.from(stream.matchAll(/"prompt":"\$([0-9a-zA-Z]+)"/g), (m) => m[1])
      )
    );
    const refTexts = extractRscRefTexts(stream, refIds);

    const tracks: ParsedSunoTrack[] = [];
    const seenTrackIds = new Set<string>();
    const liveTags: string[] = [];
    const seenTags = new Set<string>();

    const pushLiveTag = (raw: string | undefined) => {
      const tag = (raw || "").trim();
      if (!tag || /^(?:different|genre|style|instrumental)$/i.test(tag)) return;
      if (!seenTags.has(tag.toLowerCase())) {
        seenTags.add(tag.toLowerCase());
        liveTags.push(tag);
      }
    };

    for (const m of stream.matchAll(/"metadata":\{/g)) {
      const metaStart = (m.index ?? 0) + '"metadata":'.length;
      const metaRaw = extractBalancedObject(stream, metaStart);
      if (!metaRaw) continue;

      let meta: Record<string, unknown> | null = null;
      try {
        meta = JSON.parse(metaRaw) as Record<string, unknown>;
      } catch {
        continue;
      }

      const rawPrompt = typeof meta.prompt === "string" ? meta.prompt : "";
      const resolvedLyrics = rawPrompt.startsWith("$")
        ? refTexts[rawPrompt.slice(1)] || ""
        : rawPrompt;
      const isInstrumental = Boolean(meta.makeInstrumental ?? meta.make_instrumental);
      const rawTags = typeof meta.tags === "string" ? meta.tags.trim() : "";
      const duration =
        typeof meta.duration === "number" && Number.isFinite(meta.duration)
          ? meta.duration
          : undefined;

      const contextStart = Math.max(0, (m.index ?? 0) - 2200);
      const contextAfterEnd = Math.min(stream.length, metaStart + metaRaw.length + 1200);
      const beforeSlice = stream.slice(contextStart, m.index ?? 0);
      const afterSlice = stream.slice(metaStart + metaRaw.length, contextAfterEnd);

      const idMatches = Array.from(beforeSlice.matchAll(/"id":"([0-9a-f-]{36})"/g));
      const id =
        idMatches.length > 0
          ? idMatches[idMatches.length - 1][1]
          : afterSlice.match(/"id":"([0-9a-f-]{36})"/)?.[1] || "";

      const titleMatches = Array.from(
        beforeSlice.matchAll(/"title":"((?:[^"\\]|\\.)*)"/g)
      );
      const rawTitle =
        titleMatches.length > 0
          ? decodeJsonStringLiteral(titleMatches[titleMatches.length - 1][1])
          : afterSlice.match(/"title":"((?:[^"\\]|\\.)*)"/)?.[1]
          ? decodeJsonStringLiteral(afterSlice.match(/"title":"((?:[^"\\]|\\.)*)"/)![1])
          : "";
      const title = rawTitle.trim() || "Suno Track";

      const afterSongBoundary = afterSlice.search(/"contentItem":|"addedAt":/);
      const ownAfterSlice =
        afterSongBoundary >= 0 ? afterSlice.slice(0, afterSongBoundary) : afterSlice;
      const displayTagMatch = ownAfterSlice.match(
        /"display_?tags":"((?:[^"\\]|\\.)*)"/i
      );
      const displayTags = displayTagMatch
        ? decodeJsonStringLiteral(displayTagMatch[1]).trim()
        : undefined;

      const mediaUrlMatch =
        beforeSlice.match(/"mediaUrls":\[\{"url":"(https:\/\/[^"]+\.(?:m4a|mp3|wav))"/i) ||
        ownAfterSlice.match(/"mediaUrls":\[\{"url":"(https:\/\/[^"]+\.(?:m4a|mp3|wav))"/i);
      const audioUrl = mediaUrlMatch ? mediaUrlMatch[1] : undefined;

      pushLiveTag(displayTags || (rawTags.length <= 140 ? rawTags : ""));

      const cleanLyrics = resolvedLyrics.trim();
      if (!id || seenTrackIds.has(id)) continue;
      if (!cleanLyrics || isInstrumental || /^instrumental$/i.test(cleanLyrics)) continue;

      const detectedInstruments = extractInstrumentsFromSunoText(
        `${rawTags} ${displayTags || ""} ${cleanLyrics.slice(0, 600)}`
      );

      seenTrackIds.add(id);
      tracks.push({
        id,
        title,
        tags: rawTags || displayTags || "",
        displayTags,
        lyrics: cleanLyrics,
        duration,
        audioUrl,
        detectedInstruments,
        sourceUrl: `https://suno.com/song/${id}`,
      });
    }

    // Fallback scan on normalized HTML in case display_tags existed outside matched metadata blocks
    const normalized = html.replace(/\\"/g, '"').replace(/\\u0026/g, "&");
    for (const match of normalized.matchAll(/"display_?tags":"([^"]{3,160})"/gi)) {
      pushLiveTag(match[1]);
    }

    const liveInstrumentSet = new Set<string>();
    for (const tr of tracks) {
      for (const inst of tr.detectedInstruments || []) {
        liveInstrumentSet.add(inst);
      }
    }
    for (const m of stream.matchAll(/"tags":"((?:[^"\\]|\\.)*)"/g)) {
      for (const inst of extractInstrumentsFromSunoText(decodeJsonStringLiteral(m[1]))) {
        liveInstrumentSet.add(inst);
      }
    }

    return { tracks, liveTags, liveInstruments: Array.from(liveInstrumentSet) };
  }

  interface SunoLiveStyleEntry {
    id: string;
    title: string;
    tags: string;
    displayTags?: string;
    section: string;
    audioUrl?: string;
    sourceUrl?: string;
  }

  let sunoStylesCache: {
    syncedAt: string;
    expiresAt: number;
    liveTags: string[];
    liveStyles: SunoLiveStyleEntry[];
    liveTracks: ParsedSunoTrack[];
    liveCategories: string[];
    liveInstruments: string[];
    createUrlStatus: string;
  } | null = null;

  async function fetchDiscoverSectionPage(
    bodyPayload: Record<string, unknown>
  ): Promise<Array<{ title?: string; section_type?: string; items?: Array<Record<string, unknown>> }>> {
    try {
      const r = await fetch("https://studio-api.prod.suno.com/api/discover/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0",
        },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(9000),
      });
      if (!r.ok) return [];
      const data = (await r.json()) as {
        sections?: Array<{
          title?: string;
          section_type?: string;
          items?: Array<Record<string, unknown>>;
        }>;
      };
      return Array.isArray(data?.sections) ? data.sections : [];
    } catch {
      return [];
    }
  }

  async function syncAllSunoCreateAndExplore() {
    const [exploreHtmlResult, discoverPages] = await Promise.all([
      fetch("https://suno.com/explore", {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(9000),
      })
        .then(async (r) => (r.ok ? r.text() : ""))
        .catch(() => ""),
      Promise.all([
        fetchDiscoverSectionPage({ page: 0, section_name: "trending_songs" }),
        fetchDiscoverSectionPage({ page: 1, start_index: 0, page_size: 20 }),
        fetchDiscoverSectionPage({ page: 2, start_index: 0, page_size: 20 }),
        fetchDiscoverSectionPage({ page: 3, start_index: 0, page_size: 20 }),
      ]),
    ]);

    const liveTags: string[] = [];
    const seenTags = new Set<string>();
    const liveStyles: SunoLiveStyleEntry[] = [];
    const seenStyleKeys = new Set<string>();
    const liveTracks: ParsedSunoTrack[] = [];
    const seenTrackIds = new Set<string>();
    const liveCategoriesSet = new Set<string>();
    const liveInstrumentSet = new Set<string>();

    const addTag = (raw: string | undefined) => {
      const clean = (raw || "").trim();
      if (!clean || clean.length < 3 || clean.length > 220) return;
      if (/^(?:different|genre|style|instrumental|single)$/i.test(clean)) return;
      const lower = clean.toLowerCase();
      if (!seenTags.has(lower)) {
        seenTags.add(lower);
        liveTags.push(clean);
      }
    };

    const addStyle = (entry: SunoLiveStyleEntry) => {
      const cleanTags = entry.tags.trim();
      if (!cleanTags || cleanTags.length < 3) return;
      const key = `${(entry.displayTags || cleanTags).toLowerCase()}::${entry.title.toLowerCase()}`;
      if (seenStyleKeys.has(key)) return;
      seenStyleKeys.add(key);
      liveStyles.push(entry);
      addTag(entry.displayTags || (cleanTags.length <= 180 ? cleanTags : undefined));
      for (const inst of extractInstrumentsFromSunoText(`${cleanTags} ${entry.displayTags || ""}`)) {
        liveInstrumentSet.add(inst);
      }
    };

    // 1. Parse suno.com/explore RSC (includes playable CloudFront .m4a previews + lyrics)
    if (exploreHtmlResult) {
      const parsed = parseSunoSongsFromHtml(exploreHtmlResult);
      for (const tr of parsed.tracks) {
        if (!seenTrackIds.has(tr.id)) {
          seenTrackIds.add(tr.id);
          liveTracks.push(tr);
        }
        addStyle({
          id: `explore_${tr.id}`,
          title: tr.title,
          tags: tr.tags || tr.displayTags || "",
          displayTags: tr.displayTags,
          section: "Suno Explore",
          audioUrl: tr.audioUrl,
          sourceUrl: tr.sourceUrl,
        });
      }
      for (const t of parsed.liveTags) addTag(t);
      for (const inst of parsed.liveInstruments) liveInstrumentSet.add(inst);
    }

    // 2. Parse all Suno Discover playlists & style categories (Best of v5, Staff Picks, Global Trending, Opera, Pop, Motown, Dreamy, etc.)
    for (const sections of discoverPages) {
      for (const sec of sections) {
        const sectionTitle = typeof sec.title === "string" ? sec.title.trim() : "";
        if (sec.section_type === "style_list" && Array.isArray(sec.items)) {
          for (const cat of sec.items) {
            const name = typeof cat.name === "string" ? cat.name.trim() : "";
            if (name) liveCategoriesSet.add(name);
          }
          continue;
        }
        if (sectionTitle && !/^(?:banner|featured|remix contests|trending playlists|new songs|staff picks|best of v5|global trending)$/i.test(sectionTitle)) {
          liveCategoriesSet.add(sectionTitle);
        }
        if (!Array.isArray(sec.items)) continue;
        for (const item of sec.items) {
          const id = typeof item.id === "string" ? item.id.trim() : "";
          const title = typeof item.title === "string" && item.title.trim() ? item.title.trim() : "Suno Style";
          const displayTags = typeof item.display_tags === "string" ? item.display_tags.trim() : "";
          const meta = (item.metadata && typeof item.metadata === "object"
            ? (item.metadata as Record<string, unknown>)
            : {}) as Record<string, unknown>;
          const metaTags = typeof meta.tags === "string" ? meta.tags.trim() : "";
          const promptLyrics = typeof meta.prompt === "string" ? meta.prompt.trim() : "";
          const isInstrumental = Boolean(meta.make_instrumental ?? meta.makeInstrumental);
          const duration =
            typeof meta.duration === "number" && Number.isFinite(meta.duration)
              ? meta.duration
              : undefined;
          const rawAudioUrl = typeof item.audio_url === "string" ? item.audio_url.trim() : "";
          const playableAudio =
            rawAudioUrl && !rawAudioUrl.includes("/forbidden") && /\.(?:mp3|m4a|wav)(?:\?|$)/i.test(rawAudioUrl)
              ? rawAudioUrl
              : undefined;

          const effectiveTags = displayTags || (metaTags.length <= 200 ? metaTags : "");
          if (effectiveTags || metaTags) {
            addStyle({
              id: `disc_${id || liveStyles.length}`,
              title,
              tags: metaTags || displayTags,
              displayTags: displayTags || undefined,
              section: sectionTitle || "Suno Discover",
              audioUrl: playableAudio,
              sourceUrl: id ? `https://suno.com/song/${id}` : undefined,
            });
          }

          if (id && !seenTrackIds.has(id) && promptLyrics && !isInstrumental && !/^instrumental$/i.test(promptLyrics)) {
            const detectedInstruments = extractInstrumentsFromSunoText(
              `${metaTags} ${displayTags} ${promptLyrics.slice(0, 500)}`
            );
            for (const inst of detectedInstruments) liveInstrumentSet.add(inst);
            seenTrackIds.add(id);
            liveTracks.push({
              id,
              title,
              tags: metaTags || displayTags,
              displayTags: displayTags || undefined,
              lyrics: promptLyrics,
              duration,
              audioUrl: playableAudio,
              detectedInstruments,
              sourceUrl: `https://suno.com/song/${id}`,
            });
          }
        }
      }
    }

    return {
      liveTags,
      liveStyles: liveStyles.slice(0, 180),
      liveTracks: liveTracks.slice(0, 90),
      liveCategories: Array.from(liveCategoriesSet),
      liveInstruments: Array.from(liveInstrumentSet),
    };
  }

  app.get("/api/suno/styles", async (req, res) => {
    const forceRefresh = req.query.refresh === "1";
    if (!forceRefresh && sunoStylesCache && Date.now() < sunoStylesCache.expiresAt) {
      res.json({
        syncedAt: sunoStylesCache.syncedAt,
        sourceUrl: "https://suno.com/explore",
        createUrl: "https://suno.com/create",
        createUrlNote: sunoStylesCache.createUrlStatus,
        liveTags: sunoStylesCache.liveTags,
        liveStyles: sunoStylesCache.liveStyles,
        liveTracks: sunoStylesCache.liveTracks,
        liveCategories: sunoStylesCache.liveCategories,
        liveInstruments: sunoStylesCache.liveInstruments,
      });
      return;
    }

    try {
      const synced = await syncAllSunoCreateAndExplore();
      const syncedAt = new Date().toISOString();
      const createUrlStatus = `Synced ${synced.liveStyles.length} live Suno singing styles, ${synced.liveTracks.length} sample tracks & ${synced.liveInstruments.length} instruments automatically from Suno (/create, /explore & Discover playlists).`;

      sunoStylesCache = {
        syncedAt,
        expiresAt: Date.now() + 15 * 60 * 1000,
        liveTags: synced.liveTags,
        liveStyles: synced.liveStyles,
        liveTracks: synced.liveTracks,
        liveCategories: synced.liveCategories,
        liveInstruments: synced.liveInstruments,
        createUrlStatus,
      };

      res.json({
        syncedAt,
        sourceUrl: "https://suno.com/explore",
        createUrl: "https://suno.com/create",
        createUrlNote: createUrlStatus,
        liveTags: synced.liveTags,
        liveStyles: synced.liveStyles,
        liveTracks: synced.liveTracks,
        liveCategories: synced.liveCategories,
        liveInstruments: synced.liveInstruments,
      });
    } catch (error) {
      res.json({
        syncedAt: new Date().toISOString(),
        sourceUrl: "https://suno.com/explore",
        createUrl: "https://suno.com/create",
        createUrlNote:
          error instanceof Error
            ? `Suno live sync unreachable (${error.message}); using built-in Suno /create singing style, instrument & lyric presets.`
            : "Using built-in Suno /create singing style, instrument & lyric presets.",
        liveTags: sunoStylesCache?.liveTags ?? [],
        liveStyles: sunoStylesCache?.liveStyles ?? [],
        liveTracks: sunoStylesCache?.liveTracks ?? [],
        liveCategories: sunoStylesCache?.liveCategories ?? [],
        liveInstruments: sunoStylesCache?.liveInstruments ?? [],
      });
    }
  });

  app.get("/api/suno/instruments", async (req, res) => {
    const forceRefresh = req.query.refresh === "1";
    if (!forceRefresh && sunoStylesCache && Date.now() < sunoStylesCache.expiresAt) {
      res.json({
        syncedAt: sunoStylesCache.syncedAt,
        sourceUrl: "https://suno.com/explore",
        createUrl: "https://suno.com/create",
        liveInstruments: sunoStylesCache.liveInstruments,
      });
      return;
    }

    try {
      const synced = await syncAllSunoCreateAndExplore();
      const syncedAt = new Date().toISOString();
      sunoStylesCache = {
        syncedAt,
        expiresAt: Date.now() + 15 * 60 * 1000,
        liveTags: synced.liveTags,
        liveStyles: synced.liveStyles,
        liveTracks: synced.liveTracks,
        liveCategories: synced.liveCategories,
        liveInstruments: synced.liveInstruments,
        createUrlStatus: `Synced ${synced.liveStyles.length} live Suno singing styles & ${synced.liveInstruments.length} instruments automatically.`,
      };
      res.json({
        syncedAt,
        sourceUrl: "https://suno.com/explore",
        createUrl: "https://suno.com/create",
        liveInstruments: synced.liveInstruments,
      });
    } catch {
      res.json({
        syncedAt: new Date().toISOString(),
        sourceUrl: "https://suno.com/explore",
        createUrl: "https://suno.com/create",
        liveInstruments: sunoStylesCache?.liveInstruments ?? [],
      });
    }
  });

  app.post("/api/suno/import", async (req, res) => {
    const rawInput = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!rawInput) {
      res.status(400).json({ error: "សូមបញ្ចូលតំណភ្ជាប់ Suno Song URL ឬ Song ID ជាមុនសិន។" });
      return;
    }

    const uuidMatch = rawInput.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    let targetUrl = "";
    if (uuidMatch) {
      targetUrl = `https://suno.com/song/${uuidMatch[0]}`;
    } else if (/^https?:\/\/(?:www\.)?suno\.com\/s\/[a-zA-Z0-9_-]+/i.test(rawInput)) {
      targetUrl = rawInput;
    } else {
      res.status(400).json({
        error: "ទម្រង់តំណមិនត្រឹមត្រូវ — សូមប្រើតំណដូចជា https://suno.com/song/<id> ឬ https://suno.com/s/...",
      });
      return;
    }

    try {
      const songRes = await fetch(targetUrl, {
        headers: { "User-Agent": "Mozilla/5.0" },
        redirect: "follow",
        signal: AbortSignal.timeout(10000),
      });

      if (!songRes.ok) {
        res.status(404).json({
          error: `មិនអាចទាញទិន្នន័យពី Suno បានទេ (HTTP ${songRes.status}) — សូមប្រាកដថាបទចម្រៀងជា Public Song មិនមែន Private ឬ Playlist។`,
        });
        return;
      }

      const html = await songRes.text();
      const parsed = parseSunoSongsFromHtml(html);
      const track = parsed.tracks[0];
      if (!track) {
        res.status(404).json({
          error: "បទចម្រៀងនេះមិនមាន Lyrics ឬជាភ្លេង Instrumental ទទេ ឬមិនមែនជាទំព័របទចម្រៀងសាធារណៈ។",
        });
        return;
      }

      res.json({
        track: {
          ...track,
          sourceUrl: songRes.url || track.sourceUrl,
        },
      });
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error
            ? `មិនអាចភ្ជាប់ទៅ Suno បាន៖ ${error.message}`
            : "Failed importing lyrics from Suno link.",
      });
    }
  });

  function parseSunoStudioFromHtml(html: string): ParsedSunoStudioTrack[] {
    const stream = extractRscStreamFromHtml(html);
    const tracks: ParsedSunoStudioTrack[] = [];
    const seen = new Set<string>();
    const re =
      /"(https:\/\/cdn-o\.suno\.com\/song-showcase\/([0-9a-f-]{36})\.m4a)","title":"((?:[^"\\]|\\.)*)"(?:,"imageUrl":"([^"]+)")?/g;
    for (const m of stream.matchAll(re)) {
      const audioUrl = m[1];
      const id = m[2];
      const title = decodeJsonStringLiteral(m[3]).trim() || "Suno Studio Track";
      const imageUrl = m[4];
      if (!id || seen.has(id) || /^page not found$/i.test(title)) continue;
      seen.add(id);
      tracks.push({
        id,
        title,
        audioUrl,
        imageUrl,
        sourceUrl: `https://suno.com/song/${id}`,
      });
    }
    return tracks;
  }

  function isTrustedSunoMediaUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") return false;
      const host = parsed.hostname.toLowerCase();
      return (
        host === "cdn-o.suno.com" ||
        host === "cdn1.suno.ai" ||
        host === "cdn2.suno.ai" ||
        host === "d2lwuy8qc234o3.cloudfront.net" ||
        host.endsWith(".suno.com") ||
        host.endsWith(".suno.ai")
      );
    } catch {
      return false;
    }
  }

  let sunoStudioCache: {
    syncedAt: string;
    expiresAt: number;
    studioTracks: ParsedSunoStudioTrack[];
    studioUrlNote: string;
  } | null = null;

  app.get("/api/suno/studio", async (req, res) => {
    const forceRefresh = req.query.refresh === "1";
    if (!forceRefresh && sunoStudioCache && Date.now() < sunoStudioCache.expiresAt) {
      res.json({
        syncedAt: sunoStudioCache.syncedAt,
        sourceUrl: "https://suno.com/studio",
        studioUrlNote: sunoStudioCache.studioUrlNote,
        studioTracks: sunoStudioCache.studioTracks,
      });
      return;
    }

    try {
      const studioRes = await fetch("https://suno.com/studio", {
        headers: { "User-Agent": "Mozilla/5.0" },
        redirect: "follow",
        signal: AbortSignal.timeout(10000),
      });

      let studioTracks: ParsedSunoStudioTrack[] = [];
      if (studioRes.ok) {
        const html = await studioRes.text();
        studioTracks = parseSunoStudioFromHtml(html);
      }

      const syncedAt = new Date().toISOString();
      const studioUrlNote =
        "suno.com/studio (DAW) redirects to suno.com/studio-welcome when signed out; live Made-in-Suno-Studio tracks & audio streams are synced automatically with FFmpeg Stem Removal for Khmer singing.";

      sunoStudioCache = {
        syncedAt,
        expiresAt: Date.now() + 15 * 60 * 1000,
        studioTracks,
        studioUrlNote,
      };

      res.json({
        syncedAt,
        sourceUrl: "https://suno.com/studio",
        studioUrlNote,
        studioTracks,
      });
    } catch (error) {
      res.json({
        syncedAt: new Date().toISOString(),
        sourceUrl: "https://suno.com/studio",
        studioUrlNote:
          error instanceof Error
            ? `Suno Studio sync unreachable (${error.message}).`
            : "Suno Studio sync fallback.",
        studioTracks: sunoStudioCache?.studioTracks ?? [],
      });
    }
  });

  app.post("/api/suno/studio-audio", async (req, res) => {
    const rawTrackId = typeof req.body?.trackId === "string" ? req.body.trackId.trim() : "";
    const rawAudioUrl = typeof req.body?.audioUrl === "string" ? req.body.audioUrl.trim() : "";
    const mode = req.body?.mode === "full" ? "full" : "instrumental";

    let targetAudioUrl = "";
    if (rawAudioUrl && isTrustedSunoMediaUrl(rawAudioUrl)) {
      targetAudioUrl = rawAudioUrl;
    } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawTrackId)) {
      try {
        const songRes = await fetch(`https://suno.com/song/${rawTrackId}`, {
          headers: { "User-Agent": "Mozilla/5.0" },
          signal: AbortSignal.timeout(9000),
        });
        if (songRes.ok) {
          const parsed = parseSunoSongsFromHtml(await songRes.text());
          const foundUrl = parsed.tracks[0]?.audioUrl;
          if (foundUrl && isTrustedSunoMediaUrl(foundUrl)) {
            targetAudioUrl = foundUrl;
          }
        }
      } catch {
        // fallback below
      }
      if (!targetAudioUrl) {
        targetAudioUrl = `https://cdn-o.suno.com/song-showcase/${rawTrackId}.m4a`;
      }
    }

    if (!targetAudioUrl) {
      res.status(400).json({ error: "តំណភ្ជាប់សំឡេង Suno Studio មិនត្រឹមត្រូវ។" });
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaravox-studio-"));
    const inPath = path.join(tmpDir, "source.m4a");
    const outPath = path.join(tmpDir, "studio_track.wav");

    try {
      const audioRes = await fetch(targetAudioUrl, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(30000),
      });
      if (!audioRes.ok) {
        res.status(404).json({
          error: `មិនអាចទាញឯកសារភ្លេងពី Suno Studio បានទេ (HTTP ${audioRes.status})។`,
        });
        return;
      }

      const rawBuf = Buffer.from(await audioRes.arrayBuffer());
      if (rawBuf.length <= 256) {
        res.status(502).json({ error: "ឯកសារសំឡេងពី Suno Studio ទទេ។" });
        return;
      }

      fs.writeFileSync(inPath, rawBuf);
      if (mode === "instrumental") {
        const fc =
          "[0:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit=2[low][midhi];[low]lowpass=f=170,volume=0.88[b];[midhi]highpass=f=170,stereotools=mlev=0.05:slev=1.15:sbal=0[s];[b][s]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[out]";
        await execFileAsync(
          "ffmpeg",
          ["-y", "-i", inPath, "-filter_complex", fc, "-map", "[out]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", outPath],
          { timeout: 60000 }
        );
      } else {
        await execFileAsync(
          "ffmpeg",
          ["-y", "-i", inPath, "-vn", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", outPath],
          { timeout: 60000 }
        );
      }

      const wavBuf = fs.readFileSync(outPath);
      const durationSec = await probeAudioDurationSec(outPath);
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("X-Audio-Duration-Sec", durationSec.toFixed(2));
      res.setHeader("X-Suno-Studio-Mode", mode);
      res.setHeader("X-TTS-Engine", "ApsaraVox-SunoStudio-FFmpeg");
      res.setHeader("Cache-Control", "no-store");
      res.send(wavBuf);
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error
            ? `បរាជ័យក្នុងការបំប្លែងភ្លេង Suno Studio៖ ${error.message}`
            : "Failed processing Suno Studio audio.",
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  app.post("/api/tts/clone", async (req, res) => {
    const {
      id,
      voiceName,
      filePath,
      refText,
      referenceVoiceName,
      referenceFilePath,
      referenceRefText,
      text,
      gender,
      preset,
      style,
      persona,
      emotion = "natural",
      breathLevel = "natural",
      ageGroup,
      ageYears,
      conversationalMode = true,
    } = req.body ?? {};

    if (typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "Target text is required for voice cloning." });
      return;
    }

    const baseSafe = String(voiceName || id || "voice")
      .replace(/\s*\([^)]*\)/g, "")
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, "_");
    const clonedFileName = `${baseSafe || "voice"}.wav`;
    const destPath = path.join(clonedDir, clonedFileName);

    try {
      const wavBuffer = await synthesizeWithApsaraVoxCpm2({
        assetsDir,
        samplesDir,
        text: text.trim().slice(0, 1800),
        voiceName: typeof voiceName === "string" ? voiceName : undefined,
        filePath: typeof filePath === "string" ? filePath : undefined,
        refText: typeof refText === "string" ? refText : undefined,
        referenceVoiceName:
          typeof referenceVoiceName === "string" ? referenceVoiceName : undefined,
        referenceFilePath:
          typeof referenceFilePath === "string" ? referenceFilePath : undefined,
        referenceRefText:
          typeof referenceRefText === "string" ? referenceRefText : undefined,
        gender: typeof gender === "string" ? gender : undefined,
        preset: typeof preset === "string" ? preset : undefined,
        style: typeof style === "string" ? style : undefined,
        persona: typeof persona === "string" ? persona : undefined,
        emotion: typeof emotion === "string" ? emotion : "natural",
        breathLevel: typeof breathLevel === "string" ? breathLevel : "natural",
        ageGroup: typeof ageGroup === "string" ? ageGroup : undefined,
        ageYears: typeof ageYears === "number" ? ageYears : undefined,
        conversationalMode: Boolean(conversationalMode),
      });

      fs.writeFileSync(destPath, wavBuffer);
      res.json({
        clonedUrl: `/assets/cloned/${clonedFileName}?t=${Date.now()}`,
        clonedFileName,
        sizeBytes: wavBuffer.length,
        voiceName: voiceName || baseSafe,
        engine: "apsaravox-voxcpm2-clone",
      });
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : "Failed to clone Apsara voice via VoxCPM2.",
      });
    }
  });

  app.post("/api/tts/sample", async (req, res) => {
    const {
      id,
      name,
      filePath,
      referenceVoiceName,
      referenceFilePath,
      referenceRefText,
      text,
      gender,
      preset,
      persona,
      ageGroup,
      ageYears,
      force = false,
    } = req.body ?? {};

    const rawFileName =
      typeof filePath === "string" && filePath.trim()
        ? path.basename(filePath.trim())
        : `${String(id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "")}.wav`;
    const safeName = rawFileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const destPath = path.join(samplesDir, safeName);

    if (!force && fs.existsSync(destPath)) {
      const stat = fs.statSync(destPath);
      if (stat.size > 44) {
        res.json({
          sampleUrl: `/assets/samples/${safeName}`,
          cached: true,
          sizeBytes: stat.size,
          engine: "apsaravox-voxcpm2",
        });
        return;
      }
    }

    if (typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "Reference text is required to generate sample." });
      return;
    }

    try {
      const wavBuffer = await synthesizeWithApsaraVoxCpm2({
        assetsDir,
        samplesDir,
        text: text.trim().slice(0, 1200),
        voiceName: typeof name === "string" ? name : undefined,
        filePath: force ? undefined : safeName,
        referenceVoiceName:
          typeof referenceVoiceName === "string" ? referenceVoiceName : undefined,
        referenceFilePath:
          typeof referenceFilePath === "string" ? referenceFilePath : undefined,
        referenceRefText:
          typeof referenceRefText === "string" ? referenceRefText : undefined,
        gender: typeof gender === "string" ? gender : undefined,
        preset: typeof preset === "string" ? preset : undefined,
        persona: typeof persona === "string" ? persona : undefined,
        emotion: ageGroup === "singer" ? "singing_sweet" : "natural",
        breathLevel: ageGroup === "singer" ? "expressive" : "natural",
        ageGroup: typeof ageGroup === "string" ? ageGroup : undefined,
        ageYears: typeof ageYears === "number" ? ageYears : undefined,
        conversationalMode: true,
      });

      fs.writeFileSync(destPath, wavBuffer);
      uploadedRefCache.delete(`${VOXCPM_PRIMARY_URL}::${destPath}`);
      res.json({
        sampleUrl: `/assets/samples/${safeName}?t=${Date.now()}`,
        cached: false,
        sizeBytes: wavBuffer.length,
        engine: "apsaravox-voxcpm2",
      });
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : "Failed to synthesize VoxCPM2 voice sample.",
      });
    }
  });

  app.post("/api/tts/listen", async (req, res) => {
    const {
      text,
      voiceName,
      filePath,
      refText,
      referenceVoiceName,
      referenceFilePath,
      referenceRefText,
      gender,
      preset,
      style,
      sunoStyle,
      persona,
      conversationalMode = true,
      emotion = "natural",
      breathLevel = "natural",
      ageGroup,
      ageYears,
      vocalPolishMode,
      styleInfluence,
      weirdness,
      personalize,
    } = req.body ?? {};

    if (typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "Text is required for audio synthesis." });
      return;
    }

    const resolvedPolish: VocalPolishMode =
      vocalPolishMode === "khmer_classic" || vocalPolishMode === "natural"
        ? vocalPolishMode
        : "suno";

    try {
      const wavBuffer = await synthesizeWithApsaraVoxCpm2({
        assetsDir,
        samplesDir,
        text: text.trim().slice(0, 1800),
        voiceName: typeof voiceName === "string" ? voiceName : undefined,
        filePath: typeof filePath === "string" ? filePath : undefined,
        refText: typeof refText === "string" ? refText : undefined,
        referenceVoiceName:
          typeof referenceVoiceName === "string" ? referenceVoiceName : undefined,
        referenceFilePath:
          typeof referenceFilePath === "string" ? referenceFilePath : undefined,
        referenceRefText:
          typeof referenceRefText === "string" ? referenceRefText : undefined,
        gender: typeof gender === "string" ? gender : undefined,
        preset: typeof preset === "string" ? preset : undefined,
        style: typeof style === "string" ? style : undefined,
        sunoStyle: typeof sunoStyle === "string" ? sunoStyle : undefined,
        persona: typeof persona === "string" ? persona : undefined,
        emotion: typeof emotion === "string" ? emotion : "natural",
        breathLevel: typeof breathLevel === "string" ? breathLevel : "natural",
        ageGroup: typeof ageGroup === "string" ? ageGroup : undefined,
        ageYears: typeof ageYears === "number" ? ageYears : undefined,
        conversationalMode: Boolean(conversationalMode),
        vocalPolishMode: resolvedPolish,
        styleInfluence: typeof styleInfluence === "number" ? styleInfluence : undefined,
        weirdness: typeof weirdness === "number" ? weirdness : undefined,
        personalize: typeof personalize === "string" ? personalize.slice(0, 240) : undefined,
      });

      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("X-TTS-Engine", "ApsaraVox-VoxCPM2");
      res.setHeader("Cache-Control", "no-store");
      res.send(wavBuffer);
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : "Failed to synthesize Khmer audio via VoxCPM2.",
      });
    }
  });

  app.post("/api/tts/dialogue", async (req, res) => {
    const { speakerA, speakerB, turns, mood, breathLevel = "natural" } = req.body ?? {};
    if (!Array.isArray(turns) || turns.length === 0) {
      res.status(400).json({ error: "At least one dialogue turn is required." });
      return;
    }

    const validTurns = turns
      .filter((t: { text?: unknown }) => typeof t?.text === "string" && t.text.trim())
      .slice(0, 12);

    if (validTurns.length === 0) {
      res.status(400).json({ error: "Dialogue turns must contain non-empty text." });
      return;
    }

    try {
      const turnBuffers: Buffer[] = [];
      for (const turn of validTurns) {
        const speakerObj = turn.speakerKey === "B" ? speakerB : speakerA;
        const wavBuf = await synthesizeWithApsaraVoxCpm2({
          assetsDir,
          samplesDir,
          text: String(turn.text).trim().slice(0, 500),
          voiceName: speakerObj?.name,
          filePath: speakerObj?.filePath,
          refText: speakerObj?.refText,
          referenceVoiceName: speakerObj?.referenceVoiceName,
          referenceFilePath: speakerObj?.referenceFilePath,
          referenceRefText: speakerObj?.referenceRefText,
          gender: speakerObj?.gender,
          preset: speakerObj?.preset,
          style: speakerObj?.style,
          persona: speakerObj?.persona,
          mood: typeof mood === "string" ? mood : undefined,
          emotion: typeof turn.emotion === "string" ? turn.emotion : "natural",
          breathLevel: typeof breathLevel === "string" ? breathLevel : "natural",
          ageGroup: speakerObj?.ageGroup,
          ageYears: speakerObj?.ageYears,
          conversationalMode: true,
        });
        turnBuffers.push(wavBuf);
      }

      const merged = await stitchWavsWithPause(turnBuffers, 150);
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("X-TTS-Engine", "ApsaraVox-VoxCPM2-Dialogue");
      res.setHeader("Cache-Control", "no-store");
      res.send(merged);
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : "Failed to synthesize 2-person dialogue via VoxCPM2.",
      });
    }
  });

  app.post("/api/khmer/conversationalize", (req, res) => {
    const {
      text,
      mode = "single",
      speakerAName = "Sota",
      speakerBName = "Sophon",
      emotion = "natural",
    } = req.body ?? {};
    if (typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "Input text is required." });
      return;
    }

    if (mode === "dialogue") {
      res.json({
        turns: localConversationalizeDialogue(
          text,
          String(speakerAName),
          String(speakerBName),
          String(emotion)
        ),
      });
      return;
    }

    res.json({ text: localConversationalizeSingle(text, String(emotion)) });
  });

  app.post(
    "/api/audio/mix",
    async (req, res) => {
      const {
        backingBase64,
        backingFilename = "backing.mp3",
        vocalBase64,
        vocalFilename = "vocal.wav",
        vocalAssetUrl,
        vocalVolume = 1.2,
        musicVolume = 0.38,
        vocalDelaySec = 1.5,
        outroSec = 3.0,
        fadeOutSec = 2.5,
        durationMode = "fit_vocal",
        loopMusic = true,
        autoDuck = true,
        reverb = true,
        vocalEqPresence = true,
        instrumentProfile = "balanced",
        backingPitchSemitones = 0,
      } = req.body ?? {};

      if (typeof backingBase64 !== "string" || !backingBase64.trim()) {
        res.status(400).json({ error: "សូមបញ្ចូលឯកសារសាច់ភ្លេង (Backing Track) ជាមុនសិន។" });
        return;
      }

      const decodeBase64 = (raw: string): Buffer => {
        const cleaned = raw.replace(/^data:[^;]+;base64,/, "").trim();
        return Buffer.from(cleaned, "base64");
      };

      const backingBuffer = decodeBase64(backingBase64);
      if (backingBuffer.length <= 44) {
        res.status(400).json({ error: "ឯកសារសាច់ភ្លេងមិនត្រឹមត្រូវ ឬទទេ។" });
        return;
      }

      let vocalBuffer: Buffer | null = null;
      let resolvedVocalExt = ".wav";

      if (typeof vocalBase64 === "string" && vocalBase64.trim()) {
        vocalBuffer = decodeBase64(vocalBase64);
        const ext = path.extname(String(vocalFilename || "vocal.wav")).toLowerCase();
        resolvedVocalExt = /^\.[a-z0-9]{2,5}$/.test(ext) ? ext : ".wav";
      } else if (typeof vocalAssetUrl === "string" && vocalAssetUrl.trim()) {
        const cleanUrl = vocalAssetUrl.split("?")[0];
        const fileName = path.basename(cleanUrl);
        let candidatePath = "";
        if (cleanUrl.startsWith("/assets/samples/")) {
          candidatePath = path.join(samplesDir, fileName);
        } else if (cleanUrl.startsWith("/assets/cloned/")) {
          candidatePath = path.join(clonedDir, fileName);
        }
        if (candidatePath && fs.existsSync(candidatePath)) {
          vocalBuffer = fs.readFileSync(candidatePath);
          resolvedVocalExt = path.extname(candidatePath).toLowerCase() || ".wav";
        }
      }

      if (!vocalBuffer || vocalBuffer.length <= 44) {
        res.status(400).json({ error: "សូមជ្រើសរើស ឬបង្កើតសំឡេងច្រៀងខ្មែរជាមុនសិន។" });
        return;
      }

      const rawBackingExt = path.extname(String(backingFilename || "backing.mp3")).toLowerCase();
      const backingExt = /^\.[a-z0-9]{2,5}$/.test(rawBackingExt) ? rawBackingExt : ".mp3";

      try {
        const { wavBuffer, durationSec } = await mixVocalWithBackingTrack({
          vocalBuffer,
          vocalExt: resolvedVocalExt,
          backingBuffer,
          backingExt,
          vocalVolume: Number(vocalVolume) || 1.2,
          musicVolume: Number(musicVolume) || 0.38,
          vocalDelaySec: Number.isFinite(Number(vocalDelaySec)) ? Number(vocalDelaySec) : 1.5,
          outroSec: Number.isFinite(Number(outroSec)) ? Number(outroSec) : 3.0,
          fadeOutSec: Number.isFinite(Number(fadeOutSec)) ? Number(fadeOutSec) : 2.5,
          durationMode: durationMode === "full_music" ? "full_music" : "fit_vocal",
          loopMusic: Boolean(loopMusic),
          autoDuck: Boolean(autoDuck),
          reverb: Boolean(reverb),
          vocalEqPresence: Boolean(vocalEqPresence),
          instrumentProfile: typeof instrumentProfile === "string" ? instrumentProfile : "balanced",
          backingPitchSemitones: Number.isFinite(Number(backingPitchSemitones))
            ? Number(backingPitchSemitones)
            : 0,
        });

        res.setHeader("Content-Type", "audio/wav");
        res.setHeader("X-Audio-Duration-Sec", durationSec.toFixed(2));
        res.setHeader("X-TTS-Engine", "ApsaraVox-FFmpeg-SongMixer");
        res.setHeader("Cache-Control", "no-store");
        res.send(wavBuffer);
      } catch (error) {
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message
              : "Failed to mix singing vocal with backing track.",
        });
      }
    }
  );

  app.post("/api/audio/split-phrases", async (req, res) => {
    const {
      audioBase64,
      filename = "audio.wav",
      noiseDb = -30,
      minSilenceSec = 0.35,
      minPhraseSec = 0.6,
      paddingSec = 0.08,
      includeClips = true,
    } = req.body ?? {};

    if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
      res.status(400).json({ error: "សូមបញ្ចូលឯកសារសំឡេង ដើម្បីវិភាគ និងបំបែកតាមឃ្លា។" });
      return;
    }

    const cleaned = audioBase64.replace(/^data:[^;]+;base64,/, "").trim();
    const audioBuffer = Buffer.from(cleaned, "base64");
    if (audioBuffer.length <= 44) {
      res.status(400).json({ error: "ឯកសារសំឡេងមិនត្រឹមត្រូវ ឬទទេ។" });
      return;
    }

    const rawExt = path.extname(String(filename || "audio.wav")).toLowerCase();
    const extHint = /^\.[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : ".wav";

    try {
      const result = await detectAndSplitAudioPhrases({
        audioBuffer,
        extHint,
        noiseDb: Number.isFinite(Number(noiseDb)) ? Number(noiseDb) : -30,
        minSilenceSec: Number.isFinite(Number(minSilenceSec)) ? Number(minSilenceSec) : 0.35,
        minPhraseSec: Number.isFinite(Number(minPhraseSec)) ? Number(minPhraseSec) : 0.6,
        paddingSec: Number.isFinite(Number(paddingSec)) ? Number(paddingSec) : 0.08,
        includeClips: Boolean(includeClips),
      });

      res.json(result);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "មិនអាចវិភាគ និងបំបែកឃ្លាសំឡេងបានទេ។",
      });
    }
  });

  app.post("/api/music/generate", async (req, res) => {
    const {
      prompt,
      style,
      musicalKey,
      bpm,
      durationSec = 24,
      seed,
      instruments,
      maxMode,
      weirdness,
      styleInfluence,
      variety,
      personalize,
    } = req.body ?? {};

    const validStyles: MusicStyleId[] = [
      "khmer_ballad",
      "khmer_romvong",
      "lofi_chill",
      "modern_pop",
      "acoustic_guitar",
      "cinematic",
    ];
    const validKeys: MusicalKeyId[] = [
      "C_major",
      "G_major",
      "F_major",
      "A_minor",
      "D_minor",
      "khmer_pentatonic",
    ];

    const resolvedStyle =
      typeof style === "string" && validStyles.includes(style as MusicStyleId)
        ? (style as MusicStyleId)
        : undefined;
    const resolvedKey =
      typeof musicalKey === "string" && validKeys.includes(musicalKey as MusicalKeyId)
        ? (musicalKey as MusicalKeyId)
        : undefined;
    const resolvedVariety: SunoVarietyMode =
      variety === "focused" || variety === "high" ? variety : "balanced";

    try {
      const result = await generateMusicTrackWav({
        prompt: typeof prompt === "string" ? prompt.slice(0, 400) : undefined,
        style: resolvedStyle,
        musicalKey: resolvedKey,
        bpm: typeof bpm === "number" && Number.isFinite(bpm) ? bpm : undefined,
        durationSec:
          typeof durationSec === "number" && Number.isFinite(durationSec)
            ? durationSec
            : 24,
        seed: typeof seed === "number" && Number.isFinite(seed) ? seed : undefined,
        instruments:
          instruments && typeof instruments === "object" ? instruments : undefined,
        maxMode: Boolean(maxMode),
        weirdness: typeof weirdness === "number" && Number.isFinite(weirdness) ? weirdness : undefined,
        styleInfluence:
          typeof styleInfluence === "number" && Number.isFinite(styleInfluence)
            ? styleInfluence
            : undefined,
        variety: resolvedVariety,
        personalize: typeof personalize === "string" ? personalize.slice(0, 240) : undefined,
      });

      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("X-Audio-Duration-Sec", result.durationSec.toFixed(2));
      res.setHeader("X-Music-Style", result.style);
      res.setHeader("X-Music-Key", result.musicalKey);
      res.setHeader("X-Music-Bpm", String(result.bpm));
      res.setHeader("X-Music-Seed", String(result.seed));
      res.setHeader("X-TTS-Engine", "ApsaraVox-PolySynth-48k");
      res.setHeader("Cache-Control", "no-store");
      res.send(result.wavBuffer);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : "មិនអាចបង្កើតភ្លេងបានទេ។",
      });
    }
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (
        err &&
        typeof err === "object" &&
        ("type" in err && (err as { type?: string }).type === "entity.too.large" ||
          "status" in err && (err as { status?: number }).status === 413)
      ) {
        res.status(413).json({
          error: "ឯកសារសំឡេងមានទំហំធំពេក (>120 MB) សូមសាកល្បងប្រើឯកសារ MP3 ឬ WAV ខ្លីជាងនេះបន្តិច។",
        });
        return;
      }
      next(err);
    }
  );

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `ApsaraVox Studio (VoxCPM2 Auto-Bridge) running on http://0.0.0.0:${PORT}`
    );
  });
}

createApp();
