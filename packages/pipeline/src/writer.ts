/**
 * The optional story writer: an AI model that runs on this computer through Ollama. STORY_WRITER=on in .env turns
 * it on, `npm run setup` downloads it, and it starts and stops with the studio.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { env } from "@vd/core/env";

export const WRITER_DIR = path.resolve(import.meta.dirname, "../../../services/writer");
export const WRITER_PORT = env.STORY_WRITER_PORT;
const API = `http://127.0.0.1:${WRITER_PORT}`;

export const writerOn = () => env.STORY_WRITER;
export const writerModel = () => env.STORY_WRITER_MODEL;
/** The copy that setup downloaded. */
export const ownOllama = path.join(WRITER_DIR, "ollama/bin/ollama");
/** Everything it writes stays in services/writer, it only answers this computer, and its cloud models are off. */
export const ollamaEnv = () => ({
  ...process.env,
  HOME: WRITER_DIR,
  OLLAMA_HOST: `127.0.0.1:${WRITER_PORT}`,
  OLLAMA_MODELS: path.join(WRITER_DIR, "models"),
  OLLAMA_NO_CLOUD: "1",
  OLLAMA_NUM_PARALLEL: "1",
  OLLAMA_MAX_LOADED_MODELS: "1",
  OLLAMA_KV_CACHE_DISK_SIZE: "0",
});

/** Names of the models that are ready, or null when nothing answers. */
export async function writerModels(): Promise<string[] | null> {
  try {
    const res = await fetch(`${API}/api/tags`, { signal: AbortSignal.timeout(1500) });
    return res.ok ? ((await res.json()) as { models: { name: string }[] }).models.map((m) => m.name) : null;
  } catch {
    return null;
  }
}

export type WriterState = "off" | "missing" | "starting" | "ready";
export async function writerState(): Promise<WriterState> {
  if (!writerOn()) return "off";
  const models = await writerModels();
  if (models) return models.includes(writerModel()) ? "ready" : "missing";
  return existsSync(ownOllama) ? "starting" : "missing";
}

async function* lines(res: Response) {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of res.body!) {
    const parts = (rest + decoder.decode(chunk as Uint8Array, { stream: true })).split("\n");
    rest = parts.pop()!;
    for (const p of parts) if (p.trim()) yield JSON.parse(p);
  }
  if (rest.trim()) yield JSON.parse(rest);
}
async function post(route: string, body: unknown, signal?: AbortSignal) {
  const res = await fetch(`${API}${route}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  }).catch((e) => {
    if (signal?.aborted) throw e;
    throw new Error("The story writer isn't answering. Restart the studio, then try again.");
  });
  if (!res.ok) throw new Error(`The story writer answered with an error: ${(await res.text()).slice(0, 300)}`);
  return res;
}

/** Has the model leave the graphics card, once it has finished what it's writing. It comes back by itself. */
export async function freeWriter() {
  if (!writerOn()) return;
  try {
    const res = await fetch(`${API}/api/ps`, { signal: AbortSignal.timeout(1500) });
    const { models } = (await res.json()) as { models: { name: string }[] };
    for (const { name } of models)
      await post("/api/generate", { model: name, keep_alive: 0 }, AbortSignal.timeout(300_000));
  } catch {
    // It isn't running, or is still busy. Drawing waits for memory anyway.
  }
}

/** Download a model. Ollama picks up where an interrupted download stopped. */
export async function pullModel(model: string, onProgress: (done: number, total: number) => void) {
  const layers = new Map<string, { done: number; total: number }>();
  for await (const m of lines(await post("/api/pull", { model, stream: true }))) {
    if (m.error) throw new Error(`Couldn't download ${model}: ${m.error}`);
    if (!m.digest || !m.total) continue;
    layers.set(m.digest, { done: m.completed ?? 0, total: m.total });
    const all = [...layers.values()];
    onProgress(
      all.reduce((n, l) => n + l.done, 0),
      all.reduce((n, l) => n + l.total, 0),
    );
  }
}

export type Message = { role: "user" | "assistant"; content: string };
/** One answer from the model, as JSON that fits `format`. `onText` gets everything written so far. */
export async function ask(
  messages: Message[],
  format: object,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const res = await post(
    "/api/chat",
    {
      model: writerModel(),
      messages,
      format,
      stream: true,
      think: false,
      // Frees the graphics card soon after the last draft.
      keep_alive: "2m",
      options: { num_ctx: 20480, num_predict: 9000, temperature: 1, top_p: 0.95, top_k: 64 },
    },
    signal,
  );
  let text = "";
  let why = "";
  for await (const m of lines(res)) {
    if (m.error) throw new Error(`The story writer stopped: ${m.error}`);
    if (m.message?.content) {
      text += m.message.content;
      onText(text);
    }
    if (m.done) why = m.done_reason ?? "";
  }
  if (why === "length") throw new Error("The story ran too long for the story writer. Ask for fewer parts.");
  return text;
}
