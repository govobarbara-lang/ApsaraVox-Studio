import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  Loader2,
  Music,
  Play,
  RefreshCw,
  Sliders,
  Trash2,
} from "lucide-react";
import {
  generateMusicTrack,
  type GeneratedMusicTrack,
  type MusicInstrumentLayers,
  type MusicStyleId,
  type MusicalKeyId,
} from "../utils/ttsClient";
import {
  DEFAULT_PERSONALIZE_SIGNATURE,
  type SunoCreateParams,
  type SunoVarietyMode,
} from "../data/sunoStyles";
import { KhmerAudioPlayer } from "./KhmerAudioPlayer";

interface MusicGeneratorPanelProps {
  sunoStyleTags?: string;
  syncedStyleRequest?: {
    tags: string;
    title?: string;
    selectedInstruments?: string[];
    autoGenerate?: boolean;
    version: number;
  } | null;
  sunoParams?: SunoCreateParams;
  onSunoParamsChange?: (next: SunoCreateParams) => void;
  onUseAsBackingTrack: (track: GeneratedMusicTrack) => void;
}

interface MusicStylePreset {
  id: MusicStyleId;
  labelKh: string;
  labelEn: string;
  defaultBpm: number;
  defaultKey: MusicalKeyId;
  defaultPrompt: string;
  layers: MusicInstrumentLayers;
}

const MUSIC_PRESETS: MusicStylePreset[] = [
  {
    id: "khmer_ballad",
    labelKh: "មនោសញ្ចេតនាខ្មែរ",
    labelEn: "Khmer Ballad",
    defaultBpm: 82,
    defaultKey: "C_major",
    defaultPrompt: "បទមនោសញ្ចេតនាខ្មែរ សំឡេងព្យាណូ និងហ្គីតាអាគូស្ទិកកក់ក្តៅ",
    layers: { drums: true, bass: true, chords: true, pluck: true, melody: true, pad: true },
  },
  {
    id: "khmer_romvong",
    labelKh: "រាំវង់ប្រពៃណីសម័យ",
    labelEn: "Khmer Romvong",
    defaultBpm: 112,
    defaultKey: "khmer_pentatonic",
    defaultPrompt: "ភ្លេងរាំវង់ខ្មែរ ប្រើមាត្រដ្ឋានប្រាំកាំ និងចាប៉ី ទ្រ ស្គរ",
    layers: { drums: true, bass: true, chords: true, pluck: true, melody: true, pad: false },
  },
  {
    id: "lofi_chill",
    labelKh: "Lo-Fi លំហែអារម្មណ៍",
    labelEn: "Lo-Fi Chill",
    defaultBpm: 85,
    defaultKey: "F_major",
    defaultPrompt: "ភ្លេង Lo-Fi កាហ្វេពេលព្រឹក Rhodes Piano និងចង្វាក់ស្រាលៗ",
    layers: { drums: true, bass: true, chords: true, pluck: false, melody: true, pad: true },
  },
  {
    id: "modern_pop",
    labelKh: "ប៉ុបសម័យទំនើប",
    labelEn: "Modern Pop",
    defaultBpm: 118,
    defaultKey: "G_major",
    defaultPrompt: "ភ្លេងប៉ុបសម័យ ស្គររស់រវើក Synth Bass និងភ្លេងរីករាយ",
    layers: { drums: true, bass: true, chords: true, pluck: false, melody: true, pad: true },
  },
  {
    id: "acoustic_guitar",
    labelKh: "ហ្គីតាអាគូស្ទិក",
    labelEn: "Acoustic Guitar",
    defaultBpm: 96,
    defaultKey: "G_major",
    defaultPrompt: "ភ្លេងហ្គីតាអាគូស្ទិកលេង Arpeggio ទន់ភ្លន់សម្រាប់ច្រៀង",
    layers: { drums: false, bass: true, chords: true, pluck: true, melody: true, pad: false },
  },
  {
    id: "cinematic",
    labelKh: "វង់ភ្លេងកុនអារម្មណ៍",
    labelEn: "Cinematic",
    defaultBpm: 88,
    defaultKey: "A_minor",
    defaultPrompt: "វង់ភ្លេងកុនអស្ចារ្យ ព្យាណូ វីយូឡុង Strings និងបាសជ្រៅ",
    layers: { drums: true, bass: true, chords: true, pluck: false, melody: true, pad: true },
  },
];

