/** Voices with a name, which stories refer to. Changing one changes every story that uses it. */
import { PermanentError, storySchema, type Story } from "@vd/core";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "./client";
import { saveStory } from "./index";
import { stories, storyVersions, voicePresets } from "./schema";

export type VoicePreset = typeof voicePresets.$inferSelect;

export const listPresets = () =>
  db
    .select()
    .from(voicePresets)
    .orderBy(asc(sql`lower(${voicePresets.name})`));

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const uses = (story: Story, { name, voice }: VoicePreset) =>
  (story.preset === name && story.voice === voice) ||
  !!story.characters?.some((c) => c.preset === name && c.voice === voice);

/** What stories say now. Older versions stay as they were. */
async function current() {
  const rows = await db
    .select({ slug: stories.slug, version: stories.version, content: storyVersions.content })
    .from(stories)
    .innerJoin(
      storyVersions,
      and(eq(storyVersions.storySlug, stories.slug), eq(storyVersions.version, stories.version)),
    );
  return rows.map((r) => ({ ...r, story: storySchema.parse(r.content) }));
}
/** With the titles of the stories that use each one. */
export async function presetsInUse() {
  const [presets, all] = await Promise.all([listPresets(), current()]);
  return presets.map((p) => ({ ...p, usedBy: all.filter((s) => uses(s.story, p)).map((s) => s.story.title) }));
}

async function free(name: string, except?: string) {
  if ((await listPresets()).some((p) => p.name !== except && same(p.name, name)))
    throw new PermanentError(`There already is a preset called "${name}".`);
}
export async function addPreset(preset: VoicePreset) {
  await free(preset.name);
  await db.insert(voicePresets).values(preset);
}

/** Answers with how many stories changed. One that already has a video gets a new version, as with any other edit. */
export async function changePreset(name: string, next: VoicePreset): Promise<number> {
  const old = (await listPresets()).find((p) => p.name === name);
  if (!old) throw new PermanentError("That preset no longer exists.");
  await free(next.name, name);
  const found = (await current()).filter((s) => uses(s.story, old));
  await db.update(voicePresets).set(next).where(eq(voicePresets.name, name));
  for (const { slug, story, version } of found) {
    const narrates = story.preset === old.name && story.voice === old.voice;
    await saveStory(
      slug,
      {
        ...story,
        ...(narrates ? { preset: next.name, voice: next.voice, speed: next.speed ?? undefined } : {}),
        ...(story.characters
          ? {
              characters: story.characters.map((c) =>
                c.preset === old.name && c.voice === old.voice ? { ...c, preset: next.name, voice: next.voice } : c,
              ),
            }
          : {}),
      },
      version,
    );
  }
  return found.length;
}
/** Stories keep the voice they have. */
export const deletePreset = (name: string) => db.delete(voicePresets).where(eq(voicePresets.name, name));
