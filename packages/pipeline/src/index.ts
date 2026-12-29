import { readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { PermanentError, type Speech, type Story } from "@vd/core";
import { speak } from "@vd/core/speech";
import { FlowProducer, Queue, UnrecoverableError, Worker, type Job, type JobsOptions } from "bullmq";
import { finish, plan, readyDir, renderPart, ROOT, SPEECH_CACHE, workDir, type ReadyInfo, type RenderData, type Run, type RunOptions } from "./steps";

export { mediaDuration, readCredits, readyDir, ROOT, SPEECH_CACHE, writeCredits, type RunOptions } from "./steps";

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
  const url = new URL(process.env.REDIS_URL ?? "redis://127.0.0.1:6380");
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: decodeURIComponent(url.password) || undefined,
  };
}

const KEEP = { removeOnComplete: { age: 7 * 86400 }, removeOnFail: false } satisfies JobsOptions;
const RETRY: Record<QueueName, JobsOptions> = {
  speech: { ...KEEP, attempts: 5, backoff: { type: "exponential", delay: 3000, jitter: 0.3 } },
  stories: { ...KEEP, attempts: 3, backoff: { type: "exponential", delay: 2000 } },
  render: { ...KEEP, attempts: 3, backoff: { type: "exponential", delay: 5000 } },
};

export async function addStory(slug: string, story: Story, options: RunOptions) {
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 17);
  const runId = `${slug.replace(/[^\w-]/g, "-")}-${stamp}`;
  const data: Run = { runId, story, options };
  const say = (name: string, text: string) => ({
    name,
    queueName: "speech",
    data: { runId, text, voice: story.voice },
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
            say("speak-story", story.scenes.map((s) => s.text).join(" ")),
            ...(story.recap ? [say("speak-recap", story.recap)] : []),
          ],
        },
      ],
    });
  } finally {
    await flow.close();
  }
  return runId;
}

/** Results of a job's children, by job name. */
async function childResults(job: Job) {
  const values = await job.getChildrenValues();
  return (name: string) => Object.entries(values).find(([key]) => key.endsWith(`-${name}`))?.[1];
}

export function startWorkers(log: (line: string) => void) {
  const render = new Queue<RenderData>("render", { connection: connection() });

  const handlers: Record<QueueName, (job: Job) => Promise<unknown>> = {
    speech: (job) => speak(job.data.text, job.data.voice, SPEECH_CACHE),
    stories: async (job) => {
      const child = await childResults(job);
      if (job.name === "finish") return path.relative(ROOT, await finish(job.data, child("plan") as RenderData[]));
      const parts = await plan(job.data, child("speak-story") as Speech, (child("speak-recap") as Speech) ?? null);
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
    render: (job) => renderPart(job.data, (percent) => void job.updateProgress(percent).catch(() => {})),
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
    worker.on("completed", (job) => log(`done   ${job.id}`));
    worker.on("failed", (job, e) => {
      const again = job && !job.finishedOn;
      log(`FAILED ${job?.id}: ${e.message}${again ? " (will retry)" : ""}`);
    });
    worker.on("stalled", (id) => log(`stalled ${id}, picking it up again`));
    worker.on("error", (e) => log(`worker error: ${e.message}`));
    return worker;
  });
  return async () => {
    await Promise.all(workers.map((w) => w.close()));
    await render.close();
  };
}

let open: Queue[] | null = null;
function queues() {
  open ??= QUEUES.map((name) => new Queue(name, { connection: connection() }).on("error", () => {}));
  return open;
}
export async function closeQueues() {
  await Promise.all((open ?? []).map((q) => q.close()));
  open = null;
}

export type JobStatus = { name: string; state: string; progress: number; attempts: number; maxAttempts: number; error: string | null };
export type RunStatus = {
  runId: string;
  title: string;
  draft: boolean;
  createdAt: number;
  state: "queued" | "working" | "failed" | "ready";
  jobs: JobStatus[];
  parts: { file: string; description: string; duration: number | null }[];
};

