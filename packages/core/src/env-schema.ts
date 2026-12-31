/** What the settings may be. Kept apart from env.ts, so it can be tested without loading anyone's .env. */
import { z } from "zod";

const text = z.string();
const count = (max: number) => {
  const error = `must be a whole number from 1 to ${max}`;
  return z.coerce.number({ error }).int(error).min(1, error).max(max, error);
};
const port = count(65_535);
const milliseconds = count(2 ** 31 - 1);
const web = z.url({ protocol: /^https?$/, error: "must be an address that starts with http:// or https://" });
const database = z.url({
  protocol: /^(libsql|https?|wss?|file)$/,
  error: "must be a database address, such as libsql://your-database.turso.io",
});

/**
 * Nothing is needed to run the studio, so each setting either has a default or is optional. Without an optional
 * one, a feature is off or something else is used.
 */
const schema = z
  .object({
    // Without a key, there are only free voices.
    ELEVENLABS_API_KEY: text.optional(),
    ELEVENLABS_MODEL: text.default("eleven_v4"),

    // Without these keys, only the free model on this computer writes stories.
    ANTHROPIC_API_KEY: text.optional(),
    GEMINI_API_KEY: text.optional(),

    STORY_WRITER: z
      .stringbool({
        truthy: ["on", "true", "yes", "1"],
        falsy: ["off", "false", "no", "0"],
        error: "must be on or off",
      })
      .default(false),
    STORY_WRITER_MODEL: text
      .refine((model) => /^[\w./-]+(:[\w.-]+)?$/.test(model) && !/cloud$/i.test(model), {
        error: "must be a model from ollama.com/library that runs on this computer, such as gemma4:26b",
      })
      .transform((model) => (model.includes(":") ? model : `${model}:latest`))
      .default("gemma4:26b"),
    STORY_WRITER_PORT: port.default(8125),

    // Without an address, no stories are picked up from Telegram.
    STORY_EVENTS_URL: database.optional(),
    STORY_EVENTS_TOKEN: text.optional(),
    STORY_EVENTS_EVERY: milliseconds.default(10_000),
    TELEGRAM_API_ID: count(2 ** 31 - 1).optional(),
    TELEGRAM_API_HASH: text.optional(),

    TIKTOK_CLIENT_KEY: text.optional(),
    TIKTOK_CLIENT_SECRET: text.optional(),
    TIKTOK_CHECK_MS: milliseconds.default(2 * 60_000),
    // Tests point these at a stand-in.
    TIKTOK_API_URL: web.default("https://open.tiktokapis.com"),
    TIKTOK_LOGIN_URL: web.default("https://www.tiktok.com/v2/auth/authorize/"),

    // Without these, everything is kept in data/.
    DATABASE_URL: database.optional(),
    DATABASE_AUTH_TOKEN: text.optional(),
    LOCAL_DATABASE: text.optional(),
    BACKUP_DIR: text.optional(),

    // On, the studio opens without a password.
    GUEST_MODE: z
      .stringbool({
        truthy: ["on", "true", "yes", "1"],
        falsy: ["off", "false", "no", "0"],
        error: "must be on or off",
      })
      .default(false),
    STUDIO_PORT: port.default(4400),
    KOKORO_URL: web.default("http://127.0.0.1:8123"),
    REDIS_URL: z
      .url({ protocol: /^redis$/, error: "must be an address that starts with redis://" })
      .default("redis://127.0.0.1:6380"),
  })
  .superRefine((env, ctx) => {
    const needs = (name: keyof typeof env, why: string) => {
      if (env[name] === undefined) ctx.addIssue({ code: "custom", path: [name], message: `is missing. ${why}` });
    };
    const together = (a: keyof typeof env, b: keyof typeof env) => {
      if (env[a] !== undefined) needs(b, `${a} needs it`);
      if (env[b] !== undefined) needs(a, `${b} needs it`);
    };
    together("TELEGRAM_API_ID", "TELEGRAM_API_HASH");
    together("TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET");
    // Turso always wants a token. A file or a server of your own may not.
    const onTurso = (url?: string) => !!url && new URL(url).hostname.endsWith(".turso.io");
    if (onTurso(env.DATABASE_URL)) needs("DATABASE_AUTH_TOKEN", "The Turso database in DATABASE_URL needs it");
    if (onTurso(env.STORY_EVENTS_URL)) needs("STORY_EVENTS_TOKEN", "The Turso database in STORY_EVENTS_URL needs it");
  });

export type Env = z.infer<typeof schema>;

/** Checks the settings. A blank one counts as not set. Problems name the setting but never show its value. */
export function readEnv(source: Record<string, string | undefined>): Env {
  const set = Object.keys(schema.shape).flatMap((name) => {
    const value = source[name]?.trim();
    return value ? [[name, value]] : [];
  });
  const result = schema.safeParse(Object.fromEntries(set));
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `  ${i.path.join(".")} ${i.message}`);
  throw new Error(`Some settings aren't right. Correct them in .env, then try again:\n${problems.join("\n")}`);
}
