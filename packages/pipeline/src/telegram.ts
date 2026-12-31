/** Posts to Telegram as the person who logged in with `npm run telegram:login`. It only sends; it never reads messages. */
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { InputMedia, MemoryStorage, TelegramClient, tl } from "@mtcute/node";
import { PermanentError } from "@vd/core";
import { dataFolder } from "@vd/db";

/** Whoever has this file can use the Telegram account, so it stays out of the database, its backups and git. */
const FILE = path.join(dataFolder, "accounts", "telegram.json");
type Login = { id: number; name: string; session: string };

/** The message certainly didn't arrive, so trying again is safe. After any other error, it may have. */
export class NotSent extends Error {}

const hasKeys = () => !!process.env.TELEGRAM_API_ID && !!process.env.TELEGRAM_API_HASH;
export function telegramClient() {
  const apiId = Number(process.env.TELEGRAM_API_ID);
  if (!hasKeys() || !Number.isInteger(apiId))
    throw new PermanentError("Add TELEGRAM_API_ID and TELEGRAM_API_HASH to .env, from https://my.telegram.org.");
  return new TelegramClient({
    apiId,
    apiHash: process.env.TELEGRAM_API_HASH!,
    storage: new MemoryStorage(),
    updates: false,
    disableUpdates: true,
    logLevel: 1,
  });
}

async function readLogin(): Promise<Login | null> {
  const text = await readFile(FILE, "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
  return text === null ? null : JSON.parse(text);
}
export async function saveLogin(login: Login) {
  await mkdir(path.dirname(FILE), { recursive: true, mode: 0o700 });
  const partial = `${FILE}.${process.pid}.partial`;
  await writeFile(partial, JSON.stringify(login), { mode: 0o600 });
  await chmod(partial, 0o600);
  await rename(partial, FILE);
}
export const forgetLogin = () => rm(FILE, { force: true });

export type TelegramAccount = { keys: boolean; account: { name: string } | null };
export async function telegramAccount(): Promise<TelegramAccount> {
  const login = await readLogin();
  return { keys: hasKeys(), account: login && { name: login.name } };
}

/** Log in with the saved session, do one thing, and hang up. */
export async function withLogin<T>(work: (tg: TelegramClient) => Promise<T>): Promise<T> {
  const login = await readLogin();
  if (!login) throw new NotSent("Nobody is logged in to Telegram. Run npm run telegram:login.");
  const tg = telegramClient();
  try {
    try {
      await tg.importSession(login.session);
      await tg.connect();
    } catch (e) {
      throw new NotSent(`Couldn't connect to Telegram: ${(e as Error).message}`);
    }
    return await work(tg);
  } finally {
    await tg.destroy().catch(() => {});
  }
}

export type Target = { chatId: number; messageId: number };
/** A new login doesn't know its groups yet. Going through the chat list tells it. */
async function peerOf(tg: TelegramClient, chatId: number) {
  try {
    return await tg.resolvePeer(chatId);
  } catch {
    try {
      for await (const { peer } of tg.iterDialogs({ limit: 500 })) if (peer.id === chatId) return peer.inputPeer;
    } catch (e) {
      throw new NotSent(`Couldn't list the Telegram chats: ${(e as Error).message}`);
    }
    throw new NotSent("That chat isn't among this account's Telegram chats.");
  }
}
const send = (
  target: Target,
  work: (tg: TelegramClient, peer: Awaited<ReturnType<typeof peerOf>>) => Promise<unknown>,
) =>
  withLogin(async (tg) => {
    const peer = await peerOf(tg, target.chatId);
    await work(tg, peer).catch((e) => {
      // Telegram itself said no, so nothing was posted.
      if (tl.RpcError.is(e)) throw new NotSent(`Telegram refused it: ${e.message}`);
      throw e;
    });
  });

export const sendVideo = (target: Target, file: string, caption: string, duration: number) =>
  send(target, (tg, peer) =>
    tg.sendMedia(
      peer,
      InputMedia.video(`file:${file}`, {
        caption,
        supportsStreaming: true,
        duration: Math.round(duration),
        width: 720,
        height: 1280,
      }),
      { replyTo: target.messageId },
    ),
  );
export const sendNote = (target: Target, text: string) =>
  send(target, (tg, peer) => tg.sendText(peer, text, { replyTo: target.messageId }));
