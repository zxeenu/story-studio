import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { storyFileSchema } from "@vd/core";
import { fileVersion, getStory, listStories, matchVersion } from "./index";
import { FOLDER } from "./ingest";

export type Exported =
  | { slug: string; title: string; file: string; result: "added" | "updated" | "unchanged" }
  | { slug: string; title: string; file: string; result: "skipped"; why: string }
  /** `file` is a copy that was there already. Export never touches it. */
  | { slug: string; title: string; file: string | null; result: "private" };
type StoryFile = { name: string; json: unknown; stories: Record<string, unknown>[]; changed: boolean };

/** A story the way it looks in a file. */
export async function storyFile(slug: string) {
  const { story, version } = await getStory(slug);
  return { version, content: storyFileSchema.parse({ slug, ...story }) };
}
export const asText = (json: unknown) => `${JSON.stringify(json, null, 2)}\n`;

async function readFolder(folder: string) {
  const files = new Map<string, StoryFile | null>();
  for (const name of (await readdir(folder)).filter((f) => f.endsWith(".json"))) {
    try {
      const json: unknown = JSON.parse(await readFile(path.join(folder, name), "utf8"));
      const stories = (Array.isArray(json) ? json : [json]).filter((s) => typeof s === "object" && s !== null);
      files.set(name, { name, json, stories, changed: false });
    } catch {
      files.set(name, null);
    }
  }
  return files;
}
const holding = (files: Map<string, StoryFile | null>, slug: string) =>
  [...files.values()].find((f) => f?.stories.some((s) => s.slug === slug));

/** The file in stories/ that has this story, if any. */
export const fileWith = async (slug: string, folder = FOLDER) => holding(await readFolder(folder), slug)?.name ?? null;

/**
 * Write every story's current version to stories/, so it can be kept in git and ingested again.
 * Private stories are left out.
 * A file with changes that were never ingested is left alone, because nothing else has them.
 */
export async function exportStories(folder = FOLDER): Promise<Exported[]> {
  const files = await readFolder(folder);
  const results: Exported[] = [];
  const exported: [slug: string, version: number][] = [];
  for (const { slug, title, private: isPrivate } of await listStories()) {
    const holder = holding(files, slug);
    if (isPrivate) {
      results.push({ slug, title, file: holder?.name ?? null, result: "private" });
      continue;
    }
    const name = holder?.name ?? `${slug}.json`;
    const skip = (why: string) => results.push({ slug, title, file: name, result: "skipped", why });
    const { content, version } = await storyFile(slug).catch(() => ({ content: null, version: 0 }));
    if (!content) {
      skip("this story can't be written to a file");
      continue;
    }
    if (holder) {
      const there = holder.stories.find((s) => s.slug === slug)!;
      const parsed = storyFileSchema.safeParse(there);
      if (!parsed.success) {
        skip(`${name} has a mistake in it. Fix or delete the file first`);
        continue;
      }
      if (isDeepStrictEqual(JSON.parse(asText(parsed.data)), JSON.parse(asText(content))))
        results.push({ slug, title, file: name, result: "unchanged" });
      else {
        const { slug: _, ...story } = parsed.data;
        if (!(await matchVersion(slug, story))) {
          skip(`${name} has changes that aren't in the studio. Ingest or delete the file first`);
          continue;
        }
        for (const key of Object.keys(there)) delete there[key];
        Object.assign(there, content);
        holder.changed = true;
        results.push({ slug, title, file: name, result: "updated" });
      }
    } else if (files.has(name)) {
      skip(
        files.get(name)
          ? `${name} is already used for something else`
          : `${name} can't be read as JSON. Fix or delete the file first`,
      );
      continue;
    } else {
      files.set(name, { name, json: content, stories: [content], changed: true });
      results.push({ slug, title, file: name, result: "added" });
    }
    exported.push([slug, version]);
  }
  for (const file of files.values()) {
    if (!file?.changed) continue;
    const partial = path.join(folder, `.${file.name}.partial`);
    await writeFile(partial, asText(file.json));
    await rename(partial, path.join(folder, file.name));
  }
  // Later edits now start a new version, so ingesting these files again can't undo them.
  for (const [slug, version] of exported) await fileVersion(slug, version);
  return results;
}
