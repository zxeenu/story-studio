export type Word = { text: string; start: number; end: number };

const spoken = (s: string) => /[\p{L}\p{N}]/u.test(s);

/** Spoken words in a text; lone punctuation such as a dash doesn't count. */
export const countWords = (text: string) => text.split(/\s+/).filter(spoken).length;

/** Turn ElevenLabs' per-character timings into words. */
export function charactersToWords(chars: string[], starts: number[], ends: number[]): Word[] {
  const words: Word[] = [];
  let current: Word | null = null;
  const flush = () => {
    const last = words.at(-1);
    if (current && spoken(current.text)) words.push(current);
    else if (current && last) last.text += ` ${current.text}`;
    current = null;
  };
  chars.forEach((c, i) => {
    if (/^\s*$/.test(c)) return flush();
    const start = starts[i]!;
    const end = ends[i]!;
    current = current ? { text: current.text + c, start: current.start, end } : { text: c, start, end };
  });
  flush();
  return words;
}

/** Roughly how a narrator would time a text, for previews made before any speech exists. */
export function estimateSpeech(text: string): { duration: number; words: Word[] } {
  const chars = [...text];
  const starts: number[] = [];
  const ends: number[] = [];
  let t = 0.2;
  chars.forEach((c, i) => {
    starts.push(t);
    const sentenceEnd = /[.!?]/.test(c) && /^(\s|$)/.test(chars[i + 1] ?? "");
    ends.push(/\s/.test(c) ? t + 0.08 : t + 0.032);
    t = ends[i]! + (sentenceEnd ? 0.35 : /[,;:—]/.test(c) ? 0.15 : 0);
  });
  return { duration: t + 0.2, words: charactersToWords(chars, starts, ends) };
}
