import type { BreathLevel, EmotionKey } from "./unifiedCatalog";

export type SunoStyleCategory =
  | "suno_live"
  | "khmer_fusion"
  | "ballad"
  | "upbeat"
  | "lofi_acoustic"
  | "cinematic";

export interface SunoMixPreset {
  vocalVolume: number;
  musicVolume: number;
  vocalDelaySec: number;
  fadeOutSec: number;
  reverb: boolean;
  autoDuck: boolean;
}

export interface SunoStyleItem {
  id: string;
  title: string;
  tags: string;
  displayTags?: string;
  section?: string;
  audioUrl?: string;
  sourceUrl?: string;
  category: SunoStyleCategory;
  source: "suno_live" | "suno_curated";
  recommendedVoiceName: string;
  recommendedEmotion: EmotionKey;
  recommendedBreath: BreathLevel;
  mixPreset: SunoMixPreset;
}

export function deriveAutoConfigFromSunoTags(tags: string): {
  category: SunoStyleCategory;
  recommendedVoiceName: string;
  recommendedEmotion: EmotionKey;
  recommendedBreath: BreathLevel;
  mixPreset: SunoMixPreset;
} {
  const lower = tags.toLowerCase();

  const isMale =
    /\b(?:male|man|boy|baritone|tenor|rap|hip[\s-]?hop|rock|gritty|bassline|crooner)\b/.test(
      lower
    ) && !/\b(?:female|woman|soprano|alto|girl)\b/.test(lower);
  const isSad =
    /sad|melancholy|heartbreak|tragic|slow|ballad|minor|emo|soul|intimate|tender|cry/.test(
      lower
    );
  const isWhisper = /whisper|breathy|hushed|bedroom|close-mic|soft vocal/.test(lower);
  const isUpbeat =
    /pop|dance|house|afrobeat|amapiano|garage|synth|funk|disco|edm|upbeat|trap|punk|rock|motown|k-pop|t-pop|115 bpm|118 bpm|120 bpm|128 bpm|130 bpm/.test(
      lower
    );
  const isLofiAcoustic =
    /lofi|lo-fi|acoustic|folk|guitar|piano|jazz|chill|ambient|minimalist|bossa|country/.test(
      lower
    );
  const isCinematic =
    /cinematic|orchestral|epic|film|choir|new age|microtonal|brass|strings|opera|aria|gospel/.test(
      lower
    );
  const isKhmer = /khmer|cambodian|kantrum|romvong|pinpeat|tro|chapei|khim/.test(lower);

  let category: SunoStyleCategory = "upbeat";
  if (isKhmer) category = "khmer_fusion";
  else if (isCinematic) category = "cinematic";
  else if (isLofiAcoustic && !isUpbeat) category = "lofi_acoustic";
  else if (isSad) category = "ballad";

  let recommendedVoiceName = "Bopha Chan (បុប្ផាចន្ទ)";
  if (isMale) {
    recommendedVoiceName = isUpbeat
      ? "Ratanak (រតនៈ)"
      : isSad
      ? "Sovannarath (សុវណ្ណរ័ត្ន)"
      : "Vannak (វណ្ណៈ)";
  } else {
    recommendedVoiceName = isUpbeat
      ? "Champa (ចំប៉ា)"
      : isLofiAcoustic || isWhisper
      ? "Malis Meas (ម្លិះមាស)"
      : "Bopha Chan (បុប្ផាចន្ទ)";
  }

  const recommendedEmotion: EmotionKey = isWhisper
    ? "whisper_secret"
    : "singing_sweet";

  const recommendedBreath: BreathLevel =
    isUpbeat && !isWhisper ? "natural" : "expressive";

  let mixPreset: SunoMixPreset = {
    vocalVolume: 1.2,
    musicVolume: 0.38,
    vocalDelaySec: 1.5,
    fadeOutSec: 2.5,
    reverb: true,
    autoDuck: true,
  };

  if (isUpbeat) {
    mixPreset = {
      vocalVolume: 1.25,
      musicVolume: 0.45,
      vocalDelaySec: 2.0,
      fadeOutSec: 2.0,
      reverb: true,
      autoDuck: true,
    };
  } else if (isLofiAcoustic) {
    mixPreset = {
      vocalVolume: 1.15,
      musicVolume: 0.34,
      vocalDelaySec: 1.5,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    };
  } else if (isCinematic) {
    mixPreset = {
      vocalVolume: 1.25,
      musicVolume: 0.42,
      vocalDelaySec: 2.5,
      fadeOutSec: 3.5,
      reverb: true,
      autoDuck: true,
    };
  }

  return {
    category,
    recommendedVoiceName,
    recommendedEmotion,
    recommendedBreath,
    mixPreset,
  };
}

