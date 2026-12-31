/** Who can write stories: the free model on this computer, or one on the internet. */
import { z } from "zod";

export const AI_IDS = ["local", "gemini-helium", "claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"] as const;
export type AiId = (typeof AI_IDS)[number];
export const aiSchema = z.enum(AI_IDS);
export type AiMaker = "claude" | "gemini";
type Ai = { name: string; about: string } & ({ maker: AiMaker; key: string } | { maker: null; key: null });

const claude = { maker: "claude", key: "ANTHROPIC_API_KEY" } as const;
export const AIS: Record<AiId, Ai> = {
  local: { name: "This computer", about: "Free, and nothing leaves this computer.", maker: null, key: null },
  "gemini-helium": {
    name: "Google Gemini",
    about: "Free, up to a daily limit. Google may use and read what it's sent.",
    maker: "gemini",
    key: "GEMINI_API_KEY",
  },
  "claude-opus-5-6": {
    name: "Claude Opus 5.6",
    about: "The best writer. $4 in and $20 out, per million tokens.",
    ...claude,
  },
  "claude-sonnet-5-6": {
    name: "Claude Sonnet 5.6",
    about: "Half the price of Opus. $2 in and $10 out, per million tokens.",
    ...claude,
  },
  "claude-haiku-5-5": {
    name: "Claude Haiku 5.5",
    about: "The cheapest by far. $0.10 in and $0.50 out, per million tokens.",
    ...claude,
  },
};
