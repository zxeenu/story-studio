import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { env } from "@vd/core/env";
import { drizzle } from "drizzle-orm/libsql";

export const localFile = path.resolve(import.meta.dirname, "../../../data/studio.sqlite");
/** A file on this computer unless DATABASE_URL names a Turso database. */
export const connection = {
  url: env.DATABASE_URL ?? `file:${localFile}`,
  authToken: env.DATABASE_AUTH_TOKEN,
};
export const isLocal = connection.url.startsWith("file:");
if (isLocal) mkdirSync(path.dirname(connection.url.slice(5)), { recursive: true });

/** Private things that belong with the data but not in the database. */
export const dataFolder = isLocal ? path.dirname(path.resolve(connection.url.slice(5))) : path.dirname(localFile);

// The studio and the worker share a local file, so wait for each other's writes.
export const client = createClient({ ...connection, timeout: 10_000 });
export const db = drizzle({ client });
