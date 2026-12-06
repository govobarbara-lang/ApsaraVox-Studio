import {
  VOICE_PRESETS,
  type ApsaraVoice,
  type BreathLevel,
  type EmotionKey,
  type PresetKey,
} from "../data/unifiedCatalog";
import type {
  InstrumentMixProfile,
  SunoLiveTrack,
  SunoStudioTrack,
} from "../data/sunoStyles";

export interface DialogueTurn {
  id: string;
  speakerKey: "A" | "B";
  emotion?: EmotionKey;
  text: string;
}

export function formatTtsErrorMessage(
  err: unknown,
  contextLabel?: string
): string {
  const raw =
    err instanceof Error
      ? err.message
      : "Failed to synthesize Khmer audio via VoxCPM2.";
  if (/timeout|aborted|502|fetch failed|econnrefused/i.test(raw)) {
    return `${contextLabel ? `${contextLabel}: ` : ""}ការតភ្ជាប់ទៅ VoxCPM2 Engine កំពុងមមាញឹក ឬយឺតបន្តិច — សូមសាកល្បងចុចម្តងទៀត ឬប្រើកញ្ចប់ Export ZIP ដើម្បីរត់ VoxCPM2 លើម៉ាស៊ីនផ្ទាល់ខ្លួន។`;
  }
  return contextLabel ? `${contextLabel}: ${raw}` : raw;
}

export type VocalPolishMode = "suno" | "khmer_classic" | "natural";

export async function synthesizeKhmerPreview(params: {
  text: string;
  voice?: ApsaraVoice;
  preset?: PresetKey;
  emotion?: EmotionKey;
  breathLevel?: BreathLevel;
  styleOverride?: string;
  sunoStyle?: string;
  conversationalMode?: boolean;
  vocalPolishMode?: VocalPolishMode;
  styleInfluence?: number;
  weirdness?: number;
  personalize?: string;
}): Promise<{ url: string; blob: Blob }> {
  const effectivePreset =
    params.preset ?? params.voice?.recommendedPreset ?? "storyteller";
  const presetObj = VOICE_PRESETS[effectivePreset];

  const res = await fetch("/api/tts/listen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: params.text,
      voiceName: params.voice?.name,
      filePath: params.voice?.filePath,
      refText: params.voice?.refText,
      gender: params.voice?.gender ?? "female",
      preset: effectivePreset,
      emotion: params.emotion ?? "natural",
      breathLevel: params.breathLevel ?? "natural",
      style: params.styleOverride ?? presetObj?.style,
      sunoStyle: params.sunoStyle,
      persona: params.voice?.conversationalPersona,
      ageGroup: params.voice?.ageGroup,
      ageYears: params.voice?.ageYears,
      referenceVoiceName: params.voice?.referenceVoiceName,
      referenceFilePath: params.voice?.referenceFilePath,
      referenceRefText: params.voice?.referenceRefText,
      conversationalMode: params.conversationalMode ?? true,
      vocalPolishMode: params.vocalPolishMode,
      styleInfluence: params.styleInfluence,
      weirdness: params.weirdness,
      personalize: params.personalize,
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      errBody.error || `VoxCPM2 speech preview failed (HTTP ${res.status})`
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.startsWith("audio/")) {
    throw new Error("Unexpected response format from VoxCPM2 speech endpoint.");
  }

  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error("Received empty audio buffer from VoxCPM2.");
  }

  return {
    url: URL.createObjectURL(blob),
    blob,
  };
}

