/** Asks whichever AI was chosen. The one on this computer takes over when Claude can't answer. */
import { type AiId, AIS, PermanentError } from "@vd/core";
import { askClaude, claudeProblem, claudeReady, Declined } from "./claude";
import { ask, type Message, writerState } from "./writer";

let trouble: string | null = null;
/** Why Claude wasn't used the last time it was asked. Null once it answers again. */
export const claudeTrouble = () => trouble;

/** Whether anyone can write: the chosen AI, or the one that stands in for it. */
export const canWrite = async (ai: AiId) => (ai !== "local" && claudeReady()) || (await writerState()) === "ready";

/** One answer, as JSON that fits `format`, and who gave it. `because` says why it isn't who was asked. */
export async function askAI(
  ai: AiId,
  messages: Message[],
  format: object,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<{ text: string; by: AiId; because: string | null }> {
  if (ai === "local") return { text: await ask(messages, format, onText, signal), by: ai, because: null };
  let problem = { why: "there is no ANTHROPIC_API_KEY in .env", later: false };
  if (claudeReady()) {
    try {
      const text = await askClaude(ai, messages, format, onText, signal);
      trouble = null;
      return { text, by: ai, because: null };
    } catch (e) {
      if (signal.aborted || e instanceof Declined) throw e;
      problem = claudeProblem(e);
    }
  }
  trouble = `${AIS[ai].name} couldn't be used, because ${problem.why}.`;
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
