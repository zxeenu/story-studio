/** Import this first: it loads .env, if there is one. Variables that are already set win. */
import { existsSync } from "node:fs";
import path from "node:path";

const file = path.resolve(import.meta.dirname, "../../../.env");
if (existsSync(file)) process.loadEnvFile(file);