export async function synthesizeKhmerDialogue(params: {
  speakerA: ApsaraVoice;
  speakerB: ApsaraVoice;
  presetA?: PresetKey;
  presetB?: PresetKey;
  breathLevel?: BreathLevel;
  turns: DialogueTurn[];
  mood?: string;
}): Promise<{ url: string; blob: Blob }> {
  const pA = VOICE_PRESETS[params.presetA ?? params.speakerA.recommendedPreset];
  const pB = VOICE_PRESETS[params.presetB ?? params.speakerB.recommendedPreset];

  const res = await fetch("/api/tts/dialogue", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      speakerA: {
        name: params.speakerA.name,
        filePath: params.speakerA.filePath,
        refText: params.speakerA.refText,
        gender: params.speakerA.gender,
        preset: pA.key,
        style: pA.style,
        persona: params.speakerA.conversationalPersona,
        ageGroup: params.speakerA.ageGroup,
        ageYears: params.speakerA.ageYears,
        referenceVoiceName: params.speakerA.referenceVoiceName,
        referenceFilePath: params.speakerA.referenceFilePath,
        referenceRefText: params.speakerA.referenceRefText,
      },
      speakerB: {
        name: params.speakerB.name,
        filePath: params.speakerB.filePath,
        refText: params.speakerB.refText,
        gender: params.speakerB.gender,
        preset: pB.key,
        style: pB.style,
        persona: params.speakerB.conversationalPersona,
        ageGroup: params.speakerB.ageGroup,
        ageYears: params.speakerB.ageYears,
        referenceVoiceName: params.speakerB.referenceVoiceName,
        referenceFilePath: params.speakerB.referenceFilePath,
        referenceRefText: params.speakerB.referenceRefText,
      },
      breathLevel: params.breathLevel ?? "natural",
      turns: params.turns.map((t) => ({
        speakerKey: t.speakerKey,
        emotion: t.emotion ?? "natural",
        text: t.text,
      })),
      mood: params.mood,
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      errBody.error || `VoxCPM2 dialogue synthesis failed (HTTP ${res.status})`
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.startsWith("audio/")) {
    throw new Error("Unexpected response format from VoxCPM2 dialogue endpoint.");
  }

  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error("Received empty dialogue audio buffer from VoxCPM2.");
  }

  return {
    url: URL.createObjectURL(blob),
    blob,
  };
}

export async function conversationalizeKhmerText(params: {
  text: string;
  mode: "single" | "dialogue";
  speakerAName?: string;
  speakerBName?: string;
  emotion?: EmotionKey;
}): Promise<{
  text?: string;
  turns?: Array<{ speakerKey: "A" | "B"; emotion?: EmotionKey; text: string }>;
}> {
  const res = await fetch("/api/khmer/conversationalize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      errBody.error || `Failed to conversationalize Khmer text (HTTP ${res.status})`
    );
  }

  return res.json();
}

export async function generateVoiceSampleWav(
  voice: ApsaraVoice,
  force = false
): Promise<{ sampleUrl: string; cached: boolean; sizeBytes?: number }> {
  const res = await fetch("/api/tts/sample", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: voice.id,
      name: voice.name,
      filePath: voice.filePath,
      text: voice.conversationalSample || voice.refText,
      gender: voice.gender,
      preset: voice.recommendedPreset,
      persona: voice.conversationalPersona,
      ageGroup: voice.ageGroup,
      ageYears: voice.ageYears,
      referenceVoiceName: voice.referenceVoiceName,
      referenceFilePath: voice.referenceFilePath,
      referenceRefText: voice.referenceRefText,
      force,
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      errBody.error || `Failed to generate VoxCPM2 sample audio (HTTP ${res.status})`
    );
  }

  return res.json();
}

