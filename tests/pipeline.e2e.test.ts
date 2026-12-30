import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../database/db";
import { createIdea, addSource } from "../automation/engines/content/store";
import { FileDropProvider } from "../automation/providers/llm";
import { ManualDropTts } from "../automation/providers/tts";
import { runPipeline, retryStage, type Ctx } from "../automation/orchestrator";
import { approvePublishing, recordPublished, PublishBlockedError } from "../automation/engines/publish/package";
import { makeTone } from "../automation/media/ffmpeg";

const SRC = "https://lawsofux.com/hicks-law/";
const script = { title: "Hick's Law in 60 seconds", hook: "Jitne zyada options, utna slow decision. Yeh Hick's Law hai.",
  sections: [
    { id: "s1", narration: "Hick's Law kehta hai ki decision lene ka time choices ki sankhya aur complexity ke saath badhta hai.", visual: "statement card", claimSourceUrls: [SRC] },
    { id: "s2", narration: "Toh critical screen par choices kam rakho aur bade task ko chhote steps mein todo.", visual: "cluttered vs clean wireframe", claimSourceUrls: [SRC] },
  ], cta: "Apni sabse busy screen kholo aur ginti karo ki kitne choices hain." };
const storyboard = { template: "explainer", scenes: [
  { id: "c0", sectionId: "hook", visualType: "title", heading: "Zyada options = slow decisions", narration: script.hook },
  { id: "c1", sectionId: "s1", visualType: "statement", heading: "Hick's Law", text: "Choices badhe, decision time badhe", narration: script.sections[0]!.narration },
  { id: "c2", sectionId: "s2", visualType: "wireframe", heading: "Kam choices, clear action", wireframe: "clean", narration: script.sections[1]!.narration },
  { id: "c3", sectionId: "cta", visualType: "statement", heading: "Try karo", text: "Apni busy screen ke choices ginti karo", narration: script.cta },
] };

describe("pipeline end to end (real Remotion render, tone fixtures as audio)", () => {
  it("runs, pauses for inputs, resumes, retries only the failed stage, and gates publishing", async () => {
    const root = mkdtempSync(join(tmpdir(), "e2e-")); const content = join(root, "content"); const out = join(root, "output");
    const db = openDb(":memory:");
    const id = createIdea(db, { title: "Hick's Law in 60 seconds", pillar: "ux_psychology", format: "explainer", kind: "short" });
    const ctx: Ctx = { db, llm: new FileDropProvider(content), tts: new ManualDropTts(), mode: "max", outRoot: out, chromePath: "/usr/bin/google-chrome", timeoutMs: 240_000 };

    let r = await runPipeline(ctx, id); expect(r.stopped?.stage).toBe("research");
    addSource(db, id, { url: SRC, title: "Laws of UX: Hick's Law", claim: "Decision time increases with number and complexity of choices" });
    r = await runPipeline(ctx, id); expect(r.stopped?.stage).toBe("script");
    expect(existsSync(join(content, "requests", `${id}-script.json`))).toBe(true);
    mkdirSync(join(content, "responses"), { recursive: true });
    writeFileSync(join(content, "responses", `${id}-script.json`), JSON.stringify(script));
    r = await runPipeline(ctx, id); expect(r.stopped?.stage).toBe("storyboard"); expect(r.stages.research).toMatch(/skipped/);
    writeFileSync(join(content, "responses", `${id}-storyboard.json`), JSON.stringify(storyboard));
    r = await runPipeline(ctx, id); expect(r.stopped?.stage).toBe("voiceover");
    const drop = join(out, id, "audio", "drop");
    for (const [i, s] of storyboard.scenes.entries()) { void i; await makeTone(join(drop, `${s.id}.wav`), s.narration.split(" ").length / 2.4 + 0.4); }

    // break rendering on purpose: only render must fail, earlier outputs must survive
    r = await runPipeline({ ...ctx, chromePath: "/nonexistent/chrome" }, id);
    expect(r.stopped).toMatchObject({ stage: "render", status: "failed" });
    const voBefore = (db.prepare("SELECT count(*) c FROM voiceovers").get() as { c: number }).c;
    expect(voBefore).toBe(4);
    expect((db.prepare("SELECT status FROM production_jobs WHERE idea_id=? AND stage='voiceover'").get(id) as { status: string }).status).toBe("succeeded");

    retryStage(db, id, "render");
    r = await runPipeline(ctx, id);
    expect(r.stopped).toMatchObject({ stage: "approval", status: "awaiting_approval" });
    expect((db.prepare("SELECT count(*) c FROM voiceovers").get() as { c: number }).c).toBe(voBefore); // voice not regenerated
    const rnd = db.prepare("SELECT * FROM render_outputs WHERE idea_id=?").get(id) as { width: number; height: number; has_audio: number; subtitles_path: string };
    expect([rnd.width, rnd.height, rnd.has_audio]).toEqual([1080, 1920, 1]);
    expect(existsSync(rnd.subtitles_path)).toBe(true);
    expect((db.prepare("SELECT passed FROM quality_reports WHERE idea_id=?").get(id) as { passed: number }).passed).toBe(1);

    const jobs = db.prepare("SELECT id, platform, approval_status FROM publishing_jobs WHERE idea_id=?").all(id) as { id: string; platform: string; approval_status: string }[];
    expect(jobs.map((j) => j.platform).sort()).toEqual(["instagram_reels", "youtube_shorts"]);
    expect(() => recordPublished(db, jobs[0]!.id, { url: "https://youtu.be/x", confirmedByUser: true })).toThrow(PublishBlockedError); // not approved
    approvePublishing(db, jobs[0]!.id, "vijay");
    expect(() => recordPublished(db, jobs[0]!.id, { url: "https://youtu.be/x", confirmedByUser: false })).toThrow(/confirmation/);
    expect(existsSync(join(out, id, "package", jobs[0]!.platform, "MANUAL-PUBLISH.md"))).toBe(true);
    expect(JSON.parse(readFileSync(join(out, id, "package", jobs[0]!.platform, "package.json"), "utf8")).privacy).toBe("private");
  }, 600_000);

  it("QC blocks mock audio from publishing", async () => {
    const { MockTts } = await import("../automation/providers/tts");
    const root = mkdtempSync(join(tmpdir(), "e2e-")); const content = join(root, "content"); const out = join(root, "output");
    const db = openDb(":memory:");
    const id = createIdea(db, { title: "Mock block test", pillar: "ux_psychology", kind: "short" });
    addSource(db, id, { url: SRC, claim: "Decision time increases with choices" });
    mkdirSync(join(content, "responses"), { recursive: true });
    writeFileSync(join(content, "responses", `${id}-script.json`), JSON.stringify({ ...script, title: "Mock block test" }));
    writeFileSync(join(content, "responses", `${id}-storyboard.json`), JSON.stringify(storyboard));
    const r = await runPipeline({ db, llm: new FileDropProvider(content), tts: new MockTts(), mode: "max", outRoot: out, chromePath: "/usr/bin/google-chrome", timeoutMs: 240_000 }, id);
    expect(r.stopped).toMatchObject({ stage: "quality", status: "failed" });
    expect(r.stopped?.reason).toMatch(/no-mock-content/);
    expect((db.prepare("SELECT count(*) c FROM publishing_jobs").get() as { c: number }).c).toBe(0);
  }, 600_000);
});
