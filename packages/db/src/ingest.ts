import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PermanentError, storyFileSchema, type Story } from "@vd/core";
import { ingestStory, type FileResult } from "./index";

const FOLDER = path.resolve(import.meta.dirname, "../../../stories");
export type Ingested = { slug: string; title: string } & FileResult;

type Entry = { name: string; json: unknown };

function parse(name: string, text: string, problems: string[]): Entry[] {
  try {
    const json: unknown = JSON.parse(text);
    return Array.isArray(json) ? json.map((one, i) => ({ name: `${name}, story ${i + 1}`, json: one })) : [{ name, json }];
  } catch (e) {
    problems.push(`${name}: isn't valid JSON. ${(e as Error).message}`);
    return [];
  }
}

/** Check every story before writing any, so one mistake means nothing changes. */
async function ingest(entries: Entry[], problems: string[]): Promise<Ingested[]> {
  const found = new Map<string, { name: string; story: Story }>();
  for (const { name, json } of entries) {
    const parsed = storyFileSchema.safeParse(json);
    if (!parsed.success) {
      for (const i of parsed.error.issues) {
        const missing = i.path[0] === "slug" && !(json as { slug?: unknown })?.slug;
        problems.push(`${name}: ${missing ? 'needs a "slug", such as "last-lighthouse"' : `${i.path.length ? `${i.path.join(".")}: ` : ""}${i.message}`}`);
      }
      continue;
    }
    const { slug, ...story } = parsed.data;
    const other = found.get(slug);
    if (other) problems.push(`${name}: has the same slug as ${other.name} (${slug})`);
    else found.set(slug, { name, story });
  }
  if (problems.length) throw new PermanentError(`Nothing was added. Fix these first:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  const results: Ingested[] = [];
  for (const [slug, { story }] of found) results.push({ slug, title: story.title, ...(await ingestStory(slug, story)) });
  return results;
}

/** Put story files into the database, by slug. See `ingestStory` for what happens to each. */
export async function ingestStories(files: string[] = []): Promise<Ingested[]> {
  const chosen = files.length ? files : (await readdir(FOLDER)).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(FOLDER, f));
  const problems: string[] = [];
  const entries: Entry[] = [];
  for (const file of chosen) {
    const name = path.basename(file);
    const text = await readFile(file, "utf8").catch((e: NodeJS.ErrnoException) => { if (e.code !== "ENOENT") throw e; return null; });
    if (text === null) problems.push(`${name}: file not found`);
    else entries.push(...parse(name, text, problems));
  }
  return ingest(entries, problems);
}

/** The same, from pasted text. AI answers often have a code block or a few words around the JSON. */
export async function ingestText(text: string): Promise<Ingested[]> {
  const block = /```(?:json)?\s*\n([\s\S]*?)```/.exec(text)?.[1] ?? text;
  const start = block.search(/[[{]/);
  if (start < 0) throw new PermanentError("There is no story in that text. Paste the whole answer, including the part in curly brackets.");
  const json = block.slice(start, Math.max(block.lastIndexOf("}"), block.lastIndexOf("]")) + 1);
  const problems: string[] = [];
  return ingest(parse("Pasted text", json, problems), problems);
}
