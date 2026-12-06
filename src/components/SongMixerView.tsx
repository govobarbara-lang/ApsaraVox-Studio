import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Disc3,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  Film,
  Link2,
  Loader2,
  Mic2,
  Music,
  Play,
  RefreshCw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import {
  EMOTION_MODES,
  type ApsaraVoice,
  type BreathLevel,
  type EmotionKey,
} from "../data/unifiedCatalog";
import {
  analyzeLyricsForSunoArrangement,
  CURATED_SUNO_INSTRUMENTS,
  CURATED_SUNO_LYRICS,
  CURATED_SUNO_STYLES,
  DEFAULT_PERSONALIZE_SIGNATURE,
  deriveAutoConfigFromSunoTags,
  deriveInstrumentProfileFromNames,
  deriveSunoCreateParamsFromTags,
  detectInstrumentTokensFromTags,
  formatSunoCustomLyrics,
  injectInstrumentsIntoSunoLyrics,
  pickFiveInstrumentsForTheme,
  sunoLyricsToVoxCpmLyrics,
  syncInstrumentsIntoStyleTags,
  type InstrumentMixProfile,
  type SunoCreateParams,
  type SunoInstrumentItem,
  type SunoLiveTrack,
  type SunoLyricPreset,
  type SunoStudioTrack,
  type SunoStyleCategory,
  type SunoStyleItem,
} from "../data/sunoStyles";
import { normalizeKhmerText } from "../utils/khmerUtils";
import {
  fetchSunoLiveInstruments,
  fetchSunoLiveStyles,
  fetchSunoStudio,
  formatTtsErrorMessage,
  importSunoSongByUrl,
  loadSunoStudioAudioAsFile,
  mixVocalWithBackingTrack,
  synthesizeKhmerPreview,
  type GeneratedMusicTrack,
  type SessionVocalClip,
  type VocalPolishMode,
} from "../utils/ttsClient";
import { KhmerAudioPlayer } from "./KhmerAudioPlayer";
import { MusicGeneratorPanel } from "./MusicGeneratorPanel";

interface SongMixerViewProps {
  voices: ApsaraVoice[];
  sharedVocals: SessionVocalClip[];
  initialVocalId?: string | null;
  incomingLyrics?: {
    text: string;
    title?: string;
    version: number;
  } | null;
  onSaveVocalClip: (clip: SessionVocalClip) => void;
  onAddMixedSongToStoryboard?: (song: {
    title: string;
    lyrics: string;
    voiceName: string;
    audioUrl: string;
    durationSec?: number;
  }) => void;
}

interface MixedSongClip {
  id: string;
  title: string;
  backingName: string;
  vocalName: string;
  lyrics: string;
  url: string;
  downloadName: string;
  durationSec?: number;
  createdAt: string;
}

const SINGING_LYRIC_PRESETS: Array<{
  id: string;
  label: string;
  voiceName: string;
  emotion: EmotionKey;
  lyrics: string;
}> = [
  {
    id: "moonlight",
    label: "រាត្រីពន្លឺចន្ទ (មនោសញ្ចេតនា)",
    voiceName: "Bopha Chan (បុប្ផាចន្ទ)",
    emotion: "singing_sweet",
    lyrics:
      "រាត្រីនេះខ្យល់បក់ល្ហើយៗ... <breath> ក្រោមពន្លឺចន្ទថ្លាត្រចង់... <breath> បេះដូងច្រៀងបំពេរថ្លៃដោយក្តីស្រឡាញ់ដ៏ផ្អែមល្ហែម...",
  },
  {
    id: "duet_ballad",
    label: "ចំរៀងប្រុសស្រទន់ (Sovannarath)",
    voiceName: "Sovannarath (សុវណ្ណរ័ត្ន)",
    emotion: "singing_sweet",
    lyrics:
      "សំនៀងភ្លេងបន្លឺឡើងក្រោមតំណក់ភ្លៀង... <breath> ច្រៀងរំឭកអនុស្សាវរីយ៍គ្រាកន្លង... <breath> ទោះពេលវេលាផ្លាស់ប្តូរ ក៏បេះដូងនៅតែនឹកជានិច្ច...",
  },
  {
    id: "lullaby",
    label: "ច្រៀងបំពេរយប់ស្ងាត់",
    voiceName: "Malis Meas (ម្លិះមាស)",
    emotion: "singing_sweet",
    lyrics:
      "ឱរាត្រីស្ងាត់សែនត្រជាក់ចិត្ត... <breath> សំនៀងចម្រៀងទន់ភ្លន់ផ្អែមល្ហែម... <breath> ច្រៀងបំពេរកែវភ្នែកឱ្យគេងលក់ស្កប់ស្កល់ក្នុងសុបិនល្អ...",
  },
  {
    id: "folk",
    label: "មរតកវប្បធម៌ខ្មែរ",
    voiceName: "Ratanak (រតនៈ)",
    emotion: "singing_sweet",
    lyrics:
      "ភ្នំពេញរាត្រីពន្លឺភ្លើងពណ៌... <breath> តាមមាត់ទន្លេចតុមុខខ្យល់ត្រជាក់ល្ហើយ... <breath> សំឡេងចម្រៀងខ្មែរពីរោះរណ្តំដួងចិត្ត...",
  },
];

const INSTRUMENT_PROFILE_OPTIONS: Array<{
  value: InstrumentMixProfile;
  label: string;
}> = [
  { value: "balanced", label: "តុល្យភាពទូទៅ (Balanced Mix)" },
  { value: "khmer_strings", label: "ឧបករណ៍ខ្មែរ & ខ្សែ (Khmer Tro / Khim Clarity)" },
  { value: "acoustic_warm", label: "ហ្គីតា & អាគូស្ទិកកក់ក្តៅ (Acoustic Guitar Warmth)" },
  { value: "piano_ballad", label: "ព្យាណូ & Strings Ballad (Piano Ballad EQ)" },
  { value: "lofi_vinyl", label: "Lo-Fi & Rhodes Vinyl (Mellow Lo-Fi Roll-off)" },
  { value: "synth_punch", label: "Synth, 808 & Drums Punch (Pop / Electronic)" },
];

