import { defineConfig } from "drizzle-kit";

// `drizzle-kit generate` only reads the schema and needs no database connection.
// Credentials are attached when DATABASE_URL is set (required for `migrate`/`push`).
const connectionString = process.env.DATABASE_URL;

export default defineConfig({
  schema: "./drizzle/schema.ts",
  out: "./drizzle",
  dialect: "mysql",
  ...(connectionString ? { dbCredentials: { url: connectionString } } : {}),
});
