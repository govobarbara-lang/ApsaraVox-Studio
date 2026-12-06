import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUp,
  AudioLines,
  Check,
  Copy,
  FileAudio,
  FileText,
  Film,
  Loader2,
  Mic,
  MicOff,
  Music,
  Play,
  Plus,
  Scissors,
  Sparkles,
  Split,
  Square,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import {
  EMOTION_MODES,
  VOICE_PRESETS,
  type ApsaraVoice,
  type BreathLevel,
  type EmotionKey,
  type PresetKey,
} from "../data/unifiedCatalog";
import {
  estimateSpeechDurationSec,
  normalizeKhmerText,
  parseSrtToPhrases,
  phrasesToSrt,
  phrasesToVoxCpmLyrics,
  splitKhmerPhrases,
  splitPhraseInHalf,
  type PhraseSegment,
  type PhraseSplitMode,
} from "../utils/khmerUtils";
import {
  formatTtsErrorMessage,
  splitAudioIntoPhrases,
  synthesizeKhmerPreview,
  type SessionVocalClip,
} from "../utils/ttsClient";
import { KhmerAudioPlayer } from "./KhmerAudioPlayer";

interface PhraseStudioViewProps {
  voices: ApsaraVoice[];
  sharedVocals: SessionVocalClip[];
  onSaveVocalClip: (clip: SessionVocalClip) => void;
  onSendPhrasesToMixer: (lyrics: string, suggestedTitle?: string) => void;
  onExportChunksToStoryboard: (
    chunks: string[],
    voiceName: string,
    preset: PresetKey
  ) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SAMPLE_TEXT_PRESETS: Array<{
  id: string;
  label: string;
  mode: PhraseSplitMode;
  text: string;
}> = [
  {
    id: "nospace",
    label: "អត្ថបទខ្មែរគ្មានដកឃ្លា",
    mode: "clause",
    text: "សួស្តីអ្នកទាំងអស់គ្នាថ្ងៃនេះខ្ញុំសូមបង្ហាញពីរបៀបប្រើប្រាស់កម្មវិធីស្តាប់និងបំបែកអត្ថបទតាមឃ្លាស្វ័យប្រវត្តិដោយឥតគិតថ្លៃហើយវាអាចកាត់ចែកឃ្លាសំឡេងបានយ៉ាងត្រឹមត្រូវព្រោះប្រព័ន្ធស្គាល់ពាក្យខ្មែរនិងចន្លោះដកដង្ហើមដោយស្វ័យប្រវត្តិ។",
  },
  {
    id: "story",
    label: "រឿងនិទាន & សន្ទនា",
    mode: "clause",
    text: "កាលពីព្រេងនាយ នៅក្នុងភូមិដ៏ស្ងប់ស្ងាត់មួយ ក្បែរជើងភ្នំដងរែក មានតាចាស់ម្នាក់ដែលចូលចិត្តនិទានរឿងឱ្យក្មេងៗស្តាប់រាល់ល្ងាច។ ប៉ុន្តែថ្ងៃមួយ ភ្លៀងបានធ្លាក់ខ្លាំង ហើយខ្យល់បក់ល្ហើយៗ ធ្វើឱ្យគ្រប់គ្នាអង្គុយជុំវិញភ្លើងដើម្បីស្តាប់សំនៀងនិទានដ៏ផ្អែមល្ហែម។",
  },
  {
    id: "lyrics",
    label: "ទំនុកចម្រៀង SUNO",
    mode: "lyric_line",
    text: "[Verse 1]\nរាត្រីនេះខ្យល់បក់ល្ហើយៗ <breath>\nក្រោមពន្លឺចន្ទថ្លាត្រចង់\nបេះដូងច្រៀងបំពេរថ្លៃដោយក្តីស្រឡាញ់ដ៏ផ្អែមល្ហែម\n[Chorus]\nសំនៀងភ្លេងបន្លឺឡើងក្រោមតំណក់ភ្លៀង <breath>\nទោះពេលវេលាផ្លាស់ប្តូរ ក៏បេះដូងនៅតែនឹកជានិច្ច",
  },
  {
    id: "news",
    label: "ព័ត៌មាន & លេខ 2026",
    mode: "sentence",
    text: "ព័ត៌មានបច្ចេកវិទ្យាថ្ងៃទី 6 ខែធ្នូ ឆ្នាំ 2026៖ កញ្ចប់ផលិតសំឡេងខ្មែរ ApsaraVox កម្រិត 48 kHz ដំណើរការ 100% ដោយមិនចាំបាច់បង់ថ្លៃ API ឡើយ! អ្នកអាចបំបែកអត្ថបទ ឬសំឡេងជាឃ្លាខ្លីៗ ដើម្បីផលិតវីដេអូ និងចម្រៀងបានភ្លាមៗ។",
  },
];

function formatMiniClock(sec?: number): string {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec < 0) return "--:--";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
}

