/** TikTok's API: connecting an account, and sending videos to its drafts. */
import { createHash, randomBytes } from "node:crypto";
import { chmod, mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PermanentError } from "@vd/core";
import { env } from "@vd/core/env";
import { dataFolder } from "@vd/db";
import { z } from "zod";

const API = env.TIKTOK_API_URL;
const LOGIN = env.TIKTOK_LOGIN_URL;
const SCOPES = ["user.info.basic", "video.upload"];
export const CALLBACK = "/api/tiktok/callback/";

/** Whoever has this file can send drafts to the account, so it stays out of the database, its backups and git. */
const FILE = path.join(dataFolder, "accounts", "tiktok.json");
type Account = {
  openId: string;
  name: string;
  accessToken: string;
  accessUntil: number;
  refreshToken: string;
  refreshUntil: number;
};

function keys() {
  const { TIKTOK_CLIENT_KEY: client_key, TIKTOK_CLIENT_SECRET: client_secret } = env;
  if (!client_key || !client_secret)
    throw new PermanentError("Add TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET to .env, then restart the studio.");
  return { client_key, client_secret };
}

async function readAccount(): Promise<Account | null> {
  const text = await readFile(FILE, "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
  return text === null ? null : (JSON.parse(text) as Account);
}
async function writeAccount(account: Account) {
  await mkdir(path.dirname(FILE), { recursive: true, mode: 0o700 });
  const partial = `${FILE}.${process.pid}.partial`;
  await writeFile(partial, JSON.stringify(account), { mode: 0o600 });
  await chmod(partial, 0o600);
  await rename(partial, FILE);
}

export type TikTokAccount = { ready: boolean; account: { name: string } | null };
export async function tiktokAccount(): Promise<TikTokAccount> {
  const account = await readAccount();
  const usable = account && account.refreshUntil > Date.now();
  return {
    ready: !!env.TIKTOK_CLIENT_KEY,
    account: usable ? { name: account.name } : null,
  };
}

const PROBLEMS: Record<string, string> = {
  spam_risk_too_many_pending_share:
    "TikTok allows 5 unposted drafts in 24 hours. Post or discard some on your phone, then send this again.",
  spam_risk_user_banned_from_posting: "TikTok has blocked this account from posting.",
  scope_not_authorized:
    "TikTok didn't give the studio permission to upload. Disconnect it in Settings, then connect again and allow uploads.",
  spam_risk_too_many_posts: "This account has reached TikTok's posting limit for today.",
  spam_risk: "TikTok refused this video as possible spam.",
  auth_removed: "The studio was disconnected on TikTok's side. Connect it again in Settings.",
  duration_check_failed: "TikTok says this part is too long for the account.",
  file_format_check_failed: "TikTok couldn't read the video file.",
  frame_rate_check_failed: "TikTok doesn't accept this frame rate.",
  picture_size_check_failed: "TikTok doesn't accept this picture size.",
  publish_cancelled: "The draft was cancelled on TikTok.",
};
const RECONNECT = "TikTok needs you to connect the account again, in Settings.";

const tokens = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  refresh_token: z.string(),
  refresh_expires_in: z.number(),
  open_id: z.string(),
  scope: z.string(),
});
async function askTokens(body: Record<string, string>) {
  const response = await fetch(`${API}/v2/oauth/token/`, {
    method: "POST",
    body: new URLSearchParams({ ...keys(), ...body }),
    signal: AbortSignal.timeout(20_000),
  });
  const answer: { error?: string; error_description?: string } = await response.json().catch(() => ({}));
  if (response.status >= 500) throw new Error(`TikTok had a problem (${response.status}).`);
  if (!response.ok || answer.error)
    throw new PermanentError(
      answer.error === "invalid_grant"
        ? RECONNECT
        : `TikTok refused the connection: ${answer.error_description || answer.error || response.status}`,
    );
  const t = tokens.parse(answer);
  return {
    scopes: t.scope.split(","),
    openId: t.open_id,
    accessToken: t.access_token,
    accessUntil: Date.now() + t.expires_in * 1000,
    refreshToken: t.refresh_token,
    refreshUntil: Date.now() + t.refresh_expires_in * 1000,
  };
}

