import type { StoryboardScene } from "../data/unifiedCatalog";

const KHMER_DIGITS = ["សូន្យ", "មួយ", "ពីរ", "បី", "បួន", "ប្រាំ", "ប្រាំមួយ", "ប្រាំពីរ", "ប្រាំបី", "ប្រាំបួន"];
const KHMER_TENS: Record<number, string> = {
  1: "ដប់",
  2: "ម្ភៃ",
  3: "សាមសិប",
  4: "សែសិប",
  5: "ហាសិប",
  6: "ហុកសិប",
  7: "ចិតសិប",
  8: "ប៉ែតសិប",
  9: "កៅសិប",
};

const KHMER_NUM_MAP: Record<string, string> = {
  "០": "0",
  "១": "1",
  "២": "2",
  "៣": "3",
  "៤": "4",
  "៥": "5",
  "៦": "6",
  "៧": "7",
  "៨": "8",
  "៩": "9",
};

export function integerToKhmerWords(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n);
  if (n === 0) return KHMER_DIGITS[0];

  const intVal = Math.floor(n);
  if (intVal < 10) return KHMER_DIGITS[intVal];
  if (intVal < 100) {
    const tens = Math.floor(intVal / 10);
    const ones = intVal % 10;
    return ones === 0 ? KHMER_TENS[tens] : `${KHMER_TENS[tens]}${KHMER_DIGITS[ones]}`;
  }
  if (intVal < 1000) {
    const hundreds = Math.floor(intVal / 100);
    const rem = intVal % 100;
    const prefix = `${KHMER_DIGITS[hundreds]}រយ`;
    return rem === 0 ? prefix : `${prefix}${integerToKhmerWords(rem)}`;
  }
  if (intVal < 10000) {
    const thousands = Math.floor(intVal / 1000);
    const rem = intVal % 1000;
    const prefix = `${KHMER_DIGITS[thousands]}ពាន់`;
    return rem === 0 ? prefix : `${prefix}${integerToKhmerWords(rem)}`;
  }
  if (intVal < 100000) {
    const tenThousands = Math.floor(intVal / 10000);
    const rem = intVal % 10000;
    const prefix = `${KHMER_DIGITS[tenThousands]}ម៉ឺន`;
    return rem === 0 ? prefix : `${prefix}${integerToKhmerWords(rem)}`;
  }
  if (intVal < 1000000) {
    const hundredThousands = Math.floor(intVal / 100000);
    const rem = intVal % 100000;
    const prefix = `${KHMER_DIGITS[hundredThousands]}សែន`;
    return rem === 0 ? prefix : `${prefix}${integerToKhmerWords(rem)}`;
  }
  if (intVal < 1000000000) {
    const millions = Math.floor(intVal / 1000000);
    const rem = intVal % 1000000;
    const prefix = `${integerToKhmerWords(millions)}លាន`;
    return rem === 0 ? prefix : `${prefix}${integerToKhmerWords(rem)}`;
  }
  return String(intVal);
}

/**
 * Normalize Latin/Khmer numbers, percentages, and technical audio units into spoken Khmer words
 * as recommended by the VoxCPM2 Khmer TTS guide.
 */