const STATES = ["active", "waiting", "delayed", "prioritized", "waiting-children", "failed", "completed"] as const;
const ORDER = ["speak-story", "speak-recap", "plan", "render", "finish"];
const order = (name: string) => ORDER.findIndex((o) => name.startsWith(o));

/** Run ids end in a UTC timestamp, YYYYMMDDhhmmssmmm. */
function runTime(runId: string) {
  const m = /(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\d{3}$/.exec(runId);
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : 0;
}

/** Every run, newest first: those in the queue plus finished videos on disk. */
export async function status(): Promise<RunStatus[]> {
  const runs = new Map<string, RunStatus>();
  const get = (runId: string) => {
    let run = runs.get(runId);
    if (!run) runs.set(runId, (run = { runId, title: runId, draft: false, createdAt: runTime(runId), state: "queued", jobs: [], parts: [] }));
    return run;
  };
  const jobs = (await Promise.all(queues().map((q) => q.getJobs([...STATES])))).flat().filter(Boolean);
  await Promise.all(
    jobs.map(async (job) => {
      const run = get(job.data.runId);
      if (job.data.story) {
        run.title = job.data.story.title;
        run.draft = !!job.data.options.draft;
      }
      run.jobs.push({
        name: job.name,
        state: await job.getState(),
        progress: typeof job.progress === "number" ? job.progress : 0,
        attempts: job.attemptsMade,
        maxAttempts: job.opts.attempts ?? 1,
        error: job.failedReason ?? null,
      });
    }),
  );
  const root = path.dirname(readyDir("x"));
  for (const runId of await readdir(root).catch(() => [])) {
    const files = await readdir(path.join(root, runId)).catch(() => []);
    const run = get(runId);
    run.state = "ready";
    const info: ReadyInfo | null = await readFile(path.join(root, runId, "run.json"), "utf8").then(JSON.parse, () => null);
    if (info) Object.assign(run, { title: info.title, draft: info.draft });
    const videos = files.filter((f) => /^part-\d+\.mp4$/.test(f)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)));
    for (const [i, file] of videos.entries()) {
      const description = await readFile(path.join(root, runId, file.replace(".mp4", ".txt")), "utf8").catch(() => "");
      run.parts.push({ file, description, duration: info?.durations[i] ?? null });
    }
  }
  for (const run of runs.values()) {
    run.jobs.sort((a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (run.state === "ready") continue;
    if (run.jobs.some((j) => j.state === "failed")) run.state = "failed";
    else if (run.jobs.some((j) => j.state === "active" || j.state === "completed" || j.attempts > 0)) run.state = "working";
  }
  return [...runs.values()].sort((a, b) => b.createdAt - a.createdAt);
}

async function jobsOf(runId: string) {
  return (await Promise.all(queues().map((q) => q.getJobs([...STATES])))).flat().filter((j) => j?.data.runId === runId);
}

/** Retry only the jobs that failed; finished work is kept. */
export async function retryRun(runId: string) {
  const failed: string[] = [];
  for (const job of await jobsOf(runId)) {
    if ((await job.getState()) !== "failed") continue;
    await job.retry("failed", { resetAttemptsMade: true });
    failed.push(job.name);
  }
  return failed;
}

/** Forget a run and delete its videos. Refuses while one of its jobs is running. */
export async function removeRun(runId: string) {
  const jobs = await jobsOf(runId);
  for (const job of jobs) {
    if ((await job.getState()) === "active") throw new PermanentError("This video is being made right now. Remove it once the current step ends.");
  }
  // The finish job owns the rest, so removing it first takes its children along.
  for (const job of jobs.sort((a, b) => order(b.name) - order(a.name))) await job.remove();
  await rm(workDir(runId), { recursive: true, force: true });
  await rm(readyDir(runId), { recursive: true, force: true });
}

export const workerCount = async () => (await queues()[2]!.getWorkers()).length;
