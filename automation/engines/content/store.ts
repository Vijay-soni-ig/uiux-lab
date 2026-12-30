import type { DB } from "../../../database/db";
import { newId, slugify } from "../../../database/db";
import { IdeaInput, SourceInput, ScriptInput, StoryboardInput } from "./schemas";
import { validateHinglishScript, hasErrors, type Finding } from "./hinglish";

export class DuplicateIdeaError extends Error {}

export function createIdea(db: DB, input: unknown): string {
  const i = IdeaInput.parse(input);
  const slug = slugify(i.title);
  if (db.prepare("SELECT 1 FROM content_ideas WHERE slug=?").get(slug)) throw new DuplicateIdeaError(`Idea already exists: ${i.title}`);
  const s = i.scores;
  const total = s ? +(s.relevance * 0.25 + s.education * 0.25 + s.visual * 0.2 + s.originality * 0.15 + s.engagement * 0.15).toFixed(2) : null;
  const id = newId("idea");
  db.prepare(`INSERT INTO content_ideas(id,slug,title,pillar,format,kind,score_relevance,score_education,score_visual,score_originality,score_engagement,score_total,notes)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, slug, i.title, i.pillar, i.format, i.kind, s?.relevance ?? null, s?.education ?? null, s?.visual ?? null, s?.originality ?? null, s?.engagement ?? null, total, i.notes ?? null);
  return id;
}

export function addSource(db: DB, ideaId: string, input: unknown): string {
  const s = SourceInput.parse(input);
  const existing = db.prepare("SELECT id FROM research_sources WHERE idea_id=? AND url=?").get(ideaId, s.url) as { id: string } | undefined;
  if (existing) return existing.id;
  const id = newId("src");
  db.prepare("INSERT INTO research_sources(id,idea_id,url,title,kind,claim,license_note) VALUES (?,?,?,?,?,?,?)").run(id, ideaId, s.url, s.title ?? null, s.kind, s.claim, s.licenseNote ?? null);
  return id;
}

export interface SaveScriptResult { scriptId: string; version: number; findings: Finding[]; blocked: boolean }

/** Validates and stores a script. Scripts with errors are stored as 'rejected' so nothing downstream can use them. */
export function saveScript(db: DB, ideaId: string, input: unknown, meta: { provider: string; isMock: boolean }): SaveScriptResult {
  const s = ScriptInput.parse(input);
  const findings = validateHinglishScript(s);
  const known = new Set((db.prepare("SELECT url FROM research_sources WHERE idea_id=?").all(ideaId) as { url: string }[]).map((r) => r.url));
  for (const sec of s.sections) for (const u of sec.claimSourceUrls) if (!known.has(u)) findings.push({ level: "error", rule: "unknown-source", detail: `Section ${sec.id} cites ${u}, which is not in research_sources.` });
  const blocked = hasErrors(findings);
  const version = ((db.prepare("SELECT max(version) v FROM scripts WHERE idea_id=?").get(ideaId) as { v: number | null }).v ?? 0) + 1;
  const id = newId("scr");
  db.prepare("INSERT INTO scripts(id,idea_id,version,title,hook,body_json,cta,status,provider,is_mock) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(id, ideaId, version, s.title, s.hook, JSON.stringify({ sections: s.sections, findings }), s.cta, blocked ? "rejected" : "draft", meta.provider, meta.isMock ? 1 : 0);
  if (!blocked) db.prepare("UPDATE content_ideas SET status='drafted', updated_at=datetime('now') WHERE id=? AND status='researched'").run(ideaId);
  return { scriptId: id, version, findings, blocked };
}

export function approveScript(db: DB, scriptId: string, approvedBy: string): void {
  const row = db.prepare("SELECT status, idea_id FROM scripts WHERE id=?").get(scriptId) as { status: string; idea_id: string } | undefined;
  if (!row) throw new Error("Script not found");
  if (row.status === "rejected") throw new Error("Rejected (validation-failed) scripts cannot be approved; save a corrected version.");
  db.prepare("UPDATE scripts SET status='approved' WHERE id=?").run(scriptId);
  db.prepare("UPDATE content_ideas SET status='approved', updated_at=datetime('now') WHERE id=?").run(row.idea_id);
  db.prepare("INSERT INTO system_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')").run(`approval:script:${scriptId}`, approvedBy);
}

export function saveStoryboard(db: DB, scriptId: string, input: unknown, isMock = false): string {
  const sb = StoryboardInput.parse(input);
  const sections = new Set((JSON.parse((db.prepare("SELECT body_json FROM scripts WHERE id=?").get(scriptId) as { body_json: string }).body_json) as { sections: { id: string }[] }).sections.map((x) => x.id));
  const allowed = new Set([...sections, "hook", "cta"]);
  for (const sc of sb.scenes) if (!allowed.has(sc.sectionId)) throw new Error(`Scene ${sc.id} references unknown script section ${sc.sectionId}`);
  const covered = new Set(sb.scenes.map((x) => x.sectionId));
  for (const s of sections) if (!covered.has(s)) throw new Error(`Script section ${s} has no scene (storyboard incomplete)`);
  const id = newId("sb");
  db.prepare("INSERT INTO storyboards(id,script_id,template,scenes_json,is_mock) VALUES (?,?,?,?,?) ON CONFLICT(script_id) DO UPDATE SET template=excluded.template, scenes_json=excluded.scenes_json, status='draft'")
    .run(id, scriptId, sb.template, JSON.stringify(sb.scenes), isMock ? 1 : 0);
  return (db.prepare("SELECT id FROM storyboards WHERE script_id=?").get(scriptId) as { id: string }).id;
}
