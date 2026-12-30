import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { concatAudio, makeTone, audioDurationMs, probe } from "../automation/media/ffmpeg";

describe("ffmpeg helpers", () => {
  it("concatenates audio and reports duration", async () => {
    const d = mkdtempSync(join(tmpdir(), "ff-"));
    await makeTone(join(d, "a.wav"), 1);
    await makeTone(join(d, "b.wav"), 2, 330);
    await concatAudio([join(d, "a.wav"), join(d, "b.wav")], join(d, "c.wav"));
    const ms = await audioDurationMs(join(d, "c.wav"));
    expect(ms).toBeGreaterThan(2900);
    expect(ms).toBeLessThan(3200);
  });
  it("probes the rendered sample (if present)", async () => {
    const p = await probe("output/_samples/explainer-short.mp4").catch(() => null);
    if (!p) return; // sample renders are gitignored; run `npm run render:sample` first
    expect([p.width, p.height, Math.round(p.fps)]).toEqual([1080, 1920, 30]);
  });
});
