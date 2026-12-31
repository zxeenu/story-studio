import type { CaptionStyle, Word } from "@vd/core";

export type Clip = { src: string; from: number; duration: number };
/** All times are seconds from the start of this part's video. */
export type PartProps = {
  title: string;
  part: number;
  total: number;
  duration: number;
  /** `volume` evens out voices of different loudness. */
  speech: (Clip & { trim: number; volume?: number })[];
  /** Sound effects. */
  sounds?: (Clip & { volume: number })[];
  /** Left out, the usual look. */
  captions?: CaptionStyle;
  /** Just above what TikTok covers, so they stay off the faces in a picture. Left out, they are in the middle. */
  captionsLow?: boolean;
  /** Number within a series. */
  episode?: number;
  words: (Word & { emphasis: boolean })[];
  /** `move` marks a picture, and picks which way the camera drifts over it. */
  scenes: { start: number; end: number; background: string; move?: number }[];
  /** When the "next part" card appears; null on the final part. */
  cardAt: number | null;
  music: string | null;
  /** Keeps the music as far below the voices as usual when those are turned down. */
  musicLevel?: number;
  showSafeZones: boolean;
};

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

const LOOK_NAMES = ["starfield", "ice", "signal", "warp"] as const;
export const ANIMATED_NAMES: readonly string[] & typeof LOOK_NAMES = LOOK_NAMES;