export const CURATED_SUNO_STYLES: SunoStyleItem[] = [
  {
    id: "suno_khmer_ballad",
    title: "Khmer Romantic Ballad · មនោសញ្ចេតនា",
    tags: "khmer pop ballad, warm acoustic guitar, soft piano, tender female vocals, emotional, 82 BPM",
    category: "khmer_fusion",
    source: "suno_curated",
    recommendedVoiceName: "Bopha Chan (បុប្ផាចន្ទ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.2,
      musicVolume: 0.36,
      vocalDelaySec: 2.0,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_khmer_male_soul",
    title: "Khmer Soulful Male Ballad · ប្រុសស្រទន់",
    tags: "cambodian slow jam, R&B piano, lush strings, warm male tenor vocals, intimate, 78 BPM",
    category: "khmer_fusion",
    source: "suno_curated",
    recommendedVoiceName: "Sovannarath (សុវណ្ណរ័ត្ន)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.22,
      musicVolume: 0.38,
      vocalDelaySec: 2.0,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_khmer_folk_pop",
    title: "Khmer Modern Folk Fusion · រាំវង់សម័យ",
    tags: "modern cambodian folk pop, traditional tro strings, upbeat acoustic groove, bright female vocals, 112 BPM",
    category: "khmer_fusion",
    source: "suno_curated",
    recommendedVoiceName: "Champa (ចំប៉ា)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "natural",
    mixPreset: {
      vocalVolume: 1.25,
      musicVolume: 0.44,
      vocalDelaySec: 1.5,
      fadeOutSec: 2.5,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_khmer_chapei_story",
    title: "Khmer Chapei & Acoustic Story · ចាប៉ីទំនើប",
    tags: "Khmer chapei lute, Cambodian khloy flute, warm male storytelling vocals, heartfelt ballad, 86 BPM",
    category: "khmer_fusion",
    source: "suno_curated",
    recommendedVoiceName: "Vannak (វណ្ណៈ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.2,
      musicVolume: 0.36,
      vocalDelaySec: 1.5,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_power_ballad",
    title: "Suno /create Power Ballad · ច្រៀងអូសខ្ពស់",
    tags: "emotional power ballad, soaring female soprano vocals, belting chorus, grand piano, lush strings, 76 BPM",
    category: "ballad",
    source: "suno_curated",
    recommendedVoiceName: "Bopha Chan (បុប្ផាចន្ទ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.25,
      musicVolume: 0.4,
      vocalDelaySec: 2.0,
      fadeOutSec: 3.5,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_rnb_melismatic",
    title: "Suno /create Smooth R&B · R&B ទន់ភ្លន់",
    tags: "contemporary R&B, melismatic female and male vocals, Rhodes piano, warm sub bassline, intimate groove, 88 BPM",
    category: "ballad",
    source: "suno_curated",
    recommendedVoiceName: "Sovannarath (សុវណ្ណរ័ត្ន)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.22,
      musicVolume: 0.38,
      vocalDelaySec: 1.5,
      fadeOutSec: 2.5,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_whisper_bedroom_pop",
    title: "Suno /create Bedroom Pop · ច្រៀងខ្សឹបជិតម៉ៃក្រូ",
    tags: "bedroom pop, close-mic breathy whisper female vocals, soft acoustic guitar, lo-fi haze, dreamy, 84 BPM",
    category: "ballad",
    source: "suno_curated",
    recommendedVoiceName: "Malis Meas (ម្លិះមាស)",
    recommendedEmotion: "whisper_secret",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.18,
      musicVolume: 0.32,
      vocalDelaySec: 1.5,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_modern_pop",
    title: "Modern Pop Hit · ប៉ុបសម័យទំនើប",
    tags: "bright modern pop, punchy four-on-the-floor drums, sidechained synth pads, catchy female vocals, 118 BPM",
    category: "upbeat",
    source: "suno_curated",
    recommendedVoiceName: "Champa (ចំប៉ា)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "natural",
    mixPreset: {
      vocalVolume: 1.25,
      musicVolume: 0.45,
      vocalDelaySec: 2.0,
      fadeOutSec: 2.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_kpop_tpop",
    title: "Suno /create K-Pop / T-Pop Hook · ប៉ុបអាស៊ី",
    tags: "K-Pop T-Pop dance pop, bright female vocals, layered hook harmonies, punchy drums, funky bassline, 122 BPM",
    category: "upbeat",
    source: "suno_curated",
    recommendedVoiceName: "Champa (ចំប៉ា)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "natural",
    mixPreset: {
      vocalVolume: 1.25,
      musicVolume: 0.45,
      vocalDelaySec: 1.5,
      fadeOutSec: 2.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_afrobeat_rnb",
    title: "Afrobeat & Smooth R&B · ចង្វាក់រលូន",
    tags: "afrobeat, amapiano, smooth R&B, warm log drum bass, melodic male vocals, 108 BPM",
    category: "upbeat",
    source: "suno_curated",
    recommendedVoiceName: "Ratanak (រតនៈ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "natural",
    mixPreset: {
      vocalVolume: 1.22,
      musicVolume: 0.44,
      vocalDelaySec: 2.0,
      fadeOutSec: 2.5,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_motown_soul",
    title: "Suno /create Motown Vintage Soul · សូលបុរាណ",
    tags: "vintage Motown soul, warm brass horns, tambourine groove, expressive male tenor vocals, backing choir, 106 BPM",
    category: "upbeat",
    source: "suno_curated",
    recommendedVoiceName: "Ratanak (រតនៈ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "natural",
    mixPreset: {
      vocalVolume: 1.24,
      musicVolume: 0.42,
      vocalDelaySec: 1.5,
      fadeOutSec: 2.5,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_synthwave",
    title: "80s Synthwave & Retrowave · ស៊ីនស៍បុរាណ",
    tags: "80s synthwave, pulsating analog basslines, gated reverb snare, nostalgic, dreamy vocals, 115 BPM",
    category: "upbeat",
    source: "suno_curated",
    recommendedVoiceName: "Bopha Chan (បុប្ផាចន្ទ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "natural",
    mixPreset: {
      vocalVolume: 1.25,
      musicVolume: 0.44,
      vocalDelaySec: 2.0,
      fadeOutSec: 2.5,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_melodic_rap",
    title: "Suno /create Melodic Hip-Hop · រ៉េបច្រៀង",
    tags: "melodic hip hop trap, rhythmic male rap-sing vocals, 808 sub bassline, moody synth pads, 130 BPM",
    category: "upbeat",
    source: "suno_curated",
    recommendedVoiceName: "Ratanak (រតនៈ)",
    recommendedEmotion: "natural",
    recommendedBreath: "natural",
    mixPreset: {
      vocalVolume: 1.25,
      musicVolume: 0.42,
      vocalDelaySec: 1.5,
      fadeOutSec: 2.0,
      reverb: false,
      autoDuck: true,
    },
  },
  {
    id: "suno_lofi_chill",
    title: "Lo-Fi Chill & Rhodes · លំហែអារម្មណ៍",
    tags: "lofi hip hop, dusty vinyl crackle, mellow jazz chords, smooth Rhodes piano, soft vocals, 85 BPM",
    category: "lofi_acoustic",
    source: "suno_curated",
    recommendedVoiceName: "Malis Meas (ម្លិះមាស)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.15,
      musicVolume: 0.34,
      vocalDelaySec: 1.5,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_indie_acoustic",
    title: "Indie Acoustic Fingerpicking · ហ្គីតាទោល",
    tags: "indie folk, acoustic fingerpicking guitar, gentle cello, warm intimate vocals, organic, 96 BPM",
    category: "lofi_acoustic",
    source: "suno_curated",
    recommendedVoiceName: "Vannak (វណ្ណៈ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.18,
      musicVolume: 0.34,
      vocalDelaySec: 1.5,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_jazz_lounge",
    title: "Suno /create Jazz Lounge Crooner · ចាសស្រទន់",
    tags: "smooth lounge jazz, soulful saxophone, brushed snare drums, upright bass, velvety female vocals, 76 BPM",
    category: "lofi_acoustic",
    source: "suno_curated",
    recommendedVoiceName: "Malis Meas (ម្លិះមាស)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.18,
      musicVolume: 0.36,
      vocalDelaySec: 1.5,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_bossa_nova",
    title: "Suno /create Bossa Nova · បូសាណូវ៉ា",
    tags: "bossa nova acoustic, nylon guitar rhythm, light hand percussion, airy gentle female vocals, 92 BPM",
    category: "lofi_acoustic",
    source: "suno_curated",
    recommendedVoiceName: "Malis Meas (ម្លិះមាស)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.16,
      musicVolume: 0.35,
      vocalDelaySec: 1.5,
      fadeOutSec: 2.5,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_country_story",
    title: "Suno /create Country Acoustic · ខាន់ទ្រី",
    tags: "modern country folk, warm acoustic guitar, storytelling male vocals, heartfelt chorus, 94 BPM",
    category: "lofi_acoustic",
    source: "suno_curated",
    recommendedVoiceName: "Vannak (វណ្ណៈ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "natural",
    mixPreset: {
      vocalVolume: 1.2,
      musicVolume: 0.36,
      vocalDelaySec: 1.5,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_cinematic_orchestral",
    title: "Cinematic Orchestral · វង់ភ្លេងកុនអស្ចារ្យ",
    tags: "cinematic orchestral, sweeping strings, emotional piano, soft choir pads, soaring vocals, 90 BPM",
    category: "cinematic",
    source: "suno_curated",
    recommendedVoiceName: "Bopha Chan (បុប្ផាចន្ទ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.25,
      musicVolume: 0.42,
      vocalDelaySec: 2.5,
      fadeOutSec: 3.5,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_opera_aria",
    title: "Suno /create Classical Opera · អូប៉េរ៉ាសម័យ",
    tags: "dramatic classical opera aria, sweeping strings and cello, soaring soprano vocals, grand hall reverb, 72 BPM",
    category: "cinematic",
    source: "suno_curated",
    recommendedVoiceName: "Bopha Chan (បុប្ផាចន្ទ)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.25,
      musicVolume: 0.4,
      vocalDelaySec: 2.5,
      fadeOutSec: 4.0,
      reverb: true,
      autoDuck: true,
    },
  },
  {
    id: "suno_gospel_choir",
    title: "Suno /create Gospel Choir · ច្រៀងបន្ទរ",
    tags: "uplifting gospel soul, emotional grand piano, rich choir pads, powerful vocal harmonies, 88 BPM",
    category: "cinematic",
    source: "suno_curated",
    recommendedVoiceName: "Sovannarath (សុវណ្ណរ័ត្ន)",
    recommendedEmotion: "singing_sweet",
    recommendedBreath: "expressive",
    mixPreset: {
      vocalVolume: 1.24,
      musicVolume: 0.4,
      vocalDelaySec: 2.0,
      fadeOutSec: 3.0,
      reverb: true,
      autoDuck: true,
    },
  },
];

export interface SunoLiveTrack {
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

export interface SunoStudioTrack {
  id: string;
  title: string;
  audioUrl: string;
  imageUrl?: string;
  sourceUrl: string;
}

export type InstrumentMixProfile =
  | "balanced"
  | "acoustic_warm"
  | "khmer_strings"
  | "piano_ballad"
  | "lofi_vinyl"
  | "synth_punch";

export type SunoInstrumentCategory =
  | "suno_live"
  | "khmer_traditional"
  | "strings_keys"
  | "drums_synth";

export interface SunoInstrumentItem {
  id: string;
  labelKh: string;
  labelEn: string;
  sunoToken: string;
  category: SunoInstrumentCategory;
  mixProfile: InstrumentMixProfile;
  source: "suno_live" | "suno_curated";
}

export const CURATED_SUNO_INSTRUMENTS: SunoInstrumentItem[] = [
  {
    id: "inst_tro_sau",
    labelKh: "ទ្រសោខ្មែរ",
    labelEn: "Tro Sau Strings",
    sunoToken: "traditional Cambodian tro strings",
    category: "khmer_traditional",
    mixProfile: "khmer_strings",
    source: "suno_curated",
  },
  {
    id: "inst_khim",
    labelKh: "ឃឹមប្រពៃណី",
    labelEn: "Khim Dulcimer",
    sunoToken: "Khmer khim hammered dulcimer",
    category: "khmer_traditional",
    mixProfile: "khmer_strings",
    source: "suno_curated",
  },
  {
    id: "inst_roneat",
    labelKh: "រនាតឯក",
    labelEn: "Roneat Ek Xylophone",
    sunoToken: "Khmer roneat xylophone",
    category: "khmer_traditional",
    mixProfile: "khmer_strings",
    source: "suno_curated",
  },
  {
    id: "inst_chapei",
    labelKh: "ចាប៉ីដងវែង",
    labelEn: "Chapei Dang Veng",
    sunoToken: "Khmer chapei lute",
    category: "khmer_traditional",
    mixProfile: "acoustic_warm",
    source: "suno_curated",
  },
  {
    id: "inst_khloy",
    labelKh: "ខ្លុយខ្មែរ",
    labelEn: "Khloy Bamboo Flute",
    sunoToken: "Cambodian khloy flute",
    category: "khmer_traditional",
    mixProfile: "khmer_strings",
    source: "suno_curated",
  },
  {
    id: "inst_skor",
    labelKh: "ស្គររាំវង់",
    labelEn: "Skor Romvong Percussion",
    sunoToken: "Khmer romvong hand percussion",
    category: "khmer_traditional",
    mixProfile: "khmer_strings",
    source: "suno_curated",
  },
  {
    id: "inst_takhe",
    labelKh: "តាខេប្រពៃណី",
    labelEn: "Takhe Zither",
    sunoToken: "Khmer takhe zither",
    category: "khmer_traditional",
    mixProfile: "khmer_strings",
    source: "suno_curated",
  },
  {
    id: "inst_kong_vong",
    labelKh: "គងវង់ធំ / ឃ្មោះ",
    labelEn: "Kong Vong Gong Circle",
    sunoToken: "Khmer kong vong gong chimes",
    category: "khmer_traditional",
    mixProfile: "khmer_strings",
    source: "suno_curated",
  },
  {
    id: "inst_samphor_chhing",
    labelKh: "ស្គរសម្ភោរ & ឆឹង",
    labelEn: "Samphor Drum & Chhing",
    sunoToken: "Khmer samphor drum and chhing cymbals",
    category: "khmer_traditional",
    mixProfile: "khmer_strings",
    source: "suno_curated",
  },
  {
    id: "inst_sralai",
    labelKh: "ស្រឡៃខ្មែរ",
    labelEn: "Sralai Reed Oboe",
    sunoToken: "Khmer sralai reed oboe",
    category: "khmer_traditional",
    mixProfile: "khmer_strings",
    source: "suno_curated",
  },
  {
    id: "inst_acoustic_guitar",
    labelKh: "ហ្គីតាអាគូស្ទិក",
    labelEn: "Acoustic Guitar",
    sunoToken: "warm acoustic guitar",
    category: "strings_keys",
    mixProfile: "acoustic_warm",
    source: "suno_curated",
  },
  {
    id: "inst_electric_guitar",
    labelKh: "ហ្គីតាអគ្គិសនី",
    labelEn: "Electric Guitar",
    sunoToken: "clean electric guitar",
    category: "strings_keys",
    mixProfile: "acoustic_warm",
    source: "suno_curated",
  },
  {
    id: "inst_ukulele",
    labelKh: "អ៊ូគូឡេឡេ (Ukulele)",
    labelEn: "Acoustic Ukulele",
    sunoToken: "sunny acoustic ukulele",
    category: "strings_keys",
    mixProfile: "acoustic_warm",
    source: "suno_curated",
  },
  {
    id: "inst_grand_piano",
    labelKh: "ព្យាណូ",
    labelEn: "Grand Piano",
    sunoToken: "emotional grand piano",
    category: "strings_keys",
    mixProfile: "piano_ballad",
    source: "suno_curated",
  },
  {
    id: "inst_rhodes",
    labelKh: "Rhodes Piano",
    labelEn: "Rhodes Electric Piano",
    sunoToken: "smooth Rhodes piano",
    category: "strings_keys",
    mixProfile: "lofi_vinyl",
    source: "suno_curated",
  },
  {
    id: "inst_organ",
    labelKh: "អ័រហ្គែន (B3 Organ)",
    labelEn: "Hammond B3 Organ",
    sunoToken: "warm Hammond B3 organ",
    category: "strings_keys",
    mixProfile: "lofi_vinyl",
    source: "suno_curated",
  },
  {
    id: "inst_concert_harp",
    labelKh: "ពិណ / Concert Harp",
    labelEn: "Concert Harp",
    sunoToken: "delicate harp arpeggios",
    category: "strings_keys",
    mixProfile: "piano_ballad",
    source: "suno_curated",
  },
  {
    id: "inst_solo_violin",
    labelKh: "វីយូឡុងទោល (Violin)",
    labelEn: "Solo Violin",
    sunoToken: "expressive solo violin",
    category: "strings_keys",
    mixProfile: "piano_ballad",
    source: "suno_curated",
  },
  {
    id: "inst_strings_cello",
    labelKh: "វីយូឡុង & Strings",
    labelEn: "Strings & Cello",
    sunoToken: "lush strings and cello",
    category: "strings_keys",
    mixProfile: "piano_ballad",
    source: "suno_curated",
  },
  {
    id: "inst_saxophone",
    labelKh: "សាក់សូហ្វូន",
    labelEn: "Saxophone",
    sunoToken: "soulful saxophone",
    category: "strings_keys",
    mixProfile: "acoustic_warm",
    source: "suno_curated",
  },
  {
    id: "inst_brass_horns",
    labelKh: "ត្រុំប៉ែត & Brass Horns",
    labelEn: "Brass Horns & Trumpet",
    sunoToken: "warm brass horns and trumpet",
    category: "strings_keys",
    mixProfile: "acoustic_warm",
    source: "suno_curated",
  },
  {
    id: "inst_analog_synth",
    labelKh: "Analog Synth Pads",
    labelEn: "Analog Synth & Pads",
    sunoToken: "analog synth pads",
    category: "drums_synth",
    mixProfile: "synth_punch",
    source: "suno_curated",
  },
  {
    id: "inst_synth_arp",
    labelKh: "Synth Arpeggio & Bell",
    labelEn: "Synth Arpeggio & Bells",
    sunoToken: "dreamy synth arpeggio bells",
    category: "drums_synth",
    mixProfile: "synth_punch",
    source: "suno_curated",
  },
  {
    id: "inst_electric_bass",
    labelKh: "ហ្គីតាបាស (Finger Bass)",
    labelEn: "Fingerstyle Electric Bass",
    sunoToken: "warm fingerstyle electric bass",
    category: "drums_synth",
    mixProfile: "acoustic_warm",
    source: "suno_curated",
  },
  {
    id: "inst_808_bass",
    labelKh: "Bass & 808 Sub",
    labelEn: "Sub Bass & 808",
    sunoToken: "warm sub bassline",
    category: "drums_synth",
    mixProfile: "synth_punch",
    source: "suno_curated",
  },
  {
    id: "inst_conga_shaker",
    labelKh: "ស្គរកុងហ្គា & Shaker",
    labelEn: "Conga, Bongo & Shaker",
    sunoToken: "bongo conga shaker percussion",
    category: "drums_synth",
    mixProfile: "acoustic_warm",
    source: "suno_curated",
  },
  {
    id: "inst_punchy_drums",
    labelKh: "ស្គរ Pop / Beat",
    labelEn: "Punchy Drums & Beat",
    sunoToken: "punchy drums",
    category: "drums_synth",
    mixProfile: "synth_punch",
    source: "suno_curated",
  },
  {
    id: "inst_lofi_drums",
    labelKh: "Lo-Fi Vinyl Drums",
    labelEn: "Lo-Fi Dust & Beat",
    sunoToken: "dusty lofi vinyl beat",
    category: "drums_synth",
    mixProfile: "lofi_vinyl",
    source: "suno_curated",
  },
];

export function deriveInstrumentProfileFromNames(
  instrumentTokens: string[],
  styleTags = ""
): InstrumentMixProfile {
  const combined = `${instrumentTokens.join(" ")} ${styleTags}`.toLowerCase();
  if (/tro|khim|roneat|chapei|khloy|romvong|takhe|kong vong|samphor|chhing|sralai|khmer/.test(combined)) {
    return "khmer_strings";
  }
  if (/lofi|lo-fi|vinyl|rhodes|organ/.test(combined)) {
    return "lofi_vinyl";
  }
  if (/piano|strings|cello|harp|violin|orchestral/.test(combined) && !/synth|808|edm/.test(combined)) {
    return "piano_ballad";
  }
  if (/acoustic|fingerpicking|folk|guitar|ukulele|saxophone|brass|trumpet|conga|shaker/.test(combined) && !/distorted|synth bass/.test(combined)) {
    return "acoustic_warm";
  }
  if (/synth|808|sub-bass|bassline|drum machine|kick|arpeggio/.test(combined)) {
    return "synth_punch";
  }
  return "balanced";
}

export function detectInstrumentTokensFromTags(tags: string): string[] {
  const lower = tags.toLowerCase();
  const matched: string[] = [];
  if (/tro\b/.test(lower)) matched.push("traditional Cambodian tro strings");
  if (/khim\b/.test(lower)) matched.push("Khmer khim hammered dulcimer");
  if (/roneat\b/.test(lower)) matched.push("Khmer roneat xylophone");
  if (/chapei\b/.test(lower)) matched.push("Khmer chapei lute");
  if (/khloy|flute/.test(lower)) matched.push("Cambodian khloy flute");
  if (/takhe|zither/.test(lower)) matched.push("Khmer takhe zither");
  if (/kong vong|gong|chimes/.test(lower)) matched.push("Khmer kong vong gong chimes");
  if (/samphor|chhing/.test(lower)) matched.push("Khmer samphor drum and chhing cymbals");
  if (/sralai|oboe/.test(lower)) matched.push("Khmer sralai reed oboe");
  if (/romvong|hand percussion/.test(lower)) matched.push("Khmer romvong hand percussion");
  if (/ukulele/.test(lower)) matched.push("sunny acoustic ukulele");
  if (/acoustic.*guitar|fingerpicking|nylon guitar/.test(lower)) matched.push("warm acoustic guitar");
  if (/electric.*guitar|interlocking guitar|palm-muted/.test(lower)) matched.push("clean electric guitar");
  if (/rhodes|electric piano/.test(lower)) matched.push("smooth Rhodes piano");
  else if (/piano/.test(lower)) matched.push("emotional grand piano");
  if (/organ|hammond|b3/.test(lower)) matched.push("warm Hammond B3 organ");
  if (/harp/.test(lower)) matched.push("delicate harp arpeggios");
  if (/solo violin/.test(lower)) matched.push("expressive solo violin");
  if (/strings|cello|violin/.test(lower)) matched.push("lush strings and cello");
  if (/sax/.test(lower)) matched.push("soulful saxophone");
  if (/brass|trumpet|trombone|horn/.test(lower)) matched.push("warm brass horns and trumpet");
  if (/arpeggio|bell/.test(lower)) matched.push("dreamy synth arpeggio bells");
  if (/synth pads?|synthesizer/.test(lower)) matched.push("analog synth pads");
  if (/upright bass|electric bass|fingerstyle.*bass/.test(lower)) matched.push("warm fingerstyle electric bass");
  else if (/bass|808/.test(lower)) matched.push("warm sub bassline");
  if (/conga|bongo|shaker|tambourine/.test(lower)) matched.push("bongo conga shaker percussion");
  if (/lofi|lo-fi|vinyl/.test(lower)) matched.push("dusty lofi vinyl beat");
  else if (/drums|kick|snare|drum machine/.test(lower)) matched.push("punchy drums");
  return Array.from(new Set(matched));
}

export function syncInstrumentsIntoStyleTags(
  currentTags: string,
  selectedTokens: string[]
): string {
  const parts = currentTags
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const existingLower = new Set(parts.map((p) => p.toLowerCase()));
  for (const token of selectedTokens) {
    const clean = token.trim();
    if (clean && !existingLower.has(clean.toLowerCase())) {
      parts.push(clean);
      existingLower.add(clean.toLowerCase());
    }
  }
  return parts.join(", ").slice(0, 380);
}

export function injectInstrumentsIntoSunoLyrics(
  sunoLyrics: string,
  selectedTokens: string[]
): string {
  if (!sunoLyrics.trim() || selectedTokens.length === 0) return sunoLyrics;
  const instSummary = selectedTokens.slice(0, 3).join(", ");
  if (/^\[Intro(?:\s*\|[^\]]*)?\]/im.test(sunoLyrics)) {
    return sunoLyrics.replace(
      /^\[Intro(?:\s*\|[^\]]*)?\]/im,
      `[Intro | ${instSummary}]`
    );
  }
  return `[Intro | ${instSummary}]\n\n${sunoLyrics}`;
}

export interface SunoLyricPreset {
  id: string;
  label: string;
  sunoStyleId: string;
  voiceName: string;
  emotion: EmotionKey;
  breath: BreathLevel;
  sunoLyrics: string;
}

export const CURATED_SUNO_LYRICS: SunoLyricPreset[] = [
  {
    id: "khmer_suno_moonlight",
    label: "រាត្រីពន្លឺចន្ទ (Suno Ballad)",
    sunoStyleId: "suno_khmer_ballad",
    voiceName: "Bopha Chan (បុប្ផាចន្ទ)",
    emotion: "singing_sweet",
    breath: "expressive",
    sunoLyrics: `[Intro | Warm Acoustic Guitar & Soft Piano]

[Verse 1]
រាត្រីនេះខ្យល់បក់ល្ហើយៗ
ក្រោមពន្លឺចន្ទថ្លាត្រចង់

[Chorus]
បេះដូងច្រៀងបំពេរថ្លៃ
ដោយក្តីស្រឡាញ់ដ៏ផ្អែមល្ហែម...

[Outro | Gentle Fade Out]`,
  },
  {
    id: "khmer_suno_rain",
    label: "តំណក់ភ្លៀងនឹកអូន (Suno Soul)",
    sunoStyleId: "suno_khmer_male_soul",
    voiceName: "Sovannarath (សុវណ្ណរ័ត្ន)",
    emotion: "singing_sweet",
    breath: "expressive",
    sunoLyrics: `[Intro | Slow R&B Piano]

[Verse 1]
សំនៀងភ្លេងបន្លឺឡើងក្រោមតំណក់ភ្លៀង
ច្រៀងរំឭកអនុស្សាវរីយ៍គ្រាកន្លង

[Chorus]
ទោះពេលវេលាផ្លាស់ប្តូរយូរប៉ុណ្ណា
ក៏បេះដូងនៅតែនឹកថ្លៃជានិច្ច...

[Outro | Soft Strings]`,
  },
  {
    id: "khmer_suno_phnompenh",
    label: "រាត្រីចតុមុខ (Khmer Folk Pop)",
    sunoStyleId: "suno_khmer_folk_pop",
    voiceName: "Champa (ចំប៉ា)",
    emotion: "singing_sweet",
    breath: "natural",
    sunoLyrics: `[Intro | Traditional Tro Strings & Acoustic Beat]

[Verse 1]
ភ្នំពេញរាត្រីពន្លឺភ្លើងពណ៌ចែងចាំង
តាមមាត់ទន្លេចតុមុខខ្យល់ត្រជាក់ល្ហើយ

[Chorus]
សំឡេងចម្រៀងខ្មែរពីរោះរណ្តំដួងចិត្ត
រាំលេងសប្បាយក្រោមផ្ទៃមេឃរាត្រី...

[Outro]`,
  },
  {
    id: "khmer_suno_lofi",
    label: "កាហ្វេពេលព្រឹក (Lo-Fi Chill)",
    sunoStyleId: "suno_lofi_chill",
    voiceName: "Malis Meas (ម្លិះមាស)",
    emotion: "singing_sweet",
    breath: "expressive",
    sunoLyrics: `[Intro | Mellow Rhodes Piano & Vinyl Warmth]

[Verse 1]
ពន្លឺថ្ងៃរះស្រទន់លើបង្អួចកញ្ចក់
ក្លិនកាហ្វេក្រអូបប្រហើរនាព្រឹកព្រលឹម

[Chorus]
ឱដួងចិត្តអើយសម្រាកឱ្យស្ងប់ស្ងាត់
ស្តាប់ភ្លេងលំហែអារម្មណ៍ពេញមួយថ្ងៃ...

[Outro]`,
  },
];

export function sunoLyricsToVoxCpmLyrics(sunoLyrics: string): string {
  const raw = sunoLyrics.replace(/\r\n/g, "\n").trim();
  if (!raw) return "";

  const lines = raw.split("\n");
  const cleanLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Skip Suno structural / instrumentation tags like [Intro], [Verse 1 | ...], [Soft Instrumental]
    if (/^\[[^\]]+\]$/.test(trimmed)) continue;
    // Strip inline [bracket] stage directions inside lyric lines
    const withoutBrackets = trimmed.replace(/\[[^\]]+\]/g, "").trim();
    // Skip lines that are solely stage/backing cues in parentheses like (Instrumental Solo) or (Ooh)
    if (
      /^\([^)]*(?:instrumental|solo|beat|fade|intro|outro|guitar|piano|drums|synth|bass)[^)]*\)$/i.test(
        withoutBrackets
      )
    ) {
      continue;
    }
    if (withoutBrackets) {
      cleanLines.push(withoutBrackets);
    }
  }

  if (cleanLines.length === 0) return "";
  return cleanLines
    .join(" <breath> ")
    .replace(/(?:<breath>\s*){2,}/gi, "<breath> ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatSunoCustomLyrics(rawLyrics: string): string {
  const cleaned = rawLyrics
    .replace(/\r\n/g, "\n")
    .trim();
  if (!cleaned) return "";
  if (/\[(?:Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro)/i.test(cleaned)) {
    return cleaned;
  }

  const lines = cleaned
    .split(/(?:\n+|\s*<(?:breath|sigh|laugh|gasp)>\s*|(?<=[។?!…\.])\s+)/i)
    .map((l) => l.replace(/<(?:breath|sigh|laugh|gasp)>/gi, "").trim())
    .filter(Boolean);

  if (lines.length <= 1) {
    const single = cleaned.replace(/<(?:breath|sigh|laugh|gasp)>/gi, "").trim();
    return `[Intro]\n[Soft Instrumental]\n\n[Verse 1]\n${single}\n\n[Outro]\n[Fade Out]`;
  }

  const mid = Math.ceil(lines.length / 2);
  const verse = lines.slice(0, mid).join("\n");
  const chorus = lines.slice(mid).join("\n");
  return `[Intro]\n[Soft Instrumental]\n\n[Verse 1]\n${verse}\n\n[Chorus]\n${chorus}\n\n[Outro]\n[Fade Out]`;
}

export interface LyricAutoSyncResult {
  themeLabelKh: string;
  instruments: [string, string];
  styleTags: string;
  mixProfile: InstrumentMixProfile;
}

export function analyzeLyricsForSunoArrangement(
  lyricsText: string,
  singerGender?: string
): LyricAutoSyncResult {
  const lower = lyricsText.toLowerCase();
  const vocalTag =
    singerGender === "male"
      ? "warm male vocals"
      : "sweet female vocals";

  const isDanceFolk =
    /រាំវង់|រាំលេង|រាំ|បុណ្យ|ចូលឆ្នាំ|សប្បាយរីករាយ|romvong|kantrum|festive/.test(
      lower
    );
  const isCeremonialPinpeat =
    /មង្គលការ|ភ្លេងការ|ពិធី|អប្សរា|អង្គរ|បុរាណ|ព្រះ|wedding|ceremony|pinpeat|mahori/.test(
      lower
    );
  const isKhmerTraditional =
    /ស្រុកស្រែ|ភូមិ|ម៉ែ|ឪពុក|ពុក|ម្តាយ|ប្រពៃណី|អង្គរ|ចាប៉ី|ទ្រ|តាខេ|គងវង់|រនាត|ខ្លុយ|ស្គរ|វត្ត|ផ្ការំដួល|ខ្មែរ|village|mother|heritage|folk|tradition|temple/.test(
      lower
    );
  const isHeartbreakRain =
    /ភ្លៀង|ទឹកភ្នែក|យំ|ឈឺ|បែក|នឹក|អនុស្សាវរីយ៍|ឯកា|សោក|ស្រណោះ|រង់ចាំ|កំព្រា|រលឹម|ភ្លេច|sad|cry|tears|rain|miss|heartbreak|alone|broken|goodbye|memory/.test(
      lower
    );
  const isUpbeatPop =
    /សប្បាយ|រីករាយ|ញាក់|ភ្លើងពណ៌|ក្រុង|ភ្នំពេញ|ញញឹម|សើច|dance|party|happy|night|city|club|upbeat|bright|celebrate/.test(
      lower
    );
  const isLofiChill =
    /កាហ្វេ|ព្រឹក|ថ្ងៃរះ|ស្ងប់|សម្រាក|លំហែ|បង្អួច|ខ្យល់ត្រជាក់|ល្ហើយ|coffee|morning|chill|lofi|relax|sunset|breeze|dream/.test(
      lower
    );
  const isCinematicHope =
    /សង្ឃឹម|ជោគជ័យ|តស៊ូ|ក្លាហាន|អនាគត|មេឃ|មហាសមុទ្រ|ភ្នំ|ជីវិត|hope|rise|future|ocean|mountain|courage|epic/.test(
      lower
    );
  const isRomanticLove =
    /ស្រឡាញ់|ស្នេហ៍|ស្នេហា|បេះដូង|ពន្លឺចន្ទ|ចន្ទ|រាត្រី|ផ្កាយ|ផ្អែម|កក់ក្តៅ|អូន|បង|ថ្លៃ|love|heart|moon|stars|romance|sweet|forever/.test(
      lower
    );

  if (isDanceFolk || (isKhmerTraditional && isUpbeatPop)) {
    return {
      themeLabelKh: "រាំវង់ប្រពៃណីសប្បាយរីករាយ",
      instruments: ["Khmer chapei lute", "Khmer romvong hand percussion"],
      styleTags: `khmer romvong folk pop, Khmer chapei lute, Khmer romvong hand percussion, ${vocalTag}, joyful festive, 112 BPM`,
      mixProfile: "khmer_strings",
    };
  }

  if (isCeremonialPinpeat) {
    return {
      themeLabelKh: "មហោរី & ពិណពាទ្យខ្មែរប្រពៃណី",
      instruments: ["Khmer takhe zither", "Khmer kong vong gong chimes"],
      styleTags: `khmer mahori traditional, Khmer takhe zither, Khmer kong vong gong chimes, ${vocalTag}, graceful ceremonial, 84 BPM`,
      mixProfile: "khmer_strings",
    };
  }

  if (isKhmerTraditional) {
    return {
      themeLabelKh: "ប្រពៃណីខ្មែរ ស្រទន់ជ្រាលជ្រៅ",
      instruments: ["traditional Cambodian tro strings", "Cambodian khloy flute"],
      styleTags: `khmer traditional ballad, traditional Cambodian tro strings, Cambodian khloy flute, ${vocalTag}, soulful, 80 BPM`,
      mixProfile: "khmer_strings",
    };
  }

  if (isHeartbreakRain) {
    return {
      themeLabelKh: "មនោសញ្ចេតនាកម្សត់ / នឹករឭក",
      instruments: ["emotional grand piano", "lush strings and cello"],
      styleTags: `khmer emotional sad ballad, emotional grand piano, lush strings and cello, ${vocalTag}, heartfelt vibrato, 76 BPM`,
      mixProfile: "piano_ballad",
    };
  }

  if (isLofiChill) {
    return {
      themeLabelKh: "Lo-Fi លំហែអារម្មណ៍ស្ងប់ស្ងាត់",
      instruments: ["smooth Rhodes piano", "dusty lofi vinyl beat"],
      styleTags: `khmer lofi chill R&B, smooth Rhodes piano, dusty lofi vinyl beat, ${vocalTag}, intimate calm, 84 BPM`,
      mixProfile: "lofi_vinyl",
    };
  }

  if (isUpbeatPop) {
    return {
      themeLabelKh: "ប៉ុបសម័យ រស់រវើកសប្បាយ",
      instruments: ["analog synth pads", "punchy drums"],
      styleTags: `khmer modern pop, analog synth pads, punchy drums, ${vocalTag}, upbeat energetic, 118 BPM`,
      mixProfile: "synth_punch",
    };
  }

  if (isCinematicHope) {
    return {
      themeLabelKh: "ក្តីសង្ឃឹម & អស្ចារ្យ (Cinematic)",
      instruments: ["emotional grand piano", "lush strings and cello"],
      styleTags: `khmer cinematic inspirational ballad, emotional grand piano, lush strings and cello, ${vocalTag}, soaring epic, 90 BPM`,
      mixProfile: "piano_ballad",
    };
  }

  if (isRomanticLove) {
    return {
      themeLabelKh: "ស្នេហាមនោសញ្ចេតនា ផ្អែមល្ហែម",
      instruments: ["warm acoustic guitar", "emotional grand piano"],
      styleTags: `khmer romantic ballad, warm acoustic guitar, emotional grand piano, ${vocalTag}, tender lyrical, 82 BPM`,
      mixProfile: "acoustic_warm",
    };
  }

  return {
    themeLabelKh: "មនោសញ្ចេតនាខ្មែរទូទៅ",
    instruments: ["warm acoustic guitar", "emotional grand piano"],
    styleTags: `khmer pop ballad, warm acoustic guitar, emotional grand piano, ${vocalTag}, expressive melody, 85 BPM`,
    mixProfile: "acoustic_warm",
  };
}

export function pickFiveInstrumentsForTheme(
  lyricsAndTags: string,
  singerGender?: string
): {
  themeLabelKh: string;
  instruments: string[];
  styleTags: string;
  mixProfile: InstrumentMixProfile;
} {
  const base = analyzeLyricsForSunoArrangement(lyricsAndTags, singerGender);
  const lower = lyricsAndTags.toLowerCase();
  const vocalTag =
    singerGender === "male" ? "warm male vocals" : "sweet female vocals";

  let five: string[];
  let bpm = 82;
  let genreTag = "khmer romantic ballad";

  if (/រាំវង់|romvong|kantrum|festive|បុណ្យ|ចូលឆ្នាំ/.test(lower)) {
    five = [
      "Khmer chapei lute",
      "traditional Cambodian tro strings",
      "Khmer roneat xylophone",
      "Khmer romvong hand percussion",
      "warm fingerstyle electric bass",
    ];
    bpm = 112;
    genreTag = "khmer romvong folk fusion";
  } else if (/មង្គលការ|ភ្លេងការ|ពិធី|អប្សរា|បុរាណ|pinpeat|mahori|តាខេ|គងវង់/.test(lower)) {
    five = [
      "Khmer takhe zither",
      "Khmer kong vong gong chimes",
      "Cambodian khloy flute",
      "Khmer khim hammered dulcimer",
      "Khmer samphor drum and chhing cymbals",
    ];
    bpm = 84;
    genreTag = "khmer traditional mahori";
  } else if (/ភ្លៀង|ទឹកភ្នែក|យំ|ឈឺ|sad|cry|tears|ballad|cinematic|epic/.test(lower)) {
    five = [
      "emotional grand piano",
      "expressive solo violin",
      "lush strings and cello",
      "delicate harp arpeggios",
      "warm fingerstyle electric bass",
    ];
    bpm = 76;
    genreTag = "khmer emotional orchestral ballad";
  } else if (/កាហ្វេ|ព្រឹក|lofi|lo-fi|chill|jazz|saxophone|bossa|rhodes/.test(lower)) {
    five = [
      "smooth Rhodes piano",
      "soulful saxophone",
      "warm acoustic guitar",
      "warm fingerstyle electric bass",
      "dusty lofi vinyl beat",
    ];
    bpm = 85;
    genreTag = "khmer lofi jazz chill";
  } else if (/pop|dance|ញាក់|សប្បាយ|ភ្លើងពណ៌|ក្រុង|synth|k-pop|t-pop|edm/.test(lower)) {
    five = [
      "analog synth pads",
      "dreamy synth arpeggio bells",
      "clean electric guitar",
      "warm sub bassline",
      "punchy drums",
    ];
    bpm = 118;
    genreTag = "khmer modern dance pop";
  } else {
    five = [
      "warm acoustic guitar",
      "emotional grand piano",
      "traditional Cambodian tro strings",
      "warm fingerstyle electric bass",
      "bongo conga shaker percussion",
    ];
    bpm = 84;
    genreTag = "khmer acoustic pop fusion";
  }

  return {
    themeLabelKh: base.themeLabelKh,
    instruments: five,
    styleTags: `${genreTag}, ${five.join(", ")}, ${vocalTag}, ${bpm} BPM`.slice(0, 380),
    mixProfile: deriveInstrumentProfileFromNames(five, genreTag),
  };
}

export type SunoVarietyMode = "focused" | "balanced" | "high";

export interface SunoCreateParams {
  durationSec: number;
  maxMode: boolean;
  weirdness: number;
  styleInfluence: number;
  variety: SunoVarietyMode;
  personalizeEnabled: boolean;
  personalizePrompt: string;
}

export const DEFAULT_PERSONALIZE_SIGNATURE =
  "Warm Cambodian studio vocal tone, clear acoustic resonance, soulful phrase endings";

export function deriveSunoCreateParamsFromTags(
  tags: string,
  durationHintSec?: number,
  currentPersonalize?: { personalizeEnabled: boolean; personalizePrompt: string }
): SunoCreateParams {
  const lower = (tags || "").toLowerCase();

  const isExperimental =
    /experimental|glitch|microtonal|avant|hyperpop|noise|psychedelic|weird|poly|breakbeat|math/.test(
      lower
    );
  const isCreative =
    /jazz|fusion|prog|cinematic|orchestral|opera|synthwave|soul|r&b|rnb|bossa|motown/.test(
      lower
    );
  const isMinimal = /lofi|lo-fi|ambient|minimal|sleep|meditat|whisper/.test(lower);

  const weirdness = isExperimental ? 68 : isCreative ? 32 : 20;
  const styleInfluence =
    tags.split(",").length >= 4 || tags.length > 75 ? 65 : 55;
  const variety: SunoVarietyMode = isExperimental
    ? "high"
    : isMinimal
    ? "focused"
    : "balanced";

  const wantsMaxMode =
    Boolean(durationHintSec && durationHintSec >= 55) ||
    /cinematic|orchestral|epic|opera|symphon|progressive|max mode/.test(lower);

  const durationSec = wantsMaxMode
    ? 60
    : durationHintSec && durationHintSec >= 40
    ? 48
    : durationHintSec && durationHintSec >= 30
    ? 36
    : 24;

  return {
    durationSec,
    maxMode: wantsMaxMode,
    weirdness,
    styleInfluence,
    variety,
    personalizeEnabled: currentPersonalize?.personalizeEnabled ?? true,
    personalizePrompt:
      currentPersonalize?.personalizePrompt ?? DEFAULT_PERSONALIZE_SIGNATURE,
  };
}


