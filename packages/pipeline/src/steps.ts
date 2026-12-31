/**
 * What each job does. A step takes plain data, writes files, and can safely run
 * again from the start, so any of them can be retried on its own.
 */
import { execFile } from "node:child_process";
import { access, copyFile, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { BUILT_IN_CLIPS, ILLUSTRATED, PermanentError, type Speech, type Story } from "@vd/core";
import { dataFolder, finishVideo, readCredits } from "@vd/db";
import { ANIMATED_NAMES, buildTimeline, type PartProps } from "@vd/video";
import { picturesOf } from "./pictures";

export const ROOT = path.resolve(import.meta.dirname, "../../..");
/** Every voiceover ever made, kept until someone deletes it. */
export const SPEECH_CACHE = path.join(dataFolder, "voiceovers");

export type RunOptions = { draft?: boolean; music?: boolean; background?: string };
export type Run = { runId: string; story: Story; options: RunOptions };
export type RenderData = { runId: string; props: PartProps; draft: boolean };

const run = promisify(execFile);
export const workDir = (runId: string) => path.join(ROOT, "out/.runs", runId);
export const readyDir = (runId: string) => path.join(ROOT, "out/ready", runId);

export async function mediaDuration(file: string) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Number(stdout);
}

/** A still from a finished part, as a JPEG. */
export async function coverImage(runId: string, file: string, at: number) {
  const { stdout } = await promisify(execFile)(
    "ffmpeg",
    [
      "-v",
      "error",
      "-ss",
      String(Math.max(0, at)),
      "-i",
      path.join(readyDir(runId), file),
      "-frames:v",
      "1",
      "-q:v",
      "2",
      "-f",
      "mjpeg",
      "-",
    ],
    { encoding: "buffer", maxBuffer: 20_000_000 },
  );
  if (!stdout.length) throw new PermanentError("There is no picture at that moment.");
  return stdout;
}

/** Collect the files a run needs and work out every part's timeline. */
export async function plan(
  { runId, story, options }: Run,
  speech: Speech[][],
  recap: Speech[] | null,
): Promise<RenderData[]> {
  const media = path.join(workDir(runId), "media");
  await mkdir(media, { recursive: true });
  const use = async (file: string, name: string) => {
    await access(file).catch(() => {
      throw new PermanentError(`Missing file: ${path.relative(ROOT, file)}`);
    });
    await copyFile(file, path.join(media, name + path.extname(file)));
    return name + path.extname(file);
  };

  const staged = (pieces: Speech[], name: string) =>
    Promise.all(pieces.map(async (s, i) => ({ ...s, src: await use(s.file, `${name}-${i + 1}`) })));

  const clips = new Map<string, string>();
  for (const name of backgroundsUsed(story, options)) {
    const source = path.join(ROOT, "assets/clips", name);
    // The studio's own clips keep their names, because they are shown brighter than others.
    const staged = name in BUILT_IN_CLIPS ? path.parse(name).name : `clip${clips.size}`;
    clips.set(name, `${await use(source, staged)}#${await mediaDuration(source)}`);
  }
  const sounds = new Map<string, { src: string; duration: number }>();
  for (const name of soundsUsed(story)) {
    const source = path.join(ROOT, "assets/sfx", name);
    sounds.set(name, { src: await use(source, `sound${sounds.size}`), duration: await mediaDuration(source) });
  }
  const pictures = new Map<number, string>();
  for (const { scenes, id, file } of picturesOf(story, options.background)) {
    const name = await use(file, `picture-${id}`);
    for (const scene of scenes) pictures.set(scene, name);
  }
  const parts = buildTimeline({
    story,
    speech: await Promise.all(speech.map((line, i) => staged(line, `voice-${i + 1}`))),
    recap: recap && (await staged(recap, "recap")),
    music:
      story.music && options.music !== false ? await use(path.join(ROOT, "assets/music", story.music), "music") : null,
    sound: (name) => sounds.get(name) ?? null,
    background: (name) => clips.get(name) ?? name,
    picture: (scene) => pictures.get(scene) ?? null,
    onlyBackground: options.background,
    showSafeZones: !!options.draft,
  });
  return parts.map((props) => ({ runId, props, draft: !!options.draft }));
}

