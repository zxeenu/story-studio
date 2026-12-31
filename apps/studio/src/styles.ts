/** The kinds of story the prompt can ask for: one file each in prompts/styles, read every time so edits show up. */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PermanentError, USUAL_STYLE } from "@vd/core";

const FOLDER = path.resolve(import.meta.dirname, "../../../prompts/styles");
export type Style = {
  id: string;
  /** From a chat, and gone after a restart. */
  madeUp?: boolean;
  name: string;
  description: string;
  /** What the first sentence gives away, to fit after "Open with". */
  opening: string;
  /** The idea when nobody typed one. */
  surprise: string;
  /** Repeated to the story writer with every part. Empty if the file has none. */
  reminder: string;
  /** Ideas for when someone asks for a story without one. */
  seeds: string[];
  who: string;
  plan: string;
  telling: string;
  /** Regulars, and how they look in pictures. The first one has to be in a story for the others to count. */
  cast: { name: string; look: string }[];
};

export function parseStyle(id: string, text: string): Style {
  const [, top, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, "\n")) ?? [];
  const need = (what: string, found: string | undefined) => {
    if (!found?.trim()) throw new PermanentError(`prompts/styles/${id}.md has no ${what}.`);
    return found.trim();
  };
  const found = (key: string) => new RegExp(`^${key}:(.*)$`, "m").exec(top ?? "")?.[1];
  const line = (key: string) => need(`"${key}:" line at the top`, found(key));
  const find = (title: string) =>
    `\n${body ?? ""}`
      .split(/\n## /)
      .find((s) => s.startsWith(`${title}\n`))
      ?.slice(title.length);
  const section = (title: string) => need(`"## ${title}" section`, find(title));
  return {
    id,
    name: line("name"),
    description: line("description"),
    opening: line("opening"),
    surprise: line("surprise"),
    reminder: found("reminder")?.trim() ?? "",
    seeds: [...(find("Seeds") ?? "").matchAll(/^- (.+)$/gm)].map((m) => m[1]!.trim()),
    who: section("Who you are"),
    plan: section("Plan"),
    telling: section("Telling"),
    cast: [...(find("Cast") ?? "").matchAll(/^- ([^:\n]+): (.+)$/gm)].map((m) => ({
      name: m[1]!.trim(),
      look: m[2]!.trim(),
    })),
  };
}

const madeUp = new Map<string, Style>();
export const addStyle = (style: Style) => void madeUp.set(style.id, { ...style, madeUp: true });

/** The usual one first, then by name. */
export async function listStyles(): Promise<Style[]> {
  const files = (await readdir(FOLDER)).filter((n) => n.endsWith(".md"));
  const styles = await Promise.all(
    files.map(async (n) => parseStyle(n.slice(0, -3), await readFile(path.join(FOLDER, n), "utf8"))),
  );
  return [...styles, ...madeUp.values()].sort(
    (a, b) => Number(b.id === USUAL_STYLE) - Number(a.id === USUAL_STYLE) || a.name.localeCompare(b.name),
  );
}

/** The usual one if it has been removed since it was chosen. */
export async function styleNamed(id = USUAL_STYLE): Promise<Style> {
  const styles = await listStyles();
  const found = styles.find((s) => s.id === id) ?? styles[0];
  if (!found) throw new PermanentError("There are no files in prompts/styles.");
  return found;
}

/** A random kind of story with something to start from, for a request without an idea. Ideas in `used` come last. */
export function pickSeed(styles: Style[], used: string[] = [], random = Math.random): { style: string; text: string } {
  const one = <T>(items: T[]) => items[Math.floor(random() * items.length)]!;
  const left = styles.map((s) => ({ ...s, seeds: s.seeds.filter((seed) => !used.includes(seed)) }));
  const fresh = left.filter((s) => s.seeds.length);
  const style = one(fresh.length ? fresh : styles);
  return { style: style.id, text: style.seeds.length ? one(style.seeds) : style.surprise };
}