export const PhraseStudioView: React.FC<PhraseStudioViewProps> = ({
  voices,
  sharedVocals,
  onSaveVocalClip,
  onSendPhrasesToMixer,
  onExportChunksToStoryboard,
}) => {
  const [inputMode, setInputMode] = useState<"text" | "audio" | "mic">("text");

  // Text splitter state
  const [rawText, setRawText] = useState(SAMPLE_TEXT_PRESETS[0].text);
  const [splitMode, setSplitMode] = useState<PhraseSplitMode>("clause");
  const [maxChars, setMaxChars] = useState<number>(85);
  const [autoNormalizeDigits, setAutoNormalizeDigits] = useState<boolean>(true);

  // Audio splitter state
  const [sourceAudioFile, setSourceAudioFile] = useState<File | null>(null);
  const [sourceAudioUrl, setSourceAudioUrl] = useState<string | null>(null);
  const [noiseDb, setNoiseDb] = useState<number>(-30);
  const [minSilenceSec, setMinSilenceSec] = useState<number>(0.35);
  const [minPhraseSec, setMinPhraseSec] = useState<number>(0.55);
  const [splittingAudio, setSplittingAudio] = useState<boolean>(false);
  const [audioAnalyzeNote, setAudioAnalyzeNote] = useState<string | null>(null);
  const [isDraggingAudio, setIsDraggingAudio] = useState<boolean>(false);

  // Microphone live listen & recording state
  const [micLang, setMicLang] = useState<"km-KH" | "en-US">("km-KH");
  const [isListeningMic, setIsListeningMic] = useState<boolean>(false);
  const [interimTranscript, setInterimTranscript] = useState<string>("");
  const [isRecordingAudio, setIsRecordingAudio] = useState<boolean>(false);
  const [micNote, setMicNote] = useState<string | null>(null);

  // Voice synthesis settings
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(
    () =>
      voices.find((v) => v.ageGroup === "singer")?.name ||
      voices[0]?.name ||
      "Sota"
  );
  const [selectedPreset, setSelectedPreset] = useState<PresetKey>("storyteller");
  const [selectedEmotion, setSelectedEmotion] = useState<EmotionKey>("natural");
  const [breathLevel, setBreathLevel] = useState<BreathLevel>("natural");

  // Phrase timeline & playback queue state
  const [phrases, setPhrases] = useState<PhraseSegment[]>(() =>
    splitKhmerPhrases(SAMPLE_TEXT_PRESETS[0].text, {
      mode: "clause",
      maxChars: 85,
      normalizeNumbers: true,
    }).map((t, i) => ({
      id: `phr_${Date.now()}_${i}`,
      text: t,
      durationSec: estimateSpeechDurationSec(t),
      source: "text",
    }))
  );
  const [playingPhraseId, setPlayingPhraseId] = useState<string | null>(null);
  const [synthesizingPhraseId, setSynthesizingPhraseId] = useState<string | null>(null);
  const [isPlayingQueue, setIsPlayingQueue] = useState<boolean>(false);
  const [copiedSrt, setCopiedSrt] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const queueAbortRef = useRef<boolean>(false);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);

  const selectedVoiceObj = useMemo(
    () => voices.find((v) => v.name === selectedVoiceName) || voices[0],
    [voices, selectedVoiceName]
  );

  const speechApiSupported = useMemo(() => {
    if (typeof window === "undefined") return false;
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  useEffect(() => {
    return () => {
      if (playerRef.current) {
        playerRef.current.pause();
        playerRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const totalDurationSec = useMemo(
    () =>
      phrases.reduce(
        (sum, p) => sum + (p.durationSec ?? estimateSpeechDurationSec(p.text)),
        0
      ),
    [phrases]
  );

  const stopAllPlayback = () => {
    queueAbortRef.current = true;
    setIsPlayingQueue(false);
    setPlayingPhraseId(null);
    if (playerRef.current) {
      playerRef.current.pause();
      playerRef.current.onended = null;
      playerRef.current.onerror = null;
    }
  };

  const handleRunTextSplit = (
    overrideText?: string,
    overrideMode?: PhraseSplitMode
  ) => {
    stopAllPlayback();
    setErrorMsg(null);
    const targetText = overrideText ?? rawText;
    const targetMode = overrideMode ?? splitMode;
    const parts = splitKhmerPhrases(targetText, {
      mode: targetMode,
      maxChars,
      normalizeNumbers: autoNormalizeDigits,
    });
    setPhrases(
      parts.map((t, i) => ({
        id: `phr_${Date.now()}_${i}`,
        text: t,
        durationSec: estimateSpeechDurationSec(t),
        source: "text",
      }))
    );
  };

  const handleSelectAudioFile = (file: File) => {
    stopAllPlayback();
    setErrorMsg(null);
    setAudioAnalyzeNote(null);
    if (sourceAudioUrl && sourceAudioUrl.startsWith("blob:")) {
      URL.revokeObjectURL(sourceAudioUrl);
    }
    setSourceAudioFile(file);
    setSourceAudioUrl(URL.createObjectURL(file));
  };

  const handleLoadSharedClip = async (clip: SessionVocalClip) => {
    setErrorMsg(null);
    try {
      let blob = clip.blob;
      if (!blob) {
        const r = await fetch(clip.url);
        if (!r.ok) throw new Error("មិនអាចទាញយកឯកសារសំឡេងបានទេ។");
        blob = await r.blob();
      }
      const f = new File([blob], clip.filename || `${clip.id}.wav`, {
        type: blob.type || "audio/wav",
      });
      handleSelectAudioFile(f);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed loading clip.");
    }
  };

  const handleAnalyzeAudioPhrases = async (overrideFile?: File) => {
    const fileToAnalyze = overrideFile || sourceAudioFile;
    if (!fileToAnalyze) {
      setErrorMsg("សូមជ្រើសរើស ឬថតសំឡេងជាមុនសិន មុនពេលវិភាគបំបែកឃ្លា។");
      return;
    }
    stopAllPlayback();
    setSplittingAudio(true);
    setErrorMsg(null);
    setAudioAnalyzeNote(null);

    try {
      const res = await splitAudioIntoPhrases({
        file: fileToAnalyze,
        filename: fileToAnalyze.name,
        noiseDb,
        minSilenceSec,
        minPhraseSec,
        paddingSec: 0.08,
      });

      const existingTexts = phrases.map((p) => p.text.trim()).filter(Boolean);
      const nextPhrases: PhraseSegment[] = res.phrases.map((seg, idx) => ({
        id: `aud_${Date.now()}_${idx}`,
        text:
          existingTexts.length === res.phrases.length
            ? existingTexts[idx]
            : `ឃ្លាសំឡេងទី ${seg.index} (${formatMiniClock(seg.startSec)} – ${formatMiniClock(seg.endSec)})`,
        startSec: seg.startSec,
        endSec: seg.endSec,
        durationSec: seg.durationSec,
        audioUrl: seg.audioUrl,
        source: "audio",
      }));

      setPhrases(nextPhrases);
      setAudioAnalyzeNote(
        `វិភាគរួចរាល់ · ប្រវែងសរុប ${res.durationSec.toFixed(1)}s · រកឃើញចន្លោះស្ងាត់ ${res.silenceCount} កន្លែង · បំបែកបាន ${nextPhrases.length} ឃ្លា`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "មិនអាចវិភាគបំបែកឃ្លាសំឡេងបានទេ។"
      );
    } finally {
      setSplittingAudio(false);
    }
  };

  const handleImportTextOrSrt = async (file: File) => {
    const text = await file.text();
    const isSrt =
      /\.srt$|\.vtt$/i.test(file.name) || /\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(text);

    if (isSrt) {
      const parsed = parseSrtToPhrases(text);
      if (parsed.length === 0) {
        setErrorMsg("មិនមានទិន្នន័យឃ្លាត្រឹមត្រូវក្នុងឯកសារ SRT នេះទេ។");
        return;
      }
      setPhrases((prev) => {
        // If audio slices already exist with same or close count, align SRT text onto audio slices
        const hasAudioSlices = prev.some((p) => p.source === "audio" && p.audioUrl);
        if (hasAudioSlices) {
          return prev.map((seg, idx) => ({
            ...seg,
            text: parsed[idx]?.text || seg.text,
          }));
        }
        return parsed.map((item, idx) => ({
          id: `srt_${Date.now()}_${idx}`,
          text: item.text,
          startSec: item.startSec,
          endSec: item.endSec,
          durationSec: item.durationSec,
          source: "srt",
        }));
      });
      setRawText(parsed.map((p) => p.text).join("\n"));
      setErrorMsg(null);
    } else {
      setRawText(text);
      handleRunTextSplit(text);
    }
  };

  const handleStartSpeechRecognition = () => {
    setErrorMsg(null);
    setMicNote(null);
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const RecognitionCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      setErrorMsg(
        "កម្មវិធីរុករកនេះមិនគាំទ្រ Live Speech Recognition ទេ — សូមប្រើប៊ូតុង «ថតសំឡេងមីក្រូ → បំបែកឃ្លា FFmpeg» ខាងក្រោមជំនួសវិញ!"
      );
      return;
    }

    try {
      const rec = new RecognitionCtor();
      rec.lang = micLang;
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const r = event.results[i];
          const transcript = r[0]?.transcript?.trim() || "";
          if (!transcript) continue;
          if (r.isFinal) {
            const subPhrases = splitKhmerPhrases(transcript, {
              mode: "clause",
              maxChars,
              normalizeNumbers: autoNormalizeDigits,
            });
            setPhrases((prev) => [
              ...prev,
              ...subPhrases.map((text, idx) => ({
                id: `mic_${Date.now()}_${idx}`,
                text,
                durationSec: estimateSpeechDurationSec(text),
                source: "mic" as const,
              })),
            ]);
            setRawText((prev) => (prev ? `${prev}\n${transcript}` : transcript));
          } else {
            interim += `${transcript} `;
          }
        }
        setInterimTranscript(interim.trim());
      };

      rec.onerror = (ev) => {
        setIsListeningMic(false);
        setInterimTranscript("");
        if (ev?.error && ev.error !== "no-speech" && ev.error !== "aborted") {
          setErrorMsg(`មីក្រូហ្វូន Speech Recognition មានបញ្ហា (${ev.error}) — អ្នកអាចប្រើ «ថតសំឡេង → បំបែកឃ្លា FFmpeg» បាន។`);
        }
      };

      rec.onend = () => {
        setIsListeningMic(false);
        setInterimTranscript("");
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListeningMic(true);
      setMicNote(`កំពុងស្តាប់ផ្ទាល់ (${micLang === "km-KH" ? "ភាសាខ្មែរ" : "English"})...`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Cannot start microphone.");
    }
  };

  const handleStopSpeechRecognition = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListeningMic(false);
    setInterimTranscript("");
  };

  const handleToggleMicRecording = async () => {
    setErrorMsg(null);
    if (isRecordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingAudio(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size > 100) {
          const recFile = new File([blob], `mic_recording_${Date.now()}.webm`, {
            type: blob.type,
          });
          handleSelectAudioFile(recFile);
          setInputMode("audio");
          await handleAnalyzeAudioPhrases(recFile);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
      setMicNote("កំពុងថតសំឡេង... ចុចឈប់ថត ដើម្បីបំបែកតាមឃ្លាស្វ័យប្រវត្តិ (FFmpeg)");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `មិនអាចបើកមីក្រូហ្វូនបានទេ: ${err.message}`
          : "មិនអាចបើកមីក្រូហ្វូនបានទេ។"
      );
    }
  };

  const ensurePhraseAudioUrl = async (
    phrase: PhraseSegment,
    forceResynthesize = false
  ): Promise<string> => {
    if (phrase.audioUrl && !forceResynthesize) {
      return phrase.audioUrl;
    }
    const cleanText = phrase.text.trim();
    if (!cleanText) {
      throw new Error("ឃ្លានេះមិនទាន់មានអត្ថបទសម្រាប់បង្កើតសំឡេងទេ។");
    }

    setSynthesizingPhraseId(phrase.id);
    try {
      const textToSpeak = autoNormalizeDigits ? normalizeKhmerText(cleanText) : cleanText;
      const { url, blob } = await synthesizeKhmerPreview({
        text: textToSpeak,
        voice: selectedVoiceObj,
        preset: selectedPreset,
        emotion: selectedEmotion,
        breathLevel,
        conversationalMode: true,
      });

      setPhrases((prev) =>
        prev.map((item) =>
          item.id === phrase.id
            ? {
                ...item,
                audioUrl: url,
                durationSec: item.durationSec ?? estimateSpeechDurationSec(cleanText),
              }
            : item
        )
      );

      onSaveVocalClip({
        id: `phrase_${phrase.id}_${Date.now()}`,
        title: `ឃ្លា: ${cleanText.slice(0, 32)}`,
        voiceName: selectedVoiceObj?.name || selectedVoiceName,
        text: textToSpeak,
        url,
        blob,
        filename: `${(selectedVoiceObj?.name || "voice").replace(/[^a-zA-Z0-9_-]/g, "_")}_phrase.wav`,
        createdAt: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      });

      return url;
    } finally {
      setSynthesizingPhraseId((curr) => (curr === phrase.id ? null : curr));
    }
  };

  const playUrlAndAwaitEnd = (url: string, phraseId: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (playerRef.current) {
        playerRef.current.pause();
      }
      const audio = new Audio(url);
      playerRef.current = audio;
      setPlayingPhraseId(phraseId);

      audio.onended = () => {
        setPlayingPhraseId((curr) => (curr === phraseId ? null : curr));
        resolve();
      };
      audio.onerror = () => {
        setPlayingPhraseId((curr) => (curr === phraseId ? null : curr));
        reject(new Error("មិនអាចចាក់សំឡេងឃ្លានេះបានទេ។"));
      };
      audio.play().catch((err) => {
        setPlayingPhraseId((curr) => (curr === phraseId ? null : curr));
        reject(err);
      });
    });
  };

  const handlePlaySinglePhrase = async (
    phrase: PhraseSegment,
    forceResynthesize = false
  ) => {
    if (playingPhraseId === phrase.id && !forceResynthesize) {
      stopAllPlayback();
      return;
    }
    stopAllPlayback();
    setErrorMsg(null);
    try {
      const url = await ensurePhraseAudioUrl(phrase, forceResynthesize);
      await playUrlAndAwaitEnd(url, phrase.id);
    } catch (err) {
      setErrorMsg(formatTtsErrorMessage(err, "ស្តាប់ឃ្លា"));
    }
  };

  const handlePlayAllSequentially = async () => {
    if (isPlayingQueue) {
      stopAllPlayback();
      return;
    }
    if (phrases.length === 0) return;

    stopAllPlayback();
    queueAbortRef.current = false;
    setIsPlayingQueue(true);
    setErrorMsg(null);

    try {
      for (const p of phrases) {
        if (queueAbortRef.current) break;
        const url = await ensurePhraseAudioUrl(p, false);
        if (queueAbortRef.current) break;
        await playUrlAndAwaitEnd(url, p.id);
      }
    } catch (err) {
      if (!queueAbortRef.current) {
        setErrorMsg(formatTtsErrorMessage(err, "ស្តាប់បន្តបន្ទាប់"));
      }
    } finally {
      setIsPlayingQueue(false);
      setPlayingPhraseId(null);
    }
  };

  const handleUpdatePhraseText = (id: string, nextText: string) => {
    setPhrases((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              text: nextText,
              // Keep detected audio slice if source was audio; clear stale TTS cache if source was text
              audioUrl: p.source === "audio" ? p.audioUrl : undefined,
              durationSec:
                p.source === "audio"
                  ? p.durationSec
                  : estimateSpeechDurationSec(nextText),
            }
          : p
      )
    );
  };

  const handleSplitPhraseInTwo = (idx: number) => {
    const target = phrases[idx];
    if (!target) return;
    const split = splitPhraseInHalf(target.text);
    if (!split) return;
    const [left, right] = split;

    const midTime =
      typeof target.startSec === "number" && typeof target.endSec === "number"
        ? Number(((target.startSec + target.endSec) / 2).toFixed(2))
        : undefined;

    const leftSeg: PhraseSegment = {
      id: `${target.id}_a_${Date.now()}`,
      text: left,
      startSec: target.startSec,
      endSec: midTime,
      durationSec:
        typeof target.startSec === "number" && typeof midTime === "number"
          ? Number(Math.max(0.2, midTime - target.startSec).toFixed(2))
          : estimateSpeechDurationSec(left),
      source: target.source === "audio" ? "text" : target.source,
    };

    const rightSeg: PhraseSegment = {
      id: `${target.id}_b_${Date.now()}`,
      text: right,
      startSec: midTime,
      endSec: target.endSec,
      durationSec:
        typeof midTime === "number" && typeof target.endSec === "number"
          ? Number(Math.max(0.2, target.endSec - midTime).toFixed(2))
          : estimateSpeechDurationSec(right),
      source: target.source === "audio" ? "text" : target.source,
    };

    setPhrases((prev) => [...prev.slice(0, idx), leftSeg, rightSeg, ...prev.slice(idx + 1)]);
  };

  const handleMergeUp = (idx: number) => {
    if (idx <= 0 || idx >= phrases.length) return;
    const prevSeg = phrases[idx - 1];
    const currSeg = phrases[idx];
    const mergedText = `${prevSeg.text.trim()} ${currSeg.text.trim()}`.trim();
    const merged: PhraseSegment = {
      id: prevSeg.id,
      text: mergedText,
      startSec: prevSeg.startSec,
      endSec: currSeg.endSec,
      durationSec:
        typeof prevSeg.startSec === "number" && typeof currSeg.endSec === "number"
          ? Number((currSeg.endSec - prevSeg.startSec).toFixed(2))
          : estimateSpeechDurationSec(mergedText),
      source: "text",
    };
    setPhrases((prev) => [...prev.slice(0, idx - 1), merged, ...prev.slice(idx + 1)]);
  };

  const handleDeletePhrase = (id: string) => {
    if (playingPhraseId === id) stopAllPlayback();
    setPhrases((prev) => prev.filter((p) => p.id !== id));
  };

  const handleAddBlankPhrase = () => {
    const newId = `phr_new_${Date.now()}`;
    setPhrases((prev) => [
      ...prev,
      {
        id: newId,
        text: "ឃ្លាថ្មី...",
        durationSec: 1.5,
        source: "text",
      },
    ]);
  };

  const handleExportSrt = () => {
    const srt = phrasesToSrt(phrases, 0.2);
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "apsaravox_phrases.srt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportTxt = () => {
    const txt = phrases.map((p) => p.text.trim()).filter(Boolean).join("\n");
    const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "apsaravox_phrases.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopySrt = async () => {
    const srt = phrasesToSrt(phrases, 0.2);
    await navigator.clipboard.writeText(srt);
    setCopiedSrt(true);
    setTimeout(() => setCopiedSrt(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Input Sources (Text / Audio Silence Split / Live Mic) & Voice Settings */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {/* Mode Switcher */}
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              ប្រភពស្តាប់ & បំបែកឃ្លា
            </h2>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              0 API · 48 kHz
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setInputMode("text")}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inputMode === "text"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              អត្ថបទ / ទំនុក
            </button>
            <button
              type="button"
              onClick={() => setInputMode("audio")}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inputMode === "audio"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <AudioLines className="w-3.5 h-3.5" />
              សំឡេង / ចម្រៀង
            </button>
            <button
              type="button"
              onClick={() => setInputMode("mic")}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inputMode === "mic"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              និយាយផ្ទាល់
            </button>
          </div>
        </div>

        {/* Mode 1: Text & Lyrics Smart Auto-Splitter */}
        {inputMode === "text" && (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                គំរូអត្ថបទរហ័ស
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {SAMPLE_TEXT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setRawText(preset.text);
                      setSplitMode(preset.mode);
                      handleRunTextSplit(preset.text, preset.mode);
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="បិទភ្ជាប់អត្ថបទខ្មែរ អត្ថបទគ្មានដកឃ្លា ឬទំនុកច្រៀងនៅទីនេះ..."
              className="w-full px-3.5 py-3 text-sm leading-relaxed bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              style={{ fontFamily: "var(--font-khmer)" }}
            />

            <div className="space-y-3">
              <div>
                <div className="text-xs font-medium text-slate-600 mb-1.5">
                  របៀបបំបែកតាមឃ្លា (Split Mode)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "clause", label: "តាមឃ្លាធម្មជាតិ (Clause)" },
                      { id: "sentence", label: "តាមប្រយោគ (។ ? !)" },
                      { id: "lyric_line", label: "តាមបន្ទាត់ចម្រៀង (<breath>)" },
                      { id: "char_limit", label: "តាមប្រវែងតួអក្សរ" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSplitMode(m.id);
                        handleRunTextSplit(rawText, m.id);
                      }}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors whitespace-nowrap truncate ${
                        splitMode === m.id
                          ? "bg-blue-50 border-blue-600 text-blue-800"
                          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label className="text-xs font-medium text-slate-600 whitespace-nowrap">
                  ប្រវែងអតិបរមាក្នុង ១ ឃ្លា
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={40}
                    max={220}
                    step={5}
                    value={maxChars}
                    onChange={(e) => setMaxChars(Number(e.target.value))}
                    className="w-28 accent-blue-700"
                  />
                  <span className="text-xs font-mono text-slate-700 tabular-nums w-16 text-right">
                    {maxChars} តួ
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoNormalizeDigits}
                  onChange={(e) => setAutoNormalizeDigits(e.target.checked)}
                  className="rounded accent-blue-700"
                />
                បម្លែងលេខ &amp; ខ្នាត (2026, 48 kHz, 100%) ជាពាក្យខ្មែរស្វ័យប្រវត្តិ
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={!rawText.trim()}
                  onClick={() => handleRunTextSplit()}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Split className="w-3.5 h-3.5" />
                  បំបែកអត្ថបទតាមឃ្លាស្វ័យប្រវត្តិ
                </button>

                <button
                  type="button"
                  onClick={() => srtInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  នាំចូល .TXT / .SRT
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mode 2: Audio / Song Silence Detection & Phrase Splitter */}
        {inputMode === "audio" && (
          <div className="p-5 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingAudio(true);
              }}
              onDragLeave={() => setIsDraggingAudio(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingAudio(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) handleSelectAudioFile(dropped);
              }}
              onClick={() => audioInputRef.current?.click()}
              className={`border border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
                isDraggingAudio
                  ? "border-blue-600 bg-blue-50/60"
                  : "border-slate-300 bg-slate-50 hover:bg-slate-100/70"
              }`}
            >
              <FileAudio className="w-6 h-6 mx-auto text-blue-700 mb-2" />
              <div className="text-xs font-semibold text-slate-800">
                {sourceAudioFile
                  ? sourceAudioFile.name
                  : "អូសដាក់ ឬចុចជ្រើសរើសឯកសារសំឡេង (MP3 / WAV / M4A)"}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                ប្រព័ន្ធនឹងស្តាប់វិភាគចន្លោះស្ងាត់ដោយ FFmpeg ហើយកាត់បំបែកឃ្លា 48 kHz ដោយស្វ័យប្រវត្តិ
              </div>
            </div>

            {sharedVocals.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-600">
                  ឬជ្រើសរើសសំឡេងដែលបានបង្កើតក្នុងវគ្គនេះ ({sharedVocals.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sharedVocals.slice(0, 4).map((clip) => (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => handleLoadSharedClip(clip)}
                      className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 transition-colors truncate max-w-[190px]"
                    >
                      {clip.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {sourceAudioUrl && (
              <KhmerAudioPlayer
                src={sourceAudioUrl}
                title={sourceAudioFile?.name || "សំឡេងដើម"}
                downloadName={sourceAudioFile?.name || "source_audio.wav"}
              />
            )}

            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-600">
                  កម្រិតចាប់សំឡេងស្ងាត់ (Threshold)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={-45}
                    max={-15}
                    step={1}
                    value={noiseDb}
                    onChange={(e) => setNoiseDb(Number(e.target.value))}
                    className="w-24 accent-blue-700"
                  />
                  <span className="text-xs font-mono tabular-nums text-slate-700 w-14 text-right">
                    {noiseDb} dB
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-600">
                  ចន្លោះស្ងាត់អប្បបរមា (Silence Gap)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0.15}
                    max={1.5}
                    step={0.05}
                    value={minSilenceSec}
                    onChange={(e) => setMinSilenceSec(Number(e.target.value))}
                    className="w-24 accent-blue-700"
                  />
                  <span className="text-xs font-mono tabular-nums text-slate-700 w-14 text-right">
                    {minSilenceSec.toFixed(2)}s
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-600">
                  ប្រវែងឃ្លាខ្លីបំផុត (Min Phrase)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0.25}
                    max={2.0}
                    step={0.05}
                    value={minPhraseSec}
                    onChange={(e) => setMinPhraseSec(Number(e.target.value))}
                    className="w-24 accent-blue-700"
                  />
                  <span className="text-xs font-mono tabular-nums text-slate-700 w-14 text-right">
                    {minPhraseSec.toFixed(2)}s
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={splittingAudio || !sourceAudioFile}
                onClick={() => handleAnalyzeAudioPhrases()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                {splittingAudio ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <AudioLines className="w-3.5 h-3.5" />
                )}
                {splittingAudio
                  ? "កំពុងស្តាប់ & បំបែកឃ្លា..."
                  : "ស្តាប់វិភាគ & បំបែកឃ្លាសំឡេង"}
              </button>

              <button
                type="button"
                onClick={() => srtInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                ភ្ជាប់អត្ថបទ .SRT
              </button>
            </div>

            {audioAnalyzeNote && (
              <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 tabular-nums">
                {audioAnalyzeNote}
              </div>
            )}
          </div>
        )}

        {/* Mode 3: Live Microphone Dictation + FFmpeg Record Split */}
        {inputMode === "mic" && (
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600">
                ភាសាស្តាប់ផ្ទាល់តាមមីក្រូហ្វូន
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setMicLang("km-KH")}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    micLang === "km-KH"
                      ? "bg-blue-50 border-blue-600 text-blue-800"
                      : "bg-white border-slate-200 text-slate-700"
                  }`}
                >
                  ភាសាខ្មែរ (km-KH)
                </button>
                <button
                  type="button"
                  onClick={() => setMicLang("en-US")}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    micLang === "en-US"
                      ? "bg-blue-50 border-blue-600 text-blue-800"
                      : "bg-white border-slate-200 text-slate-700"
                  }`}
                >
                  English (en-US)
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={!speechApiSupported}
                onClick={
                  isListeningMic
                    ? handleStopSpeechRecognition
                    : handleStartSpeechRecognition
                }
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  isListeningMic
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-40"
                }`}
              >
                {isListeningMic ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    បញ្ឈប់ការស្តាប់មីក្រូ (Live Text Split)
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    ចាប់ផ្តើមនិយាយ → បំបែកអត្ថបទតាមឃ្លាភ្លាមៗ
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleToggleMicRecording}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  isRecordingAudio
                    ? "bg-amber-600 border-amber-700 text-white hover:bg-amber-700"
                    : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                }`}
              >
                {isRecordingAudio ? (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    ឈប់ថត &amp; បំបែកឃ្លាដោយ FFmpeg ភ្លាម
                  </>
                ) : (
                  <>
                    <AudioLines className="w-3.5 h-3.5" />
                    ថតសំឡេងមីក្រូ → បំបែកឃ្លាសំឡេង FFmpeg
                  </>
                )}
              </button>
            </div>

            {interimTranscript && (
              <div
                className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700"
                style={{ fontFamily: "var(--font-khmer)" }}
              >
                {interimTranscript}
              </div>
            )}

            {micNote && (
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                {micNote}
              </div>
            )}
          </div>
        )}

        {/* Voice Settings for Listening to Phrases via VoxCPM2 48 kHz */}
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              សំឡេងស្តាប់ឃ្លា (VoxCPM2)
            </label>
            <select
              value={selectedVoiceName}
              onChange={(e) => setSelectedVoiceName(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              style={{ fontFamily: "var(--font-khmer)" }}
            >
              {voices.map((v) => (
                <option key={v.id} value={v.name}>
                  {v.name} ({v.gender === "female" ? "ស្រី" : "ប្រុស"})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              ទឹកដមអារម្មណ៍ (Emotion)
            </label>
            <select
              value={selectedEmotion}
              onChange={(e) => setSelectedEmotion(e.target.value as EmotionKey)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              style={{ fontFamily: "var(--font-khmer)" }}
            >
              {(Object.keys(EMOTION_MODES) as EmotionKey[]).map((ek) => (
                <option key={ek} value={ek}>
                  {EMOTION_MODES[ek].khmerLabel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              ស្ទីលនិយាយ (Preset)
            </label>
            <select
              value={selectedPreset}
              onChange={(e) => setSelectedPreset(e.target.value as PresetKey)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              {(Object.keys(VOICE_PRESETS) as PresetKey[]).map((key) => (
                <option key={key} value={key}>
                  {VOICE_PRESETS[key].khmerLabel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              ខ្យល់ដង្ហើម (Breathiness)
            </label>
            <select
              value={breathLevel}
              onChange={(e) => setBreathLevel(e.target.value as BreathLevel)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="subtle">តិចៗ (Subtle)</option>
              <option value="natural">ធម្មជាតិ (Natural)</option>
              <option value="expressive">ច្បាស់មានអារម្មណ៍ (Expressive)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Right: Split Phrases List, Listen Controls & Exports */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {/* Top Action Bar */}
        <div className="p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              បញ្ជីឃ្លាដែលបានបំបែក ({phrases.length})
            </h2>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {phrases.length} ឃ្លា · ~{totalDurationSec.toFixed(1)}s សរុប · 48 kHz WAV
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={phrases.length === 0}
              onClick={handlePlayAllSequentially}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                isPlayingQueue
                  ? "bg-red-600 text-white hover:bg-red-700"
                  : "bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-40"
              }`}
            >
              {isPlayingQueue ? (
                <>
                  <Square className="w-3.5 h-3.5" />
                  បញ្ឈប់ការស្តាប់
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  ស្តាប់ទាំងអស់តាមឃ្លា
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleAddBlankPhrase}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              ថែមឃ្លា
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="px-5 py-3 bg-red-50 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Phrases Timeline */}
        <div className="p-5 space-y-3 max-h-[540px] overflow-y-auto">
          {phrases.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="text-sm font-medium text-slate-700">
                មិនទាន់មានឃ្លាដែលបានបំបែកនៅឡើយទេ
              </div>
              <div className="text-xs text-slate-500">
                សូមបញ្ចូលអត្ថបទ ផ្ទុកឯកសារសំឡេង ឬនិយាយតាមមីក្រូហ្វូននៅខាងឆ្វេង ដើម្បីចាប់ផ្តើម។
              </div>
            </div>
          ) : (
            phrases.map((phrase, idx) => {
              const isPlaying = playingPhraseId === phrase.id;
              const isSynth = synthesizingPhraseId === phrase.id;
              const cleanLen = phrase.text.trim().length;
              const timeText =
                typeof phrase.startSec === "number" && typeof phrase.endSec === "number"
                  ? `${formatMiniClock(phrase.startSec)} – ${formatMiniClock(phrase.endSec)} · ${(phrase.durationSec ?? 0).toFixed(1)}s`
                  : `~${(phrase.durationSec ?? estimateSpeechDurationSec(phrase.text)).toFixed(1)}s`;

              return (
                <div
                  key={phrase.id}
                  className={`p-3.5 rounded-lg border transition-colors space-y-2.5 ${
                    isPlaying
                      ? "bg-blue-50/50 border-blue-600"
                      : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-mono text-slate-500 tabular-nums">
                      #{String(idx + 1).padStart(2, "0")} · {timeText} · {cleanLen} តួ
                      {phrase.audioUrl ? " · មានសំឡេង" : ""}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isSynth}
                        onClick={() => handlePlaySinglePhrase(phrase, false)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          isPlaying
                            ? "bg-blue-700 text-white"
                            : "bg-white border border-slate-200 text-blue-700 hover:bg-blue-50"
                        } disabled:opacity-50`}
                      >
                        {isSynth ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : isPlaying ? (
                          <Square className="w-3 h-3" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                        {isPlaying ? "ឈប់" : "ស្តាប់"}
                      </button>

                      {phrase.audioUrl && (
                        <button
                          type="button"
                          disabled={isSynth}
                          onClick={() => handlePlaySinglePhrase(phrase, true)}
                          title="បង្កើតសំឡេងខ្មែរ VoxCPM2 ថ្មីតាមអត្ថបទឃ្លានេះ"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <Sparkles className="w-3 h-3" />
                          អានថ្មី
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={cleanLen < 6}
                        onClick={() => handleSplitPhraseInTwo(idx)}
                        title="បំបែកឃ្លានេះជា ២ ឃ្លា"
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        <Scissors className="w-3 h-3" />
                        ចែក ២
                      </button>

                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => handleMergeUp(idx)}
                          title="ផ្គុំចូលឃ្លាខាងលើ"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
                        >
                          <ArrowUp className="w-3 h-3" />
                          ផ្គុំ
                        </button>
                      )}

                      {phrase.audioUrl && (
                        <a
                          href={phrase.audioUrl}
                          download={`phrase_${String(idx + 1).padStart(2, "0")}.wav`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
                        >
                          <ArrowDownToLine className="w-3 h-3" />
                          WAV
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeletePhrase(phrase.id)}
                        aria-label="លុបឃ្លា"
                        className="inline-flex items-center p-1 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={phrase.text}
                    onChange={(e) => handleUpdatePhraseText(phrase.id, e.target.value)}
                    className="w-full px-3 py-2 text-sm leading-relaxed bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    style={{ fontFamily: "var(--font-khmer)" }}
                  />
                </div>
              );
            })
          )}
        </div>

        {/* Export & Studio Routing Actions */}
        <div className="p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={phrases.length === 0}
              onClick={handleExportSrt}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Export .SRT
            </button>

            <button
              type="button"
              disabled={phrases.length === 0}
              onClick={handleExportTxt}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Export .TXT
            </button>

            <button
              type="button"
              disabled={phrases.length === 0}
              onClick={handleCopySrt}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedSrt ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedSrt ? "ចម្លងរួច" : "Copy SRT"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={phrases.length === 0}
              onClick={() =>
                onSendPhrasesToMixer(
                  phrasesToVoxCpmLyrics(
                    phrases.map((p) => p.text),
                    true
                  ),
                  phrases[0]?.text.slice(0, 40)
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Music className="w-3.5 h-3.5" />
              ផ្ញើទៅបង្កើតភ្លេង &amp; ចម្រៀង
            </button>

            <button
              type="button"
              disabled={phrases.length === 0}
              onClick={() =>
                onExportChunksToStoryboard(
                  phrases.map((p) => p.text).filter(Boolean),
                  selectedVoiceName,
                  selectedPreset
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Film className="w-3.5 h-3.5" />
              ផ្ញើទៅ Storyboard
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac,.flac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleSelectAudioFile(f);
          e.target.value = "";
        }}
      />

      <input
        ref={srtInputRef}
        type="file"
        accept=".txt,.srt,.vtt,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportTextOrSrt(f);
          e.target.value = "";
        }}
      />
    </div>
  );
};
