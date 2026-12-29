/** Stories the story writer is working on. They live in memory until someone keeps them. */
import { randomUUID } from "node:crypto";
import { draftFormat, draftProblems, PermanentError, tidyDraft, type DraftRules, type Story } from "@vd/core";
import { ask, type Message } from "@vd/pipeline";

export type Draft = {
  id: string;
  idea: string;
  series: string | null;
  state: "waiting" | "writing" | "fixing" | "ready" | "failed";
  /** Words written so far, plan included. */
  written: number;
  story: Story | null;
  /** What the writer didn't get right. */
  problems: string[];
  error: string | null;
};
type Prompt = { text: string; rules: DraftRules; private: boolean };
type Kept = { draft: Draft; stop: AbortController; private: boolean };

const drafts = new Map<string, Kept>();
/** The model does one story at a time. */
let line: Promise<unknown> = Promise.resolve();
const FIXES = 2;

const own = (id: string) => {
  const found = drafts.get(id);
  if (!found) throw new PermanentError("That draft no longer exists.");
  return found;
};
export const listDrafts = () => [...drafts.values()].map((d) => d.draft);
export function dropDraft(id: string) {
  drafts.get(id)?.stop.abort();
  drafts.delete(id);
}
export async function keepDraft(id: string, create: (story: Story, isPrivate: boolean) => Promise<string>) {
  const kept = own(id);
  if (kept.draft.state !== "ready" || !kept.draft.story) throw new PermanentError("This draft isn't finished yet.");
  // Taken out first, so a double click can't add it twice.
  drafts.delete(id);
  try {
    return await create(kept.draft.story, kept.private);
  } catch (e) {
    drafts.set(id, kept);
    throw e;
  }
}

export function startDrafts(idea: string, series: string | null, count: number, prompt: () => Promise<Prompt>) {
  if (listDrafts().filter((d) => d.state !== "ready" && d.state !== "failed").length + count > 6) throw new PermanentError("The writer already has enough to do. Wait for a draft to finish.");
  for (let i = 0; i < count; i++) {
    const kept: Kept = { draft: { id: randomUUID(), idea, series, state: "waiting", written: 0, story: null, problems: [], error: null }, stop: new AbortController(), private: false };
    drafts.set(kept.draft.id, kept);
    line = line.then(async () => {
      if (kept.stop.signal.aborted) return;
      try {
        await write(kept, await prompt());
      } catch (e) {
        if (kept.stop.signal.aborted) return;
        console.error("The story writer failed:", e);
        Object.assign(kept.draft, { state: "failed", error: (e as Error).message });
      }
    });
  }
}

async function write(kept: Kept, { text, rules, private: isPrivate }: Prompt) {
  const { draft, stop } = kept;
  kept.private = isPrivate;
  // Drafts of the same idea shouldn't all turn out alike.
  const others = listDrafts().filter((d) => d.id !== draft.id && d.idea === draft.idea && d.series === draft.series && d.story).map((d) => `"${d.story!.title}": ${d.story!.scenes.at(-1)!.text}`);
  const request = `${text.replace("{{idea}}", () => draft.idea)}

## How to answer here

Answer with the JSON object alone, without a code block. Leave out \`slug\`, \`speed\` and anything else the format doesn't offer. Put your planning in \`plan\`: the twist, what the listener hears early that sets it up, who tells it, and what each part stops on. Keep it under 120 words.
${others.length ? `\nThese were already written from the same idea. Tell a clearly different story, with another twist:\n\n${others.map((o) => `- ${o}`).join("\n")}\n` : ""}`;
  const messages: Message[] = [{ role: "user", content: request }];
  const format = draftFormat(rules);
  const answer = async () => {
    const said = await ask(messages, format, (t) => { draft.written = t.split(/\s+/).length; }, stop.signal);
    let json: unknown;
    try {
      json = JSON.parse(said);
    } catch {
      throw new Error("The story writer's answer was cut off. Try again.");
    }
    const story = tidyDraft(json, rules);
    return { said, story, problems: draftProblems(story) };
  };
  draft.state = "writing";
  let best = await answer();
  let last = best;
  for (let i = 0; i < FIXES && best.problems.length; i++) {
    draft.state = "fixing";
    // Only the newest try is sent along, which keeps the conversation within the model's memory.
    messages.splice(1, Infinity, { role: "assistant", content: last.said }, { role: "user", content: `Good start. Put these right, keep what works, and send the whole story again:\n\n${last.problems.map((p) => `- ${p}`).join("\n")}` });
    last = await answer();
    if (last.problems.length <= best.problems.length) best = last;
  }
  Object.assign(draft, { state: "ready", story: best.story, problems: best.problems });
}
