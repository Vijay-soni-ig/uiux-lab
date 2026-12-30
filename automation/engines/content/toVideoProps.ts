import { VideoPropsSchema, type VideoProps, type Scene, type Cue } from "../../../video-engine/src/schema";
import type { StoryboardInput } from "./schemas";

const WORDS_PER_SEC = 2.4; // conservative Hinglish narration pace; replaced by real audio duration when voiceover exists
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** Convert a validated storyboard to Remotion props. `durationsMs` (real audio lengths per scene id) override estimates. */
export function toVideoProps(sb: StoryboardInput, opts: { title: string; format: "youtube" | "short"; durationsMs?: Record<string, number>; watermark?: string; audio?: Record<string, string> }): VideoProps {
  let t = 0;
  const cues: Cue[] = [];
  const scenes: Scene[] = sb.scenes.map((s) => {
    const narrMs = opts.durationsMs?.[s.id] ?? Math.round((words(s.narration) / WORDS_PER_SEC) * 1000);
    const durationSec = Math.max(2.5, (narrMs + 600) / 1000);
    cues.push(...splitCues(s.narration, t + 200, t + narrMs + 200, opts.format === "short" ? 5 : 8));
    t += durationSec * 1000;
    return {
      id: s.id, type: s.visualType, durationSec, heading: s.heading, text: s.text, items: s.items,
      wireframe: s.wireframe,
      ...(s.visualType === "compare" ? { before: { label: "Before", wireframe: "cluttered" as const }, after: { label: "After", wireframe: "clean" as const } } : {}),
      audio: opts.audio?.[s.id],
    };
  });
  return VideoPropsSchema.parse({ template: sb.template, format: opts.format, title: opts.title, scenes, cues, watermark: opts.watermark ?? "" });
}

/** Split narration into caption cues of at most `maxWords`, timed proportionally to word count. */
export function splitCues(text: string, startMs: number, endMs: number, maxWords: number): Cue[] {
  const w = text.trim().split(/\s+/).filter(Boolean);
  const chunks: string[][] = [];
  for (let i = 0; i < w.length; i += maxWords) chunks.push(w.slice(i, i + maxWords));
  const total = w.length || 1;
  let acc = 0;
  return chunks.map((c) => {
    const a = startMs + ((endMs - startMs) * acc) / total;
    acc += c.length;
    const b = startMs + ((endMs - startMs) * acc) / total;
    return { text: c.join(" "), startMs: Math.round(a), endMs: Math.round(b) };
  });
}
