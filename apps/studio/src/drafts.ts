/** Stories the story writer is working on. They live in memory until someone keeps them. */
import { randomUUID } from "node:crypto";
import {
  draftProblems,
  partFormat,
  partWords,
  PermanentError,
  planFormat,
  scenesOf,
  tidyDraft,
  warn,
  wordsPerPart,
  type AiId,
  MAX_PARTS,
  type DraftRules,
  type Story,
} from "@vd/core";
import { askAI, type Message } from "@vd/pipeline";
import { hasBackground, withBackground } from "./backgrounds";

export type Draft = {
  id: string;
  idea: string;
  series: string | null;
  /** The story it is a new version of. */
  remixOf: { slug: string; title: string } | null;
  state: "waiting" | "writing" | "ready" | "failed";
  /** What it's doing now, in words. */
  step: string;
  /** From 0 to 1. Never goes down. */
  progress: number;
  /** While it's being written, only the parts that are finished. */
  story: Story | null;
  /** What the writer didn't get right. */
  problems: string[];
  /** Who writes it, or wrote it. */
  by: AiId;
  /** Why that isn't who was asked. */
  note: string | null;
  error: string | null;
};
export type Prompt = {
  text: string;
  rules: DraftRules;
  private: boolean /** What this style of story opens with. */;
  opening: string /** Said again with every part, because a small model forgets. */;
  reminder: string;
  /** Goes behind every scene. Null leaves it to the writer. */
  background?: string | null;
};
type Kept = { draft: Draft; stop: AbortController; private: boolean };

const drafts = new Map<string, Kept>();
/** The model does one story at a time. */
let line: Promise<unknown> = Promise.resolve();
const FIXES = 2;
/** The share of the work that the plan is. */
const PLANNED = 0.12;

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
export async function keepDraft(
  id: string,
  create: (story: Story, isPrivate: boolean, remixOf: Draft["remixOf"]) => Promise<string>,
) {
  const kept = own(id);
  if (kept.draft.state !== "ready" || !kept.draft.story) throw new PermanentError("This draft isn't finished yet.");
  // Taken out first, so a double click can't add it twice.
  drafts.delete(id);
  try {
    return await create(kept.draft.story, kept.private, kept.draft.remixOf);
  } catch (e) {
    drafts.set(id, kept);
    throw e;
  }
}

export function startDrafts(
  idea: string,
  series: string | null,
  count: number,
  ai: AiId,
  prompt: () => Promise<Prompt>,
  remixOf: Draft["remixOf"] = null,
) {
  if (listDrafts().filter((d) => d.state !== "ready" && d.state !== "failed").length + count > 6)
    throw new PermanentError("The writer already has enough to do. Wait for a draft to finish.");
  for (let i = 0; i < count; i++) {
    const kept: Kept = {
      draft: {
        id: randomUUID(),
        idea,
        series,
        remixOf,
        state: "waiting",
        step: "Waiting for its turn",
        progress: 0,
        story: null,
        problems: [],
        by: ai,
        note: null,
        error: null,
      },
      stop: new AbortController(),
      private: false,
    };
    drafts.set(kept.draft.id, kept);
    line = line.then(async () => {
      if (kept.stop.signal.aborted) return;
      try {
        await write(kept, await prompt());
      } catch (e) {
        if (kept.stop.signal.aborted) return;
        warn(`A draft failed: ${(e as Error).message}`);
        Object.assign(kept.draft, { state: "failed", error: (e as Error).message });
      }
    });
  }
}

