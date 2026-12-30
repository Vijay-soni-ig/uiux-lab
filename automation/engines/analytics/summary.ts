import type { DB } from "../../../database/db";

export interface Summary { period: "week" | "month"; from: string; to: string; videos: number; views: number; watchTimeMin: number; avgRetentionPct: number | null; likes: number; comments: number; shares: number; saves: number; subsGained: number; top: { title: string; platform: string; views: number } | null; previous: { views: number; subsGained: number } | null; notes: string[] }

const ymd = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");
function window(db: DB, from: Date, to: Date) {
  // latest snapshot per published video inside the window
  return db.prepare(`SELECT a.*, v.platform, i.title FROM analytics_snapshots a
    JOIN published_videos v ON v.id=a.published_video_id JOIN publishing_jobs p ON p.id=v.publishing_job_id JOIN content_ideas i ON i.id=p.idea_id
    WHERE a.captured_at >= ? AND a.captured_at < ? AND a.captured_at = (SELECT max(b.captured_at) FROM analytics_snapshots b WHERE b.published_video_id=a.published_video_id AND b.captured_at >= ? AND b.captured_at < ?)`)
    .all(ymd(from), ymd(to), ymd(from), ymd(to)) as { views: number | null; watch_time_min: number | null; retention_pct: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; subs_gained: number | null; title: string; platform: string }[];
}
const sum = (r: (number | null)[]) => r.reduce<number>((a, b) => a + (b ?? 0), 0);

/** Weekly/monthly performance summary built only from recorded snapshots. Never extrapolates or invents numbers. */
export function summarize(db: DB, period: "week" | "month", now = new Date()): Summary {
  const days = period === "week" ? 7 : 30; const to = new Date(now.getTime() + 1000); const from = new Date(now.getTime() - days * 864e5);
  const prevFrom = new Date(from.getTime() - days * 864e5);
  const rows = window(db, from, to); const prev = window(db, prevFrom, from);
  const ret = rows.map((r) => r.retention_pct).filter((x): x is number => x != null);
  const top = [...rows].sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0];
  const notes: string[] = [];
  if (!rows.length) notes.push("No analytics snapshots in this period. Enter numbers from YouTube Studio / Instagram Insights.");
  if (rows.length && rows.length < 3) notes.push("Fewer than 3 videos: treat comparisons as anecdotal, not trends.");
  return { period, from: ymd(from), to: ymd(now), videos: rows.length, views: sum(rows.map((r) => r.views)), watchTimeMin: sum(rows.map((r) => r.watch_time_min)), avgRetentionPct: ret.length ? +(ret.reduce((a, b) => a + b, 0) / ret.length).toFixed(1) : null, likes: sum(rows.map((r) => r.likes)), comments: sum(rows.map((r) => r.comments)), shares: sum(rows.map((r) => r.shares)), saves: sum(rows.map((r) => r.saves)), subsGained: sum(rows.map((r) => r.subs_gained)), top: top ? { title: top.title, platform: top.platform, views: top.views ?? 0 } : null, previous: prev.length ? { views: sum(prev.map((r) => r.views)), subsGained: sum(prev.map((r) => r.subs_gained)) } : null, notes };
}
export function toMarkdown(s: Summary): string {
  return `# ${s.period === "week" ? "Weekly" : "Monthly"} performance (${s.from} to ${s.to})\n\n- Videos with data: ${s.videos}\n- Views: ${s.views}${s.previous ? ` (previous period: ${s.previous.views})` : ""}\n- Watch time: ${s.watchTimeMin.toFixed(1)} min\n- Avg retention: ${s.avgRetentionPct ?? "n/a"}%\n- Likes ${s.likes} · Comments ${s.comments} · Shares ${s.shares} · Saves ${s.saves}\n- Subscribers/followers gained: ${s.subsGained}\n- Top video: ${s.top ? `${s.top.title} (${s.top.platform}, ${s.top.views} views)` : "n/a"}\n\n${s.notes.map((n) => `> ${n}`).join("\n")}\n`;
}
