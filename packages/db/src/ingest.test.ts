import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";

// Before the database is opened, so the real one is never touched.
process.env.DATABASE_URL = `file:${path.join(mkdtempSync(path.join(tmpdir(), "vd-")), "test.sqlite")}`;
const { prepareDatabase } = await import("./migrate");
const { ingestTexts } = await import("./ingest");

const story = JSON.stringify({
  slug: "pasted",
  title: "Pasted",
  voice: "kokoro:am_michael",
  speed: 0.85,
  scenes: [{ text: "It was old." }],
});
const prompt = readFileSync(path.resolve(import.meta.dirname, "../../../prompts/story.md"), "utf8")
  .replaceAll("{{speed}}", "0.85")
  .replaceAll("{{voice}}", "kokoro:am_michael");

test("adds pasted stories, but not the example in the prompt", async () => {
  await prepareDatabase();
  expect(await ingestTexts([{ name: "a", text: story }])).toMatchObject([{ slug: "pasted", result: "added" }]);
  expect(await ingestTexts([{ name: "a", text: `${prompt}\n\nHere it is:\n${story}` }])).toMatchObject([
    { slug: "pasted", result: "unchanged" },
  ]);
  await expect(ingestTexts([{ name: "a", text: prompt }])).rejects.toThrow(/only has the example/);
});
