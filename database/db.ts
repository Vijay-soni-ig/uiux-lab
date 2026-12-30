import Database from "better-sqlite3";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

export type DB = Database.Database;
const here = dirname(fileURLToPath(import.meta.url));

export function openDb(path = process.env.UIUX_LAB_DB ?? "database/uiux-lab.sqlite"): DB {
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(readFileSync(resolve(here, "schema.sql"), "utf8"));
  const defaults: Record<string, string> = { automation_mode: "max", max_attempts: "3", stage_timeout_s: "600", daily_ai_request_limit: "200" };
  const ins = db.prepare("INSERT OR IGNORE INTO system_settings(key,value) VALUES (?,?)");
  for (const [k, v] of Object.entries(defaults)) ins.run(k, v);
  return db;
}

export const newId = (prefix: string) => `${prefix}_${randomBytes(4).toString("hex")}`;
export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
