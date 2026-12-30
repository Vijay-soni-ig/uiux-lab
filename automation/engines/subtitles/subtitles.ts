import type { Cue } from "../../../video-engine/src/schema";

const ts = (ms: number, sep: string) => {
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000), x = Math.round(ms % 1000);
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(x, 3)}`;
};
export const toSrt = (cues: Cue[]) => cues.map((c, i) => `${i + 1}\n${ts(c.startMs, ",")} --> ${ts(c.endMs, ",")}\n${c.text}\n`).join("\n");
export const toVtt = (cues: Cue[]) => "WEBVTT\n\n" + cues.map((c) => `${ts(c.startMs, ".")} --> ${ts(c.endMs, ".")}\n${c.text}\n`).join("\n");

export interface SubtitleIssue { cue: number; issue: string }
/** Readability + timing checks used by QC: reading speed, line length, overlaps, ordering. */
export function checkCues(cues: Cue[], totalMs: number, opts = { maxCps: 20, maxChars: 84, minMs: 600 }): SubtitleIssue[] {
  const out: SubtitleIssue[] = [];
  cues.forEach((c, i) => {
    const dur = c.endMs - c.startMs;
    if (dur < opts.minMs) out.push({ cue: i, issue: `too short (${dur}ms)` });
    if (c.text.length > opts.maxChars) out.push({ cue: i, issue: `too long (${c.text.length} chars)` });
    if (c.text.length / (dur / 1000) > opts.maxCps) out.push({ cue: i, issue: `reading speed ${(c.text.length / (dur / 1000)).toFixed(1)} cps > ${opts.maxCps}` });
    if (c.endMs > totalMs + 50) out.push({ cue: i, issue: "ends after video end" });
    const n = cues[i + 1]; if (n && n.startMs < c.endMs) out.push({ cue: i, issue: "overlaps next cue" });
  });
  return out;
}
