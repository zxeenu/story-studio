/** Stories written by Claude, through Anthropic's API. Every answer costs money. */
import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import type { AiId } from "@vd/core";
import { env } from "@vd/core/env";
import { Declined, type Problem } from "./declined";
import type { Message } from "./writer";

export type ClaudeId = Extract<AiId, `claude-${string}`>;
export const claudeReady = () => !!env.ANTHROPIC_API_KEY;

/** One answer, as JSON that fits `format`. `onText` gets everything written so far. */
export async function askClaude(
  model: ClaudeId,
  messages: Message[],
  format: object,
  onText: (text: string) => void,
  signal: AbortSignal,
  onSign: () => void = () => {},
): Promise<string> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  // Moves limits that the API doesn't know, such as how many scenes, into words that Claude reads.
  const { type, schema } = jsonSchemaOutputFormat(format as Parameters<typeof jsonSchemaOutputFormat>[0]);
  const stream = client.beta.messages.stream(
    {
      model,
      max_tokens: 32_000,
      messages,
      output_config: { effort: "medium", format: { type, schema } },
      // Each step of a story sends the steps before it again, which costs far less this way.
      cache_control: { type: "ephemeral" },
      // When the safety checks stop a harmless story, Anthropic has another Claude finish it. Haiku can't do that.
      ...(model === "claude-haiku-5-5"
        ? {}
        : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
    },
    { signal },
  );
  stream.on("streamEvent", onSign);
  stream.on("text", (_, all) => onText(all));
  const { stop_reason, content } = await stream.finalMessage();
  if (stop_reason === "refusal") throw new Declined("Claude declined to write this story. Try another idea.");
  const text = content.findLast((b) => b.type === "text")?.text;
  if (stop_reason !== "end_turn" || !text) throw new Error(`Claude's answer was cut off (${stop_reason}).`);
  return text;
}

/** Why Claude couldn't answer, to follow "because". */
export function claudeProblem(e: unknown): Problem {
  if (!(e instanceof Anthropic.APIError)) return { why: (e as Error).message, later: true };
  // An empty balance or a spending limit can also come back as an ordinary bad request, so its text has to tell.
  if (e.type === "billing_error" || e.status === 402 || /credit balance|usage limits/i.test(e.message))
    return { why: "your Anthropic account is out of credits or has reached its spending limit", later: false };
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return { why: "Anthropic doesn't accept the ANTHROPIC_API_KEY in .env", later: false };
  if (e instanceof Anthropic.RateLimitError) return { why: "too much was asked of Claude at once", later: true };
  if (e instanceof Anthropic.APIConnectionError) return { why: "Anthropic couldn't be reached", later: true };
  const fault = (e.status ?? 500) >= 500 || e.type === "overloaded_error";
  return { why: `Anthropic answered with an error (${e.status ?? e.type})`, later: fault, busy: fault };
}
