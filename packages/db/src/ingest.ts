import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PermanentError, storyFileSchema, type Story } from "@vd/core";
import { storiesIn } from "./extract";
import { getStory, ingestStory, type FileResult } from "./index";

export const FOLDER = path.resolve(import.meta.dirname, "../../../stories");
export type Ingested = { slug: string; title: string } & FileResult;

type Entry = { name: string; json: unknown };

function parse(name: string, text: string, problems: string[]): Entry[] {
  try {
    const json: unknown = JSON.parse(text);
    return Array.isArray(json)
      ? json.map((one, i) => ({ name: `${name}, story ${i + 1}`, json: one }))
      : [{ name, json }];
  } catch (e) {
    problems.push(`${name}: isn't valid JSON. ${(e as Error).message}`);
    return [];
  }
}

function check(entries: Entry[], problems: string[]) {
  const found = new Map<string, { name: string; story: Story }>();
  for (const { name, json } of entries) {
    const parsed = storyFileSchema.safeParse(json);
    if (!parsed.success) {
      for (const i of parsed.error.issues) {
        const missing = i.path[0] === "slug" && !(json as { slug?: unknown })?.slug;
        problems.push(
          `${name}: ${missing ? 'needs a "slug", such as "last-lighthouse"' : `${i.path.length ? `${i.path.join(".")}: ` : ""}${i.message}`}`,
        );
      }
      continue;
    }
    const { slug, ...story } = parsed.data;
    const other = found.get(slug);
    if (other) problems.push(`${name}: has the same slug as ${other.name} (${slug})`);
    else found.set(slug, { name, story });
  }
  if (problems.length)
    throw new PermanentError(`Nothing was added. Fix these first:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  return found;
}

/** Check every story before writing any, so one mistake means nothing changes. */
async function ingest(entries: Entry[], problems: string[]): Promise<Ingested[]> {
  const found = check(entries, problems);
  const results: Ingested[] = [];
  for (const [slug, { story }] of found)
    results.push({ slug, title: story.title, ...(await ingestStory(slug, story)) });
  return results;
}

async function readFiles(files: string[]) {
  const chosen = files.length
    ? files
    : (await readdir(FOLDER))
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => path.join(FOLDER, f));
  const problems: string[] = [];
  const entries: Entry[] = [];
  for (const file of chosen) {
    const name = path.basename(file);
    const text = await readFile(file, "utf8").catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "ENOENT") throw e;
      return null;
    });
    if (text === null) problems.push(`${name}: file not found`);
    else entries.push(...parse(name, text, problems));
  }
  return { entries, problems };
}

/** Put story files into the database, by slug. See `ingestStory` for what happens to each. */
export async function ingestStories(files: string[] = []): Promise<Ingested[]> {
  const { entries, problems } = await readFiles(files);
  return ingest(entries, problems);
}

/** The stories in stories/ by slug, without adding them. Throws if any has a mistake. */
export async function checkStories() {
  const { entries, problems } = await readFiles([]);
  return check(entries, problems);
}

const PROMPT = path.resolve(import.meta.dirname, "../../../prompts/story.md");
const sceneTexts = (json: unknown) =>
  JSON.stringify((json as { scenes?: { text?: unknown }[] } | null)?.scenes?.map?.((s) => s?.text));

/** What the prompt's example says. Its {{blanks}} can stand for text or numbers, so any value will do. */
export async function promptExamples() {
  const prompt = (await readFile(PROMPT, "utf8")).replace(/\{\{\w+\}\}/g, "0");
  return new Set(storiesIn(prompt).map((s) => sceneTexts(JSON.parse(s))));
}

/**
 * The same, from text sent by the studio, which can have other words around the stories.
 * With `into`, the text holds one story, which becomes that story's next version whatever its own slug.
 */
export async function ingestTexts(texts: { name: string; text: string }[], into?: string): Promise<Ingested[]> {
  if (into !== undefined) await getStory(into);
  // Pasting a whole chat brings the prompt along. Its example is not a story to add.
  const examples = await promptExamples();
  const problems: string[] = [];
  const entries: Entry[] = [];
  for (const { name, text } of texts) {
    const parts = storiesIn(text);
    if (!parts.length) {
      // Text that starts like JSON gets told what's wrong with it.
      if (/^\s*[{[]/.test(text)) entries.push(...parse(name, text, problems));
      else problems.push(`${name}: has no story in it. Include everything, with the curly brackets`);
      continue;
    }
    const before = problems.length;
    const all = parts.flatMap((part, i) => parse(parts.length > 1 ? `${name}, block ${i + 1}` : name, part, problems));
    const real = all.filter((e) => !examples.has(sceneTexts(e.json)));
    if (!real.length && problems.length === before && all.length)
      problems.push(
        `${name}: only has the example from the prompt. Paste the prompt into an AI chat first, then paste its answer here`,
      );
    entries.push(...real);
  }
  if (into !== undefined && !problems.length) {
    if (entries.length !== 1)
      throw new PermanentError(
        `Nothing was added. There are ${entries.length} stories in that, and a version needs exactly one.`,
      );
    entries[0]!.json = { ...(entries[0]!.json as object), slug: into };
  }
  return ingest(entries, problems);
}
