import "@vd/core/env";
import { storyFields } from "@vd/core";
import { listVoices, speak } from "@vd/core/speech";
import { closeDatabase, getStory, listStories } from "@vd/db";
import { exportStories } from "@vd/db/export";
import { ingestStories } from "@vd/db/ingest";
import { addStory, closeQueues, retryRun, SPEECH_CACHE, startWorkers, status } from "@vd/pipeline";
import { Command } from "commander";

const program = new Command("vd");

program
  .command("stories")
  .description("list your stories")
  .action(async () => {
    for (const s of await listStories()) console.log(`${s.slug}  ${s.title}  version ${s.version}, ${s.scenes} scenes`);
  });

program
  .command("ingest [files...]")
  .description("put story files into the database (every file in stories/ if none are named)")
  .action(async (files: string[]) => {
    const results = await ingestStories(files);
    const say = { added: "added", "new version": "new version", unchanged: "already there, as version" };
    for (const r of results)
      console.log(`${r.slug}  ${r.title}  ${say[r.result]}${r.result === "added" ? "" : ` ${r.version}`}`);
    if (!results.length) console.log("There are no .json files in stories/.");
  });

program
  .command("export")
  .description("write every story that isn't private to stories/, to keep in git and ingest again")
  .action(async () => {
    const results = await exportStories();
    for (const r of results) {
      if (r.result === "private")
        console.log(
          `${r.title}  private, left out${r.file ? `. WARNING: stories/${r.file} still has a copy, so delete it before you commit` : ""}`,
        );
      else console.log(`${r.file}  ${r.title}  ${r.result === "skipped" ? `SKIPPED: ${r.why}` : r.result}`);
    }
    if (results.some((r) => r.result === "skipped")) process.exitCode = 1;
  });

program
  .command("voices")
  .description("list the voices in your ElevenLabs account")
  .action(async () => {
    for (const v of await listVoices()) console.log(`elevenlabs:${v.id}  ${v.name}  ${v.description}`);
  });

program
  .command("audition <story> <voices...>")
  .description("speak the first three scenes in each voice, to compare them")
  .action(async (slug: string, voices: string[]) => {
    const { story } = await getStory(slug);
    const text = story.scenes
      .slice(0, 3)
      .map((s) => s.text)
      .join(" ");
    for (const voice of voices) {
      storyFields.voice.parse(voice);
      const s = await speak(text, voice, SPEECH_CACHE, story.speed);
      console.log(`${voice}  ${s.duration.toFixed(1)}s  ${s.file}`);
    }
  });

program
  .command("add <stories...>")
  .description("queue stories to be made into videos")
  .option("--draft", "half size, with TikTok's covered areas marked")
  .option("--no-music", "leave the music out")
  .option("--background <name>", "use this background for every scene")
  .option("--again", "even if this version already has a video")
  .action(async (slugs: string[], { again, ...options }) => {
    const stories = await Promise.all(slugs.map(async (slug) => [slug, await getStory(slug)] as const));
    for (const [slug, { story, version }] of stories)
      console.log(`queued ${await addStory(slug, version, story, options, again)}`);
  });

program
  .command("work")
  .description("run queued jobs until stopped with Ctrl+C")
  .action(async () => {
    const stop = startWorkers((line) => console.log(`${new Date().toTimeString().slice(0, 8)} ${line}`));
    console.log("Waiting for jobs. Ctrl+C finishes the current jobs, then stops.");
    for (const signal of ["SIGINT", "SIGTERM"] as const)
      process.once(signal, () => void stop().then(() => process.exit(0)));
  });

program
  .command("status")
  .description("show every run and its jobs")
  .action(async () => {
    for (const { runId, title, state, jobs } of await status()) {
      console.log(`${runId}  ${title}  ${state}`);
      for (const j of jobs) {
        const progress = j.state === "active" ? ` ${j.progress}%` : "";
        const error = j.error && j.state !== "completed" ? `  ${j.error}` : "";
        console.log(`  ${j.name.padEnd(12)} ${j.state}${progress}  tries: ${j.attempts}${error}`);
      }
    }
  });

program
  .command("retry <run>")
  .description("retry the failed jobs of a run")
  .action(async (runId: string) => {
    const names = await retryRun(runId);
    console.log(names.length ? `retrying ${names.join(", ")}` : "nothing has failed in that run");
  });

await program.parseAsync().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
if (process.argv[2] !== "work") {
  await closeQueues();
  closeDatabase();
}
