import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { WordTiming } from "../subtitles/subtitles";
const run = promisify(execFile);

export interface SplitScene { id: string; narration: string }
export interface SplitResult { id: string; startS: number; endS: number; words: WordTiming[] }

/** Pure: assigns consecutive words (by whitespace count of each narration) to scenes and picks cut points in the silence gaps between them. */
export function planSplit(scenes: SplitScene[], words: WordTiming[], totalS: number): SplitResult[] {
  const counts = scenes.map((s) => s.narration.trim().split(/\s+/).length);
  const sum = counts.reduce((a, b) => a + b, 0);
  if (sum !== words.length) throw new Error(`Word count mismatch: storyboard narration has ${sum} words, audio timing has ${words.length}. Generate audio from exactly the storyboard text.`);
  let idx = 0; const out: SplitResult[] = [];
  scenes.forEach((s, i) => {
    const ws = words.slice(idx, idx + counts[i]!); idx += counts[i]!;
    const prev = words[idx - counts[i]! - 1]; const next = words[idx];
    const startS = i === 0 ? 0 : (prev!.end + ws[0]!.start) / 2;
    const endS = next ? (ws[ws.length - 1]!.end + next.start) / 2 : totalS;
    out.push({ id: s.id, startS, endS, words: ws.map((w) => ({ text: w.text, start: +(w.start - startS).toFixed(3), end: +(w.end - startS).toFixed(3) })) });
  });
  return out;
}

/** Cuts one narration file into per-scene mp3s + words.json files in the pipeline's drop folder. */
export async function splitVoiceover(audio: string, scenes: SplitScene[], words: WordTiming[], totalS: number, dropDir: string): Promise<SplitResult[]> {
  mkdirSync(dropDir, { recursive: true });
  const plan = planSplit(scenes, words, totalS);
  for (const p of plan) {
    await run("ffmpeg", ["-y", "-v", "error", "-i", audio, "-ss", String(p.startS), "-to", String(p.endS), "-c:a", "libmp3lame", "-b:a", "128k", join(dropDir, `${p.id}.mp3`)]);
    writeFileSync(join(dropDir, `${p.id}.words.json`), JSON.stringify(p.words));
  }
  return plan;
}
