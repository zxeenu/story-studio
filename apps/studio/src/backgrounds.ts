import { existsSync } from "node:fs";
import path from "node:path";
import { ILLUSTRATED, type Story } from "@vd/core";
import { picturesReady, ROOT } from "@vd/pipeline";
import { ANIMATED_NAMES } from "@vd/video";

/** False once a clip has been deleted, or when pictures can't be drawn here. */
export const hasBackground = (name: string) =>
  name === ILLUSTRATED
    ? picturesReady()
    : ANIMATED_NAMES.includes(name) || existsSync(path.join(ROOT, "assets/clips", name));

/** The same background behind every scene. */
export const withBackground = (story: Story, background: string): Story => ({
  ...story,
  background,
  scenes: story.scenes.map(({ background: _, ...s }) => s),
});
