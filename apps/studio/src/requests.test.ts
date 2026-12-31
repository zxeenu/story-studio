import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { afterAll, expect, test, vi } from "vitest";

// Before the databases are opened, so the real ones are never touched.
const dir = mkdtempSync(path.join(tmpdir(), "vd-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.sqlite")}`;
process.env.STORY_EVENTS_URL = `file:${path.join(dir, "events.sqlite")}`;
process.env.STORY_EVENTS_TOKEN = "";
process.env.STORY_EVENTS_EVERY = "1000";
vi.mock("@vd/pipeline", async (original) => ({
  ...(await original<object>()),
  telegramAccount: async () => ({ keys: true, account: "Test" }),
  canWrite: async () => true,
  sendNote: async () => {},
  sendVideo: async () => {
    throw new Error("Nothing may be sent in a test.");
  },
}));
const { prepareDatabase } = await import("@vd/db/migrate");
const { prepareEvents } = await import("@vd/db/events");
const { listRequests } = await import("@vd/db/requests");
const { startRequests, stopRequests } = await import("./requests");
const { styleNamed } = await import("./styles");
afterAll(() => stopRequests());

test("a request without an idea is written as a random kind, from one of its ideas", async () => {
  await prepareDatabase();
  await prepareEvents();
  const payload = { chatId: 1, messageId: 2, chatTitle: "Friends", fromId: 3, fromName: "Dave", text: "" };
  await createClient({ url: process.env.STORY_EVENTS_URL! }).execute({
    sql: "insert into events (id, type, at, stale_at, payload) values (?, ?, ?, ?, ?)",
    args: ["a", "story.requested", Date.now(), Date.now() + 3_600_000, JSON.stringify(payload)],
  });
  const asked = await new Promise<string | undefined>((resolve) =>
    startRequests(
      async (_, style) => {
        resolve(style);
        throw new Error("That's all this test needs.");
      },
      async () => ({}) as never,
    ),
  );
  const [request] = await listRequests();
  expect(request!.style).toBe(asked);
  expect((await styleNamed(asked!)).seeds).toContain(request!.text);
}, 15_000);
