import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { storySchema, type Story } from "@vd/core";
import { listVoices, speak } from "@vd/core/speech";
import { addStory, closeQueues, retryRun, SPEECH_CACHE, startWorkers, status } from "@vd/pipeline";
import { Command } from "commander";

const ROOT = path.resolve(import.meta.dirname, "../../..");
if (existsSync(path.join(ROOT, ".env"))) process.loadEnvFile(path.join(ROOT, ".env"));

async function load(file: string): Promise<Story> {
  const result = storySchema.safeParse(JSON.parse(await readFile(file, "utf8")));
  if (result.success) return result.data;
  throw new Error(result.error.issues.map((i) => `${i.path.join(".") || "story"}: ${i.message}`).join("\n"));
}

const program = new Command("vd");

program.command("check <story>").description("validate a story file").action(async (file: string) => {
  const story = await load(file);
  console.log(`OK: "${story.title}", ${story.scenes.length} scenes`);
});

program.command("voices").description("list the voices in your ElevenLabs account").action(async () => {
  for (const v of await listVoices()) console.log(`elevenlabs:${v.id}  ${v.name}  ${v.description}`);
});

program
  .command("audition <story> <voices...>")
  .description("speak the first three scenes in each voice, to compare them")
  .action(async (file: string, voices: string[]) => {
    const story = await load(file);
    const text = story.scenes.slice(0, 3).map((s) => s.text).join(" ");
    for (const voice of voices) {
      storySchema.shape.voice.parse(voice);
      const s = await speak(text, voice, SPEECH_CACHE);
      console.log(`${voice}  ${s.duration.toFixed(1)}s  ${s.file}`);
    }
  });

program
  .command("add <stories...>")
  .description("queue stories to be made into videos")
  .option("--draft", "half size, with TikTok's covered areas marked")
  .option("--no-music", "leave the music out")
  .option("--background <name>", "use this background for every scene")
  .action(async (files: string[], options) => {
    const stories = await Promise.all(files.map(async (f) => [path.basename(f, ".json"), await load(f)] as const));
    for (const [slug, story] of stories) console.log(`queued ${await addStory(slug, story, options)}`);
  });

program.command("work").description("run queued jobs until stopped with Ctrl+C").action(async () => {
  const stop = startWorkers((line) => console.log(`${new Date().toTimeString().slice(0, 8)} ${line}`));
  console.log("Waiting for jobs. Ctrl+C finishes the current jobs, then stops.");
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void stop().then(() => process.exit(0)));
});

program.command("status").description("show every run and its jobs").action(async () => {
  for (const { runId, title, state, jobs } of await status()) {
    console.log(`${runId}  ${title}  ${state}`);
    for (const j of jobs) {
      const progress = j.state === "active" ? ` ${j.progress}%` : "";
      const error = j.error && j.state !== "completed" ? `  ${j.error}` : "";
      console.log(`  ${j.name.padEnd(12)} ${j.state}${progress}  tries: ${j.attempts}${error}`);
    }
  }
});

program.command("retry <run>").description("retry the failed jobs of a run").action(async (runId: string) => {
  const names = await retryRun(runId);
  console.log(names.length ? `retrying ${names.join(", ")}` : "nothing has failed in that run");
});

await program.parseAsync().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
await closeQueues();
