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

export interface WordTiming { text: string; start: number; end: number } // seconds, as returned by ElevenLabs
/** Build caption cues from real word timings (seconds) offset into the video timeline. */
export function cuesFromWords(words: WordTiming[], offsetMs: number, maxWords: number): Cue[] {
  const out: Cue[] = [];
  for (let i = 0; i < words.length; i += maxWords) {
    const g = words.slice(i, i + maxWords);
    out.push({ text: g.map((w) => w.text).join(" "), startMs: Math.round(offsetMs + g[0]!.start * 1000), endMs: Math.round(offsetMs + g[g.length - 1]!.end * 1000) + 150 });
  }
  return out.map((c, k) => (out[k + 1] && c.endMs > out[k + 1]!.startMs ? { ...c, endMs: out[k + 1]!.startMs } : c));
}
