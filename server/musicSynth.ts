import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type MusicStyleId =
  | "khmer_ballad"
  | "khmer_romvong"
  | "lofi_chill"
  | "modern_pop"
  | "acoustic_guitar"
  | "cinematic";

export type MusicalKeyId =
  | "C_major"
  | "G_major"
  | "F_major"
  | "A_minor"
  | "D_minor"
  | "khmer_pentatonic";

export interface MusicInstrumentLayers {
  drums: boolean;
  bass: boolean;
  chords: boolean;
  pluck: boolean;
  melody: boolean;
  pad: boolean;
}

export type SunoVarietyMode = "focused" | "balanced" | "high";

export interface GenerateMusicOptions {
  prompt?: string;
  style?: MusicStyleId;
  musicalKey?: MusicalKeyId;
  bpm?: number;
  durationSec?: number;
  seed?: number;
  instruments?: Partial<MusicInstrumentLayers>;
  maxMode?: boolean;
  weirdness?: number;
  styleInfluence?: number;
  variety?: SunoVarietyMode;
  personalize?: string;
}

export interface GeneratedMusicResult {
  wavBuffer: Buffer;
  durationSec: number;
  style: MusicStyleId;
  musicalKey: MusicalKeyId;
  bpm: number;
  seed: number;
}

const SAMPLE_RATE = 48000;

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  if (s === 0) s = 0x6d2b79f5;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface ScaleDef {
  rootMidi: number;
  scaleIntervals: number[];
  progressions: Array<{
    chords: number[][];
    bassOffsets: number[];
  }>;
}

const KEY_DEFS: Record<MusicalKeyId, ScaleDef> = {
  C_major: {
    rootMidi: 60,
    scaleIntervals: [0, 2, 4, 5, 7, 9, 11],
    progressions: [
      // I - V - vi - IV (Classic Pop / Ballad)
      {
        chords: [
          [0, 4, 7, 12],
          [-5, -1, 2, 7],
          [-3, 0, 4, 9],
          [-7, -3, 0, 5],
        ],
        bassOffsets: [-24, -17, -15, -19],
      },
      // vi - IV - I - V (Emotional Anthemic)
      {
        chords: [
          [-3, 0, 4, 9],
          [-7, -3, 0, 5],
          [0, 4, 7, 12],
          [-5, -1, 2, 7],
        ],
        bassOffsets: [-15, -19, -24, -17],
      },
      // I - vi - ii - V (Golden Era Khmer / Soul)
      {
        chords: [
          [0, 4, 7, 11],
          [-3, 0, 4, 7],
          [2, 5, 9, 12],
          [-5, -1, 2, 5],
        ],
        bassOffsets: [-24, -15, -22, -17],
      },
      // IVmaj7 - V - iii7 - vi (Lush Romantic)
      {
        chords: [
          [-7, -3, 0, 4],
          [-5, -1, 2, 7],
          [-8, -5, -1, 4],
          [-3, 0, 4, 7],
        ],
        bassOffsets: [-19, -17, -20, -15],
      },
    ],
  },
  G_major: {
    rootMidi: 55,
    scaleIntervals: [0, 2, 4, 5, 7, 9, 11],
    progressions: [
      {
        chords: [
          [0, 4, 7, 12],
          [7, 11, 14, 19],
          [9, 12, 16, 19],
          [5, 9, 12, 17],
        ],
        bassOffsets: [-12, -17, -15, -19],
      },
      {
        chords: [
          [0, 4, 7, 11],
          [4, 7, 11, 14],
          [5, 9, 12, 16],
          [7, 11, 14, 17],
        ],
        bassOffsets: [-12, -20, -19, -17],
      },
      {
        chords: [
          [9, 12, 16, 19],
          [5, 9, 12, 16],
          [0, 4, 7, 12],
          [7, 11, 14, 19],
        ],
        bassOffsets: [-15, -19, -12, -17],
      },
      {
        chords: [
          [0, 2, 7, 11],
          [5, 9, 12, 16],
          [2, 5, 9, 12],
          [7, 11, 14, 17],
        ],
        bassOffsets: [-12, -19, -22, -17],
      },
    ],
  },
  F_major: {
    rootMidi: 53,
    scaleIntervals: [0, 2, 4, 5, 7, 9, 11],
    progressions: [
      // ii7 - V7 - Imaj7 - VI7 (Chill / Jazz / Lo-fi)
      {
        chords: [
          [2, 5, 9, 12],
          [7, 10, 14, 17],
          [0, 4, 7, 11],
          [9, 12, 16, 19],
        ],
        bassOffsets: [-22, -17, -12, -15],
      },
      {
        chords: [
          [0, 4, 7, 11],
          [7, 11, 14, 19],
          [9, 12, 16, 19],
          [5, 9, 12, 16],
        ],
        bassOffsets: [-12, -17, -15, -19],
      },
      {
        chords: [
          [5, 9, 12, 16],
          [7, 11, 14, 17],
          [4, 7, 11, 14],
          [9, 12, 16, 19],
        ],
        bassOffsets: [-19, -17, -20, -15],
      },
      {
        chords: [
          [0, 4, 7, 12],
          [5, 9, 12, 16],
          [2, 5, 9, 12],
          [7, 10, 14, 17],
        ],
        bassOffsets: [-12, -19, -22, -17],
      },
    ],
  },
  A_minor: {
    rootMidi: 57,
    scaleIntervals: [0, 2, 3, 5, 7, 8, 10],
    progressions: [
      // i - VI - III - VII (Cinematic / Ballad Minor)
      {
        chords: [
          [0, 3, 7, 12],
          [-4, 0, 3, 8],
          [3, 7, 10, 15],
          [-2, 2, 5, 10],
        ],
        bassOffsets: [-12, -16, -21, -14],
      },
      // i - iv - VII - III (Deep Melancholic)
      {
        chords: [
          [0, 3, 7, 10],
          [5, 8, 12, 15],
          [-2, 2, 5, 10],
          [3, 7, 10, 14],
        ],
        bassOffsets: [-12, -19, -14, -21],
      },
      // i - VII - VI - V7 (Dramatic Cadence)
      {
        chords: [
          [0, 3, 7, 12],
          [-2, 2, 5, 10],
          [-4, 0, 3, 8],
          [-5, -1, 2, 7],
        ],
        bassOffsets: [-12, -14, -16, -17],
      },
      // VI - VII - i - v
      {
        chords: [
          [-4, 0, 3, 8],
          [-2, 2, 5, 10],
          [0, 3, 7, 12],
          [7, 10, 14, 19],
        ],
        bassOffsets: [-16, -14, -12, -17],
      },
    ],
  },
  D_minor: {
    rootMidi: 62,
    scaleIntervals: [0, 2, 3, 5, 7, 8, 10],
    progressions: [
      {
        chords: [
          [0, 3, 7, 10],
          [-4, 0, 3, 8],
          [-2, 2, 5, 10],
          [-5, -1, 2, 7],
        ],
        bassOffsets: [-24, -16, -14, -17],
      },
      {
        chords: [
          [0, 3, 7, 12],
          [-7, -4, 0, 5],
          [-2, 2, 5, 9],
          [-5, -1, 2, 7],
        ],
        bassOffsets: [-24, -19, -14, -17],
      },
      {
        chords: [
          [-4, 0, 3, 8],
          [-2, 2, 5, 10],
          [0, 3, 7, 12],
          [0, 3, 7, 10],
        ],
        bassOffsets: [-16, -14, -24, -24],
      },
      {
        chords: [
          [0, 3, 7, 12],
          [-5, -2, 2, 7],
          [-4, 0, 3, 7],
          [-7, -4, 0, 5],
        ],
        bassOffsets: [-24, -17, -16, -19],
      },
    ],
  },
  khmer_pentatonic: {
    rootMidi: 60,
    // Traditional Cambodian pentatonic: C D E G A
    scaleIntervals: [0, 2, 4, 7, 9],
    progressions: [
      {
        chords: [
          [0, 4, 7, 12],
          [2, 7, 9, 14],
          [4, 7, 9, 12],
          [-5, 0, 4, 7],
        ],
        bassOffsets: [-24, -22, -20, -17],
      },
      {
        chords: [
          [0, 4, 7, 9],
          [-5, 0, 4, 7],
          [-3, 0, 4, 9],
          [-5, 2, 7, 9],
        ],
        bassOffsets: [-24, -17, -15, -17],
      },
      {
        chords: [
          [0, 7, 12, 16],
          [4, 9, 12, 16],
          [2, 7, 9, 14],
          [0, 4, 7, 12],
        ],
        bassOffsets: [-24, -20, -22, -24],
      },
      {
        chords: [
          [-3, 0, 4, 9],
          [2, 7, 9, 14],
          [-5, 0, 4, 7],
          [0, 4, 7, 12],
        ],
        bassOffsets: [-15, -22, -17, -24],
      },
    ],
  },
};

