import { PermanentError } from "@vd/core";
import { env } from "@vd/core/env";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { aiTroubles, askAI, canWrite, patience } from "./ai";

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const refused = (status: number, type: string, message: string) => () =>
  json(status, { type: "error", error: { type, message } });
const events = (stop: string, text: string) => () => {
  const all = [
    {
      type: "message_start",
      message: {
        id: "m",
        type: "message",
        role: "assistant",
        model: "x",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 2 } },
    { type: "message_stop" },
  ];
  return new Response(all.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), {
    headers: { "content-type": "text/event-stream" },
  });
};
/** Stands in for both Anthropic and the model on this computer. Nothing leaves the test. */
function answers(claude: () => Response, local = true) {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const body = input instanceof Request ? await input.clone().text() : init?.body;
    if (body) sent.push({ url, body: JSON.parse(String(body)) });
    if (/anthropic\.com|googleapis\.com/.test(url)) return claude();
    if (!local) throw new TypeError("fetch failed");
    if (url.endsWith("/api/tags")) return json(200, { models: [{ name: env.STORY_WRITER_MODEL }] });
    return new Response(
      `${JSON.stringify({ message: { content: '{"a":"local"}' } })}\n${JSON.stringify({ done: true })}\n`,
    );
  });
  return sent;
}
const format = {
  type: "object",
  properties: { a: { type: "array", items: { type: "string" }, minItems: 3 } },
  required: ["a"],
};
const go = (ai: Parameters<typeof askAI>[0] = "claude-opus-5-6") =>
  askAI(ai, [{ role: "user", content: "Hi" }], format, () => {}, new AbortController().signal);

beforeEach(() => {
  env.ANTHROPIC_API_KEY = "k";
  env.GEMINI_API_KEY = "k";
  env.STORY_WRITER = true;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

test("Claude writes when it's chosen, and only then", async () => {
  const sent = answers(events("end_turn", '{"a":[]}'));
  expect(await go()).toEqual({ text: '{"a":[]}', by: "claude-opus-5-6", because: null });
  expect(sent[0]!.body).toMatchObject({ model: "claude-opus-5-6", fallbacks: "default", stream: true });
  // Limits the API would refuse are said in words instead.
  expect(JSON.stringify(sent[0]!.body.output_config)).toContain("minItems: 3");
  sent.length = 0;
  expect((await go("local")).by).toBe("local");
  expect(sent.some((s) => s.url.includes("anthropic"))).toBe(false);
});

test("without credits, the model on this computer takes over and says why", async () => {
  for (const claude of [
    refused(402, "billing_error", "Payment required"),
    refused(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API."),
  ]) {
    answers(claude);
    const got = await go();
    expect(got).toMatchObject({ text: '{"a":"local"}', by: "local" });
    expect(got.because).toContain("out of credits");
    expect(aiTroubles().claude).toContain("out of credits");
  }
  answers(events("end_turn", "{}"));
  await go();
  expect(aiTroubles().claude).toBeUndefined();
});

test("says so when nobody can take over", async () => {
  answers(refused(401, "authentication_error", "invalid x-api-key"), false);
  await expect(go()).rejects.toThrow(PermanentError);
  await expect(go()).rejects.toThrow(/ANTHROPIC_API_KEY.*isn't ready to take over/);
  expect(await canWrite("claude-opus-5-6")).toBe(true);
  expect(await canWrite("local")).toBe(false);
  env.ANTHROPIC_API_KEY = undefined;
  expect(await canWrite("claude-opus-5-6")).toBe(false);
});

test("a story that Claude declines isn't given to the other one", async () => {
  const sent = answers(events("refusal", ""));
  await expect(go()).rejects.toThrow(/declined/);
  expect(sent.some((s) => s.url.endsWith("/api/chat"))).toBe(false);
});

const google = (status: string, text: string, error?: object) => () => {
  const all = [
    { event_type: "step.delta", index: 0, delta: { type: "text", text } },
    error ? { event_type: "error", error } : { event_type: "interaction.completed", interaction: { id: "i", status } },
  ];
  return new Response(all.map((e) => `event: ${e.event_type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), {
    headers: { "content-type": "text/event-stream" },
  });
};

test("Gemini writes when it's chosen", async () => {
  const sent = answers(google("completed", '{"a":[]}'));
  expect(await go("gemini-helium")).toEqual({ text: '{"a":[]}', by: "gemini-helium", because: null });
  expect(sent[0]!.body).toMatchObject({
    model: "gemini-helium",
    store: false,
    input: [{ type: "user_input", content: [{ type: "text", text: "Hi" }] }],
    response_format: { mime_type: "application/json", schema: format },
  });
});

test("the model on this computer takes over when Gemini's free requests are used up", async () => {
  answers(() => json(429, { error: { code: "quota_exceeded", message: "Daily quota" } }));
  const got = await go("gemini-helium");
  expect(got.by).toBe("local");
  expect(got.because).toContain("Gemini");
  answers(google("incomplete", "{"));
  expect((await go("gemini-helium")).because).toContain("cut off");
}, 20_000);

test("a story that Gemini blocks isn't given to the other one", async () => {
  const sent = answers(google("", "", { code: "safety", message: "Blocked" }));
  await expect(go("gemini-helium")).rejects.toThrow(/declined/);
  expect(sent.some((s) => s.url.endsWith("/api/chat"))).toBe(false);
});

/** Later tests would find it resting. */
const afterRest = () => vi.setSystemTime(Date.now() + 11 * 60_000);

test("an AI that is too busy isn't asked again for ten minutes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const asked = (sent: { url: string }[]) => sent.filter((s) => s.url.includes("googleapis")).length;
  answers(google("", "", { code: "service_unavailable", message: "Busy" }));
  expect((await go("gemini-helium")).because).toContain("too busy");
  const sent = answers(google("completed", "{}"));
  const got = await go("gemini-helium");
  expect(got.by).toBe("local");
  expect(got.because).toContain("a few minutes ago");
  expect(asked(sent)).toBe(0);
  afterRest();
  expect((await go("gemini-helium")).by).toBe("gemini-helium");
  expect(asked(sent)).toBe(1);
  vi.useRealTimers();
});

test("doesn't wait for an AI that sends nothing", async () => {
  patience.gemini = 50;
  answers(() => new Response(new ReadableStream(), { headers: { "content-type": "text/event-stream" } }));
  const got = await go("gemini-helium");
  expect(got.by).toBe("local");
  expect(got.because).toContain("sent nothing");
});

test("a Gemini key that Google doesn't know is named", async () => {
  answers(() => json(400, {}));
  // The test before this one left it resting.
  vi.useFakeTimers({ toFake: ["Date"] });
  afterRest();
  expect((await go("gemini-helium")).because).toContain("GEMINI_API_KEY");
  vi.useRealTimers();
});
