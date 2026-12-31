/** Asks whichever AI was chosen. The one on this computer takes over when that one can't answer. */
import { type AiId, AIS, type AiMaker, PermanentError } from "@vd/core";
import { askClaude, type ClaudeId, claudeProblem, claudeReady } from "./claude";
import { Declined, type Problem } from "./declined";
import { askGemini, type GeminiId, geminiProblem, geminiReady } from "./gemini";
import { ask, type Message, writerState } from "./writer";

/** Whether there is a key for each. */
export const aiKeys = (): Record<AiMaker, boolean> => ({ claude: claudeReady(), gemini: geminiReady() });
const hasKey = (ai: AiId) => {
  const { maker } = AIS[ai];
  return maker !== null && aiKeys()[maker];
};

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
  if (hasKey(ai)) {
    try {
      const text =
        maker === "claude"
          ? await askClaude(ai as ClaudeId, messages, format, onText, signal)
          : await askGemini(ai as GeminiId, messages, format, onText, signal);
      troubles.delete(maker);
      return { text, by: ai, because: null };
    } catch (e) {
      if (signal.aborted || e instanceof Declined) throw e;
      problem = maker === "claude" ? claudeProblem(e) : geminiProblem(e);
    }
  }
  const trouble = `${name} couldn't be used, because ${problem.why}.`;
  troubles.set(maker, trouble);
  console.warn(trouble);
  if ((await writerState()) !== "ready") {
    const message = `${trouble} The story writer on this computer isn't ready to take over.`;
    throw problem.later ? new Error(message) : new PermanentError(message);
  }
  return {
    text: await ask(messages, format, onText, signal),
    by: "local",
    because: `${trouble} The story writer on this computer took over.`,
  };
}