type LeadTimbre = "tro" | "flute" | "synth" | "guitar_lead" | "brass" | "bell_gong";
type KeyTimbre = "piano" | "rhodes" | "organ";

interface PromptFlavor {
  leadTimbre: LeadTimbre;
  keyTimbre: KeyTimbre;
  grooveVariant: number;
  useSwing: boolean;
  useShaker: boolean;
  useGongAccent: boolean;
  useFingerBass: boolean;
  pluckBrightness: number;
  progressionHint?: number;
}

function addStereoSample(
  left: Float32Array,
  right: Float32Array,
  idx: number,
  monoVal: number,
  pan: number,
  gain: number
) {
  if (idx < 0 || idx >= left.length) return;
  const clampedPan = Math.max(-1, Math.min(1, pan));
  const lGain = gain * Math.cos(((clampedPan + 1) * Math.PI) / 4);
  const rGain = gain * Math.sin(((clampedPan + 1) * Math.PI) / 4);
  left[idx] += monoVal * lGain;
  right[idx] += monoVal * rGain;
}

/**
 * Rich Acoustic Piano, Rhodes Electric Piano, or Hammond B3 Organ chords
 */
function renderPianoNote(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  durationSamples: number,
  freq: number,
  gain: number,
  pan: number,
  keyTimbre: KeyTimbre
) {
  const len = Math.min(durationSamples, left.length - startSample);
  if (len <= 0) return;

  const attack = Math.max(
    1,
    Math.round(SAMPLE_RATE * (keyTimbre === "organ" ? 0.018 : keyTimbre === "rhodes" ? 0.01 : 0.004))
  );
  const twoPi = Math.PI * 2;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const envAttack = i < attack ? i / attack : 1;
    const decayRate = keyTimbre === "organ" ? 0.45 : keyTimbre === "rhodes" ? 1.85 : 2.6;
    const envDecay = Math.exp(-t * decayRate);
    const tailFade = i > len - 1400 ? Math.max(0, (len - i) / 1400) : 1;
    const env = envAttack * envDecay * tailFade;

    let sig = 0;
    if (keyTimbre === "organ") {
      // Classic Hammond B3 drawbar tones (8' + 4' + 2 2/3') with warm Leslie chorus
      const leslie = 0.88 + 0.12 * Math.sin(twoPi * 6.1 * t);
      const click = Math.exp(-t * 90) * 0.14;
      sig =
        (Math.sin(twoPi * freq * t) * 0.48 +
          Math.sin(twoPi * freq * 2 * t) * 0.28 +
          Math.sin(twoPi * freq * 3 * t) * 0.15 +
          Math.sin(twoPi * freq * 4 * t) * 0.08 +
          click) *
        leslie;
    } else if (keyTimbre === "rhodes") {
      // Rhodes bell FM tine + warm tremolo
      const tine = Math.sin(twoPi * freq * 4 * t) * Math.exp(-t * 16) * 0.42;
      const tremolo = 1 - 0.12 * (0.5 + 0.5 * Math.sin(twoPi * 4.2 * t));
      sig =
        (Math.sin(twoPi * freq * t + tine) * 0.72 +
          Math.sin(twoPi * freq * 2 * t) * 0.22 * Math.exp(-t * 3.8) +
          Math.sin(twoPi * freq * 3 * t) * 0.08 * Math.exp(-t * 7)) *
        tremolo;
    } else {
      // Crisp bright acoustic piano with hammer transient & rich harmonics
      const hammer =
        Math.sin(twoPi * freq * 5 * t) * Math.exp(-t * 28) * 0.22 +
        Math.sin(twoPi * freq * 7 * t) * Math.exp(-t * 42) * 0.1;
      sig =
        Math.sin(twoPi * freq * t) * 0.58 +
        Math.sin(twoPi * freq * 2 * t) * 0.28 * Math.exp(-t * 2.9) +
        Math.sin(twoPi * freq * 3 * t) * 0.15 * Math.exp(-t * 4.8) +
        Math.sin(twoPi * freq * 4 * t) * 0.08 * Math.exp(-t * 8.0) +
        hammer;
    }

    addStereoSample(left, right, startSample + i, sig * env, pan, gain);
  }
}

/**
 * Properly damped Karplus-Strong physical string synthesis (Acoustic Guitar / Khmer Chapei / Khim)
 */
function renderPluckedString(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  durationSamples: number,
  freq: number,
  gain: number,
  pan: number,
  brightness: number, // 0.35 (nylon guitar) .. 0.85 (bright chapei / khim)
  rng: () => number
) {
  const len = Math.min(durationSamples, left.length - startSample);
  if (len <= 0) return;

  const exactPeriod = SAMPLE_RATE / Math.max(55, freq);
  const period = Math.max(8, Math.round(exactPeriod));
  const buf = new Float32Array(period);

  // Pick excitation: soft low-passed noise burst + subtle string fundamental bias
  let seedFilter = 0;
  for (let i = 0; i < period; i++) {
    const noise = rng() * 2 - 1;
    seedFilter = seedFilter * (1 - brightness * 0.65) + noise * (0.45 + brightness * 0.55);
    buf[i] = seedFilter * 0.95 + Math.sin((2 * Math.PI * i) / period) * 0.25;
  }

  let ptr = 0;
  let prev = 0;
  // Classic Karplus-Strong unity loop (~0.994..0.9975 decay per period so notes sustain 1.2s - 2.5s!)
  const loopDecay = 0.9935 + Math.min(1, Math.max(0, brightness)) * 0.0038;
  const smoothMix = 0.38 - Math.min(0.3, Math.max(0, brightness * 0.28)); // lower = brighter string
  const bodyFreq = 118;
  const twoPi = Math.PI * 2;

  for (let i = 0; i < len; i++) {
    const cur = buf[ptr];
    const nextPtr = (ptr + 1) % period;
    const avg = 0.5 * (cur + buf[nextPtr]);
    const filtered = (1 - smoothMix) * avg + smoothMix * prev;
    prev = filtered;
    buf[ptr] = filtered * loopDecay;
    ptr = nextPtr;

    const t = i / SAMPLE_RATE;
    const bodyResonance = Math.sin(twoPi * bodyFreq * t) * Math.exp(-t * 22) * 0.16;
    const pickClick = t < 0.008 ? (rng() * 2 - 1) * (1 - t / 0.008) * 0.15 : 0;
    const tailFade = i > len - 1800 ? Math.max(0, (len - i) / 1800) : 1;
    const attack = i < 48 ? i / 48 : 1;

    const sampleOut = (cur + bodyResonance + pickClick) * attack * tailFade;
    addStereoSample(left, right, startSample + i, sampleOut, pan, gain);
  }
}

/**
 * Wide Lush Ensemble Strings / Pad (distinct warm chorus shimmer)
 */
