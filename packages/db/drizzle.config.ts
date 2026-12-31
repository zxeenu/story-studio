import { defineConfig } from "drizzle-kit";
import { connection } from "./src/client";

export default defineConfig({
  dialect: "turso",
  schema: "./src/schema.ts",
  out: "./migrations",
  dbCredentials: connection,
});