export async function cloneApsaraVoice(params: {
  voice: ApsaraVoice;
  text: string;
  preset?: PresetKey;
  emotion?: EmotionKey;
  breathLevel?: BreathLevel;
  conversationalMode?: boolean;
}): Promise<{
  clonedUrl: string;
  clonedFileName: string;
  sizeBytes?: number;
  voiceName: string;
}> {
  const effectivePreset = params.preset ?? params.voice.recommendedPreset;
  const presetObj = VOICE_PRESETS[effectivePreset];
  const res = await fetch("/api/tts/clone", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: params.voice.id,
      voiceName: params.voice.name,
      filePath: params.voice.filePath,
      refText: params.voice.refText,
      text: params.text,
      gender: params.voice.gender,
      preset: effectivePreset,
      style: presetObj?.style,
      persona: params.voice.conversationalPersona,
      emotion: params.emotion ?? "natural",
      breathLevel: params.breathLevel ?? "natural",
      ageGroup: params.voice.ageGroup,
      ageYears: params.voice.ageYears,
      referenceVoiceName: params.voice.referenceVoiceName,
      referenceFilePath: params.voice.referenceFilePath,
      referenceRefText: params.voice.referenceRefText,
      conversationalMode: params.conversationalMode ?? true,
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      errBody.error || `Failed to clone voice via VoxCPM2 (HTTP ${res.status})`
    );
  }

  return res.json();
}

export interface SessionVocalClip {
  id: string;
  title: string;
  voiceName: string;
  text: string;
  url: string;
  blob?: Blob;
  filename: string;
  durationSec?: number;
  createdAt: string;
}

export interface MixSongParams {
  backingFile: File;
  vocalBlob?: Blob;
  vocalUrl?: string;
  vocalFilename?: string;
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
  instrumentProfile?: InstrumentMixProfile;
  backingPitchSemitones?: number;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to read audio file in browser."));
    reader.readAsDataURL(blob);
  });
}

export async function mixVocalWithBackingTrack(
  params: MixSongParams
): Promise<{ url: string; blob: Blob; durationSec?: number }> {
  const backingBase64 = await blobToBase64(params.backingFile);

  let vocalBase64: string | undefined;
  let vocalAssetUrl: string | undefined;

  if (params.vocalBlob) {
    vocalBase64 = await blobToBase64(params.vocalBlob);
  } else if (params.vocalUrl) {
    if (
      params.vocalUrl.startsWith("/assets/samples/") ||
      params.vocalUrl.startsWith("/assets/cloned/")
    ) {
      vocalAssetUrl = params.vocalUrl;
    } else {
      const resp = await fetch(params.vocalUrl);
      if (!resp.ok) {
        throw new Error("Could not load selected vocal audio clip.");
      }
      const fetchedBlob = await resp.blob();
      vocalBase64 = await blobToBase64(fetchedBlob);
    }
  }

  const res = await fetch("/api/audio/mix", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      backingBase64,
      backingFilename: params.backingFile.name,
      vocalBase64,
      vocalFilename: params.vocalFilename || "vocal.wav",
      vocalAssetUrl,
      vocalVolume: params.vocalVolume,
      musicVolume: params.musicVolume,
      vocalDelaySec: params.vocalDelaySec,
      outroSec: params.outroSec,
      fadeOutSec: params.fadeOutSec,
      durationMode: params.durationMode,
      loopMusic: params.loopMusic,
      autoDuck: params.autoDuck,
      reverb: params.reverb,
      vocalEqPresence: params.vocalEqPresence ?? true,
      instrumentProfile: params.instrumentProfile ?? "balanced",
      backingPitchSemitones: params.backingPitchSemitones ?? 0,
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      errBody.error || `Failed to mix vocal and backing track (HTTP ${res.status})`
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.startsWith("audio/")) {
    throw new Error("Unexpected response format from song mixer endpoint.");
  }

  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error("Received empty mixed song buffer.");
  }

  const durationHeader = res.headers.get("x-audio-duration-sec");
  const parsedDuration = durationHeader ? Number.parseFloat(durationHeader) : NaN;

  return {
    url: URL.createObjectURL(blob),
    blob,
    durationSec: Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : undefined,
  };
}

export interface SunoLiveStyleEntry {
  id: string;
  title: string;
  tags: string;
  displayTags?: string;
  section: string;
  audioUrl?: string;
  sourceUrl?: string;
}