async function write(kept: Kept, prompt: Prompt) {
  const { draft, stop } = kept;
  kept.private = prompt.private;
  // Drafts of the same idea shouldn't all turn out alike.
  const others = listDrafts()
    .filter((d) => d.id !== draft.id && d.idea === draft.idea && d.series === draft.series && d.story)
    .map((d) => `"${d.story!.title}": ${d.story!.scenes.at(-1)!.text}`);
  const { background } = prompt;
  const {
    story,
    ending: _,
    ...rest
  } = await writeStory(draft.idea, prompt, draft.by, stop.signal, others, ({ step, progress, story }) =>
    Object.assign(draft, {
      state: "writing",
      step,
      progress: Math.max(draft.progress, progress),
      story: story ?? draft.story,
    }),
  );
  Object.assign(draft, {
    state: "ready",
    progress: 1,
    ...rest,
    story: background && hasBackground(background) ? withBackground(story, background) : story,
  });
}

/** Waits for the stories before it to be written. */
export function inLine<T>(work: () => Promise<T>): Promise<T> {
  const next = line.then(work);
  line = next.catch(() => {});
  return next;
}

type Step = { step: string; progress: number; story?: Story };
/** Has the model plan a story, then write it part by part. Each part is put right before the next one builds on it. */
export async function writeStory(
  idea: string,
  { text, rules, opening, reminder }: Pick<Prompt, "text" | "rules" | "opening" | "reminder">,
  ai: AiId,
  signal: AbortSignal,
  others: string[] = [],
  on: (now: Step) => void = () => {},
): Promise<{ story: Story; ending: string; problems: string[]; by: AiId; note: string | null }> {
  let by = ai;
  let note: string | null = null;
  /** Progress goes from `start` to `end` as the answer gets to about `letters` long. */
  const answer = async (
    messages: Message[],
    format: object,
    step: string,
    [start, end]: [number, number],
    letters: number,
  ) => {
    on({ step, progress: start });
    const { text: said, ...who } = await askAI(
      by,
      messages,
      format,
      (t) => on({ step, progress: start + (end - start) * Math.min(1, t.length / letters) }),
      signal,
    );
    // Whoever took over also finishes the story.
    by = who.by;
    note ??= who.because;
    try {
      return { said, json: JSON.parse(said) };
    } catch {
      throw new Error("The story writer's answer was cut off. Try again.");
    }
  };

  const talk: Message[] = [
    {
      role: "user",
      content: `${text.replace("{{idea}}", () => idea)}

## How to answer here

You write this story in steps, and answer each one with a JSON object alone, without a code block.

First send only the plan, without any scenes. Put your thinking in \`plan\`, in under 120 words: the twist, what the listener hears early that sets it up, and who tells it: someone who was there and says "I", from the first line to the last. In \`ending\`, write what the listener finds out at the very end, as a plain fact in one sentence, the way the narrator would say it, with "I" for themselves: who did what, or what was true all along. It is never a question, and never something that is about to happen. In \`parts\`, list the \`events\` of each part in order, and what it \`stopsOn\`. Every event is something new that happens, and each part moves the story on. In \`characters\`, list who speaks besides the narrator, or nobody.${rules.maxParts ? ` The story has ${rules.maxParts === 1 ? "exactly one part, so set it up, turn it and end it there, with nothing left for later" : `at most ${rules.maxParts} parts`}, whatever the idea asks for.` : ""}${reminder ? `\n\n${reminder}` : ""}
${others.length ? `\nThese were already written from the same idea. Tell a clearly different story, with another twist:\n\n${others.map((o) => `- ${o}`).join("\n")}\n` : ""}`,
    },
  ];
  const { said, json: plan } = await answer(talk, planFormat(rules), "Planning the story", [0, PLANNED], 2500);
  talk.push({ role: "assistant", content: said });

  const { voice, speed } = tidyDraft({ ...plan, scenes: [] }, rules);
  const [from, to] = partWords(voice, speed, rules.maxSeconds);
  const speakers = [
    ...new Set<string>([...(rules.fixed?.characters ?? []), ...plan.characters].map((c) => c.name.trim())),
  ].filter((n) => n && n.toLowerCase() !== "narrator");
  const parts: { events: string[]; stopsOn: string }[] = plan.parts.slice(0, rules.maxParts ?? MAX_PARTS);
  if (!parts.length) throw new Error("The plan had no parts in it. Try again.");
  const at = (done: number) => PLANNED + ((1 - PLANNED) * done) / parts.length;
  const scenes: object[] = [];
  // Far up in a long prompt by now, and a small model drifts away from it.
  const once = `The idea again, which every scene has to be about:\n\n${idea}`;
  for (const [i, part] of parts.entries()) {
    const last = i === parts.length - 1;
    const request: Message = {
      role: "user",
      content: `Now write part ${i + 1} of ${parts.length}, all of it: ${from} to ${to} words, in scenes of about 20 words each. Tell these events in full, one after the other, with what was seen, said and done:

${part.events.map((e) => `- ${e}`).join("\n")}

${last ? `The story has to finish here. Put everything up to the end in \`scenes\`, and the last line or two in \`ending\`, where the narrator says this in their own words, plainly, without a question, and as "I": ${plan.ending}` : `Stop on: ${part.stopsOn}`}
${i ? "\nThe recap is read out before this part by itself, so don't repeat it, or anything else already told. Go straight on.\n" : `\nOpen with ${opening}, in under 15 words.\n`}\nThe same person tells every part, as in the plan.\n\n${once}\n${reminder ? `\n${reminder}\n` : ""}
Every scene is told in \`narrator\`.${speakers.length ? ` In up to a third of the scenes, someone else answers aloud right after it. Then add a \`reply\`, with their name in \`character\`, and in \`says\` the exact words that come out of their mouth, about this story, calling themselves "I". Never describe there what they say or do, because that is telling, and belongs to the narrator. The \`narrator\` before it makes clear who is about to speak.` : ""}
${rules.sounds.length ? "\nMost parts need no sound, so `sounds` is usually an empty list. Add one only when the narrator names something loud that makes exactly that sound, and never for a mood, a feeling or a twist. In `words`, copy a few words exactly from the narrator's scene where it happens.\n" : ""}`,
    };
    let least = Math.ceil(from / 20);
    let best: { said: string; scenes: object[]; problems: string[] } | null = null;
    const again: Message[] = [];
    for (let n = 0; n <= FIXES; n++) {
      const { said, json } = await answer(
        [...talk, request, ...again],
        partFormat(rules, speakers, least, last),
        `${n ? "Improving" : "Writing"} part ${i + 1} of ${parts.length}`,
        [at(i + (n ? 0.8 : 0)), at(i + (n ? 0.95 : 0.8))],
        to * 9,
      );
      const written = scenesOf(json, rules.sounds);
      const alone = tidyDraft({ ...plan, scenes: written }, rules);
      const problems = draftProblems(alone, rules.maxSeconds).filter(
        (p) => i === 0 || !p.startsWith("The first sentence"),
      );
      if (!best || problems.length <= best.problems.length) best = { said, scenes: written, problems };
      if (!problems.length) break;
      // Its scenes turned out shorter or longer than planned, so ask for as many as it takes.
      const words = wordsPerPart(alone)[0]!;
      least = Math.min(40, Math.max(4, Math.round(((from + to) / 2 / Math.max(words, 1)) * json.scenes.length)));
      again.splice(
        0,
        Infinity,
        { role: "assistant", content: said },
        {
          role: "user",
          content: `Put these right, keep what works, and send this whole part again, in about ${least} scenes:\n\n${problems.map((p) => `- ${p.replace("The story", "This part")}`).join("\n")}`,
        },
      );
    }
    talk.push(request, { role: "assistant", content: best!.said });
    scenes.push(...best!.scenes.map((s, k, all) => ({ ...s, breakAfter: !last && k === all.length - 1 })));
    on({ step: "", progress: at(i + 1), story: tidyDraft({ ...plan, scenes }, rules) });
  }
  const story = tidyDraft({ ...plan, scenes }, rules);
  return {
    story,
    ending: String(plan.ending ?? "").trim(),
    problems: draftProblems(story, rules.maxSeconds),
    by,
    note,
  };
}
