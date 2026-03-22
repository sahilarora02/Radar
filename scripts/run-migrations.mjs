#!/usr/bin/env node
/**
 * Runs SQL files in database/migrations/ against Neon (or any Postgres) using DATABASE_URL.
 * Tracks applied files in schema_migrations so each file runs once.
 *
 * Usage (from backend/):
 *   npm run migrate
 *
 * Requires: DATABASE_URL in .env (or environment)
 */

import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = join(__dirname, "../database/migrations");

const { Client } = pg;

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("Missing DATABASE_URL. Set it in backend/.env or your environment.");
    process.exit(1);
  }

  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  if (files.length === 0) {
    console.log("No .sql files in database/migrations");
    return;
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id         BIGSERIAL PRIMARY KEY,
        name       TEXT NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    for (const name of files) {
      const { rows } = await client.query(
        "SELECT 1 AS ok FROM schema_migrations WHERE name = $1",
        [name]
      );
      if (rows.length > 0) {
        console.log(`⏭  skip (already applied): ${name}`);
        continue;
      }

      const path = join(MIGRATIONS_DIR, name);
      const sql = readFileSync(path, "utf8");
      console.log(`▶  applying: ${name}`);

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
        console.log(`✓  done: ${name}`);
      } catch (err) {
        await client.query("ROLLBACK");
        console.error(`✗  failed: ${name}`);
        throw err;
      }
    }

    console.log("\nMigrations finished.");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