export interface SunoLiveSyncResult {
  syncedAt: string;
  sourceUrl: string;
  createUrl: string;
  createUrlNote: string;
  liveTags: string[];
  liveStyles?: SunoLiveStyleEntry[];
  liveTracks?: SunoLiveTrack[];
  liveCategories?: string[];
  liveInstruments?: string[];
}

export async function fetchSunoLiveStyles(refresh = false): Promise<SunoLiveSyncResult> {
  const res = await fetch(`/api/suno/styles${refresh ? "?refresh=1" : ""}`);
  if (!res.ok) {
    throw new Error(`Failed to sync Suno styles (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchSunoLiveInstruments(refresh = false): Promise<{
  syncedAt: string;
  liveInstruments: string[];
}> {
  const res = await fetch(`/api/suno/instruments${refresh ? "?refresh=1" : ""}`);
  if (!res.ok) {
    throw new Error(`Failed to sync Suno instruments (HTTP ${res.status})`);
  }
  return res.json();
}

export async function importSunoSongByUrl(url: string): Promise<SunoLiveTrack> {
  const res = await fetch("/api/suno/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    track?: SunoLiveTrack;
    error?: string;
  };
  if (!res.ok || !body.track) {
    throw new Error(body.error || `Failed importing Suno song (HTTP ${res.status})`);
  }
  return body.track;
}

export interface SunoStudioSyncResult {
  syncedAt: string;
  sourceUrl: string;
  studioUrlNote: string;
  studioTracks: SunoStudioTrack[];
}

export async function fetchSunoStudio(refresh = false): Promise<SunoStudioSyncResult> {
  const res = await fetch(`/api/suno/studio${refresh ? "?refresh=1" : ""}`);
  if (!res.ok) {
    throw new Error(`Failed to sync Suno Studio (HTTP ${res.status})`);
  }
  return res.json();
}

export async function loadSunoStudioAudioAsFile(params: {
  trackId: string;
  title: string;
  audioUrl?: string;
  mode: "instrumental" | "full";
}): Promise<{ file: File; durationSec?: number }> {
  const res = await fetch("/api/suno/studio-audio", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      trackId: params.trackId,
      audioUrl: params.audioUrl,
      mode: params.mode,
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      errBody.error || `Failed loading Suno Studio audio (HTTP ${res.status})`
    );
  }

  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error("Received empty Suno Studio audio buffer.");
  }

  const safeTitle =
    params.title
      .replace(/[^a-zA-Z0-9\u1780-\u17FF_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "suno_studio_track";
  const suffix = params.mode === "instrumental" ? "studio_stem" : "studio_full";
  const file = new File([blob], `${safeTitle}_${suffix}.wav`, { type: "audio/wav" });

  const durationHeader = res.headers.get("x-audio-duration-sec");
  const parsedDuration = durationHeader ? Number.parseFloat(durationHeader) : NaN;

  return {
    file,
    durationSec:
      Number.isFinite(parsedDuration) && parsedDuration > 0
        ? parsedDuration
        : undefined,
  };
}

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

export interface GenerateMusicParams {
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
  variety?: "focused" | "balanced" | "high";
  personalize?: string;
}

export interface GeneratedMusicTrack {
  id: string;
  title: string;
  prompt: string;
  style: MusicStyleId;
  musicalKey: MusicalKeyId;
  bpm: number;
  seed: number;
  durationSec: number;
  instrumentsLabel?: string;
  url: string;
  file: File;
  downloadName: string;
  createdAt: string;
}

export async function generateMusicTrack(
  params: GenerateMusicParams,
  titleLabel?: string
): Promise<GeneratedMusicTrack> {
  const res = await fetch("/api/music/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      errBody.error || `Failed to generate music (HTTP ${res.status})`
    );
  }

  const blob = await res.blob();
  if (blob.size <= 44) {
    throw new Error("Received empty music buffer.");
  }

  const resolvedStyle =
    (res.headers.get("x-music-style") as MusicStyleId) ||
    params.style ||
    "khmer_ballad";
  const resolvedKey =
    (res.headers.get("x-music-key") as MusicalKeyId) ||
    params.musicalKey ||
    "C_major";
  const resolvedBpm = Number.parseInt(res.headers.get("x-music-bpm") || "", 10) || params.bpm || 82;
  const resolvedSeed = Number.parseInt(res.headers.get("x-music-seed") || "", 10) || params.seed || 1;
  const parsedDur = Number.parseFloat(res.headers.get("x-audio-duration-sec") || "");
  const durationSec =
    Number.isFinite(parsedDur) && parsedDur > 0
      ? parsedDur
      : params.durationSec || 24;

  const activeLayerNames: string[] = [];
  if (params.instruments?.chords) activeLayerNames.push("Chords");
  if (params.instruments?.pluck) activeLayerNames.push("Pluck");
  if (params.instruments?.melody) activeLayerNames.push("Lead");
  if (params.instruments?.bass) activeLayerNames.push("Bass");
  if (params.instruments?.drums) activeLayerNames.push("Drums");
  if (params.instruments?.pad) activeLayerNames.push("Pad");
  const instrumentsLabel = activeLayerNames.length > 0 ? activeLayerNames.join(" + ") : undefined;

  const safeSlug = `${resolvedStyle}_${resolvedBpm}bpm_${resolvedSeed}`;
  const downloadName = `apsaravox_${safeSlug}.wav`;
  const file = new File([blob], downloadName, { type: "audio/wav" });
  const url = URL.createObjectURL(blob);

  return {
    id: `music_${Date.now()}_${resolvedSeed}`,
    title: titleLabel || `${resolvedStyle.replace(/_/g, " ")} (${resolvedBpm} BPM)`,
    prompt: params.prompt || "",
    style: resolvedStyle,
    musicalKey: resolvedKey,
    bpm: resolvedBpm,
    seed: resolvedSeed,
    durationSec,
    instrumentsLabel,
    url,
    file,
    downloadName,
    createdAt: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  };
}

export interface DetectedAudioPhraseClient {
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  audioUrl?: string;
}

export interface AudioPhraseSplitResult {
  durationSec: number;
  silenceCount: number;
  phrases: DetectedAudioPhraseClient[];
}

export async function splitAudioIntoPhrases(params: {
  file: Blob;
  filename: string;
  noiseDb?: number;
  minSilenceSec?: number;
  minPhraseSec?: number;
  paddingSec?: number;
}): Promise<AudioPhraseSplitResult> {
  const audioBase64 = await blobToBase64(params.file);
  const res = await fetch("/api/audio/split-phrases", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audioBase64,
      filename: params.filename,
      noiseDb: params.noiseDb ?? -30,
      minSilenceSec: params.minSilenceSec ?? 0.35,
      minPhraseSec: params.minPhraseSec ?? 0.6,
      paddingSec: params.paddingSec ?? 0.08,
      includeClips: true,
    }),
  });

  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    durationSec?: number;
    silenceCount?: number;
    phrases?: Array<{
      index: number;
      startSec: number;
      endSec: number;
      durationSec: number;
      wavBase64?: string;
    }>;
  };

  if (!res.ok || !Array.isArray(body.phrases)) {
    throw new Error(
      body.error || `Failed splitting audio into phrases (HTTP ${res.status})`
    );
  }

  const phrases: DetectedAudioPhraseClient[] = body.phrases.map((p) => {
    let audioUrl: string | undefined;
    if (p.wavBase64) {
      const binary = atob(p.wavBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "audio/wav" });
      audioUrl = URL.createObjectURL(blob);
    }
    return {
      index: p.index,
      startSec: p.startSec,
      endSec: p.endSec,
      durationSec: p.durationSec,
      audioUrl,
    };
  });

  return {
    durationSec: body.durationSec ?? 0,
    silenceCount: body.silenceCount ?? 0,
    phrases,
  };
}



