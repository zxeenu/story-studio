/** Kinds of story that the admin made up in a chat. They only live in memory, so a restart forgets them. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { type AiId, PermanentError } from "@vd/core";
import { askAI, canWrite, ROOT } from "@vd/pipeline";
import { z } from "zod";
import { inLine } from "./drafts";
import { addStyle, listStyles, parseStyle, type Style } from "./styles";
import type { Answer } from "./telegram_settings";

/** Which made-up kind a chat uses, in place of the usual one from the settings. */
const chosen = new Map<number, string>();
export const kindOf = (chatId: number) => chosen.get(chatId);

const line = z.string().transform((s, c) => {
  const text = s
    .replace(/\s+/g, " ")
    .replace(/^[-*#\s]+/, "")
    .trim();
  if (!text) c.addIssue("is empty");
  return text;
});
const answer = z.object({
  description: line,
  opening: line,
  reminder: line,
  who: line,
  plan: z.array(line).min(1),
  telling: z.array(line).min(1),
  seeds: z.array(line).min(1),
});
const idFor = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");

/** The same text as a file in prompts/styles would have. */
export function styleFrom(name: string, said: unknown): Style {
  const a = answer.parse(said);
  const shown = name.charAt(0).toUpperCase() + name.slice(1);
  return parseStyle(
    idFor(name),
    `---
name: ${shown}
description: ${a.description}
opening: ${a.opening.replace(/\.$/, "")}
surprise: Surprise me. For example: ${a.seeds[0]}
reminder: ${a.reminder}
---

## Who you are

${a.who}

## Plan

${a.plan.map((x, i) => `${i + 1}. ${x}`).join("\n")}

## Telling

${a.telling.map((x) => `- ${x}`).join("\n")}

## Seeds

${a.seeds.map((x) => `- ${x}`).join("\n")}
`,
  );
}

async function makeUp(name: string, ai: AiId, signal: AbortSignal): Promise<Style> {
  if (!(await canWrite(ai))) throw new PermanentError("The story writer isn't ready.");
  const prompt = (await readFile(path.join(ROOT, "prompts/kind.md"), "utf8")).replace("{{name}}", () => name);
  const string = { type: "string" };
  const some = (n: number) => ({ type: "array", items: string, minItems: n, maxItems: n });
  const properties = {
    description: string,
    opening: string,
    reminder: string,
    who: string,
    plan: some(3),
    telling: some(5),
    seeds: some(6),
  };
  const format = { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
  const { text } = await inLine(() => askAI(ai, [{ role: "user", content: prompt }], format, () => {}, signal));
  return styleFrom(name, JSON.parse(text));
}

/**
 * Does `.story-set kind` for a kind that isn't one of the files. Null for anything else, which is up to the usual
 * settings. Making one up takes a while.
 */
export async function kindCommand(
  typed: string,
  chatId: number,
  ai: AiId,
  signal: AbortSignal,
  make = makeUp,
): Promise<Answer | null> {
  const name = /^kind\s+([\s\S]+)$/i.exec(typed.trim())?.[1]?.replace(/\s+/g, " ");
  if (!name || name.length > 40 || !/\p{L}/u.test(name)) return null;
  const wanted = name.toLowerCase();
  // Turns on the setting with that name.
  if (wanted === "chaos") return null;
  const known = (await listStyles()).find((s) => s.id === idFor(name) || s.name.toLowerCase() === wanted);
  if (known && !known.madeUp) {
    chosen.delete(chatId);
    return null;
  }
  try {
    const style = known ?? (await make(name, ai, signal));
    if (!known) addStyle(style);
    chosen.set(chatId, style.id);
    return {
      settings: null,
      ok: true,
      text: known
        ? `kind is now ${style.id} in this chat.`
        : `There was no such kind, so now there is. ${style.name}: ${style.description}\nThis chat uses it until the studio restarts, or until you choose another. To go back: .story-set kind any`,
    };
  } catch (e) {
    if (signal.aborted) throw e;
    return { settings: null, ok: false, text: `Couldn't make up "${name}" just now. Try again in a minute.` };
  }
}
