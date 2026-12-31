/** Has the story writer describe a picture for every moment of a story, and draws them for the editor. */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { type AiId, mentions, PermanentError, pictureMoments, storySchema, type Story } from "@vd/core";
import { askAI, canWrite, drawPictures, picturesOf, picturesReady, ROOT } from "@vd/pipeline";
import { z } from "zod";
import { inLine } from "./drafts";
import { listStyles } from "./styles";

type Cast = NonNullable<Story["cast"]>;
const answer = z.object({
  cast: z.array(z.object({ name: z.string().trim(), look: z.string().trim() })),
  pictures: z.array(z.object({ who: z.array(z.string()), shows: z.string().trim().min(1) })),
});

/** Puts what the writer said into the story. `fixed` looks win over new ones. */
export function withPictures(story: Story, said: unknown, fixed: Cast): Story {
  const { cast: made, pictures } = answer.parse(said);
  const moments = pictureMoments(story);
  if (pictures.length < moments.length) throw new Error("The story writer left some pictures out. Try again.");
  const cast = [...fixed, ...made]
    .map((c) => ({ name: c.name.slice(0, 40).trim(), look: c.look.replace(/\.$/, "").slice(0, 400).trim() }))
    .filter(
      (c, i, all) => c.name && c.look && all.findIndex((x) => x.name.toLowerCase() === c.name.toLowerCase()) === i,
    );
  const scenes = story.scenes.map(({ picture: _, ...s }): Story["scenes"][number] => s);
  moments.forEach((moment, n) => {
    const { who, shows } = pictures[n]!;
    // Only those named in the description get their looks added, so nobody may be missing from it.
    const unnamed = who.filter((name) => cast.some((c) => c.name === name) && !mentions(shows, name));
    const text = unnamed.length ? `${shows} ${unnamed.join(" and ")} can be seen too.` : shows;
    scenes[moment[0]!]!.picture = { shows: text.slice(0, 800), seed: n + 1 };
  });
  return storySchema.parse({ ...story, cast, scenes });
}

export async function describePictures(story: Story, ai: AiId, signal = AbortSignal.timeout(600_000)): Promise<Story> {
  if (!(await canWrite(ai))) throw new PermanentError("The story writer isn't ready.");
  const text = story.scenes.map((s) => s.text).join(" ");
  // A kind of story can have regulars, who look the same in all of them. So does an earlier episode's cast.
  const regulars = (await listStyles()).flatMap(({ cast }) => (cast[0] && mentions(text, cast[0].name) ? cast : []));
  const fixed = [
    ...regulars,
    ...(story.cast ?? []).filter((c) => !regulars.some((r) => r.name.toLowerCase() === c.name.toLowerCase())),
  ];
  const moments = pictureMoments(story);
  const fill: Record<string, string> = {
    title: story.title,
    count: String(moments.length),
    moments: moments
      .map(
        (scenes, i) =>
          `${i + 1}. ${scenes.map((n) => `${story.scenes[n]!.character ?? "Narrator"}: ${story.scenes[n]!.text}`).join(" ")}`,
      )
      .join("\n"),
    fixed: fixed.length
      ? `\nThese already have a look. Copy the ones that are seen, with the same names, and add whoever is missing:\n\n${fixed.map((c) => `- ${c.name}: ${c.look}`).join("\n")}\n`
      : "",
  };
  const prompt = (await readFile(path.join(ROOT, "prompts/pictures.md"), "utf8")).replace(
    /\{\{(\w+)\}\}/g,
    (all, name) => fill[name] ?? all,
  );
  const string = { type: "string" };
  const whole = (properties: object) => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
  const format = whole({
    cast: { type: "array", minItems: 1, maxItems: 6, items: whole({ name: string, look: string }) },
    pictures: {
      type: "array",
      minItems: moments.length,
      maxItems: moments.length,
      items: whole({
        moment: { type: "integer" },
        who: { type: "array", items: string, maxItems: 3 },
        shows: string,
      }),
    },
  });
  const { text: said } = await inLine(() => askAI(ai, [{ role: "user", content: prompt }], format, () => {}, signal));
  let json: unknown;
  try {
    json = JSON.parse(said);
  } catch {
    throw new Error("The story writer's answer was cut off. Try again.");
  }
  return withPictures(story, json, fixed);
}

const drawing = new Set<string>();
const failed = new Map<string, string>();
export type Pictures = {
  /** The image model is installed. */
  ready: boolean;
  /** How many are being drawn, or are in line for it. */
  drawing: number;
  /** How many still have to be drawn. */
  missing: number;
  error: string | null;
  /** What each scene shows, or null when that isn't drawn yet. */
  urls: (string | null)[];
};
export function pictureStatus(story: Story): Pictures {
  const pictures = picturesOf(story);
  const urls: (string | null)[] = story.scenes.map(() => null);
  const missing = pictures.filter((p) => !existsSync(p.file));
  for (const p of pictures)
    if (!missing.includes(p)) for (const scene of p.scenes) urls[scene] = `/media/pictures/${p.id}.jpg`;
  return {
    ready: picturesReady(),
    drawing: missing.filter((p) => drawing.has(p.id)).length,
    missing: missing.length,
    error: missing.map((p) => failed.get(p.id)).find(Boolean) ?? null,
    urls,
  };
}

/** Starts drawing, without waiting for it. */
export function startDrawing(story: Story) {
  if (!picturesReady()) throw new PermanentError("The image model isn't installed. Run npm run pictures:setup.");
  const wanted = picturesOf(story).filter((p) => !drawing.has(p.id) && !existsSync(p.file));
  if (!wanted.length) return;
  for (const p of wanted) {
    drawing.add(p.id);
    failed.delete(p.id);
  }
  void drawPictures(wanted)
    .catch((e: Error) => {
      console.error(e.message);
      for (const p of wanted) failed.set(p.id, e.message);
    })
    .finally(() => {
      for (const p of wanted) drawing.delete(p.id);
    });
}
