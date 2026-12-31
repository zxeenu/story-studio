import { ILLUSTRATED, splitParts, spokenLines, timeScenes, type Story, type Word } from "@vd/core";
import type { PartProps } from "./types";

const CARD_SECONDS = 1.5;
const TAIL_SECONDS = 0.6;
/** Effects sit under the voice. */
const SOUND_VOLUME = 0.5;
/** Between two recordings; about what a narrator leaves between sentences. */
const PAUSE_SECONDS = 0.5;
export const plainWord = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export type Voiced = {
  src: string | null;
  duration: number;
  words: Word[];
  loudness?: number | null;
  from?: number;
  to?: number;
};
export type TimelineInput = {
  story: Story;
  /** The pieces of each of the story's spoken lines, in order. */
  speech: Voiced[][];
  recap: Voiced[] | null;
  music: string | null;
  /** Finds a sound effect by name. Null leaves it out. */
  sound?: (name: string) => { src: string; duration: number } | null;
  /** Turns a background's name into what the template plays. */
  background: (name: string) => string;
  /** The picture to show during a scene. Null when there is none yet, which shows stars. */
  picture?: (scene: number) => string | null;
  /** Use this background for every scene. */
  onlyBackground?: string;
  showSafeZones: boolean;
};

/** How much to turn each voice down, so they all match the quietest. */
function voiceVolumes(voiced: { voice: string; speech: Voiced }[]) {
  const energy = new Map<string, { sum: number; seconds: number }>();
  for (const { voice, speech } of voiced) {
    if (speech.loudness == null) continue;
    const e = energy.get(voice) ?? { sum: 0, seconds: 0 };
    energy.set(voice, {
      sum: e.sum + 10 ** (speech.loudness / 10) * speech.duration,
      seconds: e.seconds + speech.duration,
    });
  }
  const levels = new Map([...energy].map(([voice, e]) => [voice, 10 * Math.log10(e.sum / e.seconds)]));
  const quietest = Math.min(...levels.values());
  return (voice: string) => (levels.size > 1 && levels.has(voice) ? 10 ** ((quietest - levels.get(voice)!) / 20) : 1);
}

/** Recordings one after another, as if spoken in one go. */
function joinLines(speech: Voiced[]) {
  const words: Word[] = [];
  let at = 0;
  let previous: Voiced | null = null;
  const clips: { src: string | null; start: number; end: number }[] = [];
  for (const s of speech) {
    // Go by the sound itself, because recordings start and end with silence of very different lengths.
    if (previous) {
      const quiet = at + (previous.to ?? previous.duration);
      at = quiet + PAUSE_SECONDS - (s.from ?? 0);
      clips.at(-1)!.end = Math.min(clips.at(-1)!.end, quiet + PAUSE_SECONDS / 2);
      const last = words.at(-1);
      if (last) last.end = Math.max(last.start, Math.min(last.end, at + (s.words[0]?.start ?? 0)));
    }
    const clip = { src: s.src, start: at, end: at + s.duration };
    words.push(...s.words.map((w) => ({ ...w, start: w.start + clip.start, end: w.end + clip.start })));
    clips.push(clip);
    previous = s;
  }
  return { clips, words, duration: clips.at(-1)?.end ?? 0 };
}

/** Every part's timeline. The renderer and the browser preview both use this. */
export function buildTimeline(input: TimelineInput): PartProps[] {
  const { story, recap } = input;
  const lines = spokenLines(story);
  const pieces = input.speech.flatMap((line, i) => line.map((speech) => ({ voice: lines.story[i]!.voice, speech })));
  const intros = recap ? joinLines(recap) : null;
  const speech = joinLines(pieces.map((p) => p.speech));
  const volume = voiceVolumes([...pieces, ...(recap ?? []).map((speech) => ({ voice: story.voice, speech }))]);
  const parts = splitParts(story, timeScenes(story, speech.words, speech.duration));
  return parts.map((part, i) => {
    const intro = i > 0 ? intros : null;
    const lead = intro ? intro.duration + 0.25 : 0;
    const shift = lead - part.start;
    const last = i === parts.length - 1;
    const spokenEnd = part.end + shift;
    const duration = spokenEnd + (last ? TAIL_SECONDS : CARD_SECONDS);

    const scenes: PartProps["scenes"] = [];
    for (const s of part.scenes) {
      const wanted = input.onlyBackground ?? story.scenes[s.index]!.background ?? story.background;
      const picture = wanted === ILLUSTRATED ? (input.picture?.(s.index) ?? null) : null;
      const name = picture ?? input.background(wanted === ILLUSTRATED ? "starfield" : wanted);
      const previous = scenes.at(-1);
      if (previous?.background === name) previous.end = s.end + shift;
      else
        scenes.push({
          start: previous ? s.start + shift : 0,
          end: s.end + shift,
          background: name,
          ...(picture ? { move: scenes.length } : {}),
        });
    }
    scenes.at(-1)!.end = duration;

    const sounds = part.scenes.flatMap((s) => {
      const { sound, soundAt } = story.scenes[s.index]!;
      const found = sound ? input.sound?.(sound) : null;
      if (!found) return [];
      const from = Math.max(0, (soundAt === "end" ? s.words.at(-1)!.end : s.start) + shift);
      return [
        {
          src: found.src,
          from,
          duration: Math.min(found.duration, duration - from),
          volume: SOUND_VOLUME * volume(story.voice),
        },
      ];
    });

    const words = part.scenes.flatMap((s) => {
      const strong = new Set(story.scenes[s.index]!.emphasis.map(plainWord));
      return s.words.map((w) => ({
        text: w.text,
        start: w.start + shift,
        end: w.end + shift,
        emphasis: strong.has(plainWord(w.text)),
      }));
    });
    return {
      title: story.title,
      part: i + 1,
      total: parts.length,
      duration,
      speech: [
        ...(intro?.clips ?? []).flatMap((c) =>
          c.src ? [{ src: c.src, from: c.start, duration: c.end - c.start, trim: 0, volume: volume(story.voice) }] : [],
        ),
        ...speech.clips.flatMap((c, n) => {
          const start = Math.max(c.start, part.start);
          const end = Math.min(c.end, part.end);
          return c.src && end > start
            ? [
                {
                  src: c.src,
                  from: start + shift,
                  duration: end - start,
                  trim: start - c.start,
                  volume: volume(pieces[n]!.voice),
                },
              ]
            : [];
        }),
      ],
      sounds,
      captions: story.captions,
      ...(scenes.some((s) => s.move !== undefined) ? { captionsLow: true } : {}),
      episode: story.series?.episode,
      words: [...(intro?.words ?? []).map((w) => ({ ...w, emphasis: false })), ...words],
      scenes,
      cardAt: last ? null : spokenEnd,
      music: input.music,
      musicLevel: volume(story.voice),
      showSafeZones: input.showSafeZones,
    };
  });
}
