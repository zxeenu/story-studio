/** Who can write stories: the free model on this computer, or Claude, which is paid for by use. */
import { z } from "zod";

export const AI_IDS = ["local", "claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"] as const;
export type AiId = (typeof AI_IDS)[number];
export const aiSchema = z.enum(AI_IDS);
export const AIS: Record<AiId, { name: string; about: string }> = {
  local: { name: "This computer", about: "Free, and nothing leaves this computer." },
  "claude-opus-5-6": { name: "Claude Opus 5.6", about: "The best writer. $4 in and $20 out, per million tokens." },
  "claude-sonnet-5-6": {
    name: "Claude Sonnet 5.6",
    about: "Half the price of Opus. $2 in and $10 out, per million tokens.",
  },
  "claude-haiku-5-5": {
    name: "Claude Haiku 5.5",
    about: "The cheapest by far. $0.10 in and $0.50 out, per million tokens.",
  },
};
