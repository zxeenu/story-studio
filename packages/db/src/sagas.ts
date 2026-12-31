/** The stories that chats tell together. */
import { randomUUID } from "node:crypto";
import { PermanentError, storySchema, type Story } from "@vd/core";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "./client";
import { requests, sagaPrompts, sagas, stories, storyVersions } from "./schema";

export type Saga = typeof sagas.$inferSelect;
export type SagaPrompt = typeof sagaPrompts.$inferSelect;
export type FullSaga = Saga & {
  /** Oldest first. */
  prompts: SagaPrompt[];
};
export const NAME_LETTERS = 60;
export const CONTEXT_LETTERS = 2000;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const of = (chatId: number) => db.select().from(sagas).where(eq(sagas.chatId, chatId)).orderBy(desc(sagas.openedAt));

async function withPrompts(rows: Saga[]): Promise<FullSaga[]> {
  if (!rows.length) return [];
  const prompts = await db.select().from(sagaPrompts).orderBy(asc(sagaPrompts.createdAt));
  return rows.map((s) => ({ ...s, prompts: prompts.filter((p) => p.sagaId === s.id) }));
}
/** Every saga, the one opened last first. So the first one of each chat is the open one. */
export const listSagas = async () => withPrompts(await db.select().from(sagas).orderBy(desc(sagas.openedAt)));
/** The same for one chat. */
export const sagasOf = async (chatId: number) => withPrompts(await of(chatId));
export async function getSaga(id: string): Promise<FullSaga | null> {
  const [saga] = await db.select().from(sagas).where(eq(sagas.id, id));
  if (!saga) return null;
  const prompts = await db
    .select()
    .from(sagaPrompts)
    .where(eq(sagaPrompts.sagaId, id))
    .orderBy(asc(sagaPrompts.createdAt));
  return { ...saga, prompts };
}

/** Finished remixes by saga, newest first. */
export const listRemixes = () =>
  db
    .select({ sagaId: requests.sagaId, slug: requests.storySlug, fromName: requests.fromName })
    .from(requests)
    .where(and(eq(requests.remix, true), isNotNull(requests.sagaId), isNotNull(requests.storySlug)))
    .orderBy(desc(requests.createdAt));

/** Later than any other, also when two are opened in the same instant. */
const latest = (others: Saga[]) => new Date(Math.max(Date.now(), ...others.map((s) => s.openedAt.getTime() + 1)));

/** Starts a saga, and opens it. With `another`, a name that is taken gets a number. */
export async function createSaga(
  {
    chatId,
    chatTitle,
    name,
    context = "",
  }: { chatId: number; chatTitle: string | null; name: string; context?: string },
  another = false,
): Promise<Saga> {
  const others = await of(chatId);
  const taken = (n: string) => others.some((s) => same(s.name, n));
  let free = name.trim();
  if (taken(free) && !another) throw new PermanentError(`This chat already has a saga called "${free}".`);
  for (let n = 2; taken(free); n++) free = `${name.trim().slice(0, NAME_LETTERS - 4)} ${n}`;
  const [saga] = await db
    .insert(sagas)
    .values({ id: randomUUID(), chatId, chatTitle, name: free, context: context.trim(), openedAt: latest(others) })
    .returning();
  return saga!;
}

async function own(id: string) {
  const saga = await getSaga(id);
  if (!saga) throw new PermanentError("That saga no longer exists.");
  return saga;
}
/** New requests in its chat go to this one from now on. */
export async function openSaga(id: string) {
  const { chatId } = await own(id);
  await db
    .update(sagas)
    .set({ openedAt: latest(await of(chatId)) })
    .where(eq(sagas.id, id));
}
export async function changeSaga(id: string, change: { name?: string; context?: string }) {
  const { chatId } = await own(id);
  const name = change.name?.trim();
  if (name && (await of(chatId)).some((s) => s.id !== id && same(s.name, name)))
    throw new PermanentError(`This chat already has a saga called "${name}".`);
  await db
    .update(sagas)
    .set({ ...(name ? { name } : {}), ...(change.context === undefined ? {} : { context: change.context.trim() }) })
    .where(eq(sagas.id, id));
}
export const renameChat = (chatId: number, chatTitle: string) =>
  db.update(sagas).set({ chatTitle }).where(eq(sagas.chatId, chatId));
/** Its stories and videos stay. */
export const deleteSaga = (id: string) =>
  db.batch([
    db.update(requests).set({ sagaId: null }).where(eq(requests.sagaId, id)),
    db.delete(sagaPrompts).where(eq(sagaPrompts.sagaId, id)),
    db.delete(sagas).where(eq(sagas.id, id)),
  ]);

export const addPrompt = (prompt: Omit<SagaPrompt, "createdAt">) =>
  db.insert(sagaPrompts).values(prompt).onConflictDoUpdate({ target: sagaPrompts.id, set: prompt });
/** The story it became stays, but later episodes no longer know about it. */
export const removePrompt = (id: string) => db.delete(sagaPrompts).where(eq(sagaPrompts.id, id));

/** What the newest episodes say now, newest first. */
export async function episodesOf({ prompts }: FullSaga, most = 6): Promise<Story[]> {
  const slugs = prompts.flatMap((p) => p.storySlug ?? []).slice(-most);
  if (!slugs.length) return [];
  const rows = await db
    .select({ slug: stories.slug, content: storyVersions.content })
    .from(stories)
    .innerJoin(
      storyVersions,
      and(eq(storyVersions.storySlug, stories.slug), eq(storyVersions.version, stories.version)),
    )
    .where(inArray(stories.slug, slugs));
  return slugs.reverse().flatMap((slug) => {
    const row = rows.find((r) => r.slug === slug);
    return row ? [storySchema.parse(row.content)] : [];
  });
}
