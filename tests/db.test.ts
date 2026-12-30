import { describe, it, expect } from "vitest";
import { openDb, newId, slugify } from "../database/db";

describe("database", () => {
  it("creates all 14 tables and enforces uniqueness + FK", () => {
    const db = openDb(":memory:");
    const n = (db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get() as { c: number }).c;
    expect(n).toBe(14);
    const id = newId("idea");
    db.prepare("INSERT INTO content_ideas(id,slug,title,pillar) VALUES (?,?,?,?)").run(id, slugify("Hick's Law"), "Hick's Law", "ux_psychology");
    expect(() => db.prepare("INSERT INTO content_ideas(id,slug,title,pillar) VALUES (?,?,?,?)").run(newId("idea"), slugify("Hick's Law"), "dup", "ux_psychology")).toThrow(/UNIQUE/);
    expect(() => db.prepare("INSERT INTO scripts(id,idea_id,title,hook,body_json,cta) VALUES ('s','missing','t','h','{}','c')").run()).toThrow(/FOREIGN KEY/);
  });
});
