import { rm } from "node:fs/promises";
import path from "node:path";
import { PermanentError, spokenLines, type ChannelId, type Line, type Speech, type Story } from "@vd/core";
import { env } from "@vd/core/env";
import { speakLine } from "@vd/core/speech";
import { createVideo, deleteVideo, getVideo, listVideos, videoOf } from "@vd/db";
import { FlowProducer, Queue, UnrecoverableError, Worker, type Job, type JobsOptions } from "bullmq";
import { checkPictures, drawPictures, picturesOf } from "./pictures";
import { closePosting, sendApproved, sendPart, startPosting } from "./posting";
import {
  finish,
  plan,
  readyDir,
  renderPart,
  ROOT,
  SPEECH_CACHE,
  workDir,
  type RenderData,
  type Run,
  type RunOptions,
} from "./steps";

export { disconnectTikTok, finishConnecting, startConnecting, tiktokAccount, type TikTokAccount } from "./tiktok";
export { NotSent, sendNote, sendVideo, telegramAccount, type Target, type TelegramAccount } from "./telegram";
export { drawPictures, PICTURES, picturesOf, picturesReady } from "./pictures";
export { askAI, canWrite, claudeTrouble } from "./ai";
export { claudeReady } from "./claude";
export { writerModel, writerState, type Message, type WriterState } from "./writer";
export { coverImage, mediaDuration, readyDir, ROOT, SPEECH_CACHE, type RunOptions } from "./steps";

/*
 * One video run is a chain of separate jobs:
 *
 *   speak-story ─┐
 *                ├─> plan ─> render part 1..n ─> finish
 *   speak-recap ─┘
 *
 * BullMQ parents wait for their children, so `finish` is the parent of `plan`, which
 * adds the render jobs to `finish` once it knows how many parts there are. A failed job
 * leaves its parents waiting, so retrying that one job lets the run carry on.
 */
const QUEUES = ["speech", "stories", "render"] as const;
type QueueName = (typeof QUEUES)[number];

function connection() {
  const url = new URL(env.REDIS_URL);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: decodeURIComponent(url.password) || undefined,
  };
}

/** Send one part to TikTok's drafts. Answers false if it was already sent or on its way. */
export const sendToTikTok = (runId: string, part: number, again: boolean) => sendPart(connection(), runId, part, again);
/** Call after approving a video. Does nothing unless approved videos should be sent by themselves. */
export const sendIfWanted = (runId: string) => sendApproved(connection(), runId);

const KEEP = { removeOnComplete: { age: 7 * 86400 }, removeOnFail: false } satisfies JobsOptions;
const RETRY: Record<QueueName, JobsOptions> = {
  speech: { ...KEEP, attempts: 5, backoff: { type: "exponential", delay: 3000, jitter: 0.3 } },
  stories: { ...KEEP, attempts: 3, backoff: { type: "exponential", delay: 2000 } },
  render: { ...KEEP, attempts: 3, backoff: { type: "exponential", delay: 5000 } },
};

let adding: Promise<unknown> = Promise.resolve();

/**
 * Record a video and queue the jobs that make it. A story version never changes once it has a
 * video, so another one of the same kind would be a copy: that needs `again`.
 */
export function addStory(slug: string, version: number | null, story: Story, options: RunOptions, again = false) {
  // One at a time, so a double click can't slip past the check.
  const next = adding
    .catch(() => {})
    .then(async () => {
      const there = again || version === null ? null : await videoOf(slug, version, !!options.draft);
      if (there)
        throw new PermanentError(
          `Version ${version} of “${story.title}” ${there.finishedAt ? "already has" : "is already being made into"} a ${options.draft ? "quick draft" : "video"}.`,
        );
      return add(slug, version, story, options);
    });
  adding = next;
  return next;
}

async function add(slug: string, version: number | null, story: Story, options: RunOptions) {
  checkPictures(story, options.background);
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 17);
  const runId = `${slug.replace(/[^\w-]/g, "-")}-${stamp}`;
  await createVideo({
    id: runId,
    storySlug: slug,
    storyVersion: version,
    story,
    draft: !!options.draft,
    music: options.music !== false,
    background: options.background ?? null,
  });
  await queueJobs({ runId, story, options });
  return runId;
}

/** One job for each stretch of speech by one voice. */
const lineJob = (i: number) => (i ? `speak-story-${i + 1}` : "speak-story");

