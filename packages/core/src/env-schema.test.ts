import { expect, test, vi } from "vitest";
import { readEnv } from "./env-schema";

test("tests don't load .env", async () => {
  const load = vi.spyOn(process, "loadEnvFile");
  await import("./env");
  expect(load).not.toHaveBeenCalled();
});

test("needs no settings at all, and treats blank ones as not set", () => {
  const usual = readEnv({});
  expect(usual).toMatchObject({ STUDIO_PORT: 4400, STORY_WRITER: false, STORY_WRITER_MODEL: "gemma4:26b" });
  expect(usual.DATABASE_URL).toBeUndefined();
  expect(readEnv({ ELEVENLABS_API_KEY: "", TELEGRAM_API_ID: "", TELEGRAM_API_HASH: " ", STUDIO_PORT: "" })).toEqual(
    usual,
  );
});

test("reads numbers, switches and model names", () => {
  expect(readEnv({ STUDIO_PORT: "5000", STORY_WRITER: "ON", STORY_WRITER_MODEL: "mistral" })).toMatchObject({
    STUDIO_PORT: 5000,
    STORY_WRITER: true,
    STORY_WRITER_MODEL: "mistral:latest",
  });
  expect(readEnv({ STORY_WRITER: "off" }).STORY_WRITER).toBe(false);
  expect(readEnv({ DATABASE_URL: "file:/tmp/test.sqlite" }).DATABASE_URL).toBe("file:/tmp/test.sqlite");
});

test("settings that belong together are needed together", () => {
  expect(() => readEnv({ TELEGRAM_API_ID: "12345" })).toThrow(/TELEGRAM_API_HASH is missing/);
  expect(() => readEnv({ TELEGRAM_API_HASH: "abc" })).toThrow(/TELEGRAM_API_ID is missing/);
  expect(() => readEnv({ TIKTOK_CLIENT_SECRET: "abc" })).toThrow(/TIKTOK_CLIENT_KEY is missing/);
  expect(() => readEnv({ DATABASE_URL: "libsql://mine.turso.io" })).toThrow(/DATABASE_AUTH_TOKEN is missing/);
  expect(() => readEnv({ STORY_EVENTS_URL: "libsql://mine.turso.io" })).toThrow(/STORY_EVENTS_TOKEN is missing/);
  expect(readEnv({ DATABASE_URL: "http://127.0.0.1:8080" }).DATABASE_AUTH_TOKEN).toBeUndefined();
});

test("lists every wrong setting by name, and never shows a value", () => {
  const wrong = {
    STUDIO_PORT: "oops-1",
    STORY_WRITER: "oops-2",
    STORY_WRITER_MODEL: "oops-cloud",
    TELEGRAM_API_ID: "oops-3",
    DATABASE_URL: "oops-4",
    KOKORO_URL: "ftp://oops-5",
  };
  let message = "";
  try {
    readEnv(wrong);
  } catch (e) {
    message = (e as Error).message;
  }
  for (const name of Object.keys(wrong)) expect(message).toContain(`  ${name} must be`);
  expect(message).not.toContain("oops");
});
