/** What the "chaos" setting does to a story from Telegram. The kind is picked when the request comes in. */
import type { Story } from "@vd/core";
import { withBackground } from "./backgrounds";

type Random = () => number;
export const oneOf = <T>(items: T[], random: Random = Math.random) => items[Math.floor(random() * items.length)]!;
/** Anything a narrator can do, from half asleep to late for a train. */
export const chaosSpeed = (random: Random = Math.random) => Math.round((0.7 + random() * 0.5) * 20) / 20;

/** A random background, and random sounds in about a third of the scenes, whatever happens in them. */
export function withChaos(
  story: Story,
  { backgrounds, sounds }: { backgrounds: string[]; sounds: string[] },
  random: Random = Math.random,
): Story {
  const loud = Math.floor(random() * story.scenes.length);
  const scenes = story.scenes.map(({ sound: _, soundAt: __, ...s }, i): Story["scenes"][number] =>
    sounds.length && (i === loud || random() < 0.3)
      ? { ...s, sound: oneOf(sounds, random), ...(random() < 0.5 ? { soundAt: "end" } : {}) }
      : s,
  );
  const noisy = { ...story, scenes };
  return backgrounds.length ? withBackground(noisy, oneOf(backgrounds, random)) : noisy;
}