async function queueJobs(data: Run) {
  const { runId, story, options } = data;
  const lines = spokenLines(story);
  const say = (name: string, line: Line) => ({
    name,
    queueName: "speech",
    data: { runId, line },
    opts: { ...RETRY.speech, jobId: `${runId}-${name}` },
  });
  const flow = new FlowProducer({ connection: connection() });
  try {
    await flow.add({
      name: "finish",
      queueName: "stories",
      data,
      opts: { ...RETRY.stories, jobId: `${runId}-finish` },
      children: [
        {
          name: "plan",
          queueName: "stories",
          data,
          opts: { ...RETRY.stories, jobId: `${runId}-plan` },
          children: [
            ...lines.story.map((line, i) => say(lineJob(i), line)),
            ...(lines.recap ? [say("speak-recap", lines.recap)] : []),
            // In line with the renders, because both need the whole computer.
            ...(picturesOf(story, options.background).length
              ? [
                  {
                    name: "draw-pictures",
                    queueName: "render",
                    data,
                    opts: { ...RETRY.render, jobId: `${runId}-draw-pictures` },
                  },
                ]
              : []),
          ],
        },
      ],
    });
  } finally {
    await flow.close();
  }
}

/** Results of a job's children, by job name. */
async function childResults(job: Job) {
  const values = await job.getChildrenValues();
  return (name: string) => Object.entries(values).find(([key]) => key.endsWith(`-${name}`))?.[1];
}

export function startWorkers(log: (line: string) => void) {
  const render = new Queue<RenderData>("render", { connection: connection() });

  const handlers: Record<QueueName, (job: Job) => Promise<unknown>> = {
    speech: (job) => speakLine(job.data.line, SPEECH_CACHE),
    stories: async (job) => {
      const child = await childResults(job);
      if (job.name === "finish") return path.relative(ROOT, await finish(job.data, child("plan") as RenderData[]));
      const parts = await plan(
        job.data,
        spokenLines(job.data.story).story.map((_, i) => child(lineJob(i)) as Speech[]),
        (child("speak-recap") as Speech[]) ?? null,
      );
      // Fixed ids: if this job is retried, parts that were already added are ignored.
      for (const data of parts) {
        const name = `render-${data.props.part}`;
        await render.add(name, data, {
          ...RETRY.render,
          jobId: `${job.data.runId}-${name}`,
          parent: { id: `${job.data.runId}-finish`, queue: job.queueQualifiedName },
        });
      }
      return parts;
    },
    render: (job) => {
      const progress = (percent: number) => void job.updateProgress(percent).catch(() => {});
      return job.name === "draw-pictures"
        ? drawPictures(picturesOf(job.data.story, job.data.options.background), progress)
        : renderPart(job.data, progress);
    },
  };

  const workers = QUEUES.map((name) => {
    const worker = new Worker(
      name,
      async (job) => {
        log(`start  ${job.id}${job.attemptsMade ? ` (attempt ${job.attemptsMade + 1})` : ""}`);
        try {
          return await handlers[name](job);
        } catch (e) {
          if (e instanceof PermanentError) throw new UnrecoverableError(e.message);
          throw e;
        }
      },
      // A render already uses every core, so parts go one at a time.
      { connection: connection(), concurrency: name === "render" ? 1 : 2, lockDuration: 30_000 },
    );
    worker.on("completed", (job) => {
      log(`done   ${job.id}`);
      // Auto-approved videos carry on to TikTok. Trouble there must not fail the video.
      if (job.name === "finish")
        sendIfWanted(job.data.runId).catch((e: Error) =>
          log(`Couldn't send ${job.data.runId} to TikTok: ${e.message}`),
        );
    });
    worker.on("failed", (job, e) => {
      const again = job && !job.finishedOn;
      log(`FAILED ${job?.id}: ${e.message}${again ? " (will retry)" : ""}`);
    });
    worker.on("stalled", (id) => log(`stalled ${id}, picking it up again`));
    worker.on("error", (e) => log(`worker error: ${e.message}`));
    return worker;
  });
  const stopPosting = startPosting(connection(), log);
  return async () => {
    await Promise.all(workers.map((w) => w.close()));
    await stopPosting();
    await render.close();
  };
}

let open: Queue[] | null = null;
function queues() {
  open ??= QUEUES.map((name) => new Queue(name, { connection: connection() }).on("error", () => {}));
  return open;
}
export async function closeQueues() {
  await Promise.all([...(open ?? []).map((q) => q.close()), closePosting()]);
  open = null;
}

export type JobStatus = {
  name: string;
  state: string;
  progress: number;
  attempts: number;
  maxAttempts: number;
  error: string | null;
};
export type PartStatus = {
  number: number;
  file: string;
  description: string;
  duration: number;
  /** Seconds into the part to take the cover image from. */
  coverAt: number;
  /** Changes made for a channel, and whether it was posted there. */
  posts: {
    channel: ChannelId;
    caption: string | null;
    postedAt: number | null;
    url: string | null;
    draftState: "waiting" | "sending" | "processing" | "sent" | "posted" | "failed" | null;
    draftError: string | null;
  }[];
};
export type RunStatus = {
  runId: string;
  title: string;
  /** The story it was made from, unless that was deleted. */
  slug: string | null;
  /** The version of the story it was made from, when known. */
  version: number | null;
  draft: boolean;
  createdAt: number;
  state: "queued" | "working" | "failed" | "ready";
  /** The one background used for every scene, if the video was made that way. */
  background: string | null;
  /** Something wrong with the video as a whole rather than one job. */
  problem: string | null;
  jobs: JobStatus[];
  /** Only approved videos can be posted. */
  approved: boolean;
  parts: PartStatus[];
};