function renderWarmPad(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  durationSamples: number,
  freq: number,
  gain: number,
  pan: number
) {
  const len = Math.min(durationSamples, left.length - startSample);
  if (len <= 0) return;

  const attack = Math.max(1, Math.round(SAMPLE_RATE * 0.55));
  const release = Math.max(1, Math.round(SAMPLE_RATE * 0.65));
  const twoPi = Math.PI * 2;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const att = i < attack ? i / attack : 1;
    const rel = i > len - release ? Math.max(0, (len - i) / release) : 1;
    // Gentle swell LFO for cinematic breathing pad
    const swell = 0.85 + 0.15 * Math.sin(twoPi * 0.45 * t);
    const env = att * rel * swell;

    // 3 detuned saw-warmth voices (softened upper harmonics for airy strings)
    const v1 =
      Math.sin(twoPi * freq * 0.995 * t) * 0.45 +
      Math.sin(twoPi * freq * 1.99 * t) * 0.16 +
      Math.sin(twoPi * freq * 2.985 * t) * 0.07;
    const v2 =
      Math.sin(twoPi * freq * 1.005 * t) * 0.45 +
      Math.sin(twoPi * freq * 2.01 * t) * 0.16 +
      Math.sin(twoPi * freq * 3.015 * t) * 0.07;
    const subShimmer = Math.sin(twoPi * freq * 0.5 * t) * 0.14;

    addStereoSample(left, right, startSample + i, (v1 + v2) * 0.5 + subShimmer, pan, gain * env);
  }
}

/**
 * Expressive Lead Instrument (Khmer Tro / Khloy Flute / Brass-Sax / Kong Vong Bell / Synth / Guitar)
 */
function renderLeadNote(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  durationSamples: number,
  freq: number,
  prevFreq: number,
  gain: number,
  pan: number,
  timbre: LeadTimbre,
  rng: () => number
) {
  const len = Math.min(durationSamples, left.length - startSample);
  if (len <= 0) return;

  const attackSec =
    timbre === "bell_gong"
      ? 0.004
      : timbre === "guitar_lead"
      ? 0.012
      : timbre === "brass"
      ? 0.032
      : timbre === "synth"
      ? 0.025
      : 0.055;
  const attack = Math.max(1, Math.round(SAMPLE_RATE * attackSec));
  const release = Math.max(1, Math.round(SAMPLE_RATE * 0.12));
  const glideSamples = Math.round(
    SAMPLE_RATE * (timbre === "tro" ? 0.075 : timbre === "bell_gong" ? 0.005 : 0.04)
  );
  const twoPi = Math.PI * 2;
  let phase = 0;
  let phaseDetune = 0;
  let breathState = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const att = i < attack ? i / attack : 1;
    const rel = i > len - release ? Math.max(0, (len - i) / release) : 1;
    const decay =
      timbre === "bell_gong"
        ? Math.exp(-t * 2.2)
        : timbre === "guitar_lead"
        ? Math.exp(-t * 1.8)
        : 1;
    const env = att * rel * decay;

    const glideT = i < glideSamples ? i / glideSamples : 1;
    const baseF = prevFreq + (freq - prevFreq) * glideT;
    const vibratoDepth =
      t > 0.12 && timbre !== "bell_gong"
        ? timbre === "tro"
          ? 0.011
          : timbre === "brass"
          ? 0.0085
          : 0.0065
        : 0;
    const instF = baseF * (1 + Math.sin(twoPi * 5.6 * t) * vibratoDepth);

    phase += (twoPi * instF) / SAMPLE_RATE;
    phaseDetune += (twoPi * instF * 1.004) / SAMPLE_RATE;

    let sig = 0;
    if (timbre === "tro") {
      // Bowed Cambodian Tro string / Violin: expressive odd+even sawtooth-like resonant overtones
      sig =
        Math.sin(phase) * 0.44 +
        Math.sin(phase * 2) * 0.28 +
        Math.sin(phase * 3) * 0.18 +
        Math.sin(phase * 4) * 0.1 +
        Math.sin(phase * 5) * 0.06;
    } else if (timbre === "flute") {
      // Breathy Khmer Khloy bamboo flute
      const rawNoise = rng() * 2 - 1;
      breathState = breathState * 0.85 + rawNoise * 0.15;
      const breathBurst = breathState * (0.09 + 0.12 * Math.exp(-t * 14));
      sig =
        Math.sin(phase) * 0.68 +
        Math.sin(phase * 2) * 0.16 +
        Math.sin(phase * 3) * 0.04 +
        breathBurst;
    } else if (timbre === "brass") {
      // Warm soulful Saxophone / Trumpet Brass with breathy reed bite
      const rawNoise = rng() * 2 - 1;
      breathState = breathState * 0.82 + rawNoise * 0.18;
      const lipBite = breathState * 0.08 * Math.exp(-t * 12);
      const brightBloom = Math.min(1, t / 0.08);
      const raw =
        Math.sin(phase) * 0.5 +
        Math.sin(phase * 2) * 0.31 +
        Math.sin(phase * 3) * (0.14 + 0.12 * brightBloom) +
        Math.sin(phase * 4) * (0.06 + 0.09 * brightBloom) +
        Math.sin(phase * 5) * 0.05 * brightBloom;
      sig = Math.tanh(raw * 1.45) * 0.78 + lipBite;
    } else if (timbre === "bell_gong") {
      // Khmer Kong Vong bronze gong chimes / Roneat / Synth Bell
      const strike = Math.sin(phase * 2.756) * 0.26 * Math.exp(-t * 9);
      sig =
        Math.sin(phase) * 0.62 +
        Math.sin(phase * 2) * 0.24 * Math.exp(-t * 3.5) +
        Math.sin(phase * 4) * 0.1 * Math.exp(-t * 6.5) +
        strike;
    } else if (timbre === "guitar_lead") {
      // Singing clean/overdriven electric guitar lead
      const raw =
        Math.sin(phase) * 0.52 +
        Math.sin(phase * 2) * 0.27 +
        Math.sin(phase * 3) * 0.16 +
        Math.sin(phase * 4) * 0.09;
      sig = Math.tanh(raw * 1.65) * 0.72;
    } else {
      // Modern supersaw-warm analog synth lead
      const s1 =
        Math.sin(phase) * 0.46 +
        Math.sin(phase * 2) * 0.24 +
        Math.sin(phase * 3) * 0.14 +
        Math.sin(phase * 4) * 0.08;
      const s2 =
        Math.sin(phaseDetune) * 0.44 +
        Math.sin(phaseDetune * 2) * 0.22 +
        Math.sin(phaseDetune * 3) * 0.12;
      sig = (s1 + s2) * 0.55;
    }

    addStereoSample(left, right, startSample + i, sig * env, pan, gain);
  }
}

/**
 * Punchy, Speaker-Audible Bass (Sub Fundamental + Rich Harmonics)
 */
function renderBassNote(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  durationSamples: number,
  freq: number,
  gain: number,
  punchy: boolean
) {
  const len = Math.min(durationSamples, left.length - startSample);
  if (len <= 0) return;
  const attack = Math.max(1, Math.round(SAMPLE_RATE * 0.008));
  const twoPi = Math.PI * 2;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const att = i < attack ? i / attack : 1;
    const dec = Math.exp(-t * (punchy ? 2.9 : 1.45));
    const tail = i > len - 900 ? Math.max(0, (len - i) / 900) : 1;
    const env = att * dec * tail;

    // Include 2nd & 3rd harmonics so bass cuts clearly even on laptop/phone speakers
    const pluckSnap = Math.exp(-t * 24) * (punchy ? 0.35 : 0.18);
    const sig =
      Math.sin(twoPi * freq * t) * 0.65 +
      Math.sin(twoPi * freq * 2 * t) * (punchy ? 0.34 : 0.22) +
      Math.sin(twoPi * freq * 3 * t) * (punchy ? 0.16 : 0.09) +
      Math.sin(twoPi * freq * 4 * t) * pluckSnap;

    addStereoSample(left, right, startSample + i, sig * env, 0, gain);
  }
}

