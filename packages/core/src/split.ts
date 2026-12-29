import { PermanentError } from "./errors";
import type { Story } from "./story";
import { countWords, type Word } from "./words";

export type TimedScene = { index: number; start: number; end: number; words: Word[] };
export type Part = { start: number; end: number; scenes: TimedScene[] };

/** Give each scene its words; scenes meet halfway through the pause between them. */
export function timeScenes(story: Story, words: Word[], duration: number): TimedScene[] {
  const counts = story.scenes.map((s) => countWords(s.text));
  const expected = counts.reduce((a, b) => a + b, 0);
  if (expected !== words.length) {
    throw new PermanentError(`The story has ${expected} words but the speech has ${words.length}, so captions would drift`);
  }
  let at = 0;
  const groups = counts.map((n) => words.slice(at, (at += n)));
  const edges = [0];
  for (let i = 1; i < groups.length; i++) edges.push((groups[i - 1]!.at(-1)!.end + groups[i]![0]!.start) / 2);
  edges.push(duration);
  return groups.map((g, index) => ({ index, start: edges[index]!, end: edges[index + 1]!, words: g }));
}

/** Cut at breakAfter marks, or else at the scene endings that give the most even parts. */
export function splitParts(story: Story, scenes: TimedScene[]): Part[] {
  const total = scenes.at(-1)!.end;
  let cuts = scenes.slice(0, -1).filter((s) => story.scenes[s.index]!.breakAfter).map((s) => s.index);
  if (cuts.length === 0) {
    const { targetSeconds, minSeconds } = story.split;
    const count = Math.max(1, Math.min(Math.round(total / targetSeconds), Math.floor(total / minSeconds), scenes.length));
    cuts = [];
    for (let i = 1; i < count; i++) {
      const ideal = (total * i) / count;
      // Leave at least one scene for each part still to come.
      const options = scenes.slice((cuts.at(-1) ?? -1) + 1, scenes.length - (count - i));
      cuts.push(options.reduce((a, b) => (Math.abs(b.end - ideal) < Math.abs(a.end - ideal) ? b : a)).index);
    }
  }
  const starts = [0, ...cuts.map((c) => c + 1)];
  return starts.map((from, i) => {
    const own = scenes.slice(from, starts[i + 1] ?? scenes.length);
    return { start: own[0]!.start, end: own.at(-1)!.end, scenes: own };
  });
}