const KEY_OPTIONS: Array<{ id: MusicalKeyId; label: string }> = [
  { id: "C_major", label: "C Major (សប្បាយ / កក់ក្តៅ)" },
  { id: "G_major", label: "G Major (ភ្លឺថ្លា)" },
  { id: "F_major", label: "F Major (រលូន / Chill)" },
  { id: "A_minor", label: "A Minor (មនោសញ្ចេតនា / កម្សត់)" },
  { id: "D_minor", label: "D Minor (ជ្រៅ / ទុក្ខ)" },
  { id: "khmer_pentatonic", label: "Khmer Pentatonic (ប្រាំកាំខ្មែរ)" },
];

const LAYER_ITEMS: Array<{ key: keyof MusicInstrumentLayers; label: string }> = [
  { key: "chords", label: "ព្យាណូ / Chords" },
  { key: "pluck", label: "ហ្គីតា / ចាប៉ី Pluck" },
  { key: "melody", label: "សាច់ភ្លេងនាំមុខ (Lead)" },
  { key: "bass", label: "បាស (Bass)" },
  { key: "drums", label: "ស្គរ & ចង្វាក់ (Drums)" },
  { key: "pad", label: "Strings / Pad" },
];

function mapSelectedInstrumentsToLayers(
  selectedInstruments: string[]
): MusicInstrumentLayers {
  const mapped: MusicInstrumentLayers = {
    drums: false,
    bass: false,
    chords: false,
    pluck: false,
    melody: false,
    pad: false,
  };

  for (const token of selectedInstruments) {
    const t = token.toLowerCase();
    let matchedAny = false;
    if (/piano|rhodes|keys|organ|hammond|b3|chord|accordion|kalimba|marimba|bell/.test(t)) {
      mapped.chords = true;
      matchedAny = true;
    }
    if (/guitar|chapei|khim|roneat|xylophone|dulcimer|lute|harp|pluck|ukulele|banjo|sitar|mandolin|koto|zither|takhe|kong vong|gong|arpeggio/.test(t)) {
      mapped.pluck = true;
      matchedAny = true;
    }
    if (/tro|khloy|flute|sax|violin|lead|melody|trumpet|clarinet|oboe|sralai|brass|horn|trombone|erhu|ocarina|harmonica|whistle|solo|kong vong|arpeggio|bells/.test(t)) {
      mapped.melody = true;
      matchedAny = true;
    }
    if (/bass|808|sub|cello|tuba|double bass|upright bass/.test(t)) {
      mapped.bass = true;
      matchedAny = true;
    }
    if (/drums|kick|snare|percussion|romvong|samphor|chhing|cymbals|beat|vinyl|tabla|cajon|conga|bongo|shaker|tambourine|hi-hat|groove|rhythm|djembe/.test(t)) {
      mapped.drums = true;
      matchedAny = true;
    }
    if (/strings|cello|violin|pad|synth|orchestral|choir|ambient|drone|organ|brass|horn/.test(t)) {
      mapped.pad = true;
      matchedAny = true;
    }
    if (!matchedAny) {
      mapped.melody = true;
      mapped.chords = true;
    }
  }

  if (!Object.values(mapped).some(Boolean)) {
    mapped.chords = true;
    mapped.pluck = true;
    mapped.melody = true;
  }

  return mapped;
}

