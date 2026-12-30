import { describe, it, expect } from "vitest";
import { openDb, newId } from "../database/db";
import { summarize } from "../automation/engines/analytics/summary";
import { countRequest, RateLimitError, usageToday, withRetry } from "../automation/limits";

function seed() {
  const db = openDb(":memory:");
  db.prepare("INSERT INTO content_ideas(id,slug,title,pillar) VALUES ('i1','a','Video A','ux_psychology'),('i2','b','Video B','ui_figma')").run();
  db.prepare("INSERT INTO render_outputs(id,idea_id,format,path) VALUES ('r1','i1','short','/x'),('r2','i2','short','/y')").run();
  db.prepare("INSERT INTO publishing_jobs(id,idea_id,render_id,platform,package_json) VALUES ('p1','i1','r1','youtube_shorts','{}'),('p2','i2','r2','youtube_shorts','{}')").run();
  db.prepare("INSERT INTO published_videos(id,publishing_job_id,platform,url,published_at,confirmed_by_user) VALUES ('v1','p1','youtube_shorts','https://y/1','2026-12-01',1),('v2','p2','youtube_shorts','https://y/2','2026-12-01',1)").run();
  return db;
}
describe("analytics + limits", () => {
  it("summarises the latest snapshot per video in the window and compares with the previous period", () => {
    const db = seed(); const ins = db.prepare("INSERT INTO analytics_snapshots(id,published_video_id,captured_at,views,retention_pct,subs_gained,source) VALUES (?,?,?,?,?,?, 'manual')");
    ins.run(newId("a"), "v1", "2026-12-26 10:00:00", 100, 50, 1); ins.run(newId("a"), "v1", "2026-12-29 10:00:00", 300, 60, 3); // latest wins
    ins.run(newId("a"), "v2", "2026-12-28 10:00:00", 50, 40, 0);
    ins.run(newId("a"), "v1", "2026-12-20 10:00:00", 40, 30, 0); // previous week
    const s = summarize(db, "week", new Date("2026-12-30T00:00:00Z"));
    expect(s).toMatchObject({ videos: 2, views: 350, subsGained: 3, avgRetentionPct: 50, previous: { views: 40 } });
    expect(s.top?.title).toBe("Video A");
    expect(summarize(db, "week", new Date("2027-06-01T00:00:00Z")).notes[0]).toMatch(/No analytics/);
  });
  it("enforces the daily request cap and counts usage", () => {
    const db = openDb(":memory:"); db.prepare("UPDATE system_settings SET value='2' WHERE key='daily_ai_request_limit'").run();
    countRequest(db, "elevenlabs"); countRequest(db, "elevenlabs");
    expect(() => countRequest(db, "elevenlabs")).toThrow(RateLimitError);
    expect(usageToday(db)["elevenlabs:requests"]).toBe(2);
  });
  it("retries with backoff but never retries a rate-limit error", async () => {
    let n = 0; await expect(withRetry(async () => { n++; if (n < 3) throw new Error("flaky"); return "ok"; }, { retries: 3, baseMs: 1 })).resolves.toBe("ok");
    let m = 0; await expect(withRetry(async () => { m++; throw new RateLimitError("cap"); }, { retries: 3, baseMs: 1 })).rejects.toThrow(/cap/); expect(m).toBe(1);
  });
});