const soundsUsed = (story: Story) => [...new Set(story.scenes.flatMap((s) => s.sound ?? []))];

/** Names of the video clips a run plays, leaving out the animated looks. */
function backgroundsUsed(story: Story, options: RunOptions) {
  const names = options.background ? [options.background] : story.scenes.map((s) => s.background ?? story.background);
  return [...new Set(names)].filter((n) => n !== ILLUSTRATED && !ANIMATED_NAMES.includes(n));
}

/** Render one part to a finished file inside the run's work folder. */
export async function renderPart({ runId, props, draft }: RenderData, onProgress: (percent: number) => void) {
  const dir = workDir(runId);
  const bundled = path.join(dir, `bundle-${props.part}`);
  try {
    const serveUrl = await bundle({
      entryPoint: path.join(ROOT, "packages/video/src/entry.ts"),
      publicDir: path.join(dir, "media"),
      outDir: bundled,
    });
    const composition = await selectComposition({ serveUrl, id: "StoryPart", inputProps: props });
    const partial = path.join(dir, `part-${props.part}.partial.mp4`);
    let shown = 0;
    await renderMedia({
      serveUrl,
      composition,
      inputProps: props,
      codec: "h264",
      // Moving backgrounds take most of the space. At 28 they soften a little and the captions stay sharp.
      crf: 28,
      x264Preset: draft ? "medium" : "slow",
      // Drawn at 1080p and saved at 720p, which is plenty on a phone.
      scale: draft ? 1 / 2 : 2 / 3,
      outputLocation: partial,
      onProgress: ({ progress }) => {
        const percent = Math.floor(progress * 20) * 5;
        if (percent <= shown) return;
        shown = percent;
        onProgress(percent);
      },
    });
    // Bring the mix up to the loudness people expect in a feed; the picture is copied untouched.
    const leveled = path.join(dir, `part-${props.part}.leveled.mp4`);
    await run("ffmpeg", [
      "-y",
      "-v",
      "error",
      "-i",
      partial,
      "-c:v",
      "copy",
      "-af",
      "loudnorm=I=-14:TP=-1.5:LRA=11",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      "-movflags",
      "+faststart",
      leveled,
    ]);
    const actual = await mediaDuration(leveled);
    if (Math.abs(actual - props.duration) > 0.25)
      throw new Error(`Part ${props.part} is ${actual}s long, expected ${props.duration}s`);
    await rename(leveled, path.join(dir, `part-${props.part}.mp4`));
  } finally {
    await rm(bundled, { recursive: true, force: true });
  }
}

/** Publish all parts together, with a description for each, then clean up. */
export async function finish({ runId, story, options }: Run, parts: RenderData[]) {
  const from = workDir(runId);
  const ready = readyDir(runId);
  const used = [
    ...backgroundsUsed(story, options).map((n) => `clips/${n}`),
    ...soundsUsed(story).map((n) => `sfx/${n}`),
    ...(parts[0]?.props.music ? [`music/${story.music}`] : []),
  ];
  const credits = await readCredits();
  const credit = [...new Set(used.map((n) => credits[n]).filter(Boolean))].join("\n");
  const tags = story.hashtags.map((t) => `#${t}`).join(" ");
  const rows = parts.map(({ props }) => {
    const which = [
      story.series ? `Episode ${story.series.episode}` : "",
      props.total > 1 ? `Part ${props.part}/${props.total}` : "",
    ]
      .filter(Boolean)
      .join(", ");
    const label = which && ` (${which})`;
    const description = [`${story.title}${label}`, tags, credit].filter(Boolean).join("\n\n");
    return { number: props.part, file: `part-${props.part}.mp4`, duration: props.duration, description };
  });

  // An earlier attempt may have moved the files but not recorded them.
  if (
    !(await access(ready).then(
      () => true,
      () => false,
    ))
  ) {
    const staging = path.join(from, "ready");
    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    for (const { file, description } of rows) {
      await copyFile(path.join(from, file), path.join(staging, file));
      await writeFile(path.join(staging, file.replace(".mp4", ".txt")), `${description}\n`);
    }
    await mkdir(path.dirname(ready), { recursive: true });
    await rename(staging, ready);
  }
  await finishVideo(runId, rows);
  await rm(from, { recursive: true, force: true });
  return ready;
}