export function normalizeKhmerText(input: string): string {
  let out = input.replace(/[០-៩]/g, (ch) => KHMER_NUM_MAP[ch] ?? ch);

  // Convert percentage numbers like 100% or 12.5%
  out = out.replace(/(\d+(?:\.\d+)?)\s*%/g, (_m, numStr: string) => {
    if (numStr.includes(".")) {
      const [whole, dec] = numStr.split(".");
      const decWords = dec
        .split("")
        .map((d) => KHMER_DIGITS[Number(d)] ?? d)
        .join("");
      return `${integerToKhmerWords(Number(whole))}ចុច${decWords}ភាគរយ`;
    }
    return `${integerToKhmerWords(Number(numStr))}ភាគរយ`;
  });

  // Convert common audio/compute units
  out = out.replace(/(\d+)\s*kHz\b/gi, (_m, n: string) => `${integerToKhmerWords(Number(n))}គីឡូហឺត`);
  out = out.replace(/(\d+)\s*Hz\b/gi, (_m, n: string) => `${integerToKhmerWords(Number(n))}ហឺត`);
  out = out.replace(/(\d+)\s*GB\b/gi, (_m, n: string) => `${integerToKhmerWords(Number(n))}ជីហ្គាបៃ`);
  out = out.replace(/(\d+)\s*fps\b/gi, (_m, n: string) => `${integerToKhmerWords(Number(n))}ហ្វ្រេមក្នុងមួយវិនាទី`);

  // Convert decimal numbers like 3.11 or 4.5
  out = out.replace(/\b(\d+)\.(\d+)\b/g, (_m, whole: string, dec: string) => {
    const decWords = dec
      .split("")
      .map((d) => KHMER_DIGITS[Number(d)] ?? d)
      .join("");
    return `${integerToKhmerWords(Number(whole))}ចុច${decWords}`;
  });

  // Convert standalone integers (up to 9 digits)
  out = out.replace(/\b\d{1,9}\b/g, (numStr) => integerToKhmerWords(Number(numStr)));

  return out;
}

/**
 * Exact TypeScript port of split_khmer_sentences() from khmer_tts.py.
 */
export function splitKhmerSentences(text: string, maxChars = 180): string[] {
  const cleaned = text.replace(/\r\n?/g, "\n").trim();
  if (!cleaned) return [];

  // Split on ellipsis or sentence-ending punctuation (។ ៕ ? ! ; newline)
  const rawParts: string[] = [];
  let start = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === "." && cleaned.slice(i, i + 3) === "...") {
      let endDots = i + 3;
      while (cleaned[endDots] === ".") endDots++;
      const segment = cleaned.slice(start, i).trim();
      if (segment) rawParts.push(segment);
      i = endDots - 1;
      start = endDots;
      continue;
    }
    if ("។៕?!;\n".includes(ch)) {
      const segment = cleaned.slice(start, i + 1).trim();
      if (segment) rawParts.push(segment);
      start = i + 1;
    }
  }
  const tail = cleaned.slice(start).trim();
  if (tail) rawParts.push(tail);

  const chunks: string[] = [];
  let buffer = "";

  for (const part of rawParts) {
    if (!part) continue;
    if (part.length > maxChars) {
      if (buffer) {
        chunks.push(buffer);
        buffer = "";
      }
      const tokens = part.split(/([\s\u200b]+)/);
      let sub = "";
      for (const token of tokens) {
        if (sub.length + token.length <= maxChars) {
          sub += token;
        } else {
          if (sub.trim()) chunks.push(sub.trim());
          sub = token.trim();
          while (sub.length > maxChars) {
            chunks.push(sub.slice(0, maxChars));
            sub = sub.slice(maxChars);
          }
        }
      }
      if (sub.trim()) chunks.push(sub.trim());
      continue;
    }

    const candidate = buffer ? `${buffer} ${part}`.trim() : part;
    if (candidate.length <= maxChars) {
      buffer = candidate;
    } else {
      if (buffer) chunks.push(buffer);
      buffer = part;
    }
  }

  if (buffer) chunks.push(buffer);
  return chunks;
}

