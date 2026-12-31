/**
 * One password for the whole studio. Without it, only the public page can be seen. It's kept as a scrypt hash next to
 * the settings, and a login is a signed cookie, so nothing has to be looked up for each picture on a page.
 */
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { PermanentError } from "@vd/core";
import type { Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";

/** `secret` signs the cookies. A new password comes with a new one, which ends every login. */
export const lockSchema = z.object({ salt: z.string(), hash: z.string(), secret: z.string() });
export type Lock = z.infer<typeof lockSchema>;
export type LockStore = { read: () => Promise<Lock | null>; write: (lock: Lock) => Promise<void> };

const COOKIE = "studio_login";
const DAYS = 30;
const password = z.string().min(8, "Use at least 8 characters.").max(200, "That's too long.");
/** Says what is wrong with it in words for the page. */
function goodPassword(chosen: unknown) {
  const result = password.safeParse(chosen);
  if (!result.success) throw new PermanentError(result.error.issues[0]!.message);
  return result.data;
}
/** Wrong tries in a row before a break, which doubles with each one after that. */
const FREE_TRIES = 5;
const BREAK = 30_000;
const LONGEST_BREAK = 15 * 60_000;

const scrambled = (text: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(text, Buffer.from(salt, "hex"), 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, key) =>
      e ? reject(e) : resolve(key),
    ),
  );
async function lockFor(text: string): Promise<Lock> {
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: (await scrambled(text, salt)).toString("hex"), secret: randomBytes(32).toString("hex") };
}
const fits = async (text: string, lock: Lock) =>
  timingSafeEqual(await scrambled(text, lock.salt), Buffer.from(lock.hash, "hex"));

const sign = (until: string, secret: string) => createHmac("sha256", secret).update(until).digest("hex");
function isValid(cookie: string | undefined, { secret }: Lock) {
  const [until = "", signature = ""] = cookie?.split(".") ?? [];
  const right = Buffer.from(sign(until, secret));
  const given = Buffer.from(signature);
  return given.length === right.length && timingSafeEqual(given, right) && Number(until) > Date.now();
}

/** What the page has to show: the studio itself, or a password to type or choose. */
export type Access = { state: "in" | "out" | "new"; guest: boolean };

/** Puts the login in front of everything that is added to `app` after it. */
export function addLogin(app: Hono, store: LockStore, guest: boolean) {
  let known: { lock: Lock | null; at: number } | null = null;
  // Not from memory for long, because a backup that is put back can hold another password.
  const read = async () => {
    if (!known || Date.now() - known.at > 10_000) known = { lock: await store.read(), at: Date.now() };
    return known.lock;
  };
  const write = async (lock: Lock) => {
    await store.write(lock);
    known = { lock, at: Date.now() };
  };
  const enter = (c: Context, { secret }: Lock) => {
    const until = String(Date.now() + DAYS * 86_400_000);
    setCookie(c, COOKIE, `${until}.${sign(until, secret)}`, {
      httpOnly: true,
      // Not "Strict", or coming back from TikTok's own page would look like being logged out.
      sameSite: "Lax",
      secure: new URL(c.req.url).protocol === "https:",
      path: "/",
      maxAge: DAYS * 86_400,
    });
  };
  const accessOf = async (c: Context): Promise<Access> => {
    if (guest) return { state: "in", guest };
    const lock = await read();
    return { state: !lock ? "new" : isValid(getCookie(c, COOKIE), lock) ? "in" : "out", guest };
  };

  let wrong = 0;
  let closedUntil = 0;
  /** One at a time, so many guesses at once don't get past the count. */
  let line: Promise<unknown> = Promise.resolve();
  const check = (text: string, lock: Lock) => {
    const next = line
      .catch(() => {})
      .then(async () => {
        const wait = Math.ceil((closedUntil - Date.now()) / 1000);
        if (wait > 0)
          throw new PermanentError(
            `Too many wrong passwords. Try again in ${wait > 90 ? `${Math.ceil(wait / 60)} minutes` : `${wait} seconds`}.`,
          );
        if (await fits(text, lock)) {
          wrong = 0;
          return;
        }
        wrong++;
        if (wrong >= FREE_TRIES) closedUntil = Date.now() + Math.min(LONGEST_BREAK, BREAK * 2 ** (wrong - FREE_TRIES));
        throw new PermanentError("That isn't the password.");
      });
    line = next;
    return next;
  };

  app.get("/api/access", async (c) => c.json(await accessOf(c)));
  app.post("/api/access/new", async (c) => {
    const chosen = goodPassword((await c.req.json<{ chosen?: unknown }>()).chosen);
    if (guest || (await store.read())) throw new PermanentError("The studio already has a password.");
    const lock = await lockFor(chosen);
    await write(lock);
    enter(c, lock);
    return c.json({});
  });
  app.post("/api/access/in", async (c) => {
    const { typed } = z.object({ typed: z.string().max(200) }).parse(await c.req.json());
    const lock = await read();
    if (guest || !lock) return c.json({});
    await check(typed, lock);
    enter(c, lock);
    return c.json({});
  });
  app.post("/api/access/out", (c) => {
    setCookie(c, COOKIE, "", { path: "/", maxAge: 0 });
    return c.json({});
  });

  app.use(async (c, next) => {
    // The page itself is public. It holds nothing until it has asked for it.
    const { pathname } = new URL(c.req.url);
    const closed = /^\/(api|media)(\/|$)/i.test(decodeURIComponent(pathname));
    if (closed && (await accessOf(c)).state !== "in") return c.json({ error: "Log in first." }, 401);
    await next();
  });

  app.post("/api/access/change", async (c) => {
    const body = await c.req.json<{ typed?: unknown; chosen?: unknown }>();
    const typed = z.string().max(200).parse(body.typed);
    const chosen = goodPassword(body.chosen);
    const lock = await read();
    if (guest || !lock) throw new PermanentError("There is no password to change while guest mode is on.");
    await check(typed, lock);
    const fresh = await lockFor(chosen);
    await write(fresh);
    enter(c, fresh);
    return c.json({});
  });
}
