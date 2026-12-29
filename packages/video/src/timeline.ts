import { splitParts, timeScenes, type Story, type Word } from "@vd/core";
import type { PartProps } from "./types";

const CARD_SECONDS = 1.5;
const TAIL_SECONDS = 0.6;
export const plainWord = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export type Voiced = { src: string | null; duration: number; words: Word[] };
export type TimelineInput = {
  story: Story;
  speech: Voiced;
  recap: Voiced | null;
  music: string | null;
  /** Turns a background's name into what the template plays. */
  background: (name: string) => string;
  /** Use this background for every scene. */
  onlyBackground?: string;
  showSafeZones: boolean;
};

/** Every part's timeline. The renderer and the browser preview both use this. */
export function buildTimeline(input: TimelineInput): PartProps[] {
  const { story, speech, recap } = input;
  const parts = splitParts(story, timeScenes(story, speech.words, speech.duration));
  return parts.map((part, i) => {
    const intro = i > 0 ? recap : null;
    const lead = intro ? intro.duration + 0.25 : 0;
    const shift = lead - part.start;
    const last = i === parts.length - 1;
    const spokenEnd = part.end + shift;
    const duration = spokenEnd + (last ? TAIL_SECONDS : CARD_SECONDS);

    const scenes: PartProps["scenes"] = [];
    for (const s of part.scenes) {
      const name = input.background(input.onlyBackground ?? story.scenes[s.index]!.background ?? story.background);
      const previous = scenes.at(-1);
      if (previous?.background === name) previous.end = s.end + shift;
      else scenes.push({ start: previous ? s.start + shift : 0, end: s.end + shift, background: name });
    }
    scenes.at(-1)!.end = duration;

    const words = part.scenes.flatMap((s) => {
      const strong = new Set(story.scenes[s.index]!.emphasis.map(plainWord));
      return s.words.map((w) => ({ text: w.text, start: w.start + shift, end: w.end + shift, emphasis: strong.has(plainWord(w.text)) }));
    });
    return {
      title: story.title,
      part: i + 1,
      total: parts.length,
      duration,
      speech: [
        ...(intro?.src ? [{ src: intro.src, from: 0, duration: intro.duration, trim: 0 }] : []),
        ...(speech.src ? [{ src: speech.src, from: lead, duration: part.end - part.start, trim: part.start }] : []),
      ],
      words: [...(intro?.words ?? []).map((w) => ({ ...w, emphasis: false })), ...words],
      scenes,
      cardAt: last ? null : spokenEnd,
      music: input.music,
      showSafeZones: input.showSafeZones,
    };
  });
}
