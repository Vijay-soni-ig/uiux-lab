import { readFileSync, statSync } from "node:fs";
import type { DB } from "../../database/db";
import { recordPublished, PublishBlockedError } from "../engines/publish/package";

export interface PublishAdapter { platform: "youtube" | "youtube_shorts" | "instagram_reels"; ready(): { ok: boolean; reason?: string }; upload(pkg: Pkg): Promise<{ url: string; externalId: string }> }
interface Pkg { title: string; description: string; tags: string[]; privacy: string; video: string }
type F = typeof fetch;

/**
 * YouTube Data API v3 resumable upload (videos.insert, scope youtube.upload).
 * STATUS: UNTESTED against the real API (no OAuth credentials yet). Request shapes follow the official docs; unit tests use a fake fetch.
 * Notes: videos.insert costs 1 unit from the upload bucket (docs). privacyStatus defaults to public if omitted, so we ALWAYS send it.
 * Projects that have not passed YouTube's API compliance audit may have uploads locked to private (verify in current docs before relying on public uploads).
 */
export class YouTubeAdapter implements PublishAdapter {
  platform = "youtube" as const;
  constructor(private c: { clientId?: string; clientSecret?: string; refreshToken?: string }, private f: F = fetch) {}
  ready() { return this.c.clientId && this.c.clientSecret && this.c.refreshToken ? { ok: true } : { ok: false, reason: "YOUTUBE_CLIENT_ID/SECRET/REFRESH_TOKEN not set" }; }
  private async token() {
    const r = await this.f("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: this.c.clientId!, client_secret: this.c.clientSecret!, refresh_token: this.c.refreshToken!, grant_type: "refresh_token" }) });
    if (!r.ok) throw new Error(`YouTube token refresh failed: ${r.status}`);
    return ((await r.json()) as { access_token: string }).access_token;
  }
  async upload(p: Pkg) {
    const st = this.ready(); if (!st.ok) throw new Error(st.reason);
    if (!["private", "unlisted", "public"].includes(p.privacy)) throw new Error("Invalid privacy");
    const tok = await this.token(); const size = statSync(p.video).size;
    const init = await this.f("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", { method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json; charset=UTF-8", "x-upload-content-length": String(size), "x-upload-content-type": "video/mp4" }, body: JSON.stringify({ snippet: { title: p.title, description: p.description, tags: p.tags, categoryId: "27" }, status: { privacyStatus: p.privacy, selfDeclaredMadeForKids: false, containsSyntheticMedia: true } }) });
    if (!init.ok) throw new Error(`YouTube init failed ${init.status}: ${(await init.text()).slice(0, 200)}`);
    const loc = init.headers.get("location"); if (!loc) throw new Error("No resumable upload URL returned");
    const up = await this.f(loc, { method: "PUT", headers: { "content-type": "video/mp4", "content-length": String(size) }, body: readFileSync(p.video) });
    if (!up.ok) throw new Error(`YouTube upload failed ${up.status}: ${(await up.text()).slice(0, 200)}`);
    const id = ((await up.json()) as { id: string }).id; return { url: `https://youtu.be/${id}`, externalId: id };
  }
}

/**
 * Instagram Graph API Reels publish (container -> media_publish). STATUS: UNTESTED, and structurally blocked locally:
 * the API fetches `video_url`, which must be PUBLICLY hosted at publish time (docs). Needs a host for the MP4 (e.g. object storage with a signed URL).
 * Requires an Instagram professional account + instagram_business_content_publish (or instagram_content_publish) permission.
 */
export class InstagramReelsAdapter implements PublishAdapter {
  platform = "instagram_reels" as const;
  constructor(private c: { token?: string; igUserId?: string; publicUrlFor: (localPath: string) => Promise<string> }, private f: F = fetch) {}
  ready() { return this.c.token && this.c.igUserId ? { ok: true } : { ok: false, reason: "INSTAGRAM_ACCESS_TOKEN / INSTAGRAM_BUSINESS_ACCOUNT_ID not set" }; }
  async upload(p: Pkg) {
    const st = this.ready(); if (!st.ok) throw new Error(st.reason);
    const base = `https://graph.facebook.com/v21.0/${this.c.igUserId}`;
    const url = await this.c.publicUrlFor(p.video);
    const c = await this.f(`${base}/media`, { method: "POST", body: new URLSearchParams({ media_type: "REELS", video_url: url, caption: `${p.title}\n\n${p.description}`.slice(0, 2200), access_token: this.c.token! }) });
    if (!c.ok) throw new Error(`IG container failed ${c.status}`); const cid = ((await c.json()) as { id: string }).id;
    for (let i = 0; i < 5; i++) { const s = await this.f(`https://graph.facebook.com/v21.0/${cid}?fields=status_code&access_token=${this.c.token}`); const sc = ((await s.json()) as { status_code: string }).status_code; if (sc === "FINISHED") break; if (sc === "ERROR") throw new Error("IG processing error"); if (i === 4) throw new Error("IG processing timeout"); await new Promise((r) => setTimeout(r, 60_000)); }
    const pub = await this.f(`${base}/media_publish`, { method: "POST", body: new URLSearchParams({ creation_id: cid, access_token: this.c.token! }) });
    if (!pub.ok) throw new Error(`IG publish failed ${pub.status}`); const id = ((await pub.json()) as { id: string }).id;
    return { url: `https://www.instagram.com/reel/${id}/`, externalId: id }; // permalink must be re-read via API before trusting; user confirms final URL
  }
}

/** Uploads an APPROVED package via an adapter. Still requires the user to confirm the live URL afterwards (recorded with confirmedByUser). */
export async function publishViaApi(db: DB, jobId: string, adapter: PublishAdapter) {
  const j = db.prepare("SELECT platform, approval_status, package_json FROM publishing_jobs WHERE id=?").get(jobId) as { platform: string; approval_status: string; package_json: string } | undefined;
  if (!j) throw new Error("Publishing job not found");
  if (j.approval_status !== "approved") throw new PublishBlockedError("Not approved by user: upload refused.");
  if (j.platform !== adapter.platform) throw new Error(`Adapter ${adapter.platform} cannot publish ${j.platform}`);
  const pkg = JSON.parse(j.package_json) as Pkg;
  try { const r = await adapter.upload(pkg); db.prepare("UPDATE publishing_jobs SET status='manual_pending', error=NULL WHERE id=?").run(jobId); return r; }
  catch (e) { db.prepare("UPDATE publishing_jobs SET status='failed', error=? WHERE id=?").run((e as Error).message, jobId); throw e; }
}
export { recordPublished };