let refreshing: Promise<Account> | null = null;
/** TikTok replaces the refresh token on every use, so only one refresh may run at a time. */
async function refresh(old: Account) {
  const now = await readAccount();
  if (!now) throw new PermanentError(RECONNECT);
  if (now.accessToken !== old.accessToken) return now;
  const { scopes: _, ...fresh } = await askTokens({ grant_type: "refresh_token", refresh_token: now.refreshToken });
  // It may have been disconnected, or connected again, while TikTok was answering.
  const latest = await readAccount();
  if (latest?.refreshToken !== now.refreshToken) {
    if (latest) return latest;
    throw new PermanentError(RECONNECT);
  }
  const account = { ...now, ...fresh };
  await writeAccount(account);
  return account;
}
async function signedIn(stale?: string): Promise<Account> {
  const account = await readAccount();
  if (!account) throw new PermanentError("TikTok isn't connected. Connect it in Settings.");
  if (account.accessToken !== stale && account.accessUntil > Date.now() + 5 * 60_000) return account;
  refreshing ??= refresh(account).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

class TikTokError extends PermanentError {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(route: string, body: object | null, token?: string): Promise<T> {
  const used = token ?? (await signedIn()).accessToken;
  const ask = (accessToken: string) =>
    fetch(`${API}${route}`, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(body ? { "content-type": "application/json; charset=UTF-8" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
  let response = await ask(used);
  if (response.status === 401 && !token) {
    const code = (
      await response
        .clone()
        .json()
        .catch(() => null)
    )?.error?.code;
    if (code === "access_token_invalid") response = await ask((await signedIn(used)).accessToken);
  }
  const answer: { data: T; error?: { code?: string; message?: string } } | null = await response
    .json()
    .catch(() => null);
  const code = answer?.error?.code ?? "";
  if (response.ok && (!code || code === "ok")) {
    if (!answer) throw new Error("TikTok sent an answer that can't be read.");
    return answer.data;
  }
  // Worth trying again later, unlike the rest.
  if (response.status === 429 || response.status >= 500)
    throw new Error(`TikTok is busy (${code || response.status}).`);
  throw new TikTokError(
    code,
    PROBLEMS[code] ??
      (code === "access_token_invalid"
        ? RECONNECT
        : `TikTok refused: ${answer?.error?.message || code || response.status}`),
  );
}

const started = new Map<string, { verifier: string; redirect: string; until: number }>();

/** The TikTok page to send someone to, to connect their account. `port` is the web page's own. */
export function startConnecting(port: number) {
  const { client_key } = keys();
  for (const [state, s] of started) if (s.until < Date.now()) started.delete(state);
  const state = randomBytes(24).toString("hex");
  const verifier = randomBytes(48).toString("hex");
  const redirect = `http://localhost:${port}${CALLBACK}`;
  started.set(state, { verifier, redirect, until: Date.now() + 15 * 60_000 });
  // TikTok wants hex here, not the usual base64url.
  const challenge = createHash("sha256").update(verifier).digest("hex");
  return `${LOGIN}?${new URLSearchParams({ client_key, response_type: "code", scope: SCOPES.join(","), redirect_uri: redirect, state, code_challenge: challenge, code_challenge_method: "S256" })}`;
}

export async function finishConnecting({ state, code, error }: { state?: string; code?: string; error?: string }) {
  const start = started.get(state ?? "");
  started.delete(state ?? "");
  if (!start || start.until < Date.now())
    throw new PermanentError(
      "This connection was started too long ago, or the studio restarted. Connect again from Settings.",
    );
  if (error || !code)
    throw new PermanentError(
      error === "access_denied"
        ? "You didn't allow the connection, so nothing was changed."
        : `TikTok didn't connect the account${error ? ` (${error})` : ""}.`,
    );
  const { scopes, ...account } = await askTokens({
    grant_type: "authorization_code",
    code,
    redirect_uri: start.redirect,
    code_verifier: start.verifier,
  });
  if (!scopes.includes("video.upload")) throw new PermanentError(PROBLEMS.scope_not_authorized!);
  const { user } = await call<{ user?: { display_name?: string } }>(
    "/v2/user/info/?fields=open_id,display_name",
    null,
    account.accessToken,
  );
  await writeAccount({ ...account, name: String(user?.display_name || "TikTok account") });
}

/** Forget the account here even if TikTok can't be told. */
export async function disconnectTikTok() {
  const account = await readAccount();
  await rm(FILE, { force: true });
  if (!account) return;
  await fetch(`${API}/v2/oauth/revoke/`, {
    method: "POST",
    body: new URLSearchParams({ ...keys(), token: account.accessToken }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {});
}

const WHOLE = 64_000_000;
const CHUNK = 32_000_000;

/** Reserve a draft for a file of this size. */
export async function startDraft(size: number): Promise<{ id: string; url: string }> {
  const chunk = size <= WHOLE ? size : CHUNK;
  const data = await call<{ publish_id: string; upload_url: string }>("/v2/post/publish/inbox/video/init/", {
    source_info: {
      source: "FILE_UPLOAD",
      video_size: size,
      chunk_size: chunk,
      total_chunk_count: Math.floor(size / chunk),
    },
  });
  return { id: String(data.publish_id), url: String(data.upload_url) };
}

/** The last piece also takes what's left over, as TikTok asks. */
export async function uploadDraft(url: string, file: string, size: number) {
  const chunk = size <= WHOLE ? size : CHUNK;
  const count = Math.floor(size / chunk);
  const handle = await open(file);
  try {
    for (let n = 0; n < count; n++) {
      const from = n * chunk;
      const to = n === count - 1 ? size : from + chunk;
      const piece = new Uint8Array(to - from);
      let filled = 0;
      while (filled < piece.length) {
        const { bytesRead } = await handle.read(piece, filled, piece.length - filled, from + filled);
        if (!bytesRead) throw new PermanentError("The video file changed while it was being sent.");
        filled += bytesRead;
      }
      const response = await fetch(url, {
        method: "PUT",
        headers: { "content-type": "video/mp4", "content-range": `bytes ${from}-${to - 1}/${size}` },
        body: piece,
        signal: AbortSignal.timeout(10 * 60_000),
      });
      if (!response.ok) throw new Error(`TikTok didn't take the upload (${response.status}).`);
    }
  } finally {
    await handle.close();
  }
}

export type DraftStatus =
  { state: "processing" | "sent" | "posted"; uploaded: number } | { state: "failed"; why: string };
/** Null when TikTok no longer knows the draft. */
export async function draftStatus(id: string): Promise<DraftStatus | null> {
  try {
    const data = await call<{ status: string; fail_reason?: string; uploaded_bytes?: number }>(
      "/v2/post/publish/status/fetch/",
      { publish_id: id },
    );
    if (data.status === "FAILED")
      return {
        state: "failed",
        why:
          PROBLEMS[data.fail_reason ?? ""] ??
          `TikTok couldn't use the video (${data.fail_reason ?? "no reason given"}).`,
      };
    return {
      state:
        data.status === "PUBLISH_COMPLETE" ? "posted" : data.status === "SEND_TO_USER_INBOX" ? "sent" : "processing",
      uploaded: Number(data.uploaded_bytes ?? 0),
    };
  } catch (e) {
    if (e instanceof TikTokError && /publish_id/.test(e.code)) return null;
    throw e;
  }
}
