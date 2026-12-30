import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { readFileSync, existsSync, statSync, createReadStream } from "node:fs";
import { extname, join, resolve, normalize } from "node:path";
import { z } from "zod";
import type { DB } from "../../database/db";
import { newId } from "../../database/db";
import { createIdea, addSource, approveScript, DuplicateIdeaError } from "../../automation/engines/content/store";
import { runPipeline, retryStage, STAGES, type Ctx, type Stage } from "../../automation/orchestrator";
import { approvePublishing, recordPublished, PublishBlockedError } from "../../automation/engines/publish/package";
import { providerStatus, loadEnv } from "../../config/env";
import { summarize, toMarkdown } from "../../automation/engines/analytics/summary";
import { usageToday } from "../../automation/limits";

const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".mp4": "video/mp4", ".json": "application/json", ".srt": "text/plain", ".svg": "image/svg+xml" };
const SETTINGS = z.object({ automation_mode: z.enum(["manual", "semi", "max"]), max_attempts: z.coerce.number().int().min(1).max(10), stage_timeout_s: z.coerce.number().int().min(10).max(3600), daily_ai_request_limit: z.coerce.number().int().min(0).max(5000) }).partial();

export interface DashboardOpts { db: DB; makeCtx: (mode: Ctx["mode"]) => Ctx; outRoot: string; uiDir: string; user?: string }

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const readBody = async (req: IncomingMessage) => { const c: Buffer[] = []; for await (const x of req) c.push(x as Buffer); const t = Buffer.concat(c).toString(); return t ? JSON.parse(t) : {}; };

