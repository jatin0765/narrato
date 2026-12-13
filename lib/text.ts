// Script understanding: language detection, natural-pause planning, chunking.
//
// How Narrato makes reading sound human:
//  • Inside a chunk, the voice model handles commas, question marks and
//    sentence intonation itself, so we keep whole sentences together.
//  • Between chunks, paragraphs and [pause] tags we insert exact, deliberate
//    silences instead of relying on whatever gap the model happens to leave.

export type Lang = "hi-IN" | "en-IN";
export type LangMode = "auto" | Lang;
export type Rhythm = "tight" | "natural" | "relaxed";

const DEVANAGARI = /[ऀ-ॿ]/g;
const LATIN = /[A-Za-z]/g;
const PAUSE_TAG = /\[(?:pause|ruko|break)(?:\s+(\d+(?:\.\d+)?)\s*(ms|s)?)?\]/gi;

export const RHYTHMS: Record<Rhythm, { label: string; sentence: number; paragraph: number; tag: number }> = {
  tight: { label: "Tight", sentence: 0.18, paragraph: 0.5, tag: 0.7 },
  natural: { label: "Natural", sentence: 0.32, paragraph: 0.8, tag: 1.0 },
  relaxed: { label: "Relaxed", sentence: 0.5, paragraph: 1.2, tag: 1.4 },
};

export function scriptMix(text: string): "Hindi" | "English" | "Hinglish" | "—" {
  const plain = text.replace(PAUSE_TAG, "");
  const dev = (plain.match(DEVANAGARI) || []).length;
  const lat = (plain.match(LATIN) || []).length;
  if (!dev && !lat) return "—";
  if (dev && lat) return "Hinglish";
  return dev ? "Hindi" : "English";
}

/** Any Devanagari → Hindi voice model (it reads English words in code-mixed text too). */
export function detectLang(text: string): Lang {
  return (text.match(DEVANAGARI) || []).length > 0 ? "hi-IN" : "en-IN";
}

export function resolveLang(mode: LangMode, text: string): Lang {
  return mode === "auto" ? detectLang(text) : mode;
}

/** Split at sentence ends (. ! ? । ॥ and line breaks), then pack sentences up to `max` chars. */
export function chunkText(text: string, max = 1200): string[] {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?।॥\n]+[.!?।॥]*["')\]]*\s*|\n+/g) ?? [clean];

  const chunks: string[] = [];
  let cur = "";
  const push = () => {
    const c = cur.trim();
    if (c) chunks.push(c);
    cur = "";
  };

  for (const s of sentences) {
    if (s.length > max) {
      push();
      let buf = "";
      for (const part of s.split(/(?<=[,;:])\s+|\s+/)) {
        if ((buf + " " + part).length > max) {
          if (buf.trim()) chunks.push(buf.trim());
          buf = part;
        } else buf += (buf ? " " : "") + part;
      }
      if (buf.trim()) chunks.push(buf.trim());
      continue;
    }
    if ((cur + s).length > max) push();
    cur += s;
  }
  push();
  return chunks;
}

export interface Segment {
  text: string;
  /** Seconds of silence to place after this segment. */
  pauseAfter: number;
}

/**
 * Turn a script into speakable segments with planned pauses.
 *   blank line         → paragraph pause
 *   [pause] / [ruko]   → dramatic pause (rhythm default)
 *   [pause 2s]         → exact pause (max 5s), also [pause 500ms]
 *   chunk boundary     → sentence pause
 */
export function planScript(text: string, rhythm: Rhythm = "natural", max = 1200): Segment[] {
  const r = RHYTHMS[rhythm];
  const out: Segment[] = [];
  const explicit = new Set<number>(); // segments whose pause came from a tag or paragraph
  // A [pause 300ms] tag replaces the default sentence pause; otherwise the longest pause wins.
  const addPause = (sec: number) => {
    const i = out.length - 1;
    if (i < 0) return;
    out[i].pauseAfter = explicit.has(i) ? Math.max(out[i].pauseAfter, sec) : sec;
    explicit.add(i);
  };

  const paragraphs = text.replace(/\r/g, "").split(/\n\s*\n/);
  paragraphs.forEach((para, pi) => {
    // Walk the paragraph, splitting on pause tags.
    let last = 0;
    const pieces: { text: string; tagPause?: number }[] = [];
    for (const m of para.matchAll(PAUSE_TAG)) {
      pieces.push({ text: para.slice(last, m.index) });
      let sec = r.tag;
      if (m[1]) sec = Number(m[1]) / (m[2]?.toLowerCase() === "ms" ? 1000 : 1);
      pieces.push({ text: "", tagPause: Math.min(5, Math.max(0.1, sec)) });
      last = (m.index ?? 0) + m[0].length;
    }
    pieces.push({ text: para.slice(last) });

    for (const p of pieces) {
      if (p.tagPause !== undefined) {
        addPause(p.tagPause);
        continue;
      }
      for (const c of chunkText(p.text, max)) out.push({ text: c, pauseAfter: r.sentence });
    }
    if (pi < paragraphs.length - 1) addPause(r.paragraph);
  });

  if (out.length) out[out.length - 1].pauseAfter = 0;
  return out;
}

/** Rough speaking-time estimate (~14 characters per second at pace 1) plus planned pauses. */
export function estimateSeconds(segments: Segment[], pace = 1): number {
  const chars = segments.reduce((n, s) => n + s.text.length, 0);
  const pauses = segments.reduce((n, s) => n + s.pauseAfter, 0);
  return Math.round(chars / 14 / pace + pauses);
}

export function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
