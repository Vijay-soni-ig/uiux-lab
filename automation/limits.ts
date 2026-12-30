import type { DB } from "../database/db";

export class RateLimitError extends Error {}
const day = () => new Date().toISOString().slice(0, 10);
const get = (db: DB, k: string) => Number((db.prepare("SELECT value FROM system_settings WHERE key=?").get(k) as { value: string } | undefined)?.value ?? 0);
const set = (db: DB, k: string, v: number) => db.prepare("INSERT INTO system_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')").run(k, String(v));

/** Counts one external AI/provider request against the daily cap (setting daily_ai_request_limit). Throws when exceeded. */
export function countRequest(db: DB, provider: string): number {
  const limit = get(db, "daily_ai_request_limit");
  const key = `usage:${day()}:${provider}:requests`;
  const total = (db.prepare("SELECT value FROM system_settings WHERE key LIKE ?").all(`usage:${day()}:%:requests`) as { value: string }[]).reduce((a, r) => a + Number(r.value), 0);
  if (limit > 0 && total >= limit) throw new RateLimitError(`Daily request limit (${limit}) reached; raise it in Settings or wait until tomorrow.`);
  const n = get(db, key) + 1; set(db, key, n); return n;
}
/** Tracks spend only where the provider reports it (never estimated silently). */
export function recordCost(db: DB, provider: string, usd: number) {
  const key = `usage:${day()}:${provider}:cost_usd`; set(db, key, +(get(db, key) + usd).toFixed(6));
}
export const usageToday = (db: DB) => Object.fromEntries((db.prepare("SELECT key,value FROM system_settings WHERE key LIKE ?").all(`usage:${day()}:%`) as { key: string; value: string }[]).map((r) => [r.key.split(":").slice(2).join(":"), Number(r.value)]));

export async function withRetry<T>(fn: () => Promise<T>, o: { retries: number; baseMs: number }): Promise<T> {
  let last: unknown;
  for (let i = 0; i <= o.retries; i++) { try { return await fn(); } catch (e) { last = e; if (e instanceof RateLimitError) throw e; if (i < o.retries) await new Promise((r) => setTimeout(r, o.baseMs * 2 ** i)); } }
  throw last;
}
