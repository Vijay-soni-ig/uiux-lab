import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DB } from "../database/db";
import { newId } from "../database/db";
import type { LlmProvider } from "./providers/llm";
import type { TtsProvider } from "./providers/tts";
import { saveScript, saveStoryboard, approveScript } from "./engines/content/store";
import { toVideoProps } from "./engines/content/toVideoProps";
import { generateVoiceovers } from "./engines/voice/voiceEngine";
import { cuesFromWords, toSrt, toVtt, type WordTiming } from "./engines/subtitles/subtitles";
import { renderVideo } from "./engines/render/render";
import { runQc } from "./engines/qc/qc";
import { preparePackage } from "./engines/publish/package";
import { probe } from "./media/ffmpeg";
import { VideoPropsSchema, type VideoProps } from "../video-engine/src/schema";
import { StoryboardInput } from "./engines/content/schemas";

export const STAGES = ["research", "script", "storyboard", "voiceover", "visuals", "render", "subtitles", "quality", "package", "approval"] as const;
export type Stage = (typeof STAGES)[number];
export type Mode = "manual" | "semi" | "max";
export type StageResult = { status: "succeeded"; ref?: string } | { status: "waiting"; reason: string } | { status: "awaiting_approval"; reason: string };

export interface Ctx { db: DB; llm: LlmProvider; tts: TtsProvider; mode: Mode; outRoot: string; chromePath: string; voiceId?: string; timeoutMs: number }

const log = (db: DB, runId: string, msg: string) => {
  const r = db.prepare("SELECT log_json FROM automation_runs WHERE id=?").get(runId) as { log_json: string };
  const l = JSON.parse(r.log_json) as string[]; l.push(`${new Date().toISOString()} ${msg}`);
  db.prepare("UPDATE automation_runs SET log_json=? WHERE id=?").run(JSON.stringify(l), runId);
};
const withTimeout = <T,>(p: Promise<T>, ms: number, name: string) => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`Stage ${name} timed out after ${ms}ms`)), ms))]);

const idea = (c: Ctx, id: string) => c.db.prepare("SELECT * FROM content_ideas WHERE id=?").get(id) as { id: string; title: string; kind: "long" | "short"; format: string };
const latestScript = (c: Ctx, id: string) => c.db.prepare("SELECT * FROM scripts WHERE idea_id=? AND status!='rejected' ORDER BY version DESC LIMIT 1").get(id) as { id: string; status: string; title: string; is_mock: number } | undefined;
const storyboardFor = (c: Ctx, scriptId: string) => { const r = c.db.prepare("SELECT template, scenes_json FROM storyboards WHERE script_id=?").get(scriptId) as { template: string; scenes_json: string } | undefined; return r ? StoryboardInput.parse({ template: r.template, scenes: JSON.parse(r.scenes_json) }) : undefined; };
const formatsFor = (k: "long" | "short"): ("youtube" | "short")[] => (k === "long" ? ["youtube"] : ["short"]);
const dir = (c: Ctx, id: string, ...p: string[]) => join(c.outRoot, id, ...p);

