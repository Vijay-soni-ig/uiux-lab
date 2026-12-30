import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DB } from "../../../database/db";
import { newId } from "../../../database/db";

const PLATFORM_FOR = { youtube: "youtube", short: "youtube_shorts" } as const;
export class PublishBlockedError extends Error {}

/** Builds a publishing package for a render. Refuses unless the latest QC report for that render passed. Always private by default. */
export function preparePackage(db: DB, p: { ideaId: string; renderId: string; outRoot?: string; extraPlatforms?: ("instagram_reels")[] }): string[] {
  const qc = db.prepare("SELECT passed FROM quality_reports WHERE render_id=? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(p.renderId) as { passed: number } | undefined;
  if (!qc?.passed) throw new PublishBlockedError("Quality check missing or failed: publishing package blocked.");
  const idea = db.prepare("SELECT title FROM content_ideas WHERE id=?").get(p.ideaId) as { title: string };
  const script = db.prepare("SELECT title,hook,cta,body_json FROM scripts WHERE idea_id=? AND status='approved' ORDER BY version DESC LIMIT 1").get(p.ideaId) as { title: string; hook: string; cta: string; body_json: string };
  const r = db.prepare("SELECT format,path,subtitles_path FROM render_outputs WHERE id=?").get(p.renderId) as { format: "youtube" | "short"; path: string; subtitles_path: string | null };
  const sources = db.prepare("SELECT title,url FROM research_sources WHERE idea_id=?").all(p.ideaId) as { title: string | null; url: string }[];
  const platforms = [PLATFORM_FOR[r.format], ...(r.format === "short" ? (p.extraPlatforms ?? ["instagram_reels"]) : [])] as string[];
  const ids: string[] = [];
  for (const platform of platforms) {
    const description = `${script.hook}\n\n${script.cta}\n\nSources:\n${sources.map((s) => `- ${s.title ?? s.url}: ${s.url}`).join("\n")}\n\nBy UI/UX LAB`;
    const pkg = { platform, title: script.title.slice(0, platform === "instagram_reels" ? 90 : 100), description, tags: ["UIUX", "UXDesign", "Figma", "ProductDesign"], privacy: "private", video: r.path, captions: r.subtitles_path, aiDisclosure: "Narration is AI-generated voice. Disclose per platform rules at upload." };
    const dir = join(p.outRoot ?? "output", p.ideaId, "package", platform); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify(pkg, null, 2));
    writeFileSync(join(dir, "MANUAL-PUBLISH.md"), `# Manual publish: ${platform}\n1. Upload \`${r.path}\`\n2. Title: ${pkg.title}\n3. Paste description from package.json\n4. Upload captions (${r.subtitles_path ?? "n/a"}) where supported\n5. Set visibility to PRIVATE/UNLISTED first, review, then publish\n6. Tell Claude the final URL so it can be recorded.\n`);
    const ex = db.prepare("SELECT id FROM publishing_jobs WHERE render_id=? AND platform=?").get(p.renderId, platform) as { id: string } | undefined;
    if (ex) { db.prepare("UPDATE publishing_jobs SET package_json=? WHERE id=? AND approval_status!='approved'").run(JSON.stringify(pkg), ex.id); ids.push(ex.id); continue; }
    const id = newId("pub");
    db.prepare("INSERT INTO publishing_jobs(id,idea_id,render_id,platform,package_json,privacy) VALUES (?,?,?,?,?,?)").run(id, p.ideaId, p.renderId, platform, JSON.stringify(pkg), "private");
    ids.push(id);
  }
  return ids;
}

/** Human approval. Only a person-triggered call (dashboard button / CLI) should reach this; automation never calls it. */
export function approvePublishing(db: DB, jobId: string, approvedBy: string) {
  const j = db.prepare("SELECT render_id FROM publishing_jobs WHERE id=?").get(jobId) as { render_id: string } | undefined;
  if (!j) throw new Error("Publishing job not found");
  const qc = db.prepare("SELECT passed FROM quality_reports WHERE render_id=? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(j.render_id) as { passed: number } | undefined;
  if (!qc?.passed) throw new PublishBlockedError("Cannot approve: latest quality report failed or missing.");
  db.prepare("UPDATE publishing_jobs SET approval_status='approved', approved_by=?, approved_at=datetime('now') WHERE id=?").run(approvedBy, jobId);
}

/** Records a published URL. Requires prior approval AND explicit user confirmation flag. */
export function recordPublished(db: DB, jobId: string, p: { url: string; externalId?: string; confirmedByUser: boolean }) {
  const j = db.prepare("SELECT platform, approval_status FROM publishing_jobs WHERE id=?").get(jobId) as { platform: string; approval_status: string } | undefined;
  if (!j) throw new Error("Publishing job not found");
  if (j.approval_status !== "approved") throw new PublishBlockedError("Not approved by user.");
  if (!p.confirmedByUser) throw new PublishBlockedError("User confirmation required before marking published.");
  const id = newId("pv");
  db.prepare("INSERT INTO published_videos(id,publishing_job_id,platform,url,external_id,published_at,confirmed_by_user) VALUES (?,?,?,?,?,datetime('now'),1)").run(id, jobId, j.platform, p.url, p.externalId ?? null);
  db.prepare("UPDATE publishing_jobs SET status='published' WHERE id=?").run(jobId);
  return id;
}