function renderKick(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  gain: number,
  deep808 = false
) {
  const len = Math.min(
    Math.round(SAMPLE_RATE * (deep808 ? 0.42 : 0.28)),
    left.length - startSample
  );
  if (len <= 0) return;
  let phase = 0;
  const twoPi = Math.PI * 2;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const f = (deep808 ? 42 : 48) + 128 * Math.exp(-t * 36);
    phase += (twoPi * f) / SAMPLE_RATE;
    const env = Math.exp(-t * (deep808 ? 6.8 : 10.5)) * (i < 64 ? i / 64 : 1);
    const click = Math.exp(-t * 160) * 0.28;
    const sig = Math.tanh((Math.sin(phase) + click) * 1.25) * env;
    addStereoSample(left, right, startSample + i, sig, 0, gain);
  }
}

function renderSnare(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  gain: number,
  pan: number,
  rng: () => number,
  softBrush = false
) {
  const len = Math.min(
    Math.round(SAMPLE_RATE * (softBrush ? 0.16 : 0.21)),
    left.length - startSample
  );
  if (len <= 0) return;
  const twoPi = Math.PI * 2;
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const white = rng() * 2 - 1;
    const hpNoise = white - 0.5 * prev;
    prev = white;
    const noiseEnv = Math.exp(-t * (softBrush ? 20 : 15));
    const toneEnv = Math.exp(-t * 24);
    const bodyPitch = 195 + 75 * Math.exp(-t * 50);
    const tone = Math.sin(twoPi * bodyPitch * t) * toneEnv * (softBrush ? 0.22 : 0.48);
    const sig = hpNoise * noiseEnv * (softBrush ? 0.55 : 0.78) + tone;
    addStereoSample(left, right, startSample + i, sig, pan, gain);
  }
}

function renderHiHat(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  gain: number,
  pan: number,
  rng: () => number,
  open = false
) {
  const len = Math.min(
    Math.round(SAMPLE_RATE * (open ? 0.24 : 0.065)),
    left.length - startSample
  );
  if (len <= 0) return;
  const twoPi = Math.PI * 2;
  // Classic 6-oscillator metallic FM ratios + crisp high-passed air
  const ratios = [263, 396, 540, 681, 811, 1086];
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const w = rng() * 2 - 1;
    const hp = w - 0.88 * prev;
    prev = w;
    let metallic = 0;
    for (let r = 0; r < ratios.length; r++) {
      metallic += Math.sin(twoPi * ratios[r] * 4.2 * t) > 0 ? 0.12 : -0.12;
    }
    const env = Math.exp(-t * (open ? 14 : 52));
    addStereoSample(left, right, startSample + i, (metallic * 0.55 + hp * 0.65) * env, pan, gain);
  }
}

function renderTomOrSkor(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  gain: number,
  pan: number,
  baseFreq: number
) {
  const len = Math.min(Math.round(SAMPLE_RATE * 0.22), left.length - startSample);
  if (len <= 0) return;
  let phase = 0;
  const twoPi = Math.PI * 2;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const f = baseFreq * (1 + 0.45 * Math.exp(-t * 28));
    phase += (twoPi * f) / SAMPLE_RATE;
    const env = Math.exp(-t * 13) * (i < 48 ? i / 48 : 1);
    const sig = (Math.sin(phase) * 0.78 + Math.sin(phase * 1.6) * 0.22) * env;
    addStereoSample(left, right, startSample + i, sig, pan, gain);
  }
}

function renderChhingOrCrash(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  gain: number,
  pan: number,
  isChhing: boolean,
  rng: () => number
) {
  const dur = isChhing ? 0.22 : 1.05;
  const len = Math.min(Math.round(SAMPLE_RATE * dur), left.length - startSample);
  if (len <= 0) return;
  const twoPi = Math.PI * 2;
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * (isChhing ? 14 : 3.2)) * (i < 40 ? i / 40 : 1);
    if (isChhing) {
      // Bright Cambodian bronze Chhing cymbals
      const bell =
        Math.sin(twoPi * 3120 * t) * 0.5 +
        Math.sin(twoPi * 4680 * t) * 0.35 +
        Math.sin(twoPi * 6240 * t) * 0.2;
      addStereoSample(left, right, startSample + i, bell * env, pan, gain);
    } else {
      const w = rng() * 2 - 1;
      const hp = w - 0.9 * prev;
      prev = w;
      const shimmer = Math.sin(twoPi * 3840 * t) * 0.2 + Math.sin(twoPi * 5120 * t) * 0.15;
      addStereoSample(left, right, startSample + i, (hp * 0.75 + shimmer) * env, pan, gain);
    }
  }
}

function renderShaker(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  gain: number,
  pan: number,
  rng: () => number
) {
  const len = Math.min(Math.round(SAMPLE_RATE * 0.075), left.length - startSample);
  if (len <= 0) return;
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const w = rng() * 2 - 1;
    const bp = w - 0.78 * prev;
    prev = w;
    const att = i < 160 ? i / 160 : 1;
    const env = att * Math.exp(-t * 38);
    addStereoSample(left, right, startSample + i, bp * env * 0.75, pan, gain);
  }
}

function renderGongNote(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  freq: number,
  gain: number,
  pan: number
) {
  const len = Math.min(Math.round(SAMPLE_RATE * 0.9), left.length - startSample);
  if (len <= 0) return;
  const twoPi = Math.PI * 2;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const att = i < 96 ? i / 96 : 1;
    const env = att * Math.exp(-t * 2.4);
    const sig =
      Math.sin(twoPi * freq * t) * 0.58 +
      Math.sin(twoPi * freq * 2.01 * t) * 0.24 * Math.exp(-t * 3.8) +
      Math.sin(twoPi * freq * 2.98 * t) * 0.14 * Math.exp(-t * 6.0);
    addStereoSample(left, right, startSample + i, sig * env, pan, gain);
  }
}

/**
 * Lightweight stereo room reverb applied ONLY to melodic/harmonic bus (keeps Kick & Bass tight!)
 */
function applyStereoRoomReverb(
  left: Float32Array,
  right: Float32Array,
  wetMix: number
): void {
  if (wetMix <= 0.01) return;
  const len = left.length;
  const d1 = Math.round(SAMPLE_RATE * 0.031);
  const d2 = Math.round(SAMPLE_RATE * 0.047);
  const d3 = Math.round(SAMPLE_RATE * 0.071);
  const dryL = Float32Array.from(left);
  const dryR = Float32Array.from(right);

  for (let i = 0; i < len; i++) {
    const reflL =
      (i >= d1 ? dryR[i - d1] * 0.45 : 0) +
      (i >= d2 ? dryL[i - d2] * 0.32 : 0) +
      (i >= d3 ? dryR[i - d3] * 0.2 : 0);
    const reflR =
      (i >= d1 ? dryL[i - d1] * 0.45 : 0) +
      (i >= d2 ? dryR[i - d2] * 0.32 : 0) +
      (i >= d3 ? dryL[i - d3] * 0.2 : 0);

    left[i] = dryL[i] + reflL * wetMix;
    right[i] = dryR[i] + reflR * wetMix;
  }
}

