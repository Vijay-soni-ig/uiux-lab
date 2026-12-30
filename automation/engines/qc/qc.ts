import { existsSync } from "node:fs";
import type { DB } from "../../../database/db";
import { newId } from "../../../database/db";
import { probe } from "../../media/ffmpeg";
import { checkCues } from "../subtitles/subtitles";
import { formats } from "../../../config/formats";
import type { VideoProps } from "../../../video-engine/src/schema";

export interface Check { name: string; passed: boolean; detail: string; blocking: boolean }

const sceneHasContent = (s: VideoProps["scenes"][number]) => !!(s.heading || s.text || s.items?.length || s.metric || s.before || s.after || s.image);

/** Runs all quality checks for one render. Any failed blocking check blocks publishing. Persists a quality_report. */
export async function runQc(db: DB, p: { ideaId: string; renderId: string; props: VideoProps }): Promise<{ passed: boolean; checks: Check[]; reportId: string }> {
  const r = db.prepare("SELECT * FROM render_outputs WHERE id=?").get(p.renderId) as { path: string; format: "youtube" | "short"; is_mock: number; subtitles_path: string | null };
  const checks: Check[] = []; const add = (name: string, passed: boolean, detail: string, blocking = true) => checks.push({ name, passed, detail, blocking });

  const exists = existsSync(r.path);
  add("file-exists", exists, r.path);
  if (exists) {
    try {
      const pr = await probe(r.path); const f = formats[r.format];
      add("resolution", pr.width === f.width && pr.height === f.height, `${pr.width}x${pr.height} (want ${f.width}x${f.height})`);
      add("fps", Math.abs(pr.fps - f.fps) < 0.01, `${pr.fps}fps`);
      add("audio-present", pr.hasAudio, pr.hasAudio ? "audio stream found" : "no audio stream");
      if (pr.hasAudio && pr.audioDurationS) add("av-sync-duration", Math.abs(pr.audioDurationS - pr.durationS) < 1.0, `audio ${pr.audioDurationS.toFixed(2)}s vs video ${pr.durationS.toFixed(2)}s (tolerance 1s)`);
      const totalMs = pr.durationS * 1000;
      // Hard limits block publishing; moderately fast cues (20-26 cps, i.e. fast speech) are reported as a non-blocking warning.
      const hard = checkCues(p.props.cues, totalMs, { maxCps: 26, maxChars: 84, minMs: 600 });
      add("caption-timing-readability", hard.length === 0, hard.length ? hard.map((i) => `cue ${i.cue}: ${i.issue}`).join("; ") : `${p.props.cues.length} cues OK`);
      const soft = checkCues(p.props.cues, totalMs, { maxCps: 20, maxChars: 84, minMs: 600 }).filter((i) => /reading speed/.test(i.issue));
      add("caption-reading-speed-20cps", soft.length === 0, soft.length ? `fast cues (speech is fast there): ${soft.map((i) => `cue ${i.cue}: ${i.issue}`).join("; ")}` : "all cues <= 20 cps", false);
      add("captions-present", p.props.cues.length > 0, `${p.props.cues.length} cues`);
    } catch (e) { add("file-integrity", false, `ffprobe failed: ${(e as Error).message}`); }
  }
  const empty = p.props.scenes.filter((s) => !sceneHasContent(s)).map((s) => s.id);
  add("no-empty-scenes", empty.length === 0, empty.length ? `empty: ${empty.join(",")}` : "all scenes have content");

  const script = db.prepare("SELECT id,status,is_mock,body_json FROM scripts WHERE idea_id=? ORDER BY version DESC LIMIT 1").get(p.ideaId) as { id: string; status: string; is_mock: number; body_json: string } | undefined;
  add("script-approved", script?.status === "approved", script ? `status=${script.status}` : "no script");
  const sb = script && db.prepare("SELECT 1 FROM storyboards WHERE script_id=?").get(script.id);
  add("storyboard-complete", !!sb, sb ? "storyboard exists and passed completeness check at save" : "no storyboard");
  const srcCount = (db.prepare("SELECT count(*) c FROM research_sources WHERE idea_id=?").get(p.ideaId) as { c: number }).c;
  add("sources-attributed", srcCount > 0, `${srcCount} sources registered`);
  const unlicensed = db.prepare("SELECT path FROM media_assets WHERE idea_id=? AND is_mock=0 AND (license IS NULL OR license='')").all(p.ideaId) as { path: string }[];
  add("asset-licences", unlicensed.length === 0, unlicensed.length ? `missing licence: ${unlicensed.map((u) => u.path).join(",")}` : "all assets licensed");
  const mockVo = (db.prepare("SELECT count(*) c FROM voiceovers v JOIN scripts s ON s.id=v.script_id WHERE s.idea_id=? AND v.is_mock=1").get(p.ideaId) as { c: number }).c;
  const mock = r.is_mock === 1 || mockVo > 0 || script?.is_mock === 1;
  add("no-mock-content", !mock, mock ? "mock script/voice/render present: cannot publish" : "no mock content");

  add("no-watermark-leak", r.is_mock === 1 || !p.props.watermark, p.props.watermark ? `watermark "${p.props.watermark}" present on non-mock render` : "no stray watermark");

  const passed = checks.every((c) => c.passed || !c.blocking);
  const reportId = newId("qc");
  db.prepare("INSERT INTO quality_reports(id,idea_id,render_id,passed,checks_json) VALUES (?,?,?,?,?)").run(reportId, p.ideaId, p.renderId, passed ? 1 : 0, JSON.stringify(checks));
  return { passed, checks, reportId };
}
