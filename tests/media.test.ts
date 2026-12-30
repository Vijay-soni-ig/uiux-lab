import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../database/db";
import { createIdea, addSource, saveScript } from "../automation/engines/content/store";
import { generateVoiceovers } from "../automation/engines/voice/voiceEngine";
import { MockTts, ManualDropTts, ElevenLabsTts } from "../automation/providers/tts";
import { toSrt, checkCues } from "../automation/engines/subtitles/subtitles";
import { registerAsset } from "../automation/engines/assets/assets";

const setup = () => {
  const db = openDb(":memory:");
  const id = createIdea(db, { title: "Hick's Law test", pillar: "ux_psychology" });
  addSource(db, id, { url: "https://lawsofux.com/hicks-law/", claim: "Decision time grows with choices" });
  const s = saveScript(db, id, { title: "Hick's Law test", hook: "Zyada options toh slow decision hota hai.", sections: [{ id: "s1", narration: "Yeh ek test narration hai jo choices ke baare mein hai.", visual: "statement card", claimSourceUrls: [] }, { id: "s2", narration: "Choices kam karo aur steps chhote rakho.", visual: "wireframe" }], cta: "Apni screen check karo." }, { provider: "t", isMock: true });
  return { db, id, scriptId: s.scriptId };
};
describe("voice / subtitles / assets", () => {
  it("generates per-scene audio, caches, and regenerates only changed scenes", async () => {
    const { db, id, scriptId } = setup(); const root = mkdtempSync(join(tmpdir(), "vo-"));
    const lines = [{ sceneId: "a", text: "Yeh pehla scene hai jo kaafi lamba hai aur kuch words rakhta hai" }, { sceneId: "b", text: "Doosra scene" }];
    const r1 = await generateVoiceovers(db, { scriptId, ideaId: id, lines, provider: new MockTts(), outRoot: root });
    expect(Object.keys(r1.done)).toEqual(["a", "b"]);
    const n1 = (db.prepare("SELECT count(*) c FROM voiceovers WHERE is_mock=1").get() as { c: number }).c; expect(n1).toBe(2);
    await generateVoiceovers(db, { scriptId, ideaId: id, lines, provider: new MockTts(), outRoot: root });
    expect((db.prepare("SELECT count(*) c FROM voiceovers").get() as { c: number }).c).toBe(2); // cached
    await generateVoiceovers(db, { scriptId, ideaId: id, lines: [lines[0]!, { sceneId: "b", text: "Doosra scene badal gaya" }], provider: new MockTts(), outRoot: root });
    expect((db.prepare("SELECT count(*) c FROM voiceovers").get() as { c: number }).c).toBe(3); // only scene b regenerated
  });
  it("manual-drop stays pending until audio exists; elevenlabs reports not ready without key", async () => {
    const { db, id, scriptId } = setup(); const root = mkdtempSync(join(tmpdir(), "vo-"));
    const r = await generateVoiceovers(db, { scriptId, ideaId: id, lines: [{ sceneId: "a", text: "Test line" }], provider: new ManualDropTts(), outRoot: root });
    expect(r.pending).toEqual(["a"]);
    expect(new ElevenLabsTts().ready().ok).toBe(false);
    await expect(generateVoiceovers(db, { scriptId, ideaId: id, lines: [{ sceneId: "a", text: "x" }], provider: new ElevenLabsTts(), outRoot: root })).rejects.toThrow(/not ready/);
  });
  it("writes SRT and flags bad cues", () => {
    const cues = [{ text: "Hello", startMs: 0, endMs: 1500 }, { text: "x".repeat(60), startMs: 1400, endMs: 1900 }];
    expect(toSrt(cues)).toContain("00:00:00,000 --> 00:00:01,500");
    const issues = checkCues(cues, 2000).map((i) => i.issue).join("|");
    expect(issues).toMatch(/reading speed/); expect(issues).toMatch(/overlaps/);
  });
  it("requires licence metadata for real assets", () => {
    const { db } = setup(); const f = join(mkdtempSync(join(tmpdir(), "as-")), "a.png"); writeFileSync(f, "x");
    expect(existsSync(f)).toBe(true);
    expect(() => registerAsset(db, { kind: "image", path: f, source: "me" })).toThrow(/License/);
    expect(registerAsset(db, { kind: "image", path: f, source: "me", license: "own work" })).toMatch(/^ast_/);
  });
});

import { cuesFromWords } from "../automation/engines/subtitles/subtitles";
describe("cuesFromWords", () => {
  it("keeps cues short, non-overlapping, and holds into silence", () => {
    const words = "Hick's Law kehta hai ki decision lene ka time choices ki sankhya aur complexity".split(" ").map((t, i) => ({ text: t, start: i * 0.3, end: i * 0.3 + 0.25 }));
    const cues = cuesFromWords(words, 0, 5);
    expect(cues.every((c) => c.text.length <= 40)).toBe(true);
    cues.forEach((c, i) => { if (cues[i + 1]) expect(c.endMs).toBeLessThanOrEqual(cues[i + 1]!.startMs); });
    expect(cues[cues.length - 1]!.text.split(" ").length).toBeGreaterThan(1);
  });
});
