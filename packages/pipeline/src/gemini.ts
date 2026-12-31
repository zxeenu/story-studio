/** Stories written by Google's Gemini, whose free plan has a daily limit. Google may use what it's sent. */
import { GoogleGenAI } from "@google/genai";
import type { AiId } from "@vd/core";
import { env } from "@vd/core/env";
import { Declined, type Problem } from "./declined";
import type { Message } from "./writer";

export type GeminiId = Extract<AiId, `gemini-${string}`>;
export const geminiReady = () => !!env.GEMINI_API_KEY;

/** What Google calls an answer that its filters stopped. */
const BLOCKED = /safety|prohibited_content|blocklist|content_blocked|recitation|spii/i;
/** Google's own name for what went wrong, wherever this kind of error keeps it. */
const codeOf = (e: unknown): string => {
  const { code, error } = (e ?? {}) as { code?: unknown; error?: unknown };
  return typeof code === "string" ? code : error ? codeOf(error) : "";
};

/** One answer, as JSON that fits `format`. `onText` gets everything written so far. */
export async function askGemini(
  model: GeminiId,
  messages: Message[],
  format: object,
  onText: (text: string) => void,
  signal: AbortSignal,
  onSign: () => void = () => {},
): Promise<string> {
  const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  let text = "";
  let status = "";
  try {
    const stream = await client.interactions.create(
      {
        model,
        stream: true,
        // Google doesn't need to keep these for later.
        store: false,
        input: messages.map((m) => ({
          type: m.role === "user" ? ("user_input" as const) : ("model_output" as const),
          content: [{ type: "text" as const, text: m.content }],
        })),
        response_format: { type: "text", mime_type: "application/json", schema: format as Record<string, unknown> },
        generation_config: { thinking_level: "medium", max_output_tokens: 32_000 },
      },
      { signal },
    );
    for await (const event of stream) {
      if (event.event_type === "error") throw event;
      // Updates about its status also come while it does nothing.
      if (event.event_type.startsWith("step.")) onSign();
      if (event.event_type === "step.delta" && event.delta.type === "text") {
        text += event.delta.text;
        onText(text);
      }
      if (event.event_type === "interaction.completed") status = event.interaction.status;
    }
  } catch (e) {
    if (BLOCKED.test(codeOf(e))) throw new Declined("Gemini declined to write this story. Try another idea.");
    throw e;
  }
  if (status !== "completed" || !text) throw new Error(`Gemini's answer was cut off (${status || "no answer"}).`);
  return text;
}

/** Why Gemini couldn't answer, to follow "because". */
export function geminiProblem(e: unknown): Problem {
  const status = (e as { status?: number } | null)?.status;
  const code = codeOf(e);
  if (code === "quota_exceeded") return { why: "today's free Gemini requests are used up", later: false };
  if (status === 429 || /rate_limit|too_many/.test(code))
    return { why: "Gemini's limit was reached, for this minute or for today", later: true };
  if (status === 401 || status === 403 || /api.?key/i.test((e as Error)?.message ?? ""))
    return { why: "Google doesn't accept the GEMINI_API_KEY in .env", later: false };
  // Google's library drops the reason for a key it doesn't know, unlike that of any other bad request.
  if (status === 400 && !code)
    return { why: "Google refused the request, most likely because the GEMINI_API_KEY in .env is wrong", later: false };
  if (status === 503 || /unavailable|overloaded/.test(code))
    return { why: "Google's servers are too busy", later: true, busy: true };
  if (status || code)
    return { why: `Google answered with an error (${status ?? code})`, later: (status ?? 500) >= 500 };
  return {
    why: e instanceof Error && !/fetch|connection/i.test(e.message) ? e.message : "Google couldn't be reached",
    later: true,
  };
}