export const MusicGeneratorPanel: React.FC<MusicGeneratorPanelProps> = ({
  sunoStyleTags,
  syncedStyleRequest,
  sunoParams,
  onSunoParamsChange,
  onUseAsBackingTrack,
}) => {
  const [style, setStyle] = useState<MusicStyleId>("khmer_ballad");
  const [musicalKey, setMusicalKey] = useState<MusicalKeyId>("C_major");
  const [bpm, setBpm] = useState<number>(82);
  const [internalSunoParams, setInternalSunoParams] = useState<SunoCreateParams>({
    durationSec: 24,
    maxMode: false,
    weirdness: 20,
    styleInfluence: 55,
    variety: "balanced",
    personalizeEnabled: true,
    personalizePrompt: DEFAULT_PERSONALIZE_SIGNATURE,
  });
  const activeSunoParams = sunoParams ?? internalSunoParams;
  const updateSunoParams = (patch: Partial<SunoCreateParams>) => {
    const next = { ...activeSunoParams, ...patch };
    if (onSunoParamsChange) {
      onSunoParamsChange(next);
    } else {
      setInternalSunoParams(next);
    }
  };
  const durationSec = activeSunoParams.durationSec;
  const [prompt, setPrompt] = useState<string>(MUSIC_PRESETS[0].defaultPrompt);
  const [layers, setLayers] = useState<MusicInstrumentLayers>(MUSIC_PRESETS[0].layers);
  const [syncedInstruments, setSyncedInstruments] = useState<string[]>([]);

  const sectionRef = useRef<HTMLElement | null>(null);
  const lastAutoGeneratedVersionRef = useRef<number>(0);
  const tapTimesRef = useRef<number[]>([]);

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2400);
    recent.push(now);
    if (recent.length > 6) recent.shift();
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) {
        sum += recent[i] - recent[i - 1];
      }
      const avgMs = sum / (recent.length - 1);
      if (avgMs > 250 && avgMs < 1500) {
        const tappedBpm = Math.min(145, Math.max(60, Math.round(60000 / avgMs)));
        setBpm(tappedBpm);
      }
    }
  };

  const [generating, setGenerating] = useState(false);
  const [soloingLayer, setSoloingLayer] = useState<keyof MusicInstrumentLayers | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<GeneratedMusicTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [loadedToMixerId, setLoadedToMixerId] = useState<string | null>(null);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) ?? tracks[0] ?? null,
    [tracks, activeTrackId]
  );

  const runGenerateTrack = async (overrides?: {
    style?: MusicStyleId;
    musicalKey?: MusicalKeyId;
    bpm?: number;
    prompt?: string;
    layers?: MusicInstrumentLayers;
    title?: string;
  }) => {
    const targetStyle = overrides?.style ?? style;
    const targetKey = overrides?.musicalKey ?? musicalKey;
    const targetBpm = overrides?.bpm ?? bpm;
    const targetPrompt = (overrides?.prompt ?? prompt).trim();
    const targetLayers = overrides?.layers ?? layers;
    const targetPreset =
      MUSIC_PRESETS.find((p) => p.id === targetStyle) ?? MUSIC_PRESETS[0];

    const anyInstrumentOn = Object.values(targetLayers).some(Boolean);
    if (!anyInstrumentOn) {
      setError("សូមបើកឧបករណ៍ភ្លេងយ៉ាងហោចណាស់ ១ ជាមុនសិន។");
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const seed = Math.floor(Math.random() * 900000) + 100000;
      const title = overrides?.title || `${targetPreset.labelKh} · ${targetBpm} BPM`;
      const created = await generateMusicTrack(
        {
          prompt: targetPrompt || targetPreset.defaultPrompt,
          style: targetStyle,
          musicalKey: targetKey,
          bpm: targetBpm,
          durationSec: activeSunoParams.maxMode ? Math.max(48, durationSec) : durationSec,
          seed,
          instruments: targetLayers,
          maxMode: activeSunoParams.maxMode,
          weirdness: activeSunoParams.weirdness,
          styleInfluence: activeSunoParams.styleInfluence,
          variety: activeSunoParams.variety,
          personalize: activeSunoParams.personalizeEnabled
            ? activeSunoParams.personalizePrompt
            : undefined,
        },
        title
      );

      setTracks((prev) => [created, ...prev].slice(0, 12));
      setActiveTrackId(created.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "មិនអាចបង្កើតភ្លេងបានទេ។"
      );
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (!syncedStyleRequest) return;
    const raw = (syncedStyleRequest.tags || "").trim();
    const explicitInst = syncedStyleRequest.selectedInstruments;
    if (!raw && (!explicitInst || explicitInst.length === 0)) {
      setSyncedInstruments([]);
      return;
    }
    const lower = `${raw} ${(explicitInst || []).join(" ")}`.toLowerCase();

    let nextStyle: MusicStyleId = "khmer_ballad";
    if (/khmer|cambodian|romvong|kantrum|tro|chapei|khim|roneat|khloy|takhe|kong vong|samphor|chhing|sralai|folk/.test(lower)) {
      nextStyle = /ballad|slow|intimate|chapei|takhe|mahori/.test(lower) ? "khmer_ballad" : "khmer_romvong";
    } else if (/lofi|lo-fi|rhodes|organ|vinyl|chill|jazz|bossa|bedroom/.test(lower)) {
      nextStyle = "lofi_chill";
    } else if (/pop|dance|house|afrobeat|amapiano|synthwave|motown|k-pop|t-pop|hip hop|trap|funk|rock|arpeggio/.test(lower)) {
      nextStyle = "modern_pop";
    } else if (/acoustic|guitar|ukulele|country|fingerpicking/.test(lower)) {
      nextStyle = "acoustic_guitar";
    } else if (/cinematic|orchestral|opera|aria|gospel|choir|strings|harp|violin|epic/.test(lower)) {
      nextStyle = "cinematic";
    }

    const matchedPreset = MUSIC_PRESETS.find((p) => p.id === nextStyle) ?? MUSIC_PRESETS[0];
    const bpmMatch = lower.match(/\b(\d{2,3})\s*bpm\b/);
    const nextBpm = bpmMatch
      ? Math.min(145, Math.max(60, Number.parseInt(bpmMatch[1], 10)))
      : matchedPreset.defaultBpm;

    let nextKey: MusicalKeyId = matchedPreset.defaultKey;
    if (/minor|sad|melancholy|dark|opera|dread/.test(lower)) nextKey = "A_minor";
    else if (/romvong|khmer|pentatonic|tro|khim|roneat|chapei|khloy|takhe|kong vong|samphor|chhing|sralai/.test(lower)) {
      nextKey = "khmer_pentatonic";
    }

    const syncedLayers: MusicInstrumentLayers =
      explicitInst && explicitInst.length > 0
        ? mapSelectedInstrumentsToLayers(explicitInst)
        : (() => {
            const fallback: MusicInstrumentLayers = { ...matchedPreset.layers };
            if (/piano|rhodes|organ|chords|keys/.test(lower)) fallback.chords = true;
            if (/guitar|ukulele|chapei|khim|takhe|kong vong|roneat|pluck|lute|harp/.test(lower)) fallback.pluck = true;
            if (/strings|cello|violin|pad|synth pads|orchestral/.test(lower)) fallback.pad = true;
            if (/drums|percussion|conga|shaker|samphor|chhing|beat|romvong|pop|rock/.test(lower)) fallback.drums = true;
            if (/flute|khloy|sralai|tro|sax|brass|trumpet|solo|melody/.test(lower)) fallback.melody = true;
            fallback.bass = true;
            return fallback;
          })();

    const nextPrompt =
      raw || (explicitInst && explicitInst.length > 0 ? explicitInst.join(", ") : matchedPreset.defaultPrompt);

    setStyle(nextStyle);
    setBpm(nextBpm);
    setMusicalKey(nextKey);
    setPrompt(nextPrompt);
    setLayers(syncedLayers);
    setSyncedInstruments(explicitInst ? [...explicitInst] : []);

    if (
      syncedStyleRequest.autoGenerate &&
      lastAutoGeneratedVersionRef.current !== syncedStyleRequest.version
    ) {
      lastAutoGeneratedVersionRef.current = syncedStyleRequest.version;
      sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      void runGenerateTrack({
        style: nextStyle,
        musicalKey: nextKey,
        bpm: nextBpm,
        prompt: nextPrompt,
        layers: syncedLayers,
        title: syncedStyleRequest.title,
      });
    }
  }, [syncedStyleRequest?.version]);

  const currentPreset = useMemo(
    () => MUSIC_PRESETS.find((p) => p.id === style) ?? MUSIC_PRESETS[0],
    [style]
  );

  const handleSelectPreset = (preset: MusicStylePreset) => {
    setStyle(preset.id);
    setBpm(preset.defaultBpm);
    setMusicalKey(preset.defaultKey);
    setPrompt(preset.defaultPrompt);
    setLayers({ ...preset.layers });
    setError(null);
  };

  const handleToggleLayer = (key: keyof MusicInstrumentLayers) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSoloLayer = async (key: keyof MusicInstrumentLayers) => {
    setSoloingLayer(key);
    setError(null);
    try {
      const isolatedLayers: MusicInstrumentLayers = {
        drums: false,
        bass: false,
        chords: false,
        pluck: false,
        melody: false,
        pad: false,
        [key]: true,
      };
      const layerLabel = LAYER_ITEMS.find((l) => l.key === key)?.label || key;
      const seed = Math.floor(Math.random() * 900000) + 100000;
      const created = await generateMusicTrack(
        {
          prompt: prompt.trim() || currentPreset.defaultPrompt,
          style,
          musicalKey,
          bpm,
          durationSec: 8,
          seed,
          instruments: isolatedLayers,
        },
        `Solo: ${layerLabel} · ${bpm} BPM`
      );
      setTracks((prev) => [created, ...prev].slice(0, 12));
      setActiveTrackId(created.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "មិនអាចសាកស្តាប់ឧបករណ៍នេះបានទេ។"
      );
    } finally {
      setSoloingLayer(null);
    }
  };

  const handleGenerate = async (_forceNewSeed = false) => {
    await runGenerateTrack();
  };

  const handleDeleteTrack = (id: string) => {
    setTracks((prev) => {
      const target = prev.find((t) => t.id === id);
      if (target?.url.startsWith("blob:")) {
        URL.revokeObjectURL(target.url);
      }
      return prev.filter((t) => t.id !== id);
    });
    if (activeTrackId === id) {
      setActiveTrackId(null);
    }
  };

  const handleSendToBacking = (track: GeneratedMusicTrack) => {
    onUseAsBackingTrack(track);
    setLoadedToMixerId(track.id);
    setTimeout(() => setLoadedToMixerId(null), 2200);
  };

  return (
    <section
      ref={sectionRef}
      className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
    >
      {/* Header */}
      <div className="p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2
            className="text-lg font-bold text-slate-900"
            style={{ fontFamily: "var(--font-khmer)" }}
          >
            បង្កើតភ្លេង និងស្តាប់សាកល្បង (Music Generator &amp; Preview)
          </h2>
          <p
            className="text-xs text-slate-500 mt-1"
            style={{ fontFamily: "var(--font-khmer)" }}
          >
            បង្កើតសាច់ភ្លេង 48 kHz Stereo ភ្លាមៗដោយឥតគិតថ្លៃ (Zero API Key) · ស្តាប់សាកល្បង ទាញយក WAV ឬបញ្ជូនទៅលាយជាមួយសំឡេងច្រៀងខាងក្រោម
          </p>
          {syncedInstruments.length > 0 && (
            <p
              className="text-xs text-blue-700 font-medium mt-1.5 tabular-nums"
              style={{ fontFamily: "var(--font-khmer)" }}
            >
              បានភ្ជាប់ {syncedInstruments.length} ឧបករណ៍ពី Suno: {syncedInstruments.join(", ")}
            </p>
          )}
        </div>

        {sunoStyleTags && (
          <button
            type="button"
            onClick={() => setPrompt(sunoStyleTags)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
            style={{ fontFamily: "var(--font-khmer)" }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            ទាញ Style ពី Suno Tags
          </button>
        )}
      </div>

      {/* Main Two-Column Studio Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Left: Composition Controls */}
        <div className="lg:col-span-7 p-6 space-y-5">
          {/* Style Presets */}
          <div className="space-y-2">
            <label
              className="block text-xs font-semibold text-slate-700"
              style={{ fontFamily: "var(--font-khmer)" }}
            >
              ០១. ជ្រើសរើសស្ទីលភ្លេង (Music Genre &amp; Mood)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {MUSIC_PRESETS.map((preset) => {
                const active = style === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`p-2.5 text-left rounded-lg border transition-colors ${
                      active
                        ? "border-blue-600 bg-blue-50/70 text-blue-950"
                        : "border-slate-200 bg-white hover:bg-slate-50 text-slate-800"
                    }`}
                  >
                    <div
                      className="text-xs font-semibold truncate"
                      style={{ fontFamily: "var(--font-khmer)" }}
                    >
                      {preset.labelKh}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5 tabular-nums">
                      {preset.labelEn} · {preset.defaultBpm} BPM
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prompt / Mood description */}
          <div className="space-y-1.5">
            <label
              className="block text-xs font-semibold text-slate-700"
              style={{ fontFamily: "var(--font-khmer)" }}
            >
              ០២. ពណ៌នាប្រភេទភ្លេងដែលចង់បង្កើត (Prompt / Style Description)
            </label>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="ឧ. ភ្លេងមនោសញ្ចេតនាខ្មែរ ព្យាណូ ហ្គីតា 82 BPM..."
              className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              style={{ fontFamily: "var(--font-khmer)" }}
            />
          </div>

          {/* Key, BPM, Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                className="block text-xs font-medium text-slate-700"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                មាត្រដ្ឋានសំឡេង (Key)
              </label>
              <select
                value={musicalKey}
                onChange={(e) => setMusicalKey(e.target.value as MusicalKeyId)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                {KEY_OPTIONS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  className="font-medium text-slate-700"
                  style={{ fontFamily: "var(--font-khmer)" }}
                >
                  ល្បឿន (Tempo)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleTapTempo}
                    title="ចុចតាមចង្វាក់ភ្លេងដើម្បីកំណត់ BPM ស្វ័យប្រវត្តិ"
                    className="px-1.5 py-0.5 text-[10px] font-medium bg-white border border-slate-200 text-slate-600 rounded hover:text-blue-700 hover:border-blue-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    Tap BPM
                  </button>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {bpm} BPM
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={60}
                max={145}
                step={1}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="w-full accent-blue-700 mt-1"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  className="block text-xs font-medium text-slate-700"
                  style={{ fontFamily: "var(--font-khmer)" }}
                >
                  Duration
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateSunoParams({
                      maxMode: !activeSunoParams.maxMode,
                      durationSec: !activeSunoParams.maxMode
                        ? Math.max(60, durationSec)
                        : Math.min(48, durationSec),
                    })
                  }
                  className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                    activeSunoParams.maxMode
                      ? "bg-blue-700 border-blue-700 text-white"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Max Mode {activeSunoParams.maxMode ? "ON" : "OFF"}
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
                {(activeSunoParams.maxMode ? [24, 36, 48, 60, 90] : [15, 24, 36, 48, 60]).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateSunoParams({ durationSec: sec })}
                    className={`py-1 text-xs font-mono rounded-md transition-colors tabular-nums whitespace-nowrap ${
                      durationSec === sec
                        ? "bg-white text-slate-900 font-semibold shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Suno Create Auto-Sync Controls: Weirdness, Style Influence, Variety, Personalize */}
          <div className="p-3.5 bg-slate-50/70 border border-slate-200 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className="text-xs font-semibold text-slate-800"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                ប៉ារ៉ាម៉ែត្រ Suno Create (ភ្ជាប់ពី SUNO ដោយស្វ័យប្រវត្តិ)
              </span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {activeSunoParams.maxMode ? "Max Mode · " : ""}
                {activeSunoParams.weirdness <= 30
                  ? "Expected results"
                  : activeSunoParams.weirdness <= 65
                  ? "Creative"
                  : "Experimental"}{" "}
                ·{" "}
                {activeSunoParams.styleInfluence < 35
                  ? "Low"
                  : activeSunoParams.styleInfluence <= 70
                  ? "Moderate"
                  : "High"}{" "}
                ·{" "}
                {activeSunoParams.variety === "focused"
                  ? "Focused"
                  : activeSunoParams.variety === "high"
                  ? "High Variety"
                  : "Balanced variety"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Weirdness */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">Weirdness</span>
                  <span className="text-[11px] text-blue-700 font-medium tabular-nums">
                    {activeSunoParams.weirdness <= 30
                      ? "Expected results"
                      : activeSunoParams.weirdness <= 65
                      ? "Creative"
                      : "Experimental"}{" "}
                    ({activeSunoParams.weirdness}%)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={activeSunoParams.weirdness}
                  onChange={(e) =>
                    updateSunoParams({ weirdness: Number(e.target.value) })
                  }
                  className="w-full accent-blue-700"
                />
              </div>

              {/* Style Influence */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">Style Influence</span>
                  <span className="text-[11px] text-blue-700 font-medium tabular-nums">
                    {activeSunoParams.styleInfluence < 35
                      ? "Low"
                      : activeSunoParams.styleInfluence <= 70
                      ? "Moderate"
                      : "High"}{" "}
                    ({activeSunoParams.styleInfluence}%)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={activeSunoParams.styleInfluence}
                  onChange={(e) =>
                    updateSunoParams({ styleInfluence: Number(e.target.value) })
                  }
                  className="w-full accent-blue-700"
                />
              </div>

              {/* Variety */}
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Variety
                </label>
                <select
                  value={activeSunoParams.variety}
                  onChange={(e) =>
                    updateSunoParams({
                      variety: e.target.value as SunoVarietyMode,
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="focused">Focused (Steady groove)</option>
                  <option value="balanced">Balanced variety</option>
                  <option value="high">High variety (Dynamic)</option>
                </select>
              </div>
            </div>

            {/* Personalize */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1 border-t border-slate-200/80">
              <button
                type="button"
                onClick={() =>
                  updateSunoParams({
                    personalizeEnabled: !activeSunoParams.personalizeEnabled,
                  })
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  activeSunoParams.personalizeEnabled
                    ? "bg-blue-50 border-blue-600 text-blue-900"
                    : "bg-white border-slate-200 text-slate-600"
                }`}
              >
                {activeSunoParams.personalizeEnabled && (
                  <Check className="w-3.5 h-3.5 text-blue-700" />
                )}
                Personalize
              </button>
              <input
                type="text"
                value={activeSunoParams.personalizePrompt}
                onChange={(e) =>
                  updateSunoParams({ personalizePrompt: e.target.value })
                }
                disabled={!activeSunoParams.personalizeEnabled}
                placeholder="Warm Cambodian studio vocal tone, soulful phrase endings..."
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          {/* Instrument Layers */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Sliders className="w-3.5 h-3.5 text-slate-500" />
                <span style={{ fontFamily: "var(--font-khmer)" }}>
                  ឧបករណ៍ភ្លេងចូលរួមលេង (Instrument Layers)
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    setLayers({
                      drums: true,
                      bass: true,
                      chords: true,
                      pluck: true,
                      melody: true,
                      pad: true,
                    })
                  }
                  className="text-blue-700 hover:underline font-medium whitespace-nowrap"
                  style={{ fontFamily: "var(--font-khmer)" }}
                >
                  បើកទាំងអស់
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() =>
                    setLayers((prev) => ({ ...prev, melody: false }))
                  }
                  className="text-slate-600 hover:text-slate-900 hover:underline font-medium whitespace-nowrap"
                  style={{ fontFamily: "var(--font-khmer)" }}
                >
                  គ្មាន Lead (សម្រាប់ច្រៀង)
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {LAYER_ITEMS.map((item) => {
                const active = layers[item.key];
                const isSoloing = soloingLayer === item.key;
                return (
                  <div
                    key={item.key}
                    className={`flex items-center rounded-lg border transition-colors ${
                      active
                        ? "border-blue-600 bg-blue-50/70 text-blue-950"
                        : "border-slate-200 bg-white text-slate-500"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleLayer(item.key)}
                      className="flex-1 min-w-0 px-3 py-2 text-xs text-left flex items-center justify-between gap-2"
                      style={{ fontFamily: "var(--font-khmer)" }}
                    >
                      <span className={`truncate ${active ? "font-medium" : ""}`}>
                        {item.label}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                    </button>
                    <button
                      type="button"
                      disabled={generating || soloingLayer !== null}
                      onClick={() => void handleSoloLayer(item.key)}
                      title={`ស្តាប់ឧបករណ៍ ${item.label} ដាច់ដោយឡែក (Solo Preview)`}
                      aria-label={`Solo ${item.label}`}
                      className="px-2.5 py-2 border-l border-slate-200/80 text-slate-500 hover:text-blue-700 hover:bg-blue-50/60 disabled:opacity-40 transition-colors shrink-0 rounded-r-lg"
                    >
                      {isSoloing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500 tabular-nums">
              48 kHz Stereo WAV · FFmpeg Mastered
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {tracks.length > 0 && (
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerate(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  style={{ fontFamily: "var(--font-khmer)" }}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  សាកម៉ូតថ្មី
                </button>
              )}
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerate(false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Music className="w-4 h-4" />
                )}
                {generating
                  ? "កំពុងបង្កើតភ្លេង..."
                  : "បង្កើតភ្លេង & ស្តាប់សាកល្បង"}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Live Preview Player & Generated History */}
        <div className="lg:col-span-5 flex flex-col divide-y divide-slate-200">
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3
                className="text-sm font-semibold text-slate-900"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                ស្តាប់សាកល្បងភ្លេង (Live Music Preview)
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {tracks.length} tracks
              </span>
            </div>

            {activeTrack ? (
              <div className="space-y-3">
                <KhmerAudioPlayer
                  key={activeTrack.id}
                  src={activeTrack.url}
                  title={activeTrack.title}
                  subtitle={`${activeTrack.musicalKey.replace(/_/g, " ")} · ${activeTrack.durationSec.toFixed(0)}s${activeTrack.instrumentsLabel ? ` · ${activeTrack.instrumentsLabel}` : ""}`}
                  downloadName={activeTrack.downloadName}
                  autoPlay
                  onError={(msg) => setError(msg)}
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 tabular-nums">
                    48 kHz Stereo · Seed #{activeTrack.seed}
                  </span>

                  <button
                    type="button"
                    onClick={() => handleSendToBacking(activeTrack)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  >
                    {loadedToMixerId === activeTrack.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Music className="w-3.5 h-3.5" />
                    )}
                    {loadedToMixerId === activeTrack.id
                      ? "បានបញ្ជូនទៅ Step 01!"
                      : "ប្រើជាសាច់ភ្លេងច្រៀង (Step 01)"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-10 px-4 text-center bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <Music className="w-6 h-6 text-slate-400 mx-auto" />
                <div
                  className="text-sm font-medium text-slate-700"
                  style={{ fontFamily: "var(--font-khmer)" }}
                >
                  មិនទាន់មានភ្លេងបង្កើតថ្មីនៅឡើយទេ
                </div>
                <div
                  className="text-xs text-slate-500"
                  style={{ fontFamily: "var(--font-khmer)" }}
                >
                  ជ្រើសរើសស្ទីលភ្លេង ហើយចុច «បង្កើតភ្លេង &amp; ស្តាប់សាកល្បង» ដើម្បីស្តាប់ភ្លាមៗ
                </div>
              </div>
            )}
          </div>

          {/* Generated Tracks History */}
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto flex-1">
            <div
              className="px-6 py-2.5 bg-slate-50/70 text-xs font-semibold text-slate-700"
              style={{ fontFamily: "var(--font-khmer)" }}
            >
              ភ្លេងដែលទើបបង្កើត ({tracks.length})
            </div>
            {tracks.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Generated instrumental tracks will appear here for instant replay &amp; WAV export.
              </div>
            ) : (
              tracks.map((track) => {
                const isCurrent = activeTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    className={`px-6 py-3 flex items-center justify-between gap-3 transition-colors ${
                      isCurrent ? "bg-blue-50/60" : "hover:bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveTrackId(track.id)}
                      className="flex-1 min-w-0 text-left space-y-0.5"
                    >
                      <div className="flex items-center gap-2 text-xs">
                        <Play
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isCurrent ? "text-blue-700" : "text-slate-400"
                          }`}
                        />
                        <span
                          className="font-semibold text-slate-900 truncate"
                          style={{ fontFamily: "var(--font-khmer)" }}
                        >
                          {track.title}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate tabular-nums">
                        {track.instrumentsLabel ? `${track.instrumentsLabel} · ` : ""}
                        {track.durationSec.toFixed(0)}s · {track.createdAt}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={track.url}
                        download={track.downloadName}
                        aria-label={`Download ${track.title}`}
                        className="p-1.5 text-slate-500 hover:text-blue-700 rounded"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteTrack(track.id)}
                        aria-label="Delete generated track"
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
    </section>
  );
};
