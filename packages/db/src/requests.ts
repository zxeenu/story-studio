import { and, asc, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "./client";
import type { StoryEvent } from "./events";
import { requests } from "./schema";

export type Request = typeof requests.$inferSelect;
const OPEN = ["writing", "making", "posting"] as const;

/** Take an event on. False when it was taken before, here or on another computer with the same database. */
export async function claimRequest({ id, staleAt, payload: { fromName, chatId, messageId, text } }: StoryEvent) {
  const rows = await db
    .insert(requests)
    .values({ id, state: "writing", fromName, chatId, messageId, text, staleAt })
    .onConflictDoNothing()
    .returning({ id: requests.id });
  return rows.length > 0;
}
/** Which of these were taken on before. */
export const knownRequests = async (ids: string[]) =>
  new Set(
    ids.length
      ? (await db.select({ id: requests.id }).from(requests).where(inArray(requests.id, ids))).map((r) => r.id)
      : [],
  );
export const openRequests = () =>
  db
    .select()
    .from(requests)
    .where(inArray(requests.state, [...OPEN]))
    .orderBy(asc(requests.createdAt));
export const listRequests = () => db.select().from(requests).orderBy(desc(requests.createdAt)).limit(500);
export const updateRequest = (id: string, change: Partial<Omit<Request, "id">>) =>
  db.update(requests).set(change).where(eq(requests.id, id));
/** The events are long gone by then, so nothing can be picked up again. Those with a story stay, to show who asked. */
export const forgetTexts = () =>
  db
    .update(requests)
    .set({ text: "" })
    .where(
      and(
        lt(requests.createdAt, new Date(Date.now() - 30 * 86400_000)),
        inArray(requests.state, ["done", "failed", "expired"]),
      ),
    );
