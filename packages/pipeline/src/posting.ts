/** Sends parts of approved videos to TikTok's drafts, one job per part, and follows what happens to them. */
import { stat } from "node:fs/promises";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { PermanentError } from "@vd/core";
import { approvedPart, claimDraft, getVideo, openDrafts, partsOf, readPost, readSettings, recordDraft } from "@vd/db";
import { Queue, UnrecoverableError, Worker, type ConnectionOptions } from "bullmq";
import { readyDir } from "./steps";
import { draftStatus, startDraft, tiktokAccount, uploadDraft, type DraftStatus } from "./tiktok";

type Send = { runId: string; part: number };
const NAME = "posting";
const ATTEMPTS = 5;
const jobId = (runId: string, part: number, claimed: Date) => `${runId}-tiktok-${part}-${claimed.getTime()}`;

let open: Queue<Send> | null = null;
const queue = (connection: ConnectionOptions) =>
  (open ??= new Queue<Send>(NAME, { connection }).on("error", () => {}) as Queue<Send>);
export async function closePosting() {
  await open?.close();
  open = null;
}

/** Queue one part. `again` sends another copy of a part that TikTok already has. */
export async function sendPart(connection: ConnectionOptions, runId: string, part: number, again = false) {
  if (!(await tiktokAccount()).account) throw new PermanentError("TikTok isn't connected. Connect it in Settings.");
  const claimed = await claimDraft(runId, part, again);
  if (!claimed) return false;
  try {
    await queue(connection).add(
      "send",
      { runId, part },
      {
        jobId: jobId(runId, part, claimed),
        attempts: ATTEMPTS,
        backoff: { type: "exponential", delay: 20_000 },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 86400 },
      },
    );
  } catch (e) {
    await recordDraft(runId, part, { draftState: "failed", draftError: "The job queue isn't answering." });
    throw e;
  }
  return true;
}

/** If the settings say so, send every part of a video that was just approved. */
export async function sendApproved(connection: ConnectionOptions, runId: string) {
  const { enabled, autoSend } = (await readSettings()).channels.tiktok;
  if (!enabled || !autoSend || !(await getVideo(runId)).approvedAt) return;
  for (const { number } of await partsOf(runId)) await sendPart(connection, runId, number);
}

async function record({ runId, part }: Send, status: DraftStatus) {
  if (status.state === "failed") await recordDraft(runId, part, { draftState: "failed", draftError: status.why });
  else
    await recordDraft(runId, part, {
      draftState: status.state,
      draftError: null,
      ...(status.state === "posted" ? { postedAt: new Date() } : {}),
    });
}

async function send(data: Send) {
  const { runId, part } = data;
  // Approval may have been taken back, or the channel turned off, while this waited.
  const { file } = await approvedPart(runId, part);
  if (!(await readSettings()).channels.tiktok.enabled) throw new PermanentError("TikTok is turned off in Settings.");
  const post = await readPost(runId, part, "tiktok");
  if (post?.draftState !== "waiting" && post?.draftState !== "sending") return;
  const from = path.join(readyDir(runId), file);
  const { size } = await stat(from).catch(() => {
    throw new PermanentError("The video file is missing.");
  });
  // An earlier try may have got through without this being written down. Don't send it twice.
  const before = post.draftId ? await draftStatus(post.draftId) : null;
  if (before && before.state !== "failed" && (before.state !== "processing" || before.uploaded >= size))
    return record(data, before);

  const draft = await startDraft(size);
  await recordDraft(runId, part, { draftState: "sending", draftId: draft.id, draftError: null });
  await uploadDraft(draft.url, from, size);
  await recordDraft(runId, part, { draftState: "processing" });
  // Usually quick. If not, the regular check picks it up, so a hiccup here must not send it again.
  for (let n = 0; n < 12; n++) {
    await wait(n ? 5000 : 1500);
    const status = await draftStatus(draft.id).catch(() => null);
    if (status && status.state !== "processing") return record(data, status);
  }
}

const CHECK_EVERY = Number(process.env.TIKTOK_CHECK_MS ?? 2 * 60_000);

export function startPosting(connection: ConnectionOptions, log: (line: string) => void) {
  const jobs = queue(connection);
  const worker = new Worker<Send>(
    NAME,
    async (job) => {
      log(`start  ${job.id}`);
      try {
        await send(job.data);
      } catch (e) {
        if (e instanceof PermanentError || job.attemptsMade + 1 >= ATTEMPTS) {
          await recordDraft(job.data.runId, job.data.part, { draftState: "failed", draftError: (e as Error).message });
          throw new UnrecoverableError((e as Error).message);
        }
        await recordDraft(job.data.runId, job.data.part, { draftError: `${(e as Error).message} Trying again soon.` });
        throw e;
      }
    },
    { connection, concurrency: 1, lockDuration: 60_000 },
  );
  worker.on("completed", (job) => log(`done   ${job.id}`));
  worker.on("failed", (job, e) => log(`FAILED ${job?.id}: ${e.message}`));
  worker.on("error", (e) => log(`worker error: ${e.message}`));

  // Finds out when drafts are posted from the phone, and tidies up after lost jobs.
  const check = async () => {
    for (const d of await openDrafts()) {
      const data = { runId: d.videoId, part: d.part };
      if (d.draftState === "waiting" || d.draftState === "sending") {
        if (!d.draftAt || Date.now() - d.draftAt.getTime() < 30_000) continue;
        const state = await jobs.getJobState(jobId(d.videoId, d.part, d.draftAt));
        if (state === "unknown" || state === "failed")
          await recordDraft(d.videoId, d.part, {
            draftState: "failed",
            draftError: d.draftError ?? "Sending was interrupted.",
          });
      } else if (d.draftId) {
        const status = await draftStatus(d.draftId);
        if (status && status.state !== d.draftState) await record(data, status);
      }
    }
  };
  let checking: Promise<void> | null = null;
  const timer = setInterval(() => {
    checking ??= check()
      .catch((e: Error) => log(`Couldn't check TikTok drafts: ${e.message}`))
      .finally(() => {
        checking = null;
      });
  }, CHECK_EVERY);
  return async () => {
    clearInterval(timer);
    await Promise.all([worker.close(), checking]);
    await closePosting();
  };
}
