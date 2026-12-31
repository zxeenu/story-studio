import { env } from "@vd/core/env";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "turso",
  schema: "./src/events-schema.ts",
  out: "./migrations-events",
  dbCredentials: { url: env.STORY_EVENTS_URL ?? "file:unused" },
});