export function inferMusicConfigFromPrompt(
  prompt: string | undefined,
  explicitStyle?: MusicStyleId,
  explicitBpm?: number,
  explicitKey?: MusicalKeyId
): {
  style: MusicStyleId;
  bpm: number;
  musicalKey: MusicalKeyId;
} {
  const lower = (prompt || "").toLowerCase();

  let style: MusicStyleId = explicitStyle || "khmer_ballad";
  if (!explicitStyle && lower) {
    if (/romvong|រាំវង់|folk|kantrum|tro|chapei|khmer.*dance|ប្រពៃណី/.test(lower)) {
      style = "khmer_romvong";
    } else if (/lofi|lo-fi|chill|rhodes|vinyl|កាហ្វេ|សម្រាក|jazz|bossa/.test(lower)) {
      style = "lofi_chill";
    } else if (/pop|dance|edm|synth|upbeat|ញាក់|សប្បាយ|beat|rock|funk|hip.?hop|trap|k-pop|t-pop|afrobeat/.test(lower)) {
      style = "modern_pop";
    } else if (/acoustic|guitar|ហ្គីតា|indie|country|fingerpick/.test(lower)) {
      style = "acoustic_guitar";
    } else if (/cinematic|orchestral|epic|strings|កុន|អស្ចារ្យ|opera|choir/.test(lower)) {
      style = "cinematic";
    }
  }

  const defaultBpmByStyle: Record<MusicStyleId, number> = {
    khmer_ballad: 82,
    khmer_romvong: 112,
    lofi_chill: 85,
    modern_pop: 118,
    acoustic_guitar: 96,
    cinematic: 88,
  };

  let bpm = explicitBpm && Number.isFinite(explicitBpm) ? explicitBpm : defaultBpmByStyle[style];
  const bpmMatch = lower.match(/\b(\d{2,3})\s*bpm\b/);
  if (!explicitBpm && bpmMatch) {
    bpm = Number.parseInt(bpmMatch[1], 10);
  }
  bpm = Math.min(145, Math.max(60, Math.round(bpm)));

  const defaultKeyByStyle: Record<MusicStyleId, MusicalKeyId> = {
    khmer_ballad: "C_major",
    khmer_romvong: "khmer_pentatonic",
    lofi_chill: "F_major",
    modern_pop: "G_major",
    acoustic_guitar: "G_major",
    cinematic: "A_minor",
  };
  let musicalKey: MusicalKeyId = explicitKey || defaultKeyByStyle[style];
  if (!explicitKey && lower) {
    if (/sad|minor|កម្សត់|ទុក្ខ|dark|opera/.test(lower)) musicalKey = "A_minor";
    else if (/pentatonic|khmer|ខ្មែរ|romvong|រាំវង់/.test(lower) && style === "khmer_romvong") {
      musicalKey = "khmer_pentatonic";
    }
  }

  return { style, bpm, musicalKey };
}

function analyzePromptFlavor(
  prompt: string | undefined,
  style: MusicStyleId,
  rng: () => number
): PromptFlavor {
  const lower = (prompt || "").toLowerCase();

  let leadTimbre: LeadTimbre =
    style === "khmer_romvong" || style === "khmer_ballad"
      ? rng() > 0.45
        ? "tro"
        : "flute"
      : style === "modern_pop"
      ? "synth"
      : style === "acoustic_guitar"
      ? rng() > 0.5
        ? "guitar_lead"
        : "flute"
      : style === "lofi_chill"
      ? rng() > 0.5
        ? "flute"
        : "guitar_lead"
      : "tro";

  if (/saxophone|sax|brass|trumpet|trombone|horn|sralai|ត្រុំប៉ែត|សាក់សូហ្វូន|ស្រឡៃ/.test(lower)) {
    leadTimbre = "brass";
  } else if (/kong vong|gong|chimes|roneat|bell|arpeggio|គងវង់|រនាត|ឃ្មោះ/.test(lower)) {
    leadTimbre = "bell_gong";
  } else if (/flute|khloy|ខ្លុយ|bamboo|wind/.test(lower)) {
    leadTimbre = "flute";
  } else if (/guitar|ហ្គីតា|ukulele|rock|country|blues/.test(lower)) {
    leadTimbre = "guitar_lead";
  } else if (/synth|edm|trap|club|synthwave|electronic|pop/.test(lower)) {
    leadTimbre = "synth";
  } else if (/tro|ទ្រ|violin|strings|cello|orchestral|opera|khmer/.test(lower)) {
    leadTimbre = "tro";
  }

  let keyTimbre: KeyTimbre = "piano";
  if (/organ|hammond|b3|អ័រហ្គែន/.test(lower)) {
    keyTimbre = "organ";
  } else if (style === "lofi_chill" || /rhodes|electric piano|jazz|soul|r&b|rnb|neo-soul/.test(lower)) {
    keyTimbre = "rhodes";
  }

  const useSwing =
    style === "lofi_chill" || /swing|jazz|bossa|chill|shuffle|romvong/.test(lower);
  const useShaker =
    /conga|bongo|shaker|tambourine|bossa|afrobeat|samphor|chhing|romvong|កុងហ្គា/.test(lower);
  const useGongAccent =
    /kong vong|gong|chimes|pinpeat|mahori|គងវង់|ឃ្មោះ|រនាត/.test(lower);
  const useFingerBass =
    /fingerstyle|electric bass|upright bass|jazz|acoustic|bossa|ballad/.test(lower);

  const pluckBrightness = /chapei|khim|takhe|ចាប៉ី|ឃឹម|តាខេ|harp|mandolin|banjo|ukulele/.test(lower)
    ? 0.78
    : style === "khmer_romvong"
    ? 0.74
    : style === "acoustic_guitar"
    ? 0.52
    : 0.46;

  return {
    leadTimbre,
    keyTimbre,
    grooveVariant: Math.floor(rng() * 3),
    useSwing,
    useShaker,
    useGongAccent,
    useFingerBass,
    pluckBrightness,
  };
}

function encodeStereoWav(left: Float32Array, right: Float32Array): Buffer {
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

  // Soft-knee limiter preserving real dynamic contrast when layers are muted
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.tanh(left[i] * 0.92);
    const r = Math.tanh(right[i] * 0.92);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(l * 32767))), offset);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(r * 32767))), offset + 2);
    offset += 4;
  }

  return buf;
}

