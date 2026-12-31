/**
 * Draws the pictures of illustrated stories with an image model on this computer. It runs only while there is
 * something to draw, so the graphics card is free for the story writer the rest of the time.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { ILLUSTRATED, isIllustrated, PermanentError, picturePrompt, pictureScene, type Story } from "@vd/core";
import { dataFolder } from "@vd/db";
import { freeWriter } from "./writer";

export const IMAGES_DIR = path.resolve(import.meta.dirname, "../../../services/images");
const python = path.join(IMAGES_DIR, ".venv/bin/python");
/** Every picture ever drawn, so the same one is never drawn twice. */
export const PICTURES = path.join(dataFolder, "pictures");
const MODEL = "flux2-klein-4b";

/** The last thing `npm run pictures:setup` does is leave this file. */
export const picturesReady = () => existsSync(python) && existsSync(path.join(IMAGES_DIR, "models", MODEL, "READY"));

export type PictureJob = { id: string; file: string; prompt: string; seed: number; scenes: number[] };
/** The pictures a story shows, and the scenes each one is there for. */
export function picturesOf(story: Story, onlyBackground?: string): PictureJob[] {
  const jobs = new Map<number, PictureJob>();
  story.scenes.forEach((_, i) => {
    if (onlyBackground ? onlyBackground !== ILLUSTRATED : !isIllustrated(story, i)) return;
    const from = pictureScene(story, i);
    if (from === null) return;
    const there = jobs.get(from);
    if (there) {
      there.scenes.push(i);
      return;
    }
    const prompt = picturePrompt(story, from);
    const seed = story.scenes[from]!.picture!.seed;
    const id = createHash("sha256")
      .update(JSON.stringify([MODEL, prompt, seed]))
      .digest("hex")
      .slice(0, 20);
    jobs.set(from, { id, file: path.join(PICTURES, `${id}.jpg`), prompt, seed, scenes: [i] });
  });
  return [...jobs.values()];
}

/** Says what is missing before a video is started, not halfway through. */
export function checkPictures(story: Story, onlyBackground?: string) {
  const illustrated = onlyBackground
    ? onlyBackground === ILLUSTRATED
    : story.scenes.some((_, i) => isIllustrated(story, i));
  if (!illustrated) return;
  const pictures = picturesOf(story, onlyBackground);
  if (!pictures.length)
    throw new PermanentError("This story's pictures aren't described yet. Open it and press Describe the pictures.");
  if (!picturesReady() && pictures.some((p) => !existsSync(p.file)))
    throw new PermanentError("The image model isn't installed. Run npm run pictures:setup.");
}

let last: Promise<unknown> = Promise.resolve();
/** Draws the ones that aren't there yet, one story at a time. */
export function drawPictures(pictures: PictureJob[], onProgress: (percent: number) => void = () => {}): Promise<void> {
  const next = last.catch(() => {}).then(() => draw(pictures, onProgress));
  last = next;
  return next;
}

async function draw(pictures: PictureJob[], onProgress: (percent: number) => void) {
  const missing = pictures.filter((p) => !existsSync(p.file));
  if (!missing.length) return;
  if (!picturesReady()) throw new PermanentError("The image model isn't installed. Run npm run pictures:setup.");
  await mkdir(PICTURES, { recursive: true });
  // Both don't fit on the graphics card at once.
  await freeWriter();
  const child = spawn(python, ["draw.py", MODEL], {
    cwd: IMAGES_DIR,
    env: { PATH: process.env.PATH, HOME: IMAGES_DIR, HF_HUB_OFFLINE: "1", HF_HUB_DISABLE_TELEMETRY: "1" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let problems = "";
  let done = 0;
  child.stderr.on("data", (d) => {
    problems = (problems + d).slice(-3000);
  });
  child.stdout.on("data", (d) => {
    done += String(d)
      .split("\n")
      .filter((l) => l === "done").length;
    onProgress(Math.round((done / missing.length) * 100));
  });
  const ended = new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      const why = problems.trim().split("\n").at(-1);
      if (code === 0) resolve();
      else reject(new Error(`The pictures couldn't be drawn: ${why || `the image model stopped (${code})`}`));
    });
  });
  // If it stops early, its own message says more than the broken pipe.
  child.stdin.on("error", () => {});
  child.stdin.end(JSON.stringify(missing.map(({ file, prompt, seed }) => ({ file, prompt, seed }))));
  await ended;
}