export function createDashboard(o: DashboardOpts): Server {
  const { db } = o; const running = new Set<string>();
  const all = (sql: string, ...a: unknown[]) => db.prepare(sql).all(...a);
  const user = o.user ?? "vijay";

  async function api(method: string, path: string, req: IncomingMessage): Promise<unknown> {
    let m: RegExpMatchArray | null;
    if (method === "GET" && path === "/api/overview") {
      const count = (t: string, w = "1=1") => (db.prepare(`SELECT count(*) c FROM ${t} WHERE ${w}`).get() as { c: number }).c;
      return { ideasByStatus: all("SELECT status, count(*) n FROM content_ideas GROUP BY status"), activeJobs: all("SELECT j.idea_id, i.title, j.stage, j.status, j.error FROM production_jobs j JOIN content_ideas i ON i.id=j.idea_id WHERE j.status IN ('running','failed','pending','awaiting_approval') ORDER BY j.created_at DESC LIMIT 20"), awaitingApproval: count("publishing_jobs", "approval_status='pending'"), published: count("published_videos"), renders: count("render_outputs"), failedQc: count("quality_reports", "passed=0") };
    }
    if (method === "GET" && path === "/api/providers") return providerStatus(loadEnv());
    if (method === "GET" && path === "/api/ideas") return all("SELECT * FROM content_ideas ORDER BY score_total DESC NULLS LAST, created_at DESC");
    if (method === "POST" && path === "/api/ideas") { try { return { id: createIdea(db, await readBody(req)) }; } catch (e) { if (e instanceof DuplicateIdeaError) throw new HttpError(409, e.message); if (e instanceof z.ZodError) throw new HttpError(400, e.message); throw e; } }
    if ((m = path.match(/^\/api\/ideas\/([\w]+)$/)) && method === "PATCH") {
      const b = z.object({ status: z.enum(["rejected", "researched"]).optional(), scheduled_for: z.string().nullable().optional(), notes: z.string().optional() }).parse(await readBody(req));
      if (b.status) db.prepare("UPDATE content_ideas SET status=?, updated_at=datetime('now') WHERE id=?").run(b.status, m[1]);
      if (b.scheduled_for !== undefined) db.prepare("UPDATE content_ideas SET scheduled_for=?, updated_at=datetime('now') WHERE id=?").run(b.scheduled_for, m[1]);
      if (b.notes !== undefined) db.prepare("UPDATE content_ideas SET notes=? WHERE id=?").run(b.notes, m[1]);
      return { ok: true };
    }
    if (method === "GET" && path === "/api/research") return all("SELECT r.*, i.title idea_title FROM research_sources r JOIN content_ideas i ON i.id=r.idea_id ORDER BY r.retrieved_at DESC");
    if (method === "POST" && path === "/api/research") { const b = await readBody(req); return { id: addSource(db, String(b.ideaId), b) }; }
    if (method === "GET" && path === "/api/scripts") return all("SELECT s.id,s.idea_id,s.version,s.title,s.hook,s.cta,s.status,s.provider,s.is_mock,s.body_json,i.title idea_title, (SELECT scenes_json FROM storyboards WHERE script_id=s.id) storyboard FROM scripts s JOIN content_ideas i ON i.id=s.idea_id ORDER BY s.created_at DESC");
    if ((m = path.match(/^\/api\/scripts\/(\w+)\/(approve|reject)$/)) && method === "POST") {
      if (m[2] === "approve") { try { approveScript(db, m[1]!, user); } catch (e) { throw new HttpError(400, (e as Error).message); } } else db.prepare("UPDATE scripts SET status='rejected' WHERE id=?").run(m[1]);
      return { ok: true };
    }
    if (method === "GET" && path === "/api/jobs") return all("SELECT j.*, i.title idea_title FROM production_jobs j JOIN content_ideas i ON i.id=j.idea_id ORDER BY j.idea_id, j.rowid");
    if (method === "GET" && path === "/api/runs") return all("SELECT id,idea_id,mode,status,started_at,finished_at,log_json FROM automation_runs ORDER BY started_at DESC LIMIT 30");
    if ((m = path.match(/^\/api\/pipeline\/(\w+)\/run$/)) && method === "POST") {
      const id = m[1]!; if (running.has(id)) throw new HttpError(409, "A run is already in progress for this idea.");
      const mode = (db.prepare("SELECT value FROM system_settings WHERE key='automation_mode'").get() as { value: Ctx["mode"] }).value;
      running.add(id); void runPipeline(o.makeCtx(mode), id).catch((e) => console.error("pipeline error", e)).finally(() => running.delete(id));
      return { started: true, mode };
    }
    if ((m = path.match(/^\/api\/pipeline\/(\w+)\/retry\/(\w+)$/)) && method === "POST") {
      if (!(STAGES as readonly string[]).includes(m[2]!)) throw new HttpError(400, "Unknown stage"); retryStage(db, m[1]!, m[2] as Stage); return { ok: true };
    }
    if (method === "GET" && path === "/api/running") return [...running];
    if (method === "GET" && path === "/api/renders") return all("SELECT r.*, i.title idea_title, (SELECT passed FROM quality_reports q WHERE q.render_id=r.id ORDER BY q.rowid DESC LIMIT 1) qc_passed, (SELECT checks_json FROM quality_reports q WHERE q.render_id=r.id ORDER BY q.rowid DESC LIMIT 1) qc_checks FROM render_outputs r JOIN content_ideas i ON i.id=r.idea_id ORDER BY r.created_at DESC");
    if (method === "GET" && path === "/api/publishing") return all("SELECT p.*, i.title idea_title FROM publishing_jobs p JOIN content_ideas i ON i.id=p.idea_id ORDER BY p.created_at DESC");
    if ((m = path.match(/^\/api\/publishing\/(\w+)\/approve$/)) && method === "POST") { try { approvePublishing(db, m[1]!, user); } catch (e) { throw new HttpError(e instanceof PublishBlockedError ? 422 : 400, (e as Error).message); } return { ok: true }; }
    if ((m = path.match(/^\/api\/publishing\/(\w+)\/published$/)) && method === "POST") {
      const b = z.object({ url: z.string().url(), confirmedByUser: z.boolean() }).parse(await readBody(req));
      try { return { id: recordPublished(db, m[1]!, b) }; } catch (e) { throw new HttpError(422, (e as Error).message); }
    }
    if (method === "GET" && path === "/api/published") return all("SELECT v.*, p.idea_id, i.title idea_title FROM published_videos v JOIN publishing_jobs p ON p.id=v.publishing_job_id JOIN content_ideas i ON i.id=p.idea_id ORDER BY v.published_at DESC");
    if (method === "GET" && path === "/api/analytics/summary") { const p = new URL(req.url ?? "", "http://x").searchParams.get("period") === "month" ? "month" : "week"; const sm = summarize(db, p); return { ...sm, markdown: toMarkdown(sm) }; }
    if (method === "GET" && path === "/api/usage") return usageToday(db);
    if (method === "GET" && path === "/api/analytics") return all("SELECT a.*, v.url, v.platform, i.title idea_title FROM analytics_snapshots a JOIN published_videos v ON v.id=a.published_video_id JOIN publishing_jobs p ON p.id=v.publishing_job_id JOIN content_ideas i ON i.id=p.idea_id ORDER BY a.captured_at DESC");
    if (method === "POST" && path === "/api/analytics") {
      const b = z.object({ publishedVideoId: z.string(), views: z.number().int().nonnegative().optional(), watchTimeMin: z.number().optional(), avgViewDurationS: z.number().optional(), retentionPct: z.number().min(0).max(100).optional(), likes: z.number().int().optional(), comments: z.number().int().optional(), shares: z.number().int().optional(), saves: z.number().int().optional(), subsGained: z.number().int().optional() }).parse(await readBody(req));
      const id = newId("an");
      db.prepare("INSERT INTO analytics_snapshots(id,published_video_id,captured_at,views,watch_time_min,avg_view_duration_s,retention_pct,likes,comments,shares,saves,subs_gained,source) VALUES (?,?,datetime('now'),?,?,?,?,?,?,?,?,?, 'manual')").run(id, b.publishedVideoId, b.views ?? null, b.watchTimeMin ?? null, b.avgViewDurationS ?? null, b.retentionPct ?? null, b.likes ?? null, b.comments ?? null, b.shares ?? null, b.saves ?? null, b.subsGained ?? null);
      return { id };
    }
    if (method === "GET" && path === "/api/settings") return Object.fromEntries((all("SELECT key,value FROM system_settings WHERE key NOT LIKE 'approval:%'") as { key: string; value: string }[]).map((r) => [r.key, r.value]));
    if (method === "PUT" && path === "/api/settings") {
      const b = SETTINGS.parse(await readBody(req));
      for (const [k, v] of Object.entries(b)) db.prepare("INSERT INTO system_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')").run(k, String(v));
      return { ok: true };
    }
    throw new HttpError(404, "Not found");
  }

  const serveFile = (res: ServerResponse, file: string, range?: string) => {
    const st = statSync(file); const type = MIME[extname(file)] ?? "application/octet-stream";
    if (range && type === "video/mp4") {
      const [a, b] = range.replace("bytes=", "").split("-"); const start = Number(a), end = b ? Number(b) : st.size - 1;
      res.writeHead(206, { "content-type": type, "content-range": `bytes ${start}-${end}/${st.size}`, "accept-ranges": "bytes", "content-length": end - start + 1 }); createReadStream(file, { start, end }).pipe(res); return;
    }
    res.writeHead(200, { "content-type": type, "content-length": st.size, "accept-ranges": "bytes" }); createReadStream(file).pipe(res);
  };

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x"); const path = url.pathname;
    try {
      if (path.startsWith("/api/")) {
        const out = await api(req.method ?? "GET", path, req);
        res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(out)); return;
      }
      if (path.startsWith("/files/")) { // only inside output/
        const f = normalize(join(o.outRoot, decodeURIComponent(path.slice(7)))); if (!f.startsWith(resolve(o.outRoot)) || !existsSync(f)) throw new HttpError(404, "Not found");
        serveFile(res, f, req.headers.range); return;
      }
      const rel = path === "/" ? "index.html" : path.slice(1); let f = normalize(join(o.uiDir, rel)); if (!f.startsWith(resolve(o.uiDir)) || !existsSync(f) || statSync(f).isDirectory()) f = join(o.uiDir, "index.html");
      if (!existsSync(f)) throw new HttpError(404, "UI not built. Run `npm run dashboard:build`.");
      res.writeHead(200, { "content-type": MIME[extname(f)] ?? "text/plain" }); res.end(readFileSync(f));
    } catch (e) {
      const status = e instanceof HttpError ? e.status : e instanceof z.ZodError || e instanceof SyntaxError ? 400 : 500;
      res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify({ error: (e as Error).message }));
    }
  });
}
