import "@vd/core/env";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

const localFile = path.resolve(import.meta.dirname, "../../../data/studio.sqlite");
/** A file on this computer unless DATABASE_URL names a Turso database. */
export const connection = {
  url: process.env.DATABASE_URL || `file:${localFile}`,
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
};
export const isLocal = connection.url.startsWith("file:");
if (isLocal) mkdirSync(path.dirname(connection.url.slice(5)), { recursive: true });

// The studio and the worker share a local file, so wait for each other's writes.
export const client = createClient({ ...connection, timeout: 10_000 });
export const db = drizzle({ client });