export function stripSpeechCueTags(text: string): string {
  return text
    .replace(/<(?:breath|laugh|gasp|sigh|cry|sob)>/gi, "")
    .replace(/\|[^|]+\|/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatSrtTime(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(totalMs / 3_600_000);
  const rem1 = totalMs % 3_600_000;
  const minutes = Math.floor(rem1 / 60_000);
  const rem2 = rem1 % 60_000;
  const secs = Math.floor(rem2 / 1000);
  const ms = rem2 % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function estimateSpeechDurationSec(text: string): number {
  const clean = stripSpeechCueTags(text);
  if (!clean) return 1.0;
  const hasKhmer = /[\u1780-\u17FF]/.test(clean);
  const charsPerSec = hasKhmer ? 13.5 : 15.0;
  return Math.max(1.2, Number((clean.length / charsPerSec).toFixed(2)));
}

export function buildSrtFromScenes(scenes: StoryboardScene[]): string {
  let cursor = 0;
  const blocks: string[] = [];

  scenes.forEach((scene, idx) => {
    const cleanText = stripSpeechCueTags(scene.text);
    const audioDur = scene.measuredDurationSec ?? estimateSpeechDurationSec(cleanText);
    const pauseSec = Math.max(0, Number(scene.pause_ms || 0)) / 1000;
    const start = cursor;
    const end = cursor + audioDur;
    blocks.push(
      `${idx + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${cleanText}`
    );
    cursor += audioDur + pauseSec;
  });

  return blocks.join("\n\n") + (blocks.length ? "\n" : "");
}

export type PhraseSplitMode = "clause" | "sentence" | "lyric_line" | "char_limit";

export interface PhraseSegment {
  id: string;
  text: string;
  startSec?: number;
  endSec?: number;
  durationSec?: number;
  audioUrl?: string;
  source?: "text" | "audio" | "mic" | "srt";
}

const KHMER_CLAUSE_CONNECTORS = [
  "ម្យ៉ាងវិញទៀត",
  "ទោះបីជា",
  "បន្ទាប់មក",
  "ដូច្នេះហើយ",
  "ដូច្នេះ",
  "ប៉ុន្តែ",
  "ពីព្រោះ",
  "ព្រោះថា",
  "ព្រោះ",
  "ដើម្បី",
  "នៅពេល",
  "ចំណែក",
  "រួចហើយ",
  "ជាពិសេស",
  "ហើយក៏",
  "ហើយ",
  "ទោះបី",
  "ឬក៏",
];

/**
 * Segment Khmer & mixed text into grapheme/word tokens without ever slicing
 * inside a Khmer consonant cluster, subscript (coeng), or vowel sign.
 */
export function segmentKhmerWords(text: string): string[] {
  if (!text) return [];
  const IntlWithSeg = Intl as unknown as {
    Segmenter?: new (
      locale: string,
      options: { granularity: "word" | "grapheme" }
    ) => { segment: (input: string) => Iterable<{ segment: string }> };
  };
  if (typeof IntlWithSeg.Segmenter === "function") {
    try {
      const seg = new IntlWithSeg.Segmenter("km", { granularity: "word" });
      const tokens: string[] = [];
      for (const item of seg.segment(text)) {
        if (item.segment) tokens.push(item.segment);
      }
      if (tokens.length > 0) return tokens;
    } catch {
      // fallback below
    }
  }
  return text.split(/([\s\u200b]+)/).filter(Boolean);
}

function wrapLongKhmerUnit(unit: string, maxChars: number): string[] {
  const clean = unit.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const tokens = segmentKhmerWords(clean);
  const out: string[] = [];
  let current = "";

  for (const tok of tokens) {
    if ((current + tok).trim().length <= maxChars) {
      current += tok;
    } else {
      if (current.trim()) {
        out.push(current.trim());
      }
      current = tok.trimStart();
      while (current.length > maxChars) {
        // Prefer grapheme boundary if a single huge token still exceeds maxChars
        const IntlWithSeg = Intl as unknown as {
          Segmenter?: new (
            locale: string,
            options: { granularity: "grapheme" }
          ) => { segment: (input: string) => Iterable<{ segment: string }> };
        };
        if (typeof IntlWithSeg.Segmenter === "function") {
          const gSeg = new IntlWithSeg.Segmenter("km", { granularity: "grapheme" });
          let piece = "";
          let consumed = 0;
          for (const g of gSeg.segment(current)) {
            if (piece.length + g.segment.length > maxChars && piece.length > 0) break;
            piece += g.segment;
            consumed += g.segment.length;
          }
          out.push(piece.trim());
          current = current.slice(consumed).trimStart();
        } else {
          out.push(current.slice(0, maxChars).trim());
          current = current.slice(maxChars).trimStart();
        }
      }
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

function splitAtClauseConnectors(sentence: string, minBeforeSplit = 18): string[] {
  let working = sentence.trim();
  if (!working) return [];

  // Break on commas, Khmer khan/kolon, or explicit <breath> markers first
  working = working
    .replace(/\s*<breath>\s*/gi, "\n")
    .replace(/([,៖])\s*/g, "$1\n");

  const prelimLines = working
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const results: string[] = [];
  const connectorRegex = new RegExp(
    `(${KHMER_CLAUSE_CONNECTORS.join("|")})`,
    "g"
  );

  for (const line of prelimLines) {
    if (line.length <= minBeforeSplit * 2) {
      results.push(line);
      continue;
    }

    const parts: string[] = [];
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    connectorRegex.lastIndex = 0;

    while ((match = connectorRegex.exec(line)) !== null) {
      const idx = match.index;
      // Only break before a conjunction if enough content precedes it
      if (idx - lastIdx >= minBeforeSplit) {
        const prevSlice = line.slice(lastIdx, idx).trim();
        if (prevSlice.length >= minBeforeSplit) {
          parts.push(prevSlice);
          lastIdx = idx;
        }
      }
    }
    const tail = line.slice(lastIdx).trim();
    if (tail) parts.push(tail);
    results.push(...parts);
  }

  return results;
}

/**
 * Smart Khmer & multilingual phrase splitter supporting:
 * - "clause": natural spoken/reading phrases (punctuation + Khmer conjunctions + word wrapping)
 * - "sentence": full sentence boundaries (។ ៕ ? ! ; ... newline)
 * - "lyric_line": song lyric lines, section markers, <breath>, and rhythmic phrasing
 * - "char_limit": tight character ceiling using Intl.Segmenter("km") word boundaries
 */
export function splitKhmerPhrases(
  text: string,
  options?: {
    mode?: PhraseSplitMode;
    maxChars?: number;
    normalizeNumbers?: boolean;
  }
): string[] {
  const mode = options?.mode ?? "clause";
  const maxChars = Math.max(30, Math.min(320, options?.maxChars ?? 95));
  const raw = options?.normalizeNumbers ? normalizeKhmerText(text) : text;
  const cleaned = raw.replace(/\r\n?/g, "\n").trim();
  if (!cleaned) return [];

  if (mode === "lyric_line") {
    const rawLines = cleaned
      .replace(/\s*<breath>\s*/gi, "\n")
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    const out: string[] = [];
    for (const line of rawLines) {
      // Keep [Verse], [Chorus], etc. attached or as clean structural cue if standalone
      if (/^\[[^\]]+\]$/.test(line)) {
        out.push(line);
        continue;
      }
      const subSentences = splitKhmerSentences(line, Math.max(maxChars, 140));
      for (const s of subSentences) {
        out.push(...wrapLongKhmerUnit(s, maxChars));
      }
    }
    return out;
  }

  // Extract sentence-level units first (keeping punctuation intact)
  const sentenceUnits: string[] = [];
  let start = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === "." && cleaned.slice(i, i + 3) === "...") {
      let endDots = i + 3;
      while (cleaned[endDots] === ".") endDots++;
      const seg = cleaned.slice(start, endDots).trim();
      if (seg) sentenceUnits.push(seg);
      i = endDots - 1;
      start = endDots;
      continue;
    }
    if ("។៕?!;\n".includes(ch)) {
      const seg = cleaned.slice(start, i + 1).trim();
      if (seg) sentenceUnits.push(seg);
      start = i + 1;
    }
  }
  const tail = cleaned.slice(start).trim();
  if (tail) sentenceUnits.push(tail);

  if (mode === "sentence") {
    return sentenceUnits.flatMap((s) => wrapLongKhmerUnit(s, maxChars));
  }

  if (mode === "char_limit") {
    const out: string[] = [];
    let buf = "";
    for (const unit of sentenceUnits) {
      if (unit.length > maxChars) {
        if (buf) {
          out.push(buf);
          buf = "";
        }
        out.push(...wrapLongKhmerUnit(unit, maxChars));
        continue;
      }
      const candidate = buf ? `${buf} ${unit}` : unit;
      if (candidate.length <= maxChars) {
        buf = candidate;
      } else {
        if (buf) out.push(buf);
        buf = unit;
      }
    }
    if (buf) out.push(buf);
    return out;
  }

  // Default: "clause" mode — break by punctuation & Khmer conjunctions, merge tiny fragments
  const rawClauses = sentenceUnits.flatMap((s) =>
    splitAtClauseConnectors(s, Math.min(20, Math.floor(maxChars * 0.25)))
  );

  const wrapped = rawClauses.flatMap((c) => wrapLongKhmerUnit(c, maxChars));
  const merged: string[] = [];
  for (const clause of wrapped) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      clause.length < 14 &&
      prev.length + 1 + clause.length <= maxChars
    ) {
      merged[merged.length - 1] = `${prev} ${clause}`;
    } else {
      merged.push(clause);
    }
  }
  return merged;
}

/**
 * Split a single phrase roughly in half on a clean Khmer word boundary.
 */
export function splitPhraseInHalf(text: string): [string, string] | null {
  const clean = text.trim();
  if (clean.length < 6) return null;
  const tokens = segmentKhmerWords(clean);
  if (tokens.length < 2) {
    const mid = Math.floor(clean.length / 2);
    return [clean.slice(0, mid).trim(), clean.slice(mid).trim()];
  }
  const target = clean.length / 2;
  let acc = "";
  let splitIdx = 1;
  let bestDiff = Infinity;
  for (let i = 0; i < tokens.length - 1; i++) {
    acc += tokens[i];
    const diff = Math.abs(acc.length - target);
    if (diff < bestDiff && acc.trim().length > 0) {
      bestDiff = diff;
      splitIdx = i + 1;
    }
  }
  const left = tokens.slice(0, splitIdx).join("").trim();
  const right = tokens.slice(splitIdx).join("").trim();
  if (!left || !right) return null;
  return [left, right];
}

export function parseSrtTimeToSec(rawTime: string): number {
  const clean = rawTime.trim().replace(",", ".");
  const parts = clean.split(":").map((p) => Number.parseFloat(p));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

export function parseSrtToPhrases(
  srtContent: string
): Array<{ text: string; startSec: number; endSec: number; durationSec: number }> {
  const normalized = srtContent.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const blocks = normalized.split(/\n{2,}/);
  const items: Array<{ text: string; startSec: number; endSec: number; durationSec: number }> = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0 || /^WEBVTT/i.test(lines[0])) continue;
    const timeLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeLineIdx < 0) continue;
    const [rawStart, rawEnd] = lines[timeLineIdx].split("-->").map((s) => s.trim().split(/\s+/)[0]);
    const startSec = parseSrtTimeToSec(rawStart);
    const endSec = Math.max(startSec + 0.2, parseSrtTimeToSec(rawEnd));
    const text = lines
      .slice(timeLineIdx + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (text) {
      items.push({
        text,
        startSec: Number(startSec.toFixed(2)),
        endSec: Number(endSec.toFixed(2)),
        durationSec: Number((endSec - startSec).toFixed(2)),
      });
    }
  }
  return items;
}

