import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../database/db";
import { YouTubeAdapter, publishViaApi } from "../automation/providers/publish";

function seed(approved: boolean) {
  const db = openDb(":memory:"); const f = join(mkdtempSync(join(tmpdir(), "pub-")), "v.mp4"); writeFileSync(f, "fake");
  db.prepare("INSERT INTO content_ideas(id,slug,title,pillar) VALUES ('i','a','A','ux_psychology')").run();
  db.prepare("INSERT INTO render_outputs(id,idea_id,format,path) VALUES ('r','i','short',?)").run(f);
  db.prepare("INSERT INTO publishing_jobs(id,idea_id,render_id,platform,package_json,approval_status) VALUES ('p','i','r','youtube',?,?)").run(JSON.stringify({ title: "T", description: "D", tags: ["a"], privacy: "private", video: f }), approved ? "approved" : "pending");
  return db;
}
describe("publish adapters (fake fetch: verifies request shape + gates, NOT real API behaviour)", () => {
  it("refuses unapproved jobs and never calls the network", async () => {
    let calls = 0; const a = new YouTubeAdapter({ clientId: "x", clientSecret: "y", refreshToken: "z" }, (async () => { calls++; return new Response("{}"); }) as typeof fetch);
    await expect(publishViaApi(seed(false), "p", a)).rejects.toThrow(/Not approved/); expect(calls).toBe(0);
  });
  it("sends privacyStatus explicitly (default would be public) and returns a youtu.be URL", async () => {
    const seen: { url: string; body?: string }[] = [];
    const fake = (async (u: string, init?: RequestInit) => { seen.push({ url: String(u), body: init?.body as string }); if (String(u).includes("oauth2")) return new Response(JSON.stringify({ access_token: "t" })); if (String(u).includes("uploadType=resumable")) return new Response("", { headers: { location: "https://upload.example/session" } }); return new Response(JSON.stringify({ id: "abc123" })); }) as unknown as typeof fetch;
    const r = await publishViaApi(seed(true), "p", new YouTubeAdapter({ clientId: "x", clientSecret: "y", refreshToken: "z" }, fake));
    expect(r.url).toBe("https://youtu.be/abc123");
    expect(JSON.parse(seen.find((s) => s.url.includes("resumable"))!.body!).status.privacyStatus).toBe("private");
  });
  it("reports not-ready without credentials", async () => {
    await expect(publishViaApi(seed(true), "p", new YouTubeAdapter({}))).rejects.toThrow(/not set/);
  });
});
