/** The checked settings, from .env if there is one. Variables that are already set win. Only for Node, not the page. */
import { existsSync } from "node:fs";
import path from "node:path";
import { type Env, readEnv } from "./env-schema";

const file = path.resolve(import.meta.dirname, "../../../.env");
// Tests never see it, so they can't use anyone's accounts or credits.
if (!process.env.VITEST && existsSync(file)) process.loadEnvFile(file);

function checked(): Env {
  try {
    return readEnv(process.env);
  } catch (e) {
    // Just the problems. Where in the code they were found says nothing about .env.
    console.error((e as Error).message);
    process.exit(1);
  }
}
export const env = checked();
