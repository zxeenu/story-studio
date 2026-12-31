import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "turso",
  schema: "./src/events-schema.ts",
  out: "./migrations-events",
  dbCredentials: { url: process.env.STORY_EVENTS_URL ?? "file:unused" },
});