async function masterMusicWithFfmpeg(
  rawWav: Buffer,
  style: MusicStyleId,
  durationSec: number
): Promise<Buffer> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaravox-music-"));
  const inPath = path.join(tmpDir, "raw.wav");
  const outPath = path.join(tmpDir, "mastered.wav");

  try {
    fs.writeFileSync(inPath, rawWav);
    const fadeOutStart = Math.max(0.5, durationSec - Math.min(2.0, durationSec * 0.14));

    const styleFilters: string[] = ["highpass=f=26"];
    if (style === "lofi_chill") {
      styleFilters.push("lowpass=f=8800", "equalizer=f=180:t=q:w=1.1:g=1.8");
    } else if (style === "khmer_romvong") {
      styleFilters.push("equalizer=f=2400:t=q:w=1.2:g=1.6", "equalizer=f=120:t=q:w=1.1:g=1.6");
    } else if (style === "modern_pop") {
      styleFilters.push("equalizer=f=85:t=q:w=1.1:g=2.0", "equalizer=f=6000:t=q:w=1.2:g=1.4");
    } else if (style === "cinematic") {
      styleFilters.push("equalizer=f=210:t=q:w=1.2:g=1.6");
    } else {
      styleFilters.push("equalizer=f=240:t=q:w=1.2:g=1.2");
    }

    styleFilters.push(
      "afade=t=in:st=0:d=0.06",
      `afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${Math.min(2.0, durationSec * 0.14).toFixed(2)}`,
      "alimiter=limit=0.95"
    );

    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        inPath,
        "-af",
        styleFilters.join(","),
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "pcm_s16le",
        outPath,
      ],
      { timeout: 45000 }
    );

    return fs.readFileSync(outPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Rhythmic 16-step melody patterns (values = beat offsets within a 4-beat bar, plus duration factor)
 */
const MELODY_RHYTHM_LIBRARY: Array<Array<{ beat: number; dur: number; accent: number }>> = [
  // Syncopated ballad phrasing
  [
    { beat: 0, dur: 0.9, accent: 1.0 },
    { beat: 1, dur: 0.45, accent: 0.88 },
    { beat: 1.5, dur: 1.1, accent: 0.96 },
    { beat: 2.75, dur: 0.55, accent: 0.9 },
    { beat: 3.5, dur: 0.5, accent: 0.85 },
  ],
  // Lyrical dotted motif
  [
    { beat: 0, dur: 1.35, accent: 1.0 },
    { beat: 1.5, dur: 0.45, accent: 0.9 },
    { beat: 2, dur: 0.9, accent: 0.95 },
    { beat: 3, dur: 0.9, accent: 0.88 },
  ],
  // Upbeat syncopated hook
  [
    { beat: 0, dur: 0.65, accent: 1.0 },
    { beat: 0.75, dur: 0.65, accent: 0.92 },
    { beat: 1.5, dur: 0.85, accent: 0.98 },
    { beat: 2.5, dur: 0.45, accent: 0.86 },
    { beat: 3, dur: 0.85, accent: 0.95 },
  ],
  // Call-and-response long phrase
  [
    { beat: 0.5, dur: 0.45, accent: 0.88 },
    { beat: 1, dur: 0.9, accent: 0.96 },
    { beat: 2, dur: 0.45, accent: 0.9 },
    { beat: 2.5, dur: 1.35, accent: 1.0 },
  ],
];

export async function generateMusicTrackWav(
  options: GenerateMusicOptions
): Promise<GeneratedMusicResult> {
  const maxMode = Boolean(options.maxMode);
  const maxDurLimit = maxMode ? 90 : 60;
  const requestedDur = options.durationSec || (maxMode ? 60 : 24);
  const durationSec = Math.min(maxDurLimit, Math.max(6, Math.round(requestedDur)));
  const weirdness = Math.min(
    100,
    Math.max(0, typeof options.weirdness === "number" ? options.weirdness : 20)
  );
  const styleInfluence = Math.min(
    100,
    Math.max(0, typeof options.styleInfluence === "number" ? options.styleInfluence : 55)
  );
  const variety: SunoVarietyMode =
    options.variety === "focused" || options.variety === "high"
      ? options.variety
      : "balanced";

  const combinedPrompt = [options.prompt, options.personalize]
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    .join(", ");

  const seed =
    typeof options.seed === "number" && Number.isFinite(options.seed)
      ? Math.floor(options.seed)
      : Math.floor(Math.random() * 900000) + 100000;

  // Higher Style Influence reinforces explicit prompt genre matching
  const effectivePrompt = styleInfluence >= 30 ? combinedPrompt : options.style;
  const { style, bpm, musicalKey } = inferMusicConfigFromPrompt(
    effectivePrompt,
    options.style,
    options.bpm,
    options.musicalKey
  );

  const layers: MusicInstrumentLayers = {
    drums: options.instruments?.drums ?? style !== "acoustic_guitar",
    bass: options.instruments?.bass ?? true,
    chords: options.instruments?.chords ?? true,
    pluck:
      options.instruments?.pluck ??
      (style === "khmer_ballad" || style === "khmer_romvong" || style === "acoustic_guitar"),
    melody: options.instruments?.melody ?? true,
    pad:
      options.instruments?.pad ??
      (style === "khmer_ballad" || style === "cinematic" || style === "lofi_chill"),
  };

  const rng = createRng(seed);
  const flavor = analyzePromptFlavor(combinedPrompt, style, rng);
  if (styleInfluence < 30) {
    flavor.useSwing = rng() > 0.5;
  }
  const totalSamples = durationSec * SAMPLE_RATE;

  // Separate wet melodic/harmonic bus vs tight dry rhythm/bass bus
  const wetLeft = new Float32Array(totalSamples);
  const wetRight = new Float32Array(totalSamples);
  const dryLeft = new Float32Array(totalSamples);
  const dryRight = new Float32Array(totalSamples);

  const keyDef = KEY_DEFS[musicalKey];
  const progIdx =
    weirdness > 65
      ? (seed + 2) % keyDef.progressions.length
      : seed % keyDef.progressions.length;
  const progression = keyDef.progressions[progIdx];

  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const sixteenthSec = beatSec / 4;
  const totalBars = Math.ceil(durationSec / barSec);

  const isPunchyBass = style === "modern_pop" || style === "khmer_romvong";
  const isDeep808 =
    style === "modern_pop" && /trap|808|hip.?hop|club|bass/.test(combinedPrompt.toLowerCase());

  // Build two contrasting 8-note melodic motifs (Question A + Answer B)
  const scaleLen = keyDef.scaleIntervals.length;
  const buildMotif = (endDegree: number) =>
    Array.from({ length: 8 }, (_, idx) => {
      if (idx === 0 && weirdness < 55) return rng() > 0.4 ? 0 : Math.min(2, scaleLen - 1);
      if (idx === 7 && weirdness < 60) return endDegree % scaleLen;
      return Math.floor(rng() * scaleLen);
    });

  const motifA = buildMotif(2);
  const motifB = buildMotif(0);

  const rhythmA = MELODY_RHYTHM_LIBRARY[seed % MELODY_RHYTHM_LIBRARY.length];
  const rhythmB =
    variety === "focused"
      ? rhythmA
      : MELODY_RHYTHM_LIBRARY[(seed + 1 + flavor.grooveVariant) % MELODY_RHYTHM_LIBRARY.length];

  let prevLeadFreq = midiToFreq(keyDef.rootMidi + 12);
  const isShortSoloPreview = durationSec <= 10;

  for (let bar = 0; bar < totalBars; bar++) {
    // High variety or weirdness can trigger subtle progression turnarounds
    const chordIdx =
      variety === "high" && bar >= 8 && bar % 4 === 2
        ? (bar + 1) % progression.chords.length
        : bar % progression.chords.length;
    const nextChordIdx = (bar + 1) % progression.chords.length;
    const baseChord = progression.chords[chordIdx];
    // Weirdness > 40 adds colorful 9th/sus extensions or experimental voicings
    const chord =
      weirdness >= 65 && bar % 2 === 1
        ? [...baseChord.slice(0, 3), baseChord[2] + 7]
        : weirdness >= 35 && bar % 4 === 3
        ? [...baseChord, baseChord[0] + 14]
        : baseChord;

    const bassMidi = keyDef.rootMidi + progression.bassOffsets[chordIdx];
    const nextBassMidi = keyDef.rootMidi + progression.bassOffsets[nextChordIdx];
    const barStartSec = bar * barSec;
    const barStartSample = Math.round(barStartSec * SAMPLE_RATE);

    if (barStartSample >= totalSamples) break;

    // Song structure sections: Intro -> Verse -> Chorus -> (Max Mode Bridge at bars 12-13) -> Climax Chorus
    const isIntroBar = !isShortSoloPreview && totalBars >= 6 && bar === 0;
    const isBridgeBar = maxMode && totalBars >= 14 && bar >= 12 && bar <= 13;
    const isChorus =
      !isIntroBar &&
      !isBridgeBar &&
      (variety === "focused" ? bar >= 4 : Math.floor(bar / 4) % 2 === 1 || (maxMode && bar >= 14));
    const isTransitionFill = bar > 0 && bar % 4 === 3;

    // 1. Wide Lush Strings / Pad
    if (layers.pad) {
      const padDur = Math.round(barSec * 1.06 * SAMPLE_RATE);
      const padGain = isChorus ? 0.14 : 0.11;
      const padNotes = isChorus ? chord : chord.slice(0, 3);
      padNotes.forEach((interval, idx) => {
        const pan = idx === 0 ? -0.68 : idx === 1 ? 0.68 : idx === 2 ? -0.22 : 0.25;
        const octaveLift = isChorus && idx === padNotes.length - 1 ? 12 : 0;
        renderWarmPad(
          wetLeft,
          wetRight,
          barStartSample,
          padDur,
          midiToFreq(keyDef.rootMidi + interval + octaveLift),
          padGain,
          pan
        );
      });
    }

    // 2. Piano / Rhodes Chords (distinct harmonic comping patterns)
    if (layers.chords) {
      const hitPatterns: Record<MusicStyleId, number[]> = {
        khmer_ballad: isChorus ? [0, 1.5, 2, 3] : [0, 2, 3.5],
        khmer_romvong: [0.5, 1.5, 2.5, 3.5],
        lofi_chill: flavor.grooveVariant === 0 ? [0, 1.75, 3] : [0, 1.5, 2.75],
        modern_pop: isChorus ? [0, 0.75, 1.5, 2, 2.75, 3.5] : [0, 1, 2, 3],
        acoustic_guitar: [0, 1.5, 2, 3.5],
        cinematic: isChorus ? [0, 1, 2, 3] : [0, 2],
      };
      const hits = hitPatterns[style];
      for (let h = 0; h < hits.length; h++) {
        const b = hits[h];
        const hitSample = Math.round((barStartSec + b * beatSec) * SAMPLE_RATE);
        const dur = Math.round(
          beatSec * (style === "khmer_romvong" ? 0.45 : style === "modern_pop" ? 0.72 : 1.7) * SAMPLE_RATE
        );
        const chordVel = h === 0 ? 1.0 : 0.78;
        chord.forEach((interval, nIdx) => {
          const strumOffset = nIdx * Math.round(SAMPLE_RATE * (style === "khmer_romvong" ? 0.004 : 0.014));
          const lift = isChorus && nIdx === chord.length - 1 ? 12 : 0;
          renderPianoNote(
            wetLeft,
            wetRight,
            hitSample + strumOffset,
            dur,
            midiToFreq(keyDef.rootMidi + interval + lift),
            (style === "modern_pop" ? 0.14 : 0.16) * chordVel,
            (nIdx - 1.5) * 0.3,
            flavor.keyTimbre
          );
        });
      }
    }

    if (flavor.useGongAccent && (layers.pluck || layers.melody || layers.pad)) {
      [0, 2].forEach((beatPos, idx) => {
        const gSample = Math.round((barStartSec + beatPos * beatSec) * SAMPLE_RATE);
        const gongInterval = chord[idx % chord.length];
        renderGongNote(
          wetLeft,
          wetRight,
          gSample,
          midiToFreq(keyDef.rootMidi + gongInterval + 12),
          0.16,
          idx === 0 ? -0.35 : 0.35
        );
      });
    }

    // 3. Karplus-Strong Plucked Acoustic Guitar / Khmer Chapei & Khim Arpeggio
    if (layers.pluck) {
      const arpPatterns: Record<MusicStyleId, Array<{ beat: number; idx: number; oct: number }>> = {
        khmer_ballad: [
          { beat: 0, idx: 0, oct: 0 },
          { beat: 0.5, idx: 1, oct: 0 },
          { beat: 1, idx: 2, oct: 0 },
          { beat: 1.5, idx: 3, oct: 12 },
          { beat: 2, idx: 2, oct: 0 },
          { beat: 2.5, idx: 1, oct: 0 },
          { beat: 3, idx: 3, oct: 12 },
          { beat: 3.5, idx: 2, oct: 12 },
        ],
        khmer_romvong: [
          { beat: 0, idx: 0, oct: 12 },
          { beat: 0.5, idx: 2, oct: 12 },
          { beat: 1, idx: 3, oct: 12 },
          { beat: 1.75, idx: 1, oct: 12 },
          { beat: 2, idx: 0, oct: 12 },
          { beat: 2.5, idx: 2, oct: 12 },
          { beat: 3, idx: 3, oct: 12 },
          { beat: 3.5, idx: 1, oct: 12 },
        ],
        acoustic_guitar: [
          { beat: 0, idx: 0, oct: 0 },
          { beat: 0.5, idx: 1, oct: 0 },
          { beat: 1, idx: 2, oct: 0 },
          { beat: 1.5, idx: 3, oct: 0 },
          { beat: 2, idx: 1, oct: 0 },
          { beat: 2.5, idx: 2, oct: 0 },
          { beat: 3, idx: 3, oct: 12 },
          { beat: 3.5, idx: 2, oct: 0 },
        ],
        lofi_chill: [
          { beat: 0, idx: 0, oct: 0 },
          { beat: 0.75, idx: 2, oct: 0 },
          { beat: 1.75, idx: 3, oct: 12 },
          { beat: 2.5, idx: 1, oct: 0 },
          { beat: 3.25, idx: 2, oct: 12 },
        ],
        modern_pop: [
          { beat: 0, idx: 0, oct: 12 },
          { beat: 0.75, idx: 2, oct: 12 },
          { beat: 1.5, idx: 3, oct: 12 },
          { beat: 2.25, idx: 1, oct: 12 },
          { beat: 3, idx: 2, oct: 12 },
          { beat: 3.5, idx: 3, oct: 12 },
        ],
        cinematic: [
          { beat: 0, idx: 0, oct: 0 },
          { beat: 0.5, idx: 1, oct: 0 },
          { beat: 1, idx: 2, oct: 0 },
          { beat: 1.5, idx: 3, oct: 12 },
          { beat: 2, idx: 1, oct: 12 },
          { beat: 2.5, idx: 2, oct: 12 },
          { beat: 3, idx: 3, oct: 12 },
          { beat: 3.5, idx: 0, oct: 24 },
        ],
      };

      const steps = arpPatterns[style];
      for (let s = 0; s < steps.length; s++) {
        const st = steps[s];
        const noteInterval = chord[st.idx % chord.length];
        const hitSample = Math.round((barStartSec + st.beat * beatSec) * SAMPLE_RATE);
        const dur = Math.round(beatSec * 1.65 * SAMPLE_RATE);
        const pluckGain = style === "acoustic_guitar" ? 0.34 : 0.28;
        renderPluckedString(
          wetLeft,
          wetRight,
          hitSample,
          dur,
          midiToFreq(keyDef.rootMidi + noteInterval + st.oct),
          pluckGain,
          s % 2 === 0 ? -0.36 : 0.36,
          flavor.pluckBrightness,
          rng
        );
      }
    }

    // 4. Punchy Bassline (with octave jumps & passing approach notes!)
    if (layers.bass && !isIntroBar) {
      const bassSteps: Array<{ beat: number; interval: number; durBeat: number }> =
        style === "modern_pop"
          ? [
              { beat: 0, interval: 0, durBeat: 0.45 },
              { beat: 0.5, interval: 0, durBeat: 0.4 },
              { beat: 1, interval: 12, durBeat: 0.4 },
              { beat: 1.5, interval: 0, durBeat: 0.45 },
              { beat: 2, interval: 0, durBeat: 0.45 },
              { beat: 2.5, interval: 7, durBeat: 0.4 },
              { beat: 3, interval: 0, durBeat: 0.45 },
              { beat: 3.5, interval: 12, durBeat: 0.4 },
            ]
          : style === "khmer_romvong"
          ? [
              { beat: 0, interval: 0, durBeat: 1.2 },
              { beat: 1.5, interval: 7, durBeat: 0.45 },
              { beat: 2, interval: 0, durBeat: 1.1 },
              { beat: 3.5, interval: nextBassMidi > bassMidi ? -2 : 2, durBeat: 0.45 },
            ]
          : style === "lofi_chill"
          ? [
              { beat: 0, interval: 0, durBeat: 1.6 },
              { beat: 1.75, interval: 7, durBeat: 0.9 },
              { beat: 3, interval: 0, durBeat: 0.7 },
              { beat: 3.5, interval: nextBassMidi - bassMidi > 0 ? 2 : -1, durBeat: 0.45 },
            ]
          : [
              { beat: 0, interval: 0, durBeat: 1.7 },
              { beat: 2, interval: 7, durBeat: 1.2 },
              { beat: 3.5, interval: 0, durBeat: 0.45 },
            ];

      for (const b of bassSteps) {
        const hitSample = Math.round((barStartSec + b.beat * beatSec) * SAMPLE_RATE);
        const dur = Math.round(beatSec * b.durBeat * SAMPLE_RATE);
        renderBassNote(
          dryLeft,
          dryRight,
          hitSample,
          dur,
          midiToFreq(bassMidi + b.interval),
          0.34,
          isPunchyBass || flavor.useFingerBass
        );
      }
    }

    // 5. Expressive Lead Melody (Syncopated Call-and-Response + Chorus Octave Lift + Weirdness/Variety)
    if (layers.melody && !isIntroBar) {
      const isBBar = variety === "focused" ? false : bar % 2 === 1;
      const motif = isBBar ? motifB : motifA;
      const rhythm = isBBar ? rhythmB : rhythmA;

      for (let m = 0; m < rhythm.length; m++) {
        const slot = rhythm[m];
        if (isTransitionFill && m === rhythm.length - 1 && rng() < 0.55) continue;

        const motifStep = variety === "high" ? bar * 5 + m : bar * 3 + m;
        const motifIdx = motifStep % motif.length;
        const deg = (motif[motifIdx] + (isChorus && m === 1 ? 1 : 0)) % scaleLen;
        const weirdChromatic =
          weirdness >= 70 && m === 2 && rng() > 0.45 ? 1 : 0;
        const interval = keyDef.scaleIntervals[deg] + weirdChromatic;
        const octaveShift = isChorus || (weirdness >= 60 && m === 0 && rng() > 0.5) ? 24 : 12;
        const leadMidi = keyDef.rootMidi + octaveShift + interval;
        const leadFreq = midiToFreq(leadMidi);

        const swingJitter = flavor.useSwing && slot.beat % 1 !== 0 ? 0.06 : 0;
        const hitSample = Math.round((barStartSec + (slot.beat + swingJitter) * beatSec) * SAMPLE_RATE);
        const noteDur = Math.round(beatSec * slot.dur * SAMPLE_RATE);

        renderLeadNote(
          wetLeft,
          wetRight,
          hitSample,
          noteDur,
          leadFreq,
          prevLeadFreq,
          (style === "cinematic" ? 0.22 : 0.2) * slot.accent,
          0.08,
          flavor.leadTimbre,
          rng
        );
        prevLeadFreq = leadFreq;
      }
    }

    // 6. Punchy Drums & Percussion (Dry Bus + Bar-4 Fills & Crash)
    if (layers.drums) {
      if (bar > 0 && bar % 4 === 0) {
        renderChhingOrCrash(dryLeft, dryRight, barStartSample, 0.22, -0.35, false, rng);
      }

      for (let step = 0; step < 16; step++) {
        const swingOffset = flavor.useSwing && step % 2 === 1 ? sixteenthSec * 0.2 : 0;
        const stepSample = Math.round(
          (barStartSec + step * sixteenthSec + swingOffset) * SAMPLE_RATE
        );

        // Intro bar uses light hi-hat/rim pulse only
        if (isIntroBar) {
          if (step % 4 === 0) renderHiHat(dryLeft, dryRight, stepSample, 0.11, 0.2, rng, false);
          if (step === 12) renderSnare(dryLeft, dryRight, stepSample, 0.18, 0.05, rng, true);
          continue;
        }

        // Drum fill on last 4 steps of every 4th bar
        if (isTransitionFill && step >= 12) {
          if (step === 12) renderTomOrSkor(dryLeft, dryRight, stepSample, 0.34, -0.25, 165);
          if (step === 13) renderTomOrSkor(dryLeft, dryRight, stepSample, 0.34, 0, 140);
          if (step === 14) renderSnare(dryLeft, dryRight, stepSample, 0.34, 0.08, rng, false);
          if (step === 15) renderTomOrSkor(dryLeft, dryRight, stepSample, 0.38, 0.28, 108);
          continue;
        }

        if (style === "modern_pop") {
          if (step % 4 === 0 || (isChorus && step === 14)) {
            renderKick(dryLeft, dryRight, stepSample, 0.5, isDeep808);
          }
          if (step === 4 || step === 12) {
            renderSnare(dryLeft, dryRight, stepSample, 0.36, 0.05, rng, false);
          }
          if (step % 2 === 0 || (isChorus && step % 2 === 1 && rng() > 0.45)) {
            renderHiHat(dryLeft, dryRight, stepSample, step % 4 === 2 ? 0.16 : 0.1, 0.28, rng, step === 14);
          }
        } else if (style === "khmer_romvong") {
          // Authentic Romvong Skor & Chhing syncopation
          if (step === 0 || step === 6 || step === 8 || step === 14) {
            renderKick(dryLeft, dryRight, stepSample, 0.44, false);
          }
          if (step === 4 || step === 10 || step === 12) {
            renderTomOrSkor(dryLeft, dryRight, stepSample, 0.32, -0.18, step === 10 ? 185 : 145);
          }
          if (step === 0 || step === 4 || step === 8 || step === 12) {
            renderChhingOrCrash(dryLeft, dryRight, stepSample, step % 8 === 4 ? 0.14 : 0.09, 0.32, true, rng);
          }
        } else if (style === "lofi_chill") {
          if (step === 0 || step === 7 || step === 10) {
            renderKick(dryLeft, dryRight, stepSample, 0.42, true);
          }
          if (step === 4 || step === 12) {
            renderSnare(dryLeft, dryRight, stepSample, 0.28, -0.05, rng, true);
          }
          if (step % 2 === 0) {
            renderHiHat(dryLeft, dryRight, stepSample, step % 4 === 2 ? 0.12 : 0.08, 0.24, rng, false);
          }
        } else if (style === "cinematic") {
          if (step === 0 || step === 8 || (isChorus && step === 14)) {
            renderKick(dryLeft, dryRight, stepSample, 0.46, true);
          }
          if ((step === 4 || step === 12) && (isChorus || bar % 2 === 1)) {
            renderTomOrSkor(dryLeft, dryRight, stepSample, 0.36, -0.15, 110);
          }
          if (isChorus && step % 4 === 2) {
            renderHiHat(dryLeft, dryRight, stepSample, 0.1, 0.25, rng, true);
          }
        } else {
          // Ballad / Acoustic pop groove
          if (step === 0 || step === 10 || (isChorus && step === 6)) {
            renderKick(dryLeft, dryRight, stepSample, 0.42, false);
          }
          if (step === 4 || step === 12) {
            renderSnare(dryLeft, dryRight, stepSample, 0.28, 0.06, rng, !isChorus);
          }
          if (step % 2 === 0) {
            renderHiHat(dryLeft, dryRight, stepSample, step % 4 === 2 ? 0.11 : 0.075, 0.22, rng, isChorus && step === 14);
          }
        }
        if (flavor.useShaker && step % 2 === 1) {
          renderShaker(dryLeft, dryRight, stepSample, step % 4 === 3 ? 0.14 : 0.08, -0.32, rng);
        }
      }
    }
  }

  // Apply stereo room reverb ONLY to melodic/harmonic stems (keeps drums & bass crisp!)
  const reverbWet = style === "cinematic" ? 0.34 : style === "khmer_ballad" ? 0.26 : 0.2;
  applyStereoRoomReverb(wetLeft, wetRight, reverbWet);

  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    left[i] = wetLeft[i] + dryLeft[i];
    right[i] = wetRight[i] + dryRight[i];
  }

  // Subtle vinyl warmth for lofi_chill
  if (style === "lofi_chill") {
    for (let i = 0; i < totalSamples; i++) {
      if (rng() < 0.0007) {
        const pop = (rng() * 2 - 1) * 0.035;
        left[i] += pop;
        right[i] += pop * 0.8;
      }
    }
  }

  const rawWav = encodeStereoWav(left, right);
  const masteredWav = await masterMusicWithFfmpeg(rawWav, style, durationSec);

  return {
    wavBuffer: masteredWav,
    durationSec,
    style,
    musicalKey,
    bpm,
    seed,
  };
}