const handlers: Record<Stage, (c: Ctx, id: string) => Promise<StageResult>> = {
  async research(c, id) {
    const n = (c.db.prepare("SELECT count(*) n FROM research_sources WHERE idea_id=?").get(id) as { n: number }).n;
    return n > 0 ? { status: "succeeded", ref: `${n} sources` } : { status: "waiting", reason: "Add at least one research source (every factual claim needs one)." };
  },
  async script(c, id) {
    let s = latestScript(c, id);
    if (!s) {
      const ans = await c.llm.complete({ id: `${id}-script`, task: "script", prompt: `Write a Hinglish script for: ${idea(c, id).title}. Use only registered sources.`, schemaHint: "ScriptInput" });
      if (!ans) return { status: "waiting", reason: `Script needed: write content/responses/${id}-script.json (see content/requests/).` };
      const r = saveScript(c.db, id, ans, { provider: c.llm.name, isMock: c.llm.isMock });
      if (r.blocked) throw new Error("Script failed validation: " + r.findings.filter((f) => f.level === "error").map((f) => f.detail).join(" | "));
      s = latestScript(c, id)!;
    }
    if (s.status !== "approved") {
      if (c.mode === "max") approveScript(c.db, s.id, "auto:max-mode");
      else return { status: "awaiting_approval", reason: "Approve the script in the dashboard/CLI." };
    }
    return { status: "succeeded", ref: s.id };
  },
  async storyboard(c, id) {
    const s = latestScript(c, id)!;
    if (!storyboardFor(c, s.id)) {
      const ans = await c.llm.complete({ id: `${id}-storyboard`, task: "storyboard", prompt: "Create storyboard for the approved script.", schemaHint: "StoryboardInput" });
      if (!ans) return { status: "waiting", reason: `Storyboard needed: write content/responses/${id}-storyboard.json` };
      saveStoryboard(c.db, s.id, ans, c.llm.isMock);
    }
    return { status: "succeeded", ref: s.id };
  },
  async voiceover(c, id) {
    const s = latestScript(c, id)!; const sb = storyboardFor(c, s.id)!;
    const r = await generateVoiceovers(c.db, { scriptId: s.id, ideaId: id, lines: sb.scenes.map((x) => ({ sceneId: x.id, text: x.narration })), provider: c.tts, voiceId: c.voiceId, outRoot: c.outRoot });
    if (r.pending.length) return { status: "waiting", reason: `Audio missing for scenes: ${r.pending.join(", ")}. Put files in ${dir(c, id, "audio", "drop")}/<scene>.mp3 (text in <scene>.txt; optional <scene>.words.json).` };
    return { status: "succeeded", ref: `${sb.scenes.length} scenes` };
  },
  async visuals() { return { status: "succeeded", ref: "procedural Remotion visuals (no external assets required)" }; },
  async render(c, id) {
    const i = idea(c, id); const s = latestScript(c, id)!; const sb = storyboardFor(c, s.id)!;
    const vos = c.db.prepare("SELECT scene_index, audio_path, duration_ms, is_mock FROM voiceovers WHERE script_id=? ORDER BY scene_index, created_at DESC").all(s.id) as { scene_index: number; audio_path: string; duration_ms: number; is_mock: number }[];
    const byScene: Record<string, { path: string; ms: number; mock: boolean }> = {};
    sb.scenes.forEach((sc, idx) => { const v = vos.find((x) => x.scene_index === idx); if (v) byScene[sc.id] = { path: v.audio_path, ms: v.duration_ms, mock: !!v.is_mock }; });
    const anyMock = Object.values(byScene).some((v) => v.mock) || !!s.is_mock;
    for (const f of formatsFor(i.kind)) {
      const durationsMs = Object.fromEntries(Object.entries(byScene).map(([k, v]) => [k, v.ms]));
      let props = toVideoProps(sb, { title: i.title, format: f, durationsMs, watermark: anyMock ? "MOCK AUDIO" : undefined });
      // Real word timings (if provided next to the audio) give exact captions.
      let t = 0; const cues: VideoProps["cues"] = []; let exact = true;
      for (const sc of props.scenes) {
        const wf = join(c.outRoot, id, "audio", "drop", `${sc.id}.words.json`);
        if (existsSync(wf)) cues.push(...cuesFromWords(JSON.parse(readFileSync(wf, "utf8")) as WordTiming[], t + 200, f === "short" ? 5 : 8)); else exact = false;
        t += sc.durationSec * 1000;
      }
      if (exact && cues.length) {
        cues.sort((a, b) => a.startMs - b.startMs);
        const fixed = cues.map((q, k) => ({ ...q, endMs: Math.min(q.endMs, cues[k + 1]?.startMs ?? Infinity, t) })).filter((q) => q.endMs > q.startMs);
        props = VideoPropsSchema.parse({ ...props, cues: fixed });
      }
      const out = dir(c, id, f, "video.mp4"); mkdirSync(dir(c, id, f), { recursive: true });
      writeFileSync(dir(c, id, f, "props.json"), JSON.stringify(props, null, 2));
      await renderVideo({ props, outPath: out, publicDir: dir(c, id, f, "public"), chromePath: c.chromePath, audioFiles: Object.fromEntries(Object.entries(byScene).map(([k, v]) => [k, v.path])) });
      const pr = await probe(out);
      c.db.prepare(`INSERT INTO render_outputs(id,idea_id,format,path,width,height,fps,duration_s,has_audio,is_mock) VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(idea_id,format) DO UPDATE SET path=excluded.path,width=excluded.width,height=excluded.height,fps=excluded.fps,duration_s=excluded.duration_s,has_audio=excluded.has_audio,is_mock=excluded.is_mock,subtitles_path=NULL`)
        .run(newId("rnd"), id, f, out, pr.width, pr.height, pr.fps, pr.durationS, pr.hasAudio ? 1 : 0, anyMock ? 1 : 0);
    }
    return { status: "succeeded", ref: formatsFor(i.kind).join(",") };
  },
  async subtitles(c, id) {
    for (const f of formatsFor(idea(c, id).kind)) {
      const props = JSON.parse(readFileSync(dir(c, id, f, "props.json"), "utf8")) as VideoProps;
      const srt = dir(c, id, f, "captions.srt"); writeFileSync(srt, toSrt(props.cues)); writeFileSync(dir(c, id, f, "captions.vtt"), toVtt(props.cues));
      c.db.prepare("UPDATE render_outputs SET subtitles_path=? WHERE idea_id=? AND format=?").run(srt, id, f);
    }
    return { status: "succeeded" };
  },
  async quality(c, id) {
    const bad: string[] = [];
    for (const f of formatsFor(idea(c, id).kind)) {
      const r = c.db.prepare("SELECT id FROM render_outputs WHERE idea_id=? AND format=?").get(id, f) as { id: string };
      const props = JSON.parse(readFileSync(dir(c, id, f, "props.json"), "utf8")) as VideoProps;
      const q = await runQc(c.db, { ideaId: id, renderId: r.id, props });
      bad.push(...q.checks.filter((x) => !x.passed && x.blocking).map((x) => `${f}:${x.name} (${x.detail})`));
    }
    if (bad.length) throw new Error("QC failed: " + bad.join("; "));
    return { status: "succeeded" };
  },
  async package(c, id) {
    const ids: string[] = [];
    for (const f of formatsFor(idea(c, id).kind)) {
      const r = c.db.prepare("SELECT id FROM render_outputs WHERE idea_id=? AND format=?").get(id, f) as { id: string };
      ids.push(...preparePackage(c.db, { ideaId: id, renderId: r.id, outRoot: c.outRoot }));
    }
    return { status: "succeeded", ref: ids.join(",") };
  },
  async approval() { return { status: "awaiting_approval", reason: "Final publishing approval required from Vijay (dashboard/CLI). Automation never approves this." }; },
};

