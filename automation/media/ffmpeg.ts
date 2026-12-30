import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);

export interface ProbeResult {
  width: number; height: number; fps: number; durationS: number; hasAudio: boolean; videoCodec: string; audioDurationS?: number;
}

/** ffprobe wrapper: the ground truth for QC (resolution, fps, audio presence, duration). */
export async function probe(path: string): Promise<ProbeResult> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", path]);
  const j = JSON.parse(stdout) as { streams: Array<Record<string, string>>; format: { duration?: string } };
  const v = j.streams.find((s) => s.codec_type === "video");
  const a = j.streams.find((s) => s.codec_type === "audio");
  if (!v) throw new Error(`No video stream in ${path}`);
  const [n, d] = (v.r_frame_rate ?? "0/1").split("/").map(Number) as [number, number];
  return {
    width: Number(v.width), height: Number(v.height), fps: d ? n / d : 0,
    durationS: Number(j.format.duration ?? v.duration ?? 0), hasAudio: !!a, videoCodec: String(v.codec_name),
    audioDurationS: a?.duration ? Number(a.duration) : undefined,
  };
}

export async function audioDurationMs(path: string): Promise<number> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]);
  return Math.round(Number(stdout.trim()) * 1000);
}

/** Concatenate scene audio files (re-encoded to a uniform format) into one track. */
export async function concatAudio(inputs: string[], out: string): Promise<void> {
  const args = ["-y", "-v", "error"];
  inputs.forEach((i) => args.push("-i", i));
  args.push("-filter_complex", inputs.map((_, i) => `[${i}:a]aresample=44100,aformat=channel_layouts=stereo[a${i}]`).join(";") + ";" + inputs.map((_, i) => `[a${i}]`).join("") + `concat=n=${inputs.length}:v=0:a=1[out]`, "-map", "[out]", out);
  await run("ffmpeg", args);
}

/** Loudness-normalise to roughly -16 LUFS (YouTube/Reels friendly). */
export async function normaliseLoudness(input: string, out: string): Promise<void> {
  await run("ffmpeg", ["-y", "-v", "error", "-i", input, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", out]);
}

/** Mux an audio track onto a silent render without re-encoding video. */
export async function muxAudio(video: string, audio: string, out: string): Promise<void> {
  await run("ffmpeg", ["-y", "-v", "error", "-i", video, "-i", audio, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-map", "0:v:0", "-map", "1:a:0", "-shortest", out]);
}

export async function extractFrame(video: string, atS: number, out: string): Promise<void> {
  await run("ffmpeg", ["-y", "-v", "error", "-ss", String(atS), "-i", video, "-frames:v", "1", out]);
}

/** Generate a short silent test tone WAV (used only by tests / mock providers). */
export async function makeTone(out: string, seconds: number, freq = 220): Promise<void> {
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `sine=frequency=${freq}:duration=${seconds}`, "-ar", "44100", out]);
}
