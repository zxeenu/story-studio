/** Asks whichever AI was chosen. The one on this computer takes over when that one can't answer. */
import { type AiId, AIS, type AiMaker, PermanentError, warn } from "@vd/core";
import { askClaude, type ClaudeId, claudeProblem, claudeReady } from "./claude";
import { Declined, type Problem, Quiet } from "./declined";
import { askGemini, type GeminiId, geminiProblem, geminiReady } from "./gemini";
import { ask, type Message, writerState } from "./writer";

/** Whether there is a key for each. */
export const aiKeys = (): Record<AiMaker, boolean> => ({ claude: claudeReady(), gemini: geminiReady() });
const hasKey = (ai: AiId) => {
  const { maker } = AIS[ai];
  return maker !== null && aiKeys()[maker];
};

/** How long each may send nothing. Claude is silent while it thinks, and an answer that isn't waited for still costs money. */
export const patience: Record<AiMaker, number> = { gemini: 45_000, claude: 90_000 };
/** How long one that was too busy isn't asked again. */
const REST = 10 * 60_000;
const restUntil = new Map<AiMaker, number>();

/** Gives up on work that shows no sign of life for `ms`. */
async function unlessQuiet<T>(
  name: string,
  ms: number,
  signal: AbortSignal,
  work: (signal: AbortSignal, onSign: () => void) => Promise<T>,
): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let early: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      const onSign = () => {
        clearTimeout(timer);
        clearTimeout(early);
        early = setTimeout(
          () => warn(`${name} has sent nothing for ${Math.round(ms / 2000)} seconds. Still waiting.`),
          ms / 2,
        );
        timer = setTimeout(() => {
          reject(new Quiet(`it sent nothing for ${Math.round(ms / 1000)} seconds`));
          stop.abort();
        }, ms);
      };
      onSign();
      work(AbortSignal.any([signal, stop.signal]), onSign).then(resolve, reject);
    });
  } finally {
    clearTimeout(timer);
    clearTimeout(early);
  }
}

const troubles = new Map<AiMaker, string>();
/** Why each one wasn't used the last time it was asked, until it answers again. */
export const aiTroubles = (): Partial<Record<AiMaker, string>> => Object.fromEntries(troubles);

/** Whether anyone can write: the chosen AI, or the one that stands in for it. */
export const canWrite = async (ai: AiId) => hasKey(ai) || (await writerState()) === "ready";

/** One answer, as JSON that fits `format`, and who gave it. `because` says why it isn't who was asked. */
export async function askAI(
  ai: AiId,
  messages: Message[],
  format: object,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<{ text: string; by: AiId; because: string | null }> {
  const { maker, name, key } = AIS[ai];
  if (maker === null) return { text: await ask(messages, format, onText, signal), by: ai, because: null };
  let problem: Problem = { why: `there is no ${key} in .env`, later: false };
  const resting = (restUntil.get(maker) ?? 0) > Date.now() && (await writerState()) === "ready";
  if (resting) problem = { why: "it was too busy a few minutes ago", later: true };
  else if (hasKey(ai)) {
    try {
      const text = await unlessQuiet(name, patience[maker], signal, (until, onSign) =>
        maker === "claude"
          ? askClaude(ai as ClaudeId, messages, format, onText, until, onSign)
          : askGemini(ai as GeminiId, messages, format, onText, until, onSign),
      );
      troubles.delete(maker);
      restUntil.delete(maker);
      return { text, by: ai, because: null };
    } catch (e) {
      if (signal.aborted || e instanceof Declined) throw e;
      problem =
        e instanceof Quiet
          ? { why: e.message, later: true, busy: true }
          : maker === "claude"
            ? claudeProblem(e)
            : geminiProblem(e);
      if (problem.busy) restUntil.set(maker, Date.now() + REST);
    }
  }
  const trouble = `${name} couldn't be used, because ${problem.why}.`;
  troubles.set(maker, trouble);
  const localReady = (await writerState()) === "ready";
  warn(`${trouble} ${localReady ? "The story writer on this computer takes over." : "Nobody can take over."}`);
  if (!localReady) {
    const message = `${trouble} The story writer on this computer isn't ready to take over.`;
    throw problem.later ? new Error(message) : new PermanentError(message);
  }
  return {
    text: await ask(messages, format, onText, signal),
    by: "local",
    because: `${trouble} The story writer on this computer took over.`,
  };
}