export interface RunSummary { runId: string; stopped?: { stage: Stage; status: string; reason?: string }; stages: Record<string, string> }

/** Runs (or resumes) the pipeline. Succeeded stages are never re-run; failed stages retry up to max_attempts. */
export async function runPipeline(c: Ctx, ideaId: string, opts: { only?: Stage } = {}): Promise<RunSummary> {
  const maxAttempts = Number((c.db.prepare("SELECT value FROM system_settings WHERE key='max_attempts'").get() as { value: string }).value);
  const runId = newId("run");
  c.db.prepare("INSERT INTO automation_runs(id,idea_id,mode) VALUES (?,?,?)").run(runId, ideaId, c.mode);
  const summary: RunSummary = { runId, stages: {} };
  c.db.prepare("UPDATE production_jobs SET status='pending' WHERE idea_id=? AND status='running'").run(ideaId); // recover interrupted stages
  for (const stage of STAGES) {
    if (opts.only && stage !== opts.only) continue;
    c.db.prepare("INSERT OR IGNORE INTO production_jobs(id,idea_id,stage,max_attempts) VALUES (?,?,?,?)").run(newId("job"), ideaId, stage, maxAttempts);
    const job = c.db.prepare("SELECT * FROM production_jobs WHERE idea_id=? AND stage=?").get(ideaId, stage) as { id: string; status: string; attempts: number; max_attempts: number };
    if (job.status === "succeeded") { summary.stages[stage] = "skipped (already done)"; continue; }
    if (job.status === "failed" && job.attempts >= job.max_attempts) { summary.stopped = { stage, status: "failed", reason: "retry limit reached; use retry command to reset" }; summary.stages[stage] = "failed (limit)"; break; }
    c.db.prepare("UPDATE production_jobs SET status='running', attempts=attempts+1, started_at=datetime('now'), error=NULL WHERE id=?").run(job.id);
    log(c.db, runId, `stage ${stage} start (attempt ${job.attempts + 1})`);
    try {
      const r = await withTimeout(handlers[stage](c, ideaId), c.timeoutMs, stage);
      if (r.status === "succeeded") {
        c.db.prepare("UPDATE production_jobs SET status='succeeded', output_ref=?, finished_at=datetime('now') WHERE id=?").run(r.ref ?? null, job.id);
        summary.stages[stage] = "succeeded"; log(c.db, runId, `stage ${stage} ok`);
      } else {
        const st = r.status === "waiting" ? "pending" : "awaiting_approval";
        c.db.prepare("UPDATE production_jobs SET status=?, error=?, attempts=attempts-1 WHERE id=?").run(st, r.reason, job.id);
        summary.stages[stage] = st; summary.stopped = { stage, status: r.status, reason: r.reason }; log(c.db, runId, `stage ${stage} ${r.status}: ${r.reason}`);
        break;
      }
    } catch (e) {
      const msg = (e as Error).message;
      c.db.prepare("UPDATE production_jobs SET status='failed', error=?, finished_at=datetime('now') WHERE id=?").run(msg, job.id);
      summary.stages[stage] = "failed"; summary.stopped = { stage, status: "failed", reason: msg }; log(c.db, runId, `stage ${stage} FAILED: ${msg}`);
      break;
    }
  }
  c.db.prepare("UPDATE automation_runs SET status=?, finished_at=datetime('now') WHERE id=?").run(summary.stopped ? (summary.stopped.status === "failed" ? "failed" : summary.stopped.status === "awaiting_approval" ? "awaiting_approval" : "paused") : "succeeded", runId);
  return summary;
}

/** Reset a failed stage (and nothing else) so it can be retried. */
export function retryStage(db: DB, ideaId: string, stage: Stage) {
  db.prepare("UPDATE production_jobs SET status='pending', attempts=0, error=NULL WHERE idea_id=? AND stage=? AND status IN ('failed','pending')").run(ideaId, stage);
}
