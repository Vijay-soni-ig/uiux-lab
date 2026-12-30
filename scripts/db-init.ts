import { openDb } from "../database/db";
const db = openDb();
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[];
console.log(`DB ready. ${tables.length} tables:\n` + tables.map((t) => " - " + t.name).join("\n"));