function formatClock(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "--:--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const SongMixerView: React.FC<SongMixerViewProps> = ({
  voices,
  sharedVocals,
  initialVocalId,
  incomingLyrics,
  onSaveVocalClip,
  onAddMixedSongToStoryboard,
}) => {
  // Step 1: Backing Track Upload State
  const [backingFile, setBackingFile] = useState<File | null>(null);
  const [backingUrl, setBackingUrl] = useState<string | null>(null);
  const [backingDuration, setBackingDuration] = useState<number>(0);
  const [backingPlaying, setBackingPlaying] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Step 2: Vocal Source State
  const [vocalSource, setVocalSource] = useState<"generate" | "library" | "upload">(
    initialVocalId ? "library" : "generate"
  );
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(
    () =>
      voices.find((v) => v.ageGroup === "singer")?.name ||
      voices[0]?.name ||
      "Sota"
  );
  const [selectedEmotion, setSelectedEmotion] = useState<EmotionKey>("singing_sweet");
  const [breathLevel, setBreathLevel] = useState<BreathLevel>("expressive");
  const [vocalPolishMode, setVocalPolishMode] = useState<VocalPolishMode>("suno");
  const [lyrics, setLyrics] = useState(SINGING_LYRIC_PRESETS[0].lyrics);
  const [generatingVocal, setGeneratingVocal] = useState(false);
  const [autoLyricSyncNote, setAutoLyricSyncNote] = useState<string | null>(null);

  // Selected vocal clip (from generate, session library, or uploaded vocal file)
  const [selectedLibraryId, setSelectedLibraryId] = useState<string>(
    initialVocalId || ""
  );
  const [uploadedVocalFile, setUploadedVocalFile] = useState<File | null>(null);
  const [uploadedVocalUrl, setUploadedVocalUrl] = useState<string | null>(null);
  const [uploadedVocalDuration, setUploadedVocalDuration] = useState<number>(0);
  const [vocalPlaying, setVocalPlaying] = useState(false);

  // Step 3: Mix & Master Controls
  const [vocalVolume, setVocalVolume] = useState<number>(1.2);
  const [musicVolume, setMusicVolume] = useState<number>(0.38);
  const [vocalDelaySec, setVocalDelaySec] = useState<number>(1.5);
  const [fadeOutSec, setFadeOutSec] = useState<number>(2.5);
  const [durationMode, setDurationMode] = useState<"fit_vocal" | "full_music">(
    "fit_vocal"
  );
  const [loopMusic, setLoopMusic] = useState<boolean>(true);
  const [autoDuck, setAutoDuck] = useState<boolean>(true);
  const [reverb, setReverb] = useState<boolean>(true);
  const [studioVocalEq, setStudioVocalEq] = useState<boolean>(true);
  const [backingPitchSemitones, setBackingPitchSemitones] = useState<number>(0);
  const [customSongTitle, setCustomSongTitle] = useState<string>("");
  const [instrumentProfile, setInstrumentProfile] = useState<InstrumentMixProfile>(() =>
    deriveInstrumentProfileFromNames(
      detectInstrumentTokensFromTags(CURATED_SUNO_STYLES[0].tags),
      CURATED_SUNO_STYLES[0].tags
    )
  );

  // Suno Studio, Instruments, Styles & Lyrics Auto-Sync State
  const [studioTracks, setStudioTracks] = useState<SunoStudioTrack[]>([]);
  const [studioSyncedAt, setStudioSyncedAt] = useState<string | null>(null);
  const [studioNote, setStudioNote] = useState<string | null>(null);
  const [playingStudioId, setPlayingStudioId] = useState<string | null>(null);
  const [loadingStemTrackId, setLoadingStemTrackId] = useState<string | null>(null);
  const [activeStudioTrackTitle, setActiveStudioTrackTitle] = useState<string | null>(null);

  const [liveSunoStyles, setLiveSunoStyles] = useState<SunoStyleItem[]>([]);
  const [liveSunoInstruments, setLiveSunoInstruments] = useState<SunoInstrumentItem[]>([]);
  const [selectedInstrumentTokens, setSelectedInstrumentTokens] = useState<string[]>(() =>
    detectInstrumentTokensFromTags(CURATED_SUNO_STYLES[0].tags)
  );
  const [liveSunoTracks, setLiveSunoTracks] = useState<SunoLiveTrack[]>([]);
  const [activeSunoTrack, setActiveSunoTrack] = useState<SunoLiveTrack | null>(null);
  const [rawSunoLyricsPreview, setRawSunoLyricsPreview] = useState<string>("");
  const [showSunoLyricsPreview, setShowSunoLyricsPreview] = useState<boolean>(false);
  const [sunoImportUrl, setSunoImportUrl] = useState<string>("");
  const [sunoImportLoading, setSunoImportLoading] = useState<boolean>(false);
  const [sunoImportError, setSunoImportError] = useState<string | null>(null);
  const [sunoSyncLoading, setSunoSyncLoading] = useState(false);
  const [sunoSyncedAt, setSunoSyncedAt] = useState<string | null>(null);
  const [sunoNote, setSunoNote] = useState<string | null>(null);
  const [sunoCategory, setSunoCategory] = useState<
    "suno_studio" | "suno_instruments" | "suno_tracks" | "all" | SunoStyleCategory
  >("all");
  const [sunoSearchQuery, setSunoSearchQuery] = useState<string>("");
  const [syncedMusicRequest, setSyncedMusicRequest] = useState<{
    tags: string;
    title?: string;
    selectedInstruments?: string[];
    autoGenerate?: boolean;
    version: number;
  } | null>(null);
  const [activeSunoStyleId, setActiveSunoStyleId] = useState<string>(
    CURATED_SUNO_STYLES[0].id
  );
  const [sunoStyleTags, setSunoStyleTags] = useState<string>(
    CURATED_SUNO_STYLES[0].tags
  );
  const [copiedSunoTags, setCopiedSunoTags] = useState(false);
  const [copiedSunoLyrics, setCopiedSunoLyrics] = useState(false);
  const [sunoCreateParams, setSunoCreateParams] = useState<SunoCreateParams>(() => {
    let savedPersonalize = {
      personalizeEnabled: true,
      personalizePrompt: DEFAULT_PERSONALIZE_SIGNATURE,
    };
    try {
      const raw = localStorage.getItem("apsaravox_suno_personalize");
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<typeof savedPersonalize>;
        if (typeof parsed.personalizeEnabled === "boolean") {
          savedPersonalize.personalizeEnabled = parsed.personalizeEnabled;
        }
        if (typeof parsed.personalizePrompt === "string") {
          savedPersonalize.personalizePrompt = parsed.personalizePrompt;
        }
      }
    } catch {
      // ignore storage errors
    }
    return deriveSunoCreateParamsFromTags(
      CURATED_SUNO_STYLES[0].tags,
      undefined,
      savedPersonalize
    );
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        "apsaravox_suno_personalize",
        JSON.stringify({
          personalizeEnabled: sunoCreateParams.personalizeEnabled,
          personalizePrompt: sunoCreateParams.personalizePrompt,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [sunoCreateParams.personalizeEnabled, sunoCreateParams.personalizePrompt]);

  // Mixing output & history
  const [mixing, setMixing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mixedSongs, setMixedSongs] = useState<MixedSongClip[]>([]);
  const [activeSongId, setActiveSongId] = useState<string | null>(null);

  const backingInputRef = useRef<HTMLInputElement | null>(null);
  const vocalInputRef = useRef<HTMLInputElement | null>(null);
  const backingAudioRef = useRef<HTMLAudioElement | null>(null);
  const vocalAudioRef = useRef<HTMLAudioElement | null>(null);
  const studioAudioRef = useRef<HTMLAudioElement | null>(null);

  const singerVoices = useMemo(
    () => voices.filter((v) => v.ageGroup === "singer"),
    [voices]
  );
  const otherVoices = useMemo(
    () => voices.filter((v) => v.ageGroup !== "singer"),
    [voices]
  );

  // Ready singer sample files from server as instant zero-wait vocal options
  const builtInSingerSamples = useMemo<SessionVocalClip[]>(() => {
    return singerVoices
      .filter((v) => Boolean(v.sampleUrl))
      .map((v) => ({
        id: `sample_${v.id}`,
        title: `${v.name} · គំរូច្រៀងស្រាប់`,
        voiceName: v.name,
        text: v.conversationalSample || v.refText,
        url: v.sampleUrl,
        filename: v.filePath,
        createdAt: "Built-in Sample",
      }));
  }, [singerVoices]);

  const allVocalOptions = useMemo(
    () => [...sharedVocals, ...builtInSingerSamples],
    [sharedVocals, builtInSingerSamples]
  );

  useEffect(() => {
    if (initialVocalId) {
      setVocalSource("library");
      setSelectedLibraryId(initialVocalId);
    }
  }, [initialVocalId]);

  useEffect(() => {
    if (!selectedLibraryId && allVocalOptions.length > 0) {
      setSelectedLibraryId(allVocalOptions[0].id);
    }
  }, [allVocalOptions, selectedLibraryId]);

  useEffect(() => {
    if (incomingLyrics && incomingLyrics.text.trim()) {
      setVocalSource("generate");
      setLyrics(incomingLyrics.text);
      if (incomingLyrics.title?.trim()) {
        setCustomSongTitle(incomingLyrics.title.trim());
      }
      setAutoLyricSyncNote("បាននាំចូលឃ្លាចម្រៀងពីកម្មវិធី ស្តាប់ & បំបែកឃ្លា ដោយស្វ័យប្រវត្តិ");
    }
  }, [incomingLyrics]);

  const selectedLibraryClip = useMemo(
    () =>
      allVocalOptions.find((c) => c.id === selectedLibraryId) ||
      allVocalOptions[0] ||
      null,
    [allVocalOptions, selectedLibraryId]
  );

  const selectedVoice = useMemo(
    () => voices.find((v) => v.name === selectedVoiceName) || voices[0],
    [voices, selectedVoiceName]
  );

  const activeSong = useMemo(
    () => mixedSongs.find((s) => s.id === activeSongId) ?? mixedSongs[0] ?? null,
    [mixedSongs, activeSongId]
  );

  const allSunoStyles = useMemo(
    () => [...liveSunoStyles, ...CURATED_SUNO_STYLES],
    [liveSunoStyles]
  );

  const allSunoInstruments = useMemo(() => {
    const curatedLower = new Set(
      CURATED_SUNO_INSTRUMENTS.map((i) => i.sunoToken.toLowerCase())
    );
    const dedupedLive = liveSunoInstruments.filter(
      (i) => !curatedLower.has(i.sunoToken.toLowerCase())
    );
    return [...CURATED_SUNO_INSTRUMENTS, ...dedupedLive];
  }, [liveSunoInstruments]);

  const filteredSunoStyles = useMemo(() => {
    if (
      sunoCategory === "suno_tracks" ||
      sunoCategory === "suno_studio" ||
      sunoCategory === "suno_instruments"
    ) {
      return [];
    }
    const base =
      sunoCategory === "all"
        ? allSunoStyles
        : allSunoStyles.filter((s) => s.category === sunoCategory);
    const q = sunoSearchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.tags.toLowerCase().includes(q) ||
        (s.displayTags || "").toLowerCase().includes(q) ||
        (s.section || "").toLowerCase().includes(q)
    );
  }, [allSunoStyles, sunoCategory, sunoSearchQuery]);

  const filteredLiveSunoTracks = useMemo(() => {
    const q = sunoSearchQuery.trim().toLowerCase();
    if (!q) return liveSunoTracks;
    return liveSunoTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.tags.toLowerCase().includes(q) ||
        (t.displayTags || "").toLowerCase().includes(q) ||
        t.lyrics.toLowerCase().includes(q)
    );
  }, [liveSunoTracks, sunoSearchQuery]);

  const applySunoTagsAutomatically = (
    tags: string,
    presetItem?: SunoStyleItem,
    detectedInstrumentsHint?: string[],
    durationHintSec?: number
  ) => {
    const cleanTags = tags.trim();
    if (!cleanTags) return;
    const detected = Array.from(
      new Set([
        ...(detectedInstrumentsHint || []),
        ...detectInstrumentTokensFromTags(cleanTags),
      ])
    );
    setSunoStyleTags(cleanTags);
    setSyncedMusicRequest({
      tags: cleanTags,
      title: presetItem?.title,
      selectedInstruments: detected,
      autoGenerate: false,
      version: Date.now(),
    });
    setSunoCreateParams((prev) =>
      deriveSunoCreateParamsFromTags(cleanTags, durationHintSec, {
        personalizeEnabled: prev.personalizeEnabled,
        personalizePrompt: prev.personalizePrompt,
      })
    );

    setSelectedInstrumentTokens(detected);
    setInstrumentProfile(deriveInstrumentProfileFromNames(detected, cleanTags));

    const derived = presetItem
      ? {
          recommendedVoiceName: presetItem.recommendedVoiceName,
          recommendedEmotion: presetItem.recommendedEmotion,
          recommendedBreath: presetItem.recommendedBreath,
          mixPreset: presetItem.mixPreset,
        }
      : deriveAutoConfigFromSunoTags(cleanTags);

    const matchedVoice = voices.find((v) => v.name === derived.recommendedVoiceName);
    if (matchedVoice) {
      setSelectedVoiceName(matchedVoice.name);
    }
    setSelectedEmotion(derived.recommendedEmotion);
    setBreathLevel(derived.recommendedBreath);
    setVocalVolume(derived.mixPreset.vocalVolume);
    setMusicVolume(derived.mixPreset.musicVolume);
    setVocalDelaySec(derived.mixPreset.vocalDelaySec);
    setFadeOutSec(derived.mixPreset.fadeOutSec);
    setReverb(derived.mixPreset.reverb);
    setAutoDuck(derived.mixPreset.autoDuck);
  };

  const toggleSunoInstrumentToken = (item: SunoInstrumentItem) => {
    const tokenLower = item.sunoToken.toLowerCase();
    const isAlreadySelected = selectedInstrumentTokens.some(
      (t) => t.toLowerCase() === tokenLower
    );
    const nextTokens = isAlreadySelected
      ? selectedInstrumentTokens.filter((t) => t.toLowerCase() !== tokenLower)
      : [...selectedInstrumentTokens, item.sunoToken];

    setSelectedInstrumentTokens(nextTokens);

    let updatedTags = sunoStyleTags;
    if (isAlreadySelected) {
      updatedTags = sunoStyleTags
        .split(",")
        .map((p) => p.trim())
        .filter((p) => p && p.toLowerCase() !== tokenLower)
        .join(", ");
    } else {
      updatedTags = syncInstrumentsIntoStyleTags(sunoStyleTags, [item.sunoToken]);
    }
    setSunoStyleTags(updatedTags);

    const nextProfile =
      nextTokens.length === 1 && !isAlreadySelected
        ? item.mixProfile
        : deriveInstrumentProfileFromNames(nextTokens, updatedTags);
    setInstrumentProfile(nextProfile);

    const reachedFive = !isAlreadySelected && nextTokens.length === 5;
    setSyncedMusicRequest({
      tags: updatedTags,
      selectedInstruments: nextTokens,
      title:
        nextTokens.length > 0
          ? `${nextTokens.length} ឧបករណ៍ Suno (${nextTokens.slice(0, 2).join(" + ")}${nextTokens.length > 2 ? "..." : ""})`
          : undefined,
      autoGenerate: reachedFive,
      version: Date.now(),
    });

    setRawSunoLyricsPreview((prevPreview) => {
      const base = prevPreview || formatSunoCustomLyrics(lyrics);
      if (!base.trim()) return prevPreview;
      return nextTokens.length > 0
        ? injectInstrumentsIntoSunoLyrics(base, nextTokens)
        : base.replace(/^\[Intro\s*\|[^\]]+\]/im, "[Intro]");
    });

    if (/\[(?:Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro)/i.test(lyrics)) {
      setLyrics((prev) =>
        nextTokens.length > 0
          ? injectInstrumentsIntoSunoLyrics(prev, nextTokens)
          : prev.replace(/^\[Intro\s*\|[^\]]+\]/im, "[Intro]")
      );
    }
  };

  const clearSelectedInstruments = () => {
    const selectedSet = new Set(selectedInstrumentTokens.map((t) => t.toLowerCase()));
    const clearedTags = sunoStyleTags
      .split(",")
      .map((p) => p.trim())
      .filter((p) => p && !selectedSet.has(p.toLowerCase()))
      .join(", ");
    setSelectedInstrumentTokens([]);
    setSunoStyleTags(clearedTags);
    setInstrumentProfile("balanced");
    setSyncedMusicRequest({
      tags: clearedTags,
      selectedInstruments: [],
      autoGenerate: false,
      version: Date.now(),
    });
    setRawSunoLyricsPreview((prev) =>
      prev ? prev.replace(/^\[Intro\s*\|[^\]]+\]/im, "[Intro]") : prev
    );
  };

  const handleAutoPickFiveInstruments = () => {
    const plan = pickFiveInstrumentsForTheme(
      `${lyrics}\n${sunoStyleTags}`,
      selectedVoice?.gender
    );
    setSelectedInstrumentTokens(plan.instruments);
    setSunoStyleTags(plan.styleTags);
    setInstrumentProfile(plan.mixProfile);
    setRawSunoLyricsPreview((prevPreview) => {
      const base = prevPreview || formatSunoCustomLyrics(lyrics);
      return base.trim()
        ? injectInstrumentsIntoSunoLyrics(base, plan.instruments)
        : prevPreview;
    });
    if (/\[(?:Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro)/i.test(lyrics)) {
      setLyrics((prev) => injectInstrumentsIntoSunoLyrics(prev, plan.instruments));
    }
    setSyncedMusicRequest({
      tags: plan.styleTags,
      selectedInstruments: plan.instruments,
      title: `5 ឧបករណ៍ · ${plan.themeLabelKh}`,
      autoGenerate: true,
      version: Date.now(),
    });
  };

  const applySunoTrackAutomatically = (track: SunoLiveTrack) => {
    setActiveSunoTrack(track);
    setActiveSunoStyleId("");
    setSunoImportError(null);
    if (track.tags) {
      applySunoTagsAutomatically(
        track.tags,
        undefined,
        track.detectedInstruments,
        track.duration
      );
    } else if (track.detectedInstruments && track.detectedInstruments.length > 0) {
      setSelectedInstrumentTokens(track.detectedInstruments);
      setInstrumentProfile(deriveInstrumentProfileFromNames(track.detectedInstruments));
    }
    if (track.lyrics) {
      setRawSunoLyricsPreview(track.lyrics);
      const singable = sunoLyricsToVoxCpmLyrics(track.lyrics);
      setLyrics(singable || track.lyrics);
      setVocalSource("generate");
    }
  };

  const applySunoLyricPreset = (preset: SunoLyricPreset) => {
    setActiveSunoTrack(null);
    setRawSunoLyricsPreview(preset.sunoLyrics);
    setLyrics(sunoLyricsToVoxCpmLyrics(preset.sunoLyrics));
    const matchedStyle = CURATED_SUNO_STYLES.find((s) => s.id === preset.sunoStyleId);
    if (matchedStyle) {
      setActiveSunoStyleId(matchedStyle.id);
      applySunoTagsAutomatically(matchedStyle.tags, matchedStyle);
    }
    setSelectedVoiceName(preset.voiceName);
    setSelectedEmotion(preset.emotion);
    setBreathLevel(preset.breath);
  };

  const handleImportSunoLink = async () => {
    const trimmed = sunoImportUrl.trim();
    if (!trimmed) {
      setSunoImportError("សូមបិទភ្ជាប់តំណ Suno Song Link (ឧ. https://suno.com/song/...) ជាមុនសិន។");
      return;
    }
    setSunoImportLoading(true);
    setSunoImportError(null);
    try {
      const track = await importSunoSongByUrl(trimmed);
      setLiveSunoTracks((prev) => {
        const filtered = prev.filter((t) => t.id !== track.id);
        return [track, ...filtered];
      });
      applySunoTrackAutomatically(track);
      setSunoImportUrl("");
    } catch (err) {
      setSunoImportError(
        err instanceof Error ? err.message : "មិនអាចទាញយក Lyrics ពីតំណ Suno បានទេ។"
      );
    } finally {
      setSunoImportLoading(false);
    }
  };

  const syncSunoLiveStyles = async (refresh = false) => {
    setSunoSyncLoading(true);
    try {
      const [data, studioData, instData] = await Promise.all([
        fetchSunoLiveStyles(refresh),
        fetchSunoStudio(refresh),
        fetchSunoLiveInstruments(refresh).catch(() => ({
          syncedAt: "",
          liveInstruments: [] as string[],
        })),
      ]);
      const structuredLive = Array.isArray(data.liveStyles) ? data.liveStyles : [];
      const mapped: SunoStyleItem[] =
        structuredLive.length > 0
          ? structuredLive.map((entry, idx) => {
              const auto = deriveAutoConfigFromSunoTags(entry.tags || entry.displayTags || "");
              return {
                id: entry.id || `suno_live_${idx}`,
                title: `${entry.section || "Suno"} · ${entry.title}`,
                tags: entry.tags,
                displayTags: entry.displayTags,
                section: entry.section,
                audioUrl: entry.audioUrl,
                sourceUrl: entry.sourceUrl,
                category: "suno_live",
                source: "suno_live",
                recommendedVoiceName: auto.recommendedVoiceName,
                recommendedEmotion: auto.recommendedEmotion,
                recommendedBreath: auto.recommendedBreath,
                mixPreset: auto.mixPreset,
              };
            })
          : (data.liveTags || []).map((tag, idx) => {
              const auto = deriveAutoConfigFromSunoTags(tag);
              return {
                id: `suno_live_${idx}_${tag.slice(0, 16).replace(/[^a-z0-9]/gi, "_")}`,
                title: `Suno Live · ${tag}`,
                tags: tag,
                category: "suno_live",
                source: "suno_live",
                recommendedVoiceName: auto.recommendedVoiceName,
                recommendedEmotion: auto.recommendedEmotion,
                recommendedBreath: auto.recommendedBreath,
                mixPreset: auto.mixPreset,
              };
            });
      setLiveSunoStyles(mapped);

      const mergedLiveInstrumentTokens = Array.from(
        new Set([
          ...(Array.isArray(data.liveInstruments) ? data.liveInstruments : []),
          ...(Array.isArray(instData.liveInstruments) ? instData.liveInstruments : []),
        ])
      );
      const curatedLower = new Set(
        CURATED_SUNO_INSTRUMENTS.map((i) => i.sunoToken.toLowerCase())
      );
      const mappedInstruments: SunoInstrumentItem[] = mergedLiveInstrumentTokens
        .filter((token) => !curatedLower.has(token.toLowerCase()))
        .map((token, idx) => ({
          id: `suno_live_inst_${idx}_${token.slice(0, 14).replace(/[^a-z0-9]/gi, "_")}`,
          labelKh: token,
          labelEn: "Suno Live Explore",
          sunoToken: token,
          category: "suno_live",
          mixProfile: deriveInstrumentProfileFromNames([token], token),
          source: "suno_live",
        }));
      setLiveSunoInstruments(mappedInstruments);

      const tracks = Array.isArray(data.liveTracks) ? data.liveTracks : [];
      setLiveSunoTracks(tracks);
      const sTracks = Array.isArray(studioData.studioTracks) ? studioData.studioTracks : [];
      setStudioTracks(sTracks);
      setStudioSyncedAt(studioData.syncedAt);
      setStudioNote(studioData.studioUrlNote);

      setSunoSyncedAt(data.syncedAt);
      setSunoNote(data.createUrlNote);
    } catch {
      setSunoNote("កំពុងប្រើបណ្ណាល័យ Suno /create & Studio Styles ដែលមានស្រាប់។");
    } finally {
      setSunoSyncLoading(false);
    }
  };

  useEffect(() => {
    void syncSunoLiveStyles(false);
  }, []);

  const toggleStudioTrackPreview = async (trackId: string, audioUrl: string) => {
    const el = studioAudioRef.current;
    if (!el || !audioUrl) return;
    if (playingStudioId === trackId) {
      el.pause();
      setPlayingStudioId(null);
      return;
    }
    try {
      if (el.src !== audioUrl) {
        el.src = audioUrl;
        el.load();
      }
      await el.play();
      setPlayingStudioId(trackId);
    } catch {
      setPlayingStudioId(null);
    }
  };

  const handleLoadSunoAudioToBacking = async (params: {
    trackId: string;
    title: string;
    audioUrl?: string;
    mode: "instrumental" | "full";
    alsoImportSongMeta?: boolean;
  }) => {
    setLoadingStemTrackId(params.trackId);
    setError(null);
    try {
      const [{ file, durationSec }, importedSong] = await Promise.all([
        loadSunoStudioAudioAsFile({
          trackId: params.trackId,
          title: params.title,
          audioUrl: params.audioUrl,
          mode: params.mode,
        }),
        params.alsoImportSongMeta
          ? importSunoSongByUrl(params.trackId).catch(() => null)
          : Promise.resolve(null),
      ]);

      handleBackingSelected(file);
      if (durationSec && durationSec > 0) {
        setBackingDuration(durationSec);
      }
      setActiveStudioTrackTitle(
        `${params.title} (${params.mode === "instrumental" ? "Studio Stem" : "Original Audio"})`
      );
      if (importedSong) {
        applySunoTrackAutomatically(importedSong);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "មិនអាចទាញភ្លេងពី Suno Studio បានទេ។"
      );
    } finally {
      setLoadingStemTrackId(null);
    }
  };

  const sunoFormattedLyrics = useMemo(() => {
    if (rawSunoLyricsPreview && /\[(?:Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro)/i.test(rawSunoLyricsPreview)) {
      return rawSunoLyricsPreview;
    }
    return formatSunoCustomLyrics(lyrics);
  }, [rawSunoLyricsPreview, lyrics]);

  const hasRawSunoBracketsInInput = useMemo(
    () => /\[(?:Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro)/i.test(lyrics),
    [lyrics]
  );

  const handleCopySunoTags = async () => {
    await navigator.clipboard.writeText(sunoStyleTags);
    setCopiedSunoTags(true);
    setTimeout(() => setCopiedSunoTags(false), 1800);
  };

  const handleCopySunoLyrics = async () => {
    await navigator.clipboard.writeText(sunoFormattedLyrics || lyrics);
    setCopiedSunoLyrics(true);
    setTimeout(() => setCopiedSunoLyrics(false), 1800);
  };

  const handleBackingSelected = (file: File | undefined) => {
    if (!file) return;
    if (file.size === 0) {
      setError("ឯកសារសាច់ភ្លេងទទេ សូមជ្រើសរើសឯកសារផ្សេង។");
      return;
    }
    setError(null);
    setBackingPlaying(false);
    if (backingAudioRef.current) {
      backingAudioRef.current.pause();
    }
    if (backingUrl) {
      URL.revokeObjectURL(backingUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setBackingFile(file);
    setBackingUrl(nextUrl);
    setBackingDuration(0);
  };

  const handleVocalFileSelected = (file: File | undefined) => {
    if (!file) return;
    if (file.size === 0) {
      setError("ឯកសារសំឡេងច្រៀងទទេ សូមជ្រើសរើសឯកសារផ្សេង។");
      return;
    }
    setError(null);
    setVocalPlaying(false);
    if (vocalAudioRef.current) {
      vocalAudioRef.current.pause();
    }
    if (uploadedVocalUrl) {
      URL.revokeObjectURL(uploadedVocalUrl);
    }
    setUploadedVocalFile(file);
    setUploadedVocalUrl(URL.createObjectURL(file));
    setUploadedVocalDuration(0);
  };

  const toggleBackingPreview = async () => {
    const el = backingAudioRef.current;
    if (!el || !backingUrl) return;
    if (backingPlaying) {
      el.pause();
      setBackingPlaying(false);
      return;
    }
    try {
      await el.play();
      setBackingPlaying(true);
    } catch {
      setBackingPlaying(false);
    }
  };

  const toggleVocalPreview = async () => {
    const el = vocalAudioRef.current;
    const src =
      vocalSource === "upload" ? uploadedVocalUrl : selectedLibraryClip?.url;
    if (!el || !src) return;
    if (vocalPlaying) {
      el.pause();
      setVocalPlaying(false);
      return;
    }
    try {
      if (el.src !== src) {
        el.src = src;
        el.load();
      }
      await el.play();
      setVocalPlaying(true);
    } catch {
      setVocalPlaying(false);
    }
  };

  const handleGenerateSingingVocal = async () => {
    const preparedLyrics = /\[(?:Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro)/i.test(lyrics)
      ? sunoLyricsToVoxCpmLyrics(lyrics)
      : lyrics;
    const cleanLyrics = normalizeKhmerText(preparedLyrics).trim();
    if (!cleanLyrics || !selectedVoice) return;

    // Analyze song lyrics meaning -> pick 2 matching instruments & auto-sync Style, [Intro], Mix EQ & Music Generator
    const lyricPlan = analyzeLyricsForSunoArrangement(
      `${lyrics}\n${cleanLyrics}`,
      selectedVoice.gender
    );
    setSelectedInstrumentTokens([...lyricPlan.instruments]);
    setSunoStyleTags(lyricPlan.styleTags);
    setInstrumentProfile(lyricPlan.mixProfile);
    setReverb(true);
    setAutoDuck(true);
    setRawSunoLyricsPreview((prevPreview) => {
      const base = prevPreview || formatSunoCustomLyrics(lyrics);
      return base.trim()
        ? injectInstrumentsIntoSunoLyrics(base, lyricPlan.instruments)
        : prevPreview;
    });
    if (/\[(?:Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro)/i.test(lyrics)) {
      setLyrics((prev) => injectInstrumentsIntoSunoLyrics(prev, lyricPlan.instruments));
    }
    setSyncedMusicRequest({
      tags: lyricPlan.styleTags,
      title: lyricPlan.themeLabelKh,
      selectedInstruments: [...lyricPlan.instruments],
      autoGenerate: false,
      version: Date.now(),
    });
    const nextCreateParams = deriveSunoCreateParamsFromTags(
      lyricPlan.styleTags,
      undefined,
      {
        personalizeEnabled: sunoCreateParams.personalizeEnabled,
        personalizePrompt: sunoCreateParams.personalizePrompt,
      }
    );
    setSunoCreateParams((prev) => ({
      ...nextCreateParams,
      maxMode: prev.maxMode,
      durationSec: prev.maxMode ? Math.max(60, prev.durationSec) : nextCreateParams.durationSec,
    }));
    setAutoLyricSyncNote(
      `បានជ្រើស 2 ឧបករណ៍ (${lyricPlan.instruments.join(" + ")}) · Auto-Sync ចូល Style, [Intro] & Mix EQ ស៊ីនឹងអត្ថន័យ «${lyricPlan.themeLabelKh}»`
    );

    setGeneratingVocal(true);
    setError(null);
    setVocalPlaying(false);
    try {
      const { url, blob } = await synthesizeKhmerPreview({
        text: cleanLyrics,
        voice: selectedVoice,
        preset: selectedVoice.ageGroup === "singer" ? "singing" : selectedVoice.recommendedPreset,
        emotion: selectedEmotion,
        breathLevel,
        sunoStyle: lyricPlan.styleTags,
        conversationalMode: true,
        vocalPolishMode,
        styleInfluence: sunoCreateParams.styleInfluence,
        weirdness: sunoCreateParams.weirdness,
        personalize: sunoCreateParams.personalizeEnabled
          ? sunoCreateParams.personalizePrompt
          : undefined,
      });
      const id = `vocal_${Date.now()}`;
      const clip: SessionVocalClip = {
        id,
        title: `${selectedVoice.name} · ${EMOTION_MODES[selectedEmotion].khmerLabel}`,
        voiceName: selectedVoice.name,
        text: cleanLyrics,
        url,
        blob,
        filename: `${selectedVoice.name.replace(/[^a-zA-Z0-9_-]/g, "_")}_vocal.wav`,
        createdAt: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      };
      onSaveVocalClip(clip);
      setSelectedLibraryId(id);
      setVocalSource("library");
    } catch (err) {
      setError(formatTtsErrorMessage(err, selectedVoice.name));
    } finally {
      setGeneratingVocal(false);
    }
  };

  const activeVocalSummary = useMemo(() => {
    if (vocalSource === "upload") {
      return uploadedVocalFile
        ? {
            ready: true,
            label: uploadedVocalFile.name,
            previewUrl: uploadedVocalUrl,
            durationSec: uploadedVocalDuration,
            lyricsText: lyrics,
            voiceName: "Uploaded Vocal",
          }
        : { ready: false, label: "មិនទាន់មានឯកសារសំឡេងច្រៀង" };
    }
    if (selectedLibraryClip) {
      return {
        ready: true,
        label: selectedLibraryClip.title,
        previewUrl: selectedLibraryClip.url,
        durationSec: selectedLibraryClip.durationSec,
        lyricsText: selectedLibraryClip.text,
        voiceName: selectedLibraryClip.voiceName,
      };
    }
    return { ready: false, label: "សូមបង្កើត ឬជ្រើសរើសសំឡេងច្រៀង" };
  }, [
    vocalSource,
    uploadedVocalFile,
    uploadedVocalUrl,
    uploadedVocalDuration,
    selectedLibraryClip,
    lyrics,
  ]);

  const handleMixSong = async () => {
    if (!backingFile) {
      setError("សូមបញ្ចូលឯកសារសាច់ភ្លេង (MP3 / WAV / M4A) ជាមុនសិន។");
      return;
    }

    if (vocalSource === "upload" && !uploadedVocalFile) {
      setError("សូម Upload ឯកសារសំឡេងច្រៀង ឬប្តូរទៅបង្កើតសំឡេងច្រៀងជាមុនសិន។");
      return;
    }

    if (vocalSource !== "upload" && !selectedLibraryClip) {
      setError("សូមចុចបង្កើតសំឡេងច្រៀងខ្មែរ ឬជ្រើសរើសសំឡេងគំរូជាមុនសិន។");
      return;
    }

    setMixing(true);
    setError(null);
    if (backingAudioRef.current) {
      backingAudioRef.current.pause();
      setBackingPlaying(false);
    }
    if (vocalAudioRef.current) {
      vocalAudioRef.current.pause();
      setVocalPlaying(false);
    }

    try {
      const result = await mixVocalWithBackingTrack({
        backingFile,
        vocalBlob:
          vocalSource === "upload"
            ? uploadedVocalFile ?? undefined
            : selectedLibraryClip?.blob,
        vocalUrl:
          vocalSource === "upload" ? undefined : selectedLibraryClip?.url,
        vocalFilename:
          vocalSource === "upload"
            ? uploadedVocalFile?.name
            : selectedLibraryClip?.filename,
        vocalVolume,
        musicVolume,
        vocalDelaySec,
        outroSec: 3.0,
        fadeOutSec,
        durationMode,
        loopMusic,
        autoDuck,
        reverb,
        vocalEqPresence: studioVocalEq,
        instrumentProfile,
        backingPitchSemitones,
      });

      const songId = `song_${Date.now()}`;
      const backingBase = backingFile.name.replace(/\.[^.]+$/, "");
      const vocalName =
        vocalSource === "upload"
          ? uploadedVocalFile?.name.replace(/\.[^.]+$/, "") || "Vocal"
          : selectedLibraryClip?.voiceName || "Khmer Vocal";
      const trimmedTitle = customSongTitle.trim();
      const titleSlug = trimmedTitle
        ? trimmedTitle.replace(/[^a-zA-Z0-9\u1780-\u17FF_-]+/g, "_").replace(/^_+|_+$/g, "")
        : "";
      const safeName = titleSlug
        ? `${titleSlug}_mix.wav`
        : `${vocalName.replace(/[^a-zA-Z0-9_-]/g, "_")}_${backingBase.replace(/[^a-zA-Z0-9_-]/g, "_")}_mix.wav`;

      const newSong: MixedSongClip = {
        id: songId,
        title: trimmedTitle || `${vocalName} × ${backingBase}`,
        backingName: backingFile.name,
        vocalName,
        lyrics:
          vocalSource === "upload"
            ? uploadedVocalFile?.name || ""
            : selectedLibraryClip?.text || lyrics,
        url: result.url,
        downloadName: safeName,
        durationSec: result.durationSec,
        createdAt: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      };

      setMixedSongs((prev) => [newSong, ...prev].slice(0, 12));
      setActiveSongId(songId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to mix song via FFmpeg."
      );
    } finally {
      setMixing(false);
    }
  };

  const handleDeleteMixedSong = (id: string) => {
    setMixedSongs((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target && target.url.startsWith("blob:")) {
        URL.revokeObjectURL(target.url);
      }
      return prev.filter((s) => s.id !== id);
    });
    if (activeSongId === id) {
      setActiveSongId(null);
    }
  };

  const handleUseGeneratedMusicAsBacking = (track: GeneratedMusicTrack) => {
    handleBackingSelected(track.file);
    setBackingDuration(track.durationSec);
    setActiveStudioTrackTitle(track.title);
  };

  return (
    <div className="space-y-6">
      <MusicGeneratorPanel
        sunoStyleTags={sunoStyleTags}
        syncedStyleRequest={syncedMusicRequest}
        sunoParams={sunoCreateParams}
        onSunoParamsChange={setSunoCreateParams}
        onUseAsBackingTrack={handleUseGeneratedMusicAsBacking}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <audio
        ref={backingAudioRef}
        src={backingUrl || undefined}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setBackingDuration(d);
        }}
        onEnded={() => setBackingPlaying(false)}
        onPause={() => setBackingPlaying(false)}
        className="hidden"
      />
      <audio
        ref={vocalAudioRef}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0 && vocalSource === "upload") {
            setUploadedVocalDuration(d);
          }
        }}
        onEnded={() => setVocalPlaying(false)}
        onPause={() => setVocalPlaying(false)}
        className="hidden"
      />
      <audio
        ref={studioAudioRef}
        onEnded={() => setPlayingStudioId(null)}
        onPause={() => setPlayingStudioId(null)}
        className="hidden"
      />
      <input
        ref={backingInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
        onChange={(e) => {
          handleBackingSelected(e.target.files?.[0]);
          e.target.value = "";
        }}
        className="hidden"
      />
      <input
        ref={vocalInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
        onChange={(e) => {
          handleVocalFileSelected(e.target.files?.[0]);
          e.target.value = "";
        }}
        className="hidden"
      />

      {/* Left Column: 3-Step Song Creation & Mixing Studio */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {/* Header */}
        <div className="p-6">
          <h2 className="text-lg font-bold text-slate-900" style={{ fontFamily: "var(--font-khmer)" }}>
            ស្ទូឌីយោលាយសំឡេងច្រៀងខ្មែរ + Suno Auto-Sync
          </h2>
          <p className="text-xs text-slate-500 mt-1" style={{ fontFamily: "var(--font-khmer)" }}>
            ភ្ជាប់ Studio, ឧបករណ៍ភ្លេង, Styles &amp; Lyrics ពី Suno ដោយស្វ័យប្រវត្តិ · ទាញយកភ្លេង Stem ឬបញ្ចូល MP3/WAV របស់អ្នក រួចលាយ 48 kHz Stereo (Zero API Key)
          </p>
        </div>

        {/* Suno Studio, Instruments, Styles & Lyrics Auto-Sync Section */}
        <div className="p-6 space-y-4 bg-slate-50/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900" style={{ fontFamily: "var(--font-khmer)" }}>
                ភ្ជាប់ Studio, ឧបករណ៍ភ្លេង &amp; Lyrics ពី Suno ដោយស្វ័យប្រវត្តិ
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums" style={{ fontFamily: "var(--font-khmer)" }}>
                {`Studio ${studioTracks.length} Tracks · ${allSunoInstruments.length} ឧបករណ៍ភ្លេង · ${liveSunoTracks.length} Live Lyrics · ${liveSunoStyles.length} Live Styles`}
                {studioSyncedAt || sunoSyncedAt
                  ? ` · Sync ${new Date(studioSyncedAt || sunoSyncedAt!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                  : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={sunoSyncLoading}
                onClick={() => void syncSunoLiveStyles(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sunoSyncLoading ? "animate-spin" : ""}`} />
                {sunoSyncLoading ? "កំពុង Sync..." : "Sync Suno"}
              </button>
              <a
                href="https://suno.com/studio"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                suno.com/studio
              </a>
              <a
                href="https://suno.com/create"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                suno.com/create
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: "all", label: `Suno ទាំងអស់ (${allSunoStyles.length})` },
                { id: "suno_live", label: `Suno Live (${liveSunoStyles.length})` },
                { id: "suno_tracks", label: `Live Lyrics (${liveSunoTracks.length})` },
                { id: "suno_studio", label: `Suno Studio (${studioTracks.length})` },
                { id: "suno_instruments", label: `ឧបករណ៍ (${allSunoInstruments.length})` },
                { id: "khmer_fusion", label: "Khmer Fusion" },
                { id: "ballad", label: "Ballad & Soul" },
                { id: "upbeat", label: "Pop / Dance" },
                { id: "lofi_acoustic", label: "Lo-Fi / Jazz" },
                { id: "cinematic", label: "Cinematic / Opera" },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSunoCategory(cat.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  sunoCategory === cat.id
                    ? "bg-white text-blue-800 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {sunoCategory !== "suno_studio" && (
            <div className="flex items-center gap-2">
              <input
                type="search"
                value={sunoSearchQuery}
                onChange={(e) => setSunoSearchQuery(e.target.value)}
                placeholder={
                  sunoCategory === "suno_instruments"
                    ? "ស្វែងរកឧបករណ៍ភ្លេង (ឧ. តាខេ, គងវង់, ទ្រ, ហ្គីតា, piano, saxophone, brass, bass...)"
                    : "ស្វែងរកស្ទីលគំរូច្រៀង Suno (ឧ. ballad, opera, jazz, female, motown, lofi, khmer...)"
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                style={{ fontFamily: "var(--font-khmer)" }}
              />
            </div>
          )}

          {sunoCategory === "suno_studio" ? (
            studioTracks.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                {studioTracks.map((track) => {
                  const isPlaying = playingStudioId === track.id;
                  const isLoadingStem = loadingStemTrackId === track.id;
                  return (
                    <div
                      key={track.id}
                      className="p-3 bg-white border border-slate-200 rounded-lg flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => void toggleStudioTrackPreview(track.id, track.audioUrl)}
                            aria-label={isPlaying ? `Stop ${track.title}` : `Play ${track.title}`}
                            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                              isPlaying
                                ? "bg-blue-700 text-white"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            }`}
                          >
                            {isPlaying ? (
                              <Square className="w-3 h-3" />
                            ) : (
                              <Play className="w-3 h-3 ml-0.5" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {track.title}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Made in Suno Studio · Audio
                            </div>
                          </div>
                        </div>

                        <a
                          href={track.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${track.title} on Suno`}
                          className="p-1 text-slate-400 hover:text-slate-700 shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={Boolean(loadingStemTrackId)}
                          onClick={() =>
                            void handleLoadSunoAudioToBacking({
                              trackId: track.id,
                              title: track.title,
                              audioUrl: track.audioUrl,
                              mode: "instrumental",
                              alsoImportSongMeta: true,
                            })
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                          style={{ fontFamily: "var(--font-khmer)" }}
                        >
                          {isLoadingStem ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Music className="w-3 h-3" />
                          )}
                          {isLoadingStem ? "កំពុងទាញ Stem..." : "ប្រើជាភ្លេងច្រៀង (Stem)"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-500" style={{ fontFamily: "var(--font-khmer)" }}>
                ចុច «Sync Suno» ដើម្បីទាញបទចម្រៀងពី suno.com/studio មកបំប្លែងជាសាច់ភ្លេងច្រៀងខ្មែរ។
              </div>
            )
          ) : sunoCategory === "suno_instruments" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span className="tabular-nums" style={{ fontFamily: "var(--font-khmer)" }}>
                  បានជ្រើស {selectedInstrumentTokens.length} ឧបករណ៍ · Auto-Sync ចូល បង្កើតភ្លេង, Style, [Intro] &amp; Mix EQ
                  {selectedInstrumentTokens.length >= 5 ? " · បង្កើត & ស្តាប់ភ្លេងស្វ័យប្រវត្តិ" : ""}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAutoPickFiveInstruments}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  >
                    <Sparkles className="w-3 h-3" />
                    រើស ៥ ឧបករណ៍ស្វ័យប្រវត្តិ
                  </button>
                  {selectedInstrumentTokens.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setSyncedMusicRequest({
                            tags: sunoStyleTags,
                            selectedInstruments: [...selectedInstrumentTokens],
                            title: `${selectedInstrumentTokens.length} ឧបករណ៍ Suno`,
                            autoGenerate: true,
                            version: Date.now(),
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                        style={{ fontFamily: "var(--font-khmer)" }}
                      >
                        <Music className="w-3 h-3" />
                        បង្កើត &amp; ស្តាប់ភ្លេង ({selectedInstrumentTokens.length})
                      </button>
                      <button
                        type="button"
                        onClick={clearSelectedInstruments}
                        className="text-[11px] text-slate-500 hover:text-slate-900 underline whitespace-nowrap shrink-0"
                      >
                        Clear Selection
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {(
                  [
                    {
                      cat: "khmer_traditional",
                      heading: "ឧបករណ៍ភ្លេងខ្មែរប្រពៃណី (Khmer Traditional)",
                    },
                    {
                      cat: "suno_live",
                      heading: "ឧបករណ៍ភ្លេងផ្ទាល់ពី Suno Explore (Suno Live)",
                    },
                    {
                      cat: "strings_keys",
                      heading: "ហ្គីតា ព្យាណូ Brass & Strings (Acoustic & Orchestra)",
                    },
                    {
                      cat: "drums_synth",
                      heading: "ស្គរ Percussion, Bass & Synth (Rhythm & Synth)",
                    },
                  ] as const
                ).map((group) => {
                  const q = sunoSearchQuery.trim().toLowerCase();
                  const items = allSunoInstruments.filter(
                    (i) =>
                      i.category === group.cat &&
                      (!q ||
                        i.labelKh.toLowerCase().includes(q) ||
                        i.labelEn.toLowerCase().includes(q) ||
                        i.sunoToken.toLowerCase().includes(q))
                  );
                  if (items.length === 0) return null;
                  return (
                    <div key={group.cat} className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-600" style={{ fontFamily: "var(--font-khmer)" }}>
                        {group.heading}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {items.map((item) => {
                          const isSelected = selectedInstrumentTokens.some(
                            (t) => t.toLowerCase() === item.sunoToken.toLowerCase()
                          );
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => toggleSunoInstrumentToken(item)}
                              className={`p-2 text-left rounded-lg border transition-colors flex items-start justify-between gap-2 ${
                                isSelected
                                  ? "border-blue-600 bg-blue-50/70 text-blue-950"
                                  : "border-slate-200 bg-white hover:bg-slate-50 text-slate-800"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-medium truncate" style={{ fontFamily: "var(--font-khmer)" }}>
                                  {item.labelKh}
                                </div>
                                <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                                  {item.sunoToken}
                                </div>
                              </div>
                              {isSelected && (
                                <Check className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : sunoCategory === "suno_tracks" ? (
            filteredLiveSunoTracks.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {filteredLiveSunoTracks.map((track) => {
                  const isSelected = activeSunoTrack?.id === track.id;
                  const isPlaying = playingStudioId === `track_${track.id}`;
                  return (
                    <div
                      key={track.id}
                      className={`p-3 rounded-lg border transition-colors flex flex-col gap-1.5 ${
                        isSelected
                          ? "border-blue-600 bg-blue-50/70"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {track.audioUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void toggleStudioTrackPreview(`track_${track.id}`, track.audioUrl!)
                              }
                              aria-label={isPlaying ? `Stop ${track.title}` : `Play ${track.title}`}
                              className={`w-6 h-6 rounded flex items-center justify-center shrink-0 transition-colors ${
                                isPlaying
                                  ? "bg-blue-700 text-white"
                                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                              }`}
                            >
                              {isPlaying ? (
                                <Square className="w-2.5 h-2.5" />
                              ) : (
                                <Play className="w-2.5 h-2.5 ml-0.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => applySunoTrackAutomatically(track)}
                            className="text-xs font-semibold text-slate-900 truncate text-left hover:text-blue-700"
                          >
                            {track.title}
                          </button>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                          {track.duration ? formatClock(track.duration) : "Lyrics"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => applySunoTrackAutomatically(track)}
                        className="text-left space-y-0.5"
                      >
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {track.displayTags || track.tags}
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">
                          {sunoLyricsToVoxCpmLyrics(track.lyrics).slice(0, 72) || track.lyrics.slice(0, 72)}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-500" style={{ fontFamily: "var(--font-khmer)" }}>
                ចុច «Sync Suno» ឬបិទភ្ជាប់តំណ Suno Song Link ខាងក្រោមដើម្បីទាញយក Lyrics ពី Suno ផ្ទាល់។
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {filteredSunoStyles.map((item) => {
                const isSelected = activeSunoStyleId === item.id;
                const isPlaying = Boolean(item.audioUrl && playingStudioId === `style_${item.id}`);
                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-lg border transition-colors ${
                      isSelected
                        ? "border-blue-600 bg-blue-50/70"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {item.audioUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              void toggleStudioTrackPreview(`style_${item.id}`, item.audioUrl!)
                            }
                            aria-label={isPlaying ? `Stop ${item.title}` : `Play ${item.title}`}
                            className={`w-6 h-6 rounded flex items-center justify-center shrink-0 transition-colors ${
                              isPlaying
                                ? "bg-blue-700 text-white"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            }`}
                          >
                            {isPlaying ? (
                              <Square className="w-2.5 h-2.5" />
                            ) : (
                              <Play className="w-2.5 h-2.5 ml-0.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSunoTrack(null);
                            setActiveSunoStyleId(item.id);
                            applySunoTagsAutomatically(item.tags, item);
                          }}
                          className="text-xs font-semibold text-slate-900 truncate text-left hover:text-blue-700"
                          style={{ fontFamily: "var(--font-khmer)" }}
                        >
                          {item.title}
                        </button>
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0">
                        {item.source === "suno_live" ? "Live" : "/create"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSunoTrack(null);
                        setActiveSunoStyleId(item.id);
                        applySunoTagsAutomatically(item.tags, item);
                      }}
                      className="w-full text-left text-[11px] font-mono text-slate-500 truncate mt-1"
                    >
                      {item.displayTags || item.tags}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Direct Public Suno Song URL Importer */}
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <label className="block text-xs font-medium text-slate-700" style={{ fontFamily: "var(--font-khmer)" }}>
              នាំចូល Lyrics &amp; Style ស្វ័យប្រវត្តិពីតំណ Suno (Suno Song URL Auto-Sync)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="url"
                  value={sunoImportUrl}
                  onChange={(e) => {
                    setSunoImportUrl(e.target.value);
                    if (sunoImportError) setSunoImportError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleImportSunoLink();
                    }
                  }}
                  placeholder="បិទភ្ជាប់តំណ https://suno.com/song/... ឬ https://suno.com/s/..."
                  className="w-full pl-8 pr-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <button
                type="button"
                disabled={sunoImportLoading}
                onClick={() => void handleImportSunoLink()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                {sunoImportLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                {sunoImportLoading ? "កំពុងទាញយក..." : "ទាញយក Lyrics & Style"}
              </button>
            </div>
            {sunoImportError && (
              <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
                {sunoImportError}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700" style={{ fontFamily: "var(--font-khmer)" }}>
                Style of Music (បិទភ្ជាប់ ឬកែសម្រួល Style ពី suno.com/create)
              </label>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {sunoStyleTags.length}/380 chars
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={sunoStyleTags}
                onChange={(e) => setSunoStyleTags(e.target.value)}
                placeholder="ឧ. khmer pop ballad, acoustic guitar, soft piano, female vocals, 85 BPM"
                className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => {
                  setActiveSunoStyleId("");
                  applySunoTagsAutomatically(sunoStyleTags);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Auto-Apply Style
              </button>
              <button
                type="button"
                onClick={handleCopySunoTags}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedSunoTags ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedSunoTags ? "Copied" : "Copy Style"}
              </button>
              <button
                type="button"
                onClick={handleCopySunoLyrics}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedSunoLyrics ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedSunoLyrics ? "Copied" : "Copy Suno Lyrics"}
              </button>
            </div>

            {(studioNote || sunoNote) && (
              <div className="text-[11px] text-slate-500 leading-relaxed">
                {sunoCategory === "suno_studio" && studioNote ? studioNote : sunoNote}
              </div>
            )}
          </div>
        </div>

        {/* Step 01: Upload Backing Track */}
        <div className="p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900" style={{ fontFamily: "var(--font-khmer)" }}>
              01. សាច់ភ្លេងច្រៀង (Suno Studio Stem ឬ Upload Backing Track)
            </h3>
            <span className="text-xs text-slate-500">MP3 · WAV · M4A · OGG · FLAC</span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOver(false);
              setActiveStudioTrackTitle(null);
              handleBackingSelected(e.dataTransfer.files?.[0]);
            }}
            className={`border border-dashed rounded-xl p-5 transition-colors ${
              isDraggingOver
                ? "border-blue-600 bg-blue-50/70"
                : backingFile
                ? "border-emerald-300 bg-emerald-50/40"
                : "border-slate-300 bg-slate-50/70"
            }`}
          >
            {backingFile ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={toggleBackingPreview}
                    aria-label={backingPlaying ? "Stop backing track" : "Play backing track"}
                    className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      backingPlaying
                        ? "bg-emerald-600 text-white"
                        : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {backingPlaying ? (
                      <Square className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {activeStudioTrackTitle || backingFile.name}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                      {(backingFile.size / (1024 * 1024)).toFixed(2)} MB · រយៈពេល{" "}
                      {formatClock(backingDuration)}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveStudioTrackTitle(null);
                    backingInputRef.current?.click();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  ប្តូរភ្លេងផ្សេង
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500 shrink-0">
                    <Music className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-slate-800" style={{ fontFamily: "var(--font-khmer)" }}>
                      អូសទម្លាក់ ឬជ្រើសរើសឯកសារសាច់ភ្លេង (Instrumental / Beat)
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5" style={{ fontFamily: "var(--font-khmer)" }}>
                      អាចប្រើភ្លេងហ្គីតា ព្យាណូ ភ្លេងការ៉ាអូខេ ឬ Beat ផ្ទាល់ខ្លួនរបស់អ្នក
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => backingInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  ជ្រើសរើសសាច់ភ្លេង
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Step 02: Select or Generate Khmer Singing Vocal */}
        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900" style={{ fontFamily: "var(--font-khmer)" }}>
              02. សំឡេងច្រៀងខ្មែរ (Khmer Singing Vocal)
            </h3>

            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setVocalSource("generate")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  vocalSource === "generate"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                បង្កើតសំឡេងច្រៀងថ្មី
              </button>
              <button
                type="button"
                onClick={() => setVocalSource("library")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  vocalSource === "library"
                    ? "bg-white text-blue-800 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                ជ្រើសសំឡេងស្រាប់ ({allVocalOptions.length})
              </button>
              <button
                type="button"
                onClick={() => setVocalSource("upload")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  vocalSource === "upload"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                Upload សំឡេងច្រៀង
              </button>
            </div>
          </div>

          {vocalSource === "generate" && (
            <div className="space-y-3">
              {/* Suno Track Sync Banner when active */}
              {activeSunoTrack && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-blue-50/70 border border-blue-200 rounded-lg text-xs">
                  <div className="min-w-0 truncate text-blue-900">
                    <span className="font-semibold">Suno Synced:</span> {activeSunoTrack.title}
                    {activeSunoTrack.duration ? ` · ${formatClock(activeSunoTrack.duration)}` : ""}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={Boolean(loadingStemTrackId)}
                      onClick={() =>
                        void handleLoadSunoAudioToBacking({
                          trackId: activeSunoTrack.id,
                          title: activeSunoTrack.title,
                          audioUrl: activeSunoTrack.audioUrl,
                          mode: "instrumental",
                        })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-blue-700 text-white rounded hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      style={{ fontFamily: "var(--font-khmer)" }}
                    >
                      {loadingStemTrackId === activeSunoTrack.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Music className="w-3 h-3" />
                      )}
                      {loadingStemTrackId === activeSunoTrack.id
                        ? "កំពុងទាញ Stem..."
                        : "ទាញភ្លេងចូល Step 01 (Stem)"}
                    </button>
                    <a
                      href={activeSunoTrack.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                      មើលលើ Suno
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSunoTrack(null);
                        setRawSunoLyricsPreview("");
                      }}
                      className="text-[11px] text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              {/* Suno Structured Khmer Lyric + Style Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                {CURATED_SUNO_LYRICS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applySunoLyricPreset(preset)}
                    className="px-2.5 py-1 text-xs font-medium bg-blue-50 border border-blue-200 text-blue-800 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  >
                    {preset.label}
                  </button>
                ))}
                {SINGING_LYRIC_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setActiveSunoTrack(null);
                      setRawSunoLyricsPreview(formatSunoCustomLyrics(preset.lyrics));
                      setLyrics(preset.lyrics);
                      setSelectedVoiceName(preset.voiceName);
                      setSelectedEmotion(preset.emotion);
                      setBreathLevel("expressive");
                    }}
                    className="px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    អ្នកច្រៀង (Singer Voice)
                  </label>
                  <select
                    value={selectedVoiceName}
                    onChange={(e) => setSelectedVoiceName(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  >
                    <optgroup label="សំឡេងច្រៀងចំរៀង ពិរោះៗ ស្រទន់">
                      {singerVoices.map((v) => (
                        <option key={v.id} value={v.name}>
                          {v.name} — {v.khmerRole}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="សំឡេងដទៃទៀត (Apsara ២៣ & គ្រប់វ័យ)">
                      {otherVoices.map((v) => (
                        <option key={v.id} value={v.name}>
                          {v.name} — {v.khmerRole}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    ស្ទីលច្រៀង (Singing Feel)
                  </label>
                  <select
                    value={selectedEmotion}
                    onChange={(e) => setSelectedEmotion(e.target.value as EmotionKey)}
                    className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  >
                    <option value="singing_sweet">{EMOTION_MODES.singing_sweet.khmerLabel}</option>
                    <option value="natural">{EMOTION_MODES.natural.khmerLabel}</option>
                    <option value="sad_tearful">{EMOTION_MODES.sad_tearful.khmerLabel}</option>
                    <option value="happy_laugh">{EMOTION_MODES.happy_laugh.khmerLabel}</option>
                    <option value="empathetic_comfort">{EMOTION_MODES.empathetic_comfort.khmerLabel}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    ខ្យល់ដង្ហើម (Breathiness)
                  </label>
                  <select
                    value={breathLevel}
                    onChange={(e) => setBreathLevel(e.target.value as BreathLevel)}
                    className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  >
                    <option value="subtle">តិចៗ (Subtle)</option>
                    <option value="natural">ធម្មជាតិ (Natural)</option>
                    <option value="expressive">ច្បាស់មានអារម្មណ៍ (Expressive)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    ចុងជូនទឹកដម (Suno Vocal Tail)
                  </label>
                  <select
                    value={vocalPolishMode}
                    onChange={(e) => setVocalPolishMode(e.target.value as VocalPolishMode)}
                    className="w-full px-2.5 py-2 text-xs bg-blue-50/70 border border-blue-200 text-blue-950 font-medium rounded-lg"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  >
                    <option value="suno">ទឹកដម SUNO (Vibrato + Echo Tail)</option>
                    <option value="khmer_classic">ទឹកដមខ្មែរបុរាណ (Deep Vibrato)</option>
                    <option value="natural">សំឡេងដើម (Dry / Clean)</option>
                  </select>
                </div>
              </div>

              <textarea
                rows={4}
                value={lyrics}
                onChange={(e) => {
                  setLyrics(e.target.value);
                  setRawSunoLyricsPreview("");
                }}
                placeholder="បញ្ចូលទំនុកច្រៀងខ្មែរ ឬបិទភ្ជាប់ Lyrics ពី suno.com/create ([Intro] [Verse] [Chorus]) — ប្រព័ន្ធនឹងបំប្លែងជា <breath> ស្វ័យប្រវត្តិ..."
                className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                style={{ fontFamily: "var(--font-khmer)" }}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLyrics((p) => `${p.trimEnd()} <breath> `)}
                    className="px-2 py-1 text-[11px] font-medium bg-slate-100 text-slate-700 rounded hover:bg-slate-200 whitespace-nowrap shrink-0"
                  >
                    + ដកដង្ហើម &lt;breath&gt;
                  </button>
                  <button
                    type="button"
                    onClick={() => setLyrics((p) => `${p.trimEnd()}... `)}
                    className="px-2 py-1 text-[11px] font-medium bg-slate-100 text-slate-700 rounded hover:bg-slate-200 whitespace-nowrap shrink-0"
                  >
                    + បង្អូស (...)
                  </button>
                  {hasRawSunoBracketsInInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setRawSunoLyricsPreview(lyrics);
                        setLyrics(sunoLyricsToVoxCpmLyrics(lyrics));
                      }}
                      className="px-2 py-1 text-[11px] font-medium bg-blue-50 border border-blue-200 text-blue-700 rounded hover:bg-blue-100 whitespace-nowrap shrink-0"
                      style={{ fontFamily: "var(--font-khmer)" }}
                    >
                      បំប្លែង [Verse] → &lt;breath&gt;
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowSunoLyricsPreview((v) => !v)}
                    className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 text-slate-700 rounded hover:bg-slate-100 whitespace-nowrap shrink-0"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  >
                    {showSunoLyricsPreview ? "លាក់ Suno Format" : "មើល Suno [Verse/Chorus]"}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={generatingVocal || !lyrics.trim()}
                  onClick={handleGenerateSingingVocal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {generatingVocal ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mic2 className="w-3.5 h-3.5" />
                  )}
                  {generatingVocal
                    ? "កំពុងបង្កើតសំឡេងច្រៀង..."
                    : "បង្កើតសំឡេងច្រៀង (VoxCPM2 48 kHz)"}
                </button>
              </div>

              {autoLyricSyncNote && (
                <div
                  className="text-xs text-blue-800 bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2"
                  style={{ fontFamily: "var(--font-khmer)" }}
                >
                  {autoLyricSyncNote}
                </div>
              )}

              {showSunoLyricsPreview && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700" style={{ fontFamily: "var(--font-khmer)" }}>
                      ទម្រង់ Lyrics សម្រាប់ Suno Custom Mode (suno.com/create)
                    </span>
                    <button
                      type="button"
                      onClick={handleCopySunoLyrics}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 text-slate-700 rounded hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      {copiedSunoLyrics ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedSunoLyrics ? "Copied" : "Copy Suno Lyrics"}
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                    {sunoFormattedLyrics || "សូមបញ្ចូលទំនុកច្រៀងដើម្បីបង្កើត Suno [Intro]/[Verse]/[Chorus] format"}
                  </pre>
                </div>
              )}
            </div>
          )}

          {vocalSource === "library" && (
            <div className="space-y-2.5">
              <label className="block text-xs font-medium text-slate-600" style={{ fontFamily: "var(--font-khmer)" }}>
                ជ្រើសរើសសំឡេងច្រៀងដែលបានបង្កើត ឬសំឡេងគំរូច្រៀងស្រាប់៖
              </label>
              <select
                value={selectedLibraryClip?.id || ""}
                onChange={(e) => setSelectedLibraryId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                {sharedVocals.length > 0 && (
                  <optgroup label="សំឡេងទើបបង្កើតក្នុងវគ្គនេះ (Session Clips)">
                    {sharedVocals.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} — {c.text.slice(0, 48)}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="គំរូសំឡេងច្រៀងស្រាប់ (Built-in Singer Samples)">
                  {builtInSingerSamples.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          )}

          {vocalSource === "upload" && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              <div className="text-xs text-slate-700 truncate">
                {uploadedVocalFile
                  ? `${uploadedVocalFile.name} · ${(uploadedVocalFile.size / (1024 * 1024)).toFixed(2)} MB`
                  : "ជ្រើសរើសឯកសារសំឡេងច្រៀងទទេ (Vocal WAV / MP3)"}
              </div>
              <button
                type="button"
                onClick={() => vocalInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Vocal
              </button>
            </div>
          )}

          {/* Active Selected Vocal Preview Strip */}
          {activeVocalSummary.ready && activeVocalSummary.previewUrl && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={toggleVocalPreview}
                  aria-label={vocalPlaying ? "Stop vocal" : "Play vocal"}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    vocalPlaying
                      ? "bg-blue-700 text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {vocalPlaying ? (
                    <Square className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5 ml-0.5" />
                  )}
                </button>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 truncate">
                    សំឡេងច្រៀងត្រៀមលាយ៖ {activeVocalSummary.label}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate" style={{ fontFamily: "var(--font-khmer)" }}>
                    {activeVocalSummary.lyricsText}
                  </div>
                </div>
              </div>
              <FileAudio className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
          )}
        </div>

        {/* Step 03: Mix & Master Controls */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-900" style={{ fontFamily: "var(--font-khmer)" }}>
              03. លៃតម្រូវកម្រិតសំឡេង &amp; លាយជាបទពេញ (Mix Controls)
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-700 font-medium" style={{ fontFamily: "var(--font-khmer)" }}>
                  កម្រិតសំឡេងច្រៀង (Vocal)
                </span>
                <span className="font-mono text-slate-900 font-semibold tabular-nums">
                  {Math.round(vocalVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.0}
                step={0.05}
                value={vocalVolume}
                onChange={(e) => setVocalVolume(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-700 font-medium" style={{ fontFamily: "var(--font-khmer)" }}>
                  កម្រិតសំឡេងសាច់ភ្លេង (Music)
                </span>
                <span className="font-mono text-slate-900 font-semibold tabular-nums">
                  {Math.round(musicVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1.2}
                step={0.02}
                value={musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-700 font-medium" style={{ fontFamily: "var(--font-khmer)" }}>
                  ភ្លេងនាំមុខមុនច្រៀង (Intro Delay)
                </span>
                <span className="font-mono text-slate-900 font-semibold tabular-nums">
                  {vocalDelaySec.toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={15}
                step={0.5}
                value={vocalDelaySec}
                onChange={(e) => setVocalDelaySec(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-700 font-medium" style={{ fontFamily: "var(--font-khmer)" }}>
                  បន្ថយភ្លេងចុងបទ (Outro Fade-out)
                </span>
                <span className="font-mono text-slate-900 font-semibold tabular-nums">
                  {fadeOutSec.toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={8}
                step={0.5}
                value={fadeOutSec}
                onChange={(e) => setFadeOutSec(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoDuck}
                onChange={(e) => setAutoDuck(e.target.checked)}
                className="accent-blue-700"
              />
              <span style={{ fontFamily: "var(--font-khmer)" }}>
                បន្ទាបភ្លេងស្វ័យប្រវត្តិពេលច្រៀង (Auto-Ducking)
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={reverb}
                onChange={(e) => setReverb(e.target.checked)}
                className="accent-blue-700"
              />
              <span style={{ fontFamily: "var(--font-khmer)" }}>
                Echo / Studio Reverb ស្រាលលើសំឡេងច្រៀង
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={studioVocalEq}
                onChange={(e) => setStudioVocalEq(e.target.checked)}
                className="accent-blue-700"
              />
              <span style={{ fontFamily: "var(--font-khmer)" }}>
                Studio Vocal Clarity EQ (85Hz Clean + Presence)
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={loopMusic}
                onChange={(e) => setLoopMusic(e.target.checked)}
                className="accent-blue-700"
              />
              <span style={{ fontFamily: "var(--font-khmer)" }}>
                រង្វិលភ្លេងបន្តបើភ្លេងខ្លីជាងទំនុកច្រៀង (Loop)
              </span>
            </label>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg justify-self-start">
              <button
                type="button"
                onClick={() => setDurationMode("fit_vocal")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  durationMode === "fit_vocal"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                បញ្ចប់ក្រោយច្រៀងចប់
              </button>
              <button
                type="button"
                onClick={() => setDurationMode("full_music")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  durationMode === "full_music"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                រក្សាប្រវែងភ្លេងពេញ
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-700 font-medium" style={{ fontFamily: "var(--font-khmer)" }}>
                  កែសោរភ្លេង (Backing Key Transpose)
                </span>
                <div className="flex items-center gap-2">
                  {backingPitchSemitones !== 0 && (
                    <button
                      type="button"
                      onClick={() => setBackingPitchSemitones(0)}
                      className="text-[11px] text-blue-700 hover:underline"
                    >
                      Reset 0
                    </button>
                  )}
                  <span className="font-mono text-slate-900 font-semibold tabular-nums">
                    {backingPitchSemitones > 0 ? `+${backingPitchSemitones}` : backingPitchSemitones} st
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={-5}
                max={5}
                step={1}
                value={backingPitchSemitones}
                onChange={(e) => setBackingPitchSemitones(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700" style={{ fontFamily: "var(--font-khmer)" }}>
                ចំណងជើងបទចម្រៀង (Song Title)
              </label>
              <input
                type="text"
                value={customSongTitle}
                onChange={(e) => setCustomSongTitle(e.target.value)}
                placeholder="ឧ. រាត្រីពន្លឺចន្ទ (ស្រេចចិត្ត)..."
                className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                style={{ fontFamily: "var(--font-khmer)" }}
              />
            </div>
          </div>

          <div className="pt-1">
            <label className="block text-xs font-medium text-slate-700 mb-1" style={{ fontFamily: "var(--font-khmer)" }}>
              ទម្រង់ EQ ឧបករណ៍ភ្លេងសម្រាប់ Backing Track (FFmpeg Instrument Mix EQ)
            </label>
            <select
              value={instrumentProfile}
              onChange={(e) => setInstrumentProfile(e.target.value as InstrumentMixProfile)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
              style={{ fontFamily: "var(--font-khmer)" }}
            >
              {INSTRUMENT_PROFILE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-500">
              Output: 48 kHz Stereo WAV · Limiter -0.4 dB · Zero API Key
            </div>

            <button
              type="button"
              disabled={mixing || !backingFile || !activeVocalSummary.ready}
              onClick={handleMixSong}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {mixing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Disc3 className="w-4 h-4" />
              )}
              {mixing
                ? "កំពុងលាយសំឡេង & សាច់ភ្លេង..."
                : "លាយសំឡេងច្រៀង + សាច់ភ្លេង (Mix Song)"}
            </button>
          </div>
        </div>
      </div>

      {/* Right Column: Finished Song Player & Session Song Library */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900" style={{ fontFamily: "var(--font-khmer)" }}>
              បទចម្រៀងលាយរួចរាល់ (Full Song Output)
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {mixedSongs.length} tracks
            </span>
          </div>

          {activeSong ? (
            <div className="space-y-3">
              <KhmerAudioPlayer
                src={activeSong.url}
                title={activeSong.title}
                subtitle={`ភ្លេង៖ ${activeSong.backingName} · ច្រៀង៖ ${activeSong.vocalName}`}
                downloadName={activeSong.downloadName}
                autoPlay
                onError={(msg) => setError(msg)}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div className="tabular-nums">
                  {formatClock(activeSong.durationSec)} · 48 kHz Stereo WAV · {activeSong.createdAt}
                </div>
                {onAddMixedSongToStoryboard && (
                  <button
                    type="button"
                    onClick={() =>
                      onAddMixedSongToStoryboard({
                        title: activeSong.title,
                        lyrics: activeSong.lyrics,
                        voiceName: activeSong.vocalName,
                        audioUrl: activeSong.url,
                        durationSec: activeSong.durationSec,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Film className="w-3.5 h-3.5" />
                    នាំទៅ Video Storyboard
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="py-10 px-4 text-center bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <Volume2 className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="text-sm font-medium text-slate-700" style={{ fontFamily: "var(--font-khmer)" }}>
                មិនទាន់មានបទចម្រៀងលាយរួចទេ
              </div>
              <div className="text-xs text-slate-500" style={{ fontFamily: "var(--font-khmer)" }}>
                ១. បញ្ចូលសាច់ភ្លេង · ២. បង្កើត ឬជ្រើសសំឡេងច្រៀង · ៣. ចុច Mix Song
              </div>
            </div>
          )}
        </div>

        <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
          <div className="px-6 py-3 bg-slate-50/70 text-xs font-semibold text-slate-700">
            ប្រវត្តិបទចម្រៀងលាយ ({mixedSongs.length})
          </div>
          {mixedSongs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Your mixed Khmer songs will appear here for instant replay &amp; WAV download.
            </div>
          ) : (
            mixedSongs.map((song) => {
              const isCurrent = activeSong?.id === song.id;
              return (
                <div
                  key={song.id}
                  className={`px-6 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                    isCurrent ? "bg-blue-50/60" : "hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSongId(song.id)}
                    className="flex-1 min-w-0 text-left space-y-0.5"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <Play
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isCurrent ? "text-blue-700" : "text-slate-400"
                        }`}
                      />
                      <span className="font-semibold text-slate-900 truncate">
                        {song.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate tabular-nums">
                      {song.backingName} · {formatClock(song.durationSec)} · {song.createdAt}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={song.url}
                      download={song.downloadName}
                      aria-label={`Download ${song.title}`}
                      className="p-1.5 text-slate-500 hover:text-blue-700 rounded"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteMixedSong(song.id)}
                      aria-label="Delete mixed song"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      </div>
    </div>
  );
};
