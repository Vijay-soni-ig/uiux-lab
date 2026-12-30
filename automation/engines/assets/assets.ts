import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import type { DB } from "../../../database/db";
import { newId } from "../../../database/db";

/** Registers a media asset with checksum and licence metadata. Licence is required for anything non-mock. */
export function registerAsset(db: DB, a: { ideaId?: string; kind: "image" | "figma_export" | "screenshot" | "illustration" | "font" | "music" | "sfx" | "other"; path: string; source: string; license?: string; attribution?: string; isMock?: boolean }): string {
  if (!existsSync(a.path)) throw new Error(`Asset file missing: ${a.path}`);
  if (!a.isMock && !a.license) throw new Error("License metadata is required for non-mock assets");
  const sha = createHash("sha256").update(readFileSync(a.path)).digest("hex");
  const ex = db.prepare("SELECT id FROM media_assets WHERE idea_id IS ? AND path=?").get(a.ideaId ?? null, a.path) as { id: string } | undefined;
  if (ex) { db.prepare("UPDATE media_assets SET sha256=? WHERE id=?").run(sha, ex.id); return ex.id; }
  const id = newId("ast");
  db.prepare("INSERT INTO media_assets(id,idea_id,kind,path,sha256,source,license,attribution,is_mock) VALUES (?,?,?,?,?,?,?,?,?)").run(id, a.ideaId ?? null, a.kind, a.path, sha, a.source, a.license ?? null, a.attribution ?? null, a.isMock ? 1 : 0);
  return id;
}
