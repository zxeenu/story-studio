export type Word = { text: string; start: number; end: number };

const spoken = (s: string) => /[\p{L}\p{N}]/u.test(s);

/** Spoken words in a text; lone punctuation such as a dash doesn't count. */
export const countWords = (text: string) => text.split(/\s+/).filter(spoken).length;

/** Where speech stops matching its text, in words a person can act on; null when it matches. */
export function wordMismatch(text: string, words: Word[]): string | null {
  const expected = text.split(/\s+/).filter(spoken);
  if (expected.length === words.length) return null;
  const plain = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const at = Math.max(
    0,
    expected.findIndex((w, i) => plain(w) !== plain(words[i]?.text)),
  );
  return `The voice was timed differently from the text near “${expected.slice(Math.max(0, at - 2), at + 3).join(" ")}”. Try writing that part with plain words and no symbols.`;
}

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
  for (const [i, c] of chars.entries()) {
    if (/^\s*$/.test(c)) {
      flush();
      continue;
    }
    const start = starts[i]!;
    const end = ends[i]!;
    current = current ? { text: current.text + c, start: current.start, end } : { text: c, start, end };
  }
  flush();
  return words;
}

/**
 * Over a long text, ElevenLabs' timings slowly slip behind the voice and end after the recording does.
 * Squeezing them into its real length puts them back in step.
 */
export function fitWords(words: Word[], duration: number): Word[] {
  const end = words.at(-1)?.end ?? 0;
  if (end <= duration) return words;
  return words.map((w) => ({ ...w, start: (w.start * duration) / end, end: (w.end * duration) / end }));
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
