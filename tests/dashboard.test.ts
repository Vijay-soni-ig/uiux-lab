import { describe, it, expect, afterAll } from "vitest";
import type { AddressInfo } from "node:net";
import { openDb } from "../database/db";
import { createDashboard } from "../dashboard/server/server";
import { FileDropProvider } from "../automation/providers/llm";
import { ManualDropTts } from "../automation/providers/tts";

const db = openDb(":memory:");
const server = createDashboard({ db, outRoot: "output", uiDir: "dashboard/ui/dist", makeCtx: (mode) => ({ db, llm: new FileDropProvider("/tmp/uiux-test-content"), tts: new ManualDropTts(), mode, outRoot: "/tmp/uiux-test-out", chromePath: "/usr/bin/google-chrome", timeoutMs: 20000 }) });
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const j = async (m: string, p: string, b?: unknown) => { const r = await fetch(base + p, { method: m, headers: { "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json() as any }; };
afterAll(() => { server.close(); });

describe("dashboard API", () => {
  it("creates ideas, rejects duplicates and invalid input", async () => {
    const a = await j("POST", "/api/ideas", { title: "Hick's Law in 60 seconds", pillar: "ux_psychology", kind: "short" });
    expect(a.status).toBe(200);
    expect((await j("POST", "/api/ideas", { title: "hick's law in 60 seconds", pillar: "ux_psychology" })).status).toBe(409);
    expect((await j("POST", "/api/ideas", { title: "x", pillar: "nope" })).status).toBe(400);
    expect((await j("GET", "/api/ideas")).body).toHaveLength(1);
  });
  it("adds sources, runs pipeline (stops at research gap), exposes job state", async () => {
    const id = (await j("GET", "/api/ideas")).body[0].id;
    const run = await j("POST", `/api/pipeline/${id}/run`); expect(run.body.started).toBe(true);
    await new Promise((r) => setTimeout(r, 500));
    const jobs = (await j("GET", "/api/jobs")).body; expect(jobs[0]).toMatchObject({ stage: "research", status: "pending" });
    expect((await j("POST", "/api/research", { ideaId: id, url: "https://lawsofux.com/hicks-law/", claim: "Decision time grows with choices" })).status).toBe(200);
    expect((await j("GET", "/api/research")).body).toHaveLength(1);
  });
  it("publishing cannot be approved without a passing QC report", async () => {
    expect((await j("POST", "/api/publishing/nope/approve")).status).toBe(400);
  });
  it("validates settings and never exposes secrets", async () => {
    expect((await j("PUT", "/api/settings", { automation_mode: "yolo" })).status).toBe(400);
    expect((await j("PUT", "/api/settings", { automation_mode: "semi", max_attempts: 2 })).status).toBe(200);
    expect((await j("GET", "/api/settings")).body.automation_mode).toBe("semi");
    expect(Object.values((await j("GET", "/api/providers")).body).every((v) => typeof v === "boolean")).toBe(true);
  });
  it("serves files only from inside output/ (no path traversal)", async () => {
    const r = await fetch(base + "/files/..%2F..%2Fetc%2Fpasswd"); expect(r.status).toBe(404);
  });
});
