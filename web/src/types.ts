export interface VoiceMeta {
  engine: string;
  voice_id: string;
  lang: string;
  speed: number;
}

export interface AudioSectionMeta {
  section_id: string;
  title_en: string;
  title_zh: string;
  audio_url: string;
  size_bytes: number;
  duration_ms: number;
  sha256: string;
}

export interface ChapterManifestEntry {
  chapter_id: string;
  order: number;
  title_en: string;
  title_zh: string;
  chapter_url: string;
  cover_image?: string | null;
  page_range_en: string;
  block_count: number;
  word_count_en: number;
  duration_ms: number;
  text_hash: string;
  audio_sections: AudioSectionMeta[];
}

export interface BookManifestEntry {
  book_id: string;
  title_en: string;
  title_zh: string;
  subtitle: string;
  terms_url: string;
  vocab_url?: string;
  chapters: ChapterManifestEntry[];
}

export interface Manifest {
  schema_version: number;
  content_version: string;
  voice: VoiceMeta;
  books: BookManifestEntry[];
}

export interface SentenceTiming {
  idx: number;
  text: string;
  zh?: string;
  char_start: number;
  char_end: number;
  start_ms: number;
  end_ms: number;
}

export interface BlockAudio {
  section_id: string;
  start_ms: number;
  end_ms: number;
  sentences: SentenceTiming[];
}

export type BlockType =
  | "heading"
  | "paragraph"
  | "callout"
  | "list"
  | "figure"
  | "quiz";

export interface ContentBlock {
  block_id: string;
  type: BlockType;
  level?: 1 | 2 | 3;
  section_id: string;
  source_page_en: number;
  source_page_zh: number;
  en: string;
  zh: string;
  items_en?: string[];
  items_zh?: string[];
  fig_no?: string;
  image_path?: string;
  callout_kind?: "remember" | "note" | "important" | "caution";
  quiz_number?: number;
  editorial_note?: string | null;
  audio?: BlockAudio | null;
  term_ids?: string[];
}

export interface ChapterSection {
  section_id: string;
  title_en: string;
  title_zh: string;
  audio_url?: string;
  duration_ms?: number;
  size_bytes?: number;
  first_block_id: string;
}

export interface ChapterData {
  book_id: string;
  chapter_id: string;
  order: number;
  title_en: string;
  title_zh: string;
  cover_image?: string | null;
  page_range_en: string;
  duration_ms?: number;
  voice?: VoiceMeta;
  sections: ChapterSection[];
  blocks: ContentBlock[];
}

export interface TermAudioTiming {
  start_ms: number;
  end_ms: number;
}

export interface TermEntry {
  id: string;
  en: string;
  zh: string;
  aliases?: string[];
  pages: number[];
  chapter_ids?: string[];
  note?: string;
  audio?: TermAudioTiming;
}

export interface TermsData {
  book_id: string;
  terms_audio_url?: string;
  terms: TermEntry[];
}

export interface VocabAudioTiming {
  start_ms: number;
  end_ms: number;
}

export interface VocabEntry {
  id: string;
  kind: "word" | "phrase";
  en: string;
  ipa?: string;
  pos?: string;
  zh: string;
  note?: string;
  forms?: string[];
  chapter_ids?: string[];
  audio?: VocabAudioTiming;
}

export interface PhraseOccurrence {
  entry_id: string;
  spans: Array<[number, number]>;
}

export interface VocabData {
  book_id: string;
  vocab_audio_url?: string;
  entries: VocabEntry[];
  phrase_spans: Record<string, Record<string, PhraseOccurrence[]>>;
}

export type LookupTriggerMode = "dblclick" | "longpress";

export type LookupTarget =
  | {
      kind: "term";
      term: TermEntry;
    }
  | {
      kind: "vocab";
      entry: VocabEntry;
      surfaceText: string;
      fallbackWord?: {
        entry: VocabEntry;
        surfaceText: string;
      };
    };

export interface ActiveHighlightTarget {
  blockId: string;
  fieldKey: string;
  spans: Array<[number, number]>;
}

export type ReadingMode = "bilingual" | "en_only" | "zh_mask";
export type BilingualLayout = "paragraph" | "sentence";
export type ThemeMode = "light" | "dark";
export type PracticeMode = "off" | "sentence_loop" | "block_loop" | "shadow";
export type ShadowPauseMode = "short" | "match" | "long" | "custom";
export type ShadowRepeats = 1 | 2;