export function phrasesToSrt(
  phrases: Array<{ text: string; startSec?: number; endSec?: number; durationSec?: number }>,
  pauseSec = 0.25
): string {
  let cursor = 0;
  const blocks: string[] = [];

  phrases.forEach((p, idx) => {
    const cleanText = stripSpeechCueTags(p.text) || p.text.trim();
    if (!cleanText) return;
    const hasExact =
      typeof p.startSec === "number" &&
      typeof p.endSec === "number" &&
      p.endSec > p.startSec;
    const estDur = p.durationSec ?? estimateSpeechDurationSec(cleanText);
    const start = hasExact ? p.startSec! : cursor;
    const end = hasExact ? p.endSec! : cursor + estDur;
    blocks.push(
      `${blocks.length + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${cleanText}`
    );
    cursor = end + pauseSec;
  });

  return blocks.join("\n\n") + (blocks.length ? "\n" : "");
}

export function phrasesToVoxCpmLyrics(phrases: string[], insertBreath = true): string {
  const cleaned = phrases.map((p) => p.trim()).filter(Boolean);
  if (!insertBreath) return cleaned.join("\n");
  return cleaned
    .map((line, idx) => {
      if (/^\[[^\]]+\]$/.test(line)) return line;
      if (idx === cleaned.length - 1 || /<breath>\s*$/i.test(line)) return line;
      return `${line} <breath>`;
    })
    .join("\n");
}