const STATES = ["active", "waiting", "delayed", "prioritized", "waiting-children", "failed", "completed"] as const;
const ORDER = ["speak-story", "speak-recap", "draw", "plan", "render", "finish"];
const order = (name: string) => ORDER.findIndex((o) => name.startsWith(o));

const allJobs = async () => (await Promise.all(queues().map((q) => q.getJobs([...STATES])))).flat().filter(Boolean);

/** Every video, newest first. Finished ones come from the database alone; the queue is only asked about the rest. */
export async function status(): Promise<RunStatus[]> {
  const videos = await listVideos();
  const unfinished = new Set(videos.filter((v) => !v.finishedAt).map((v) => v.id));
  const jobs = new Map<string, JobStatus[]>();
  for (const job of unfinished.size ? await allJobs() : []) {
    if (!unfinished.has(job.data.runId)) continue;
    const list = jobs.get(job.data.runId) ?? [];
    jobs.set(job.data.runId, list);
    list.push({
      name: job.name,
      state: await job.getState(),
      progress: typeof job.progress === "number" ? job.progress : 0,
      attempts: job.attemptsMade,
      maxAttempts: job.opts.attempts ?? 1,
      error: job.failedReason ?? null,
    });
  }
  return videos.map((v) => {
    const own = (jobs.get(v.id) ?? []).sort(
      (a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    // The row is written a moment before its jobs.
    const lost = !own.length && !v.finishedAt && Date.now() - v.createdAt.getTime() > 15_000;
    const state = v.finishedAt
      ? "ready"
      : lost || own.some((j) => j.state === "failed")
        ? "failed"
        : own.some((j) => j.state === "active" || j.state === "completed" || j.attempts > 0)
          ? "working"
          : "queued";
    return {
      runId: v.id,
      title: v.title,
      slug: v.storySlug,
      version: v.storyVersion,
      draft: v.draft,
      background: v.background,
      createdAt: v.createdAt.getTime(),
      state,
      problem: lost ? "The queue was emptied before this video was finished. Try again to start it over." : null,
      jobs: v.finishedAt ? [] : own,
      approved: !!v.approvedAt,
      parts: v.parts.map(({ number, file, description, duration, coverAt, posts }) => ({
        number,
        file,
        description,
        duration,
        coverAt: coverAt ?? 1,
        posts: posts.map(({ channel, caption, postedAt, url, draftState, draftError }) => ({
          channel,
          caption,
          postedAt: postedAt?.getTime() ?? null,
          url,
          draftState,
          draftError,
        })),
      })),
    };
  });
}

const optionsOf = (v: { draft: boolean; music: boolean; background: string | null }): RunOptions => ({
  draft: v.draft,
  music: v.music,
  background: v.background ?? undefined,
});

async function jobsOf(runId: string) {
  return (await allJobs()).filter((j) => j.data.runId === runId);
}

/** Retry only the jobs that failed; finished work is kept. */
export async function retryRun(runId: string) {
  const video = await getVideo(runId);
  const jobs = await jobsOf(runId);
  if (!jobs.length && !video.finishedAt) {
    await queueJobs({ runId, story: video.story, options: optionsOf(video) });
    return ["everything"];
  }
  const failed: string[] = [];
  for (const job of jobs) {
    if ((await job.getState()) !== "failed") continue;
    await job.retry("failed", { resetAttemptsMade: true });
    failed.push(job.name);
  }
  return failed;
}

/**
 * Make a video again with another background. It uses the story as it was then, so the
 * words match and the saved voice is reused.
 */
export async function remakeRun(runId: string, background: string) {
  const video = await getVideo(runId);
  return addStory(
    video.storySlug ?? runId.replace(/-\d{17}$/, ""),
    video.storyVersion,
    video.story,
    { ...optionsOf(video), background },
    true,
  );
}

/** Forget a run and delete its videos. Refuses while one of its jobs is running. */
export async function removeRun(runId: string) {
  const jobs = await jobsOf(runId);
  for (const job of jobs) {
    if ((await job.getState()) === "active")
      throw new PermanentError("This video is being made right now. Remove it once the current step ends.");
  }
  // The finish job owns the rest, so removing it first takes its children along.
  for (const job of jobs.sort((a, b) => order(b.name) - order(a.name))) await job.remove();
  await deleteVideo(runId);
  await rm(workDir(runId), { recursive: true, force: true });
  await rm(readyDir(runId), { recursive: true, force: true });
}

export const workerCount = async () => (await queues()[2]!.getWorkers()).length;
