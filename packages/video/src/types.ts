import type { Word } from "@vd/core";

export type Clip = { src: string; from: number; duration: number };
/** All times are seconds from the start of this part's video. */
export type PartProps = {
  title: string;
  part: number;
  total: number;
  duration: number;
  speech: (Clip & { trim: number })[];
  words: (Word & { emphasis: boolean })[];
  scenes: { start: number; end: number; background: string }[];
  /** When the "next part" card appears; null on the final part. */
  cardAt: number | null;
  music: string | null;
  showSafeZones: boolean;
};

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

const LOOK_NAMES = ["starfield", "ice", "signal", "warp"] as const;
export const ANIMATED_NAMES: readonly string[] & typeof LOOK_NAMES = LOOK_NAMES;
