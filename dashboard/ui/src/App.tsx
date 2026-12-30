import React, { useCallback, useEffect, useState } from "react";

type Row = Record<string, any>;
const SECTIONS = ["Overview", "Research", "Content Ideas", "Content Calendar", "Script Library", "Video Production", "Render Queue", "Publishing Queue", "Published Content", "Analytics", "Settings"] as const;
const STAGES = ["research", "script", "storyboard", "voiceover", "visuals", "render", "subtitles", "quality", "package", "approval"];

async function call(method: string, url: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); if (!r.ok) throw new Error(j.error ?? r.statusText); return j;
}
function useApi<T = Row[]>(url: string, tick: number): T | null {
  const [d, setD] = useState<T | null>(null);
  useEffect(() => { let on = true; call("GET", url).then((x) => on && setD(x)).catch(() => on && setD(null)); return () => { on = false; }; }, [url, tick]);
  return d;
}
const Pill = ({ s }: { s: string }) => <span className={`pill ${s}`}>{s}</span>;
const T = ({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) => (
  <div className="tw"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>
    {rows.length ? rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>) : <tr><td colSpan={head.length} className="mute">Nothing here yet.</td></tr>}
  </tbody></table></div>
);

export function App() {
  const [sec, setSec] = useState<(typeof SECTIONS)[number]>(() => SECTIONS.find((x) => x.toLowerCase().replace(/ /g, "-") === location.hash.slice(1)) ?? "Overview");
  const [tick, setTick] = useState(0); const [msg, setMsg] = useState("");
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 5000); return () => clearInterval(t); }, []);
  const act = useCallback(async (label: string, fn: () => Promise<unknown>) => {
    try { await fn(); setMsg(`${label}: done`); } catch (e) { setMsg(`${label} failed: ${(e as Error).message}`); }
    setTick((x) => x + 1); setTimeout(() => setMsg(""), 5000);
  }, []);
  const P = { tick, act };
  return (
    <div className="shell">
      <nav><div className="logo">UI/UX <b>LAB</b></div>{SECTIONS.map((s) => <button key={s} className={s === sec ? "on" : ""} onClick={() => { setSec(s); location.hash = s.toLowerCase().replace(/ /g, "-"); }}>{s}</button>)}</nav>
      <main>
        <h1>{sec}</h1>
        {sec === "Overview" && <Overview {...P} />}{sec === "Research" && <Research {...P} />}{sec === "Content Ideas" && <Ideas {...P} />}
        {sec === "Content Calendar" && <Calendar {...P} />}{sec === "Script Library" && <Scripts {...P} />}{sec === "Video Production" && <Production {...P} />}
        {sec === "Render Queue" && <Renders {...P} />}{sec === "Publishing Queue" && <Publishing {...P} />}{sec === "Published Content" && <Published {...P} />}
        {sec === "Analytics" && <Analytics {...P} />}{sec === "Settings" && <Settings {...P} />}
      </main>
      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}
type PP = { tick: number; act: (l: string, f: () => Promise<unknown>) => Promise<void> };

const Overview = ({ tick }: PP) => {
  const o = useApi<Row>("/api/overview", tick); const p = useApi<Row>("/api/providers", tick);
  if (!o) return <p className="mute">Loading…</p>;
  const n = (s: string) => o.ideasByStatus.find((x: Row) => x.status === s)?.n ?? 0;
  return (<>
    <div className="cards">{[["Researched", n("researched")], ["Drafted", n("drafted")], ["Approved", n("approved")], ["Produced", n("produced")], ["Published", o.published], ["Awaiting your approval", o.awaitingApproval], ["Failed QC", o.failedQc]].map(([l, v]) => <div className="card" key={String(l)}><div className="n">{String(v)}</div><div className="l">{l}</div></div>)}</div>
    <h2>Jobs needing attention</h2>
    <T head={["Idea", "Stage", "Status", "Detail"]} rows={o.activeJobs.map((j: Row) => [j.title, j.stage, <Pill s={j.status} />, <span className="mute">{j.error}</span>])} />
    <h2>Providers (configured = credentials present; not proof they work)</h2>
    <div>{p && Object.entries(p).map(([k, v]) => <span key={k} className={`pill ${v ? "ok" : ""}`}>{k}: {v ? "configured" : "not configured"}</span>)}</div>
  </>);
};

const Research = ({ tick, act }: PP) => {
  const src = useApi("/api/research", tick) ?? []; const ideas = useApi("/api/ideas", tick) ?? [];
  const [f, setF] = useState({ ideaId: "", url: "", title: "", claim: "", kind: "article" });
  return (<>
    <form className="f" onSubmit={(e) => { e.preventDefault(); act("Add source", () => call("POST", "/api/research", f)); }}>
      <select required value={f.ideaId} onChange={(e) => setF({ ...f, ideaId: e.target.value })}><option value="">Idea…</option>{ideas.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select>
      <input required type="url" placeholder="Source URL" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
      <input placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <input required minLength={5} placeholder="Claim this supports" value={f.claim} onChange={(e) => setF({ ...f, claim: e.target.value })} style={{ minWidth: 240 }} />
      <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{["article", "video", "official_doc", "competitor", "dataset", "other"].map((k) => <option key={k}>{k}</option>)}</select>
      <button className="b">Add source</button>
    </form>
    <T head={["Idea", "Source", "Claim supported", "Kind"]} rows={src.map((s) => [s.idea_title, <a style={{ color: "var(--acc)" }} href={s.url} target="_blank" rel="noreferrer">{s.title ?? s.url}</a>, s.claim, s.kind])} />
  </>);
};

const Ideas = ({ tick, act }: PP) => {
  const ideas = useApi("/api/ideas", tick) ?? []; const running = useApi<string[]>("/api/running", tick) ?? [];
  const [f, setF] = useState({ title: "", pillar: "ux_psychology", format: "explainer", kind: "short" });
  return (<>
    <form className="f" onSubmit={(e) => { e.preventDefault(); act("Create idea", () => call("POST", "/api/ideas", f)).then(() => setF({ ...f, title: "" })); }}>
      <input required minLength={5} placeholder="Idea title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} style={{ minWidth: 260 }} />
      <select value={f.pillar} onChange={(e) => setF({ ...f, pillar: e.target.value })}>{["ui_figma", "ux_audit", "designer_life", "ai_workflows", "ux_psychology"].map((k) => <option key={k}>{k}</option>)}</select>
      <select value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })}>{["explainer", "before_after", "figma_tutorial", "listicle", "ux_case_study"].map((k) => <option key={k}>{k}</option>)}</select>
      <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option>short</option><option>long</option></select>
      <button className="b">Create idea</button>
    </form>
    <T head={["Title", "Pillar", "Format", "Kind", "Score", "Status", ""]} rows={ideas.map((i) => [i.title, i.pillar, i.format, i.kind, i.score_total ?? "–", <Pill s={i.status} />,
      <span>{i.status !== "rejected" && <button className="b" disabled={running.includes(i.id)} onClick={() => act("Run pipeline", () => call("POST", `/api/pipeline/${i.id}/run`))}>{running.includes(i.id) ? "Running…" : "Run pipeline"}</button>} {i.status !== "rejected" ? <button className="b s" onClick={() => act("Reject", () => call("PATCH", `/api/ideas/${i.id}`, { status: "rejected" }))}>Reject</button> : <button className="b s" onClick={() => act("Restore", () => call("PATCH", `/api/ideas/${i.id}`, { status: "researched" }))}>Restore</button>}</span>])} />
  </>);
};

const Calendar = ({ tick, act }: PP) => {
  const ideas = useApi("/api/ideas", tick) ?? [];
  const sched = ideas.filter((i) => i.scheduled_for).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for));
  return (<>
    <h2>Scheduled</h2>
    <T head={["Date", "Idea", "Status", ""]} rows={sched.map((i) => [i.scheduled_for, i.title, <Pill s={i.status} />, <button className="b s" onClick={() => act("Unschedule", () => call("PATCH", `/api/ideas/${i.id}`, { scheduled_for: null }))}>Remove</button>])} />
    <h2>Unscheduled (publishing still needs your approval on the date)</h2>
    <T head={["Idea", "Status", "Pick date"]} rows={ideas.filter((i) => !i.scheduled_for && i.status !== "rejected" && i.status !== "published").map((i) => [i.title, <Pill s={i.status} />, <input type="date" onChange={(e) => e.target.value && act("Schedule", () => call("PATCH", `/api/ideas/${i.id}`, { scheduled_for: e.target.value }))} />])} />
  </>);
};

const Scripts = ({ tick, act }: PP) => {
  const s = useApi("/api/scripts", tick) ?? [];
  return (<T head={["Idea / script", "Status", "Details", ""]} rows={s.map((x) => {
    const body = JSON.parse(x.body_json); const sb = x.storyboard ? JSON.parse(x.storyboard) : [];
    return [<div><b>{x.title}</b><div className="mute">v{x.version} · {x.provider}</div>{x.is_mock ? <span className="pill mock">MOCK</span> : null}</div>, <Pill s={x.status} />,
      <div><details><summary>Hook & sections</summary><p><b>Hook:</b> {x.hook}</p>{body.sections.map((c: Row) => <p key={c.id}><b>{c.id}</b> {c.narration}<br /><span className="mute">Visual: {c.visual}</span></p>)}<p><b>CTA:</b> {x.cta}</p></details>
        <details><summary>Validation findings ({body.findings?.length ?? 0})</summary>{(body.findings ?? []).map((f: Row, i: number) => <div key={i} className={f.level === "error" ? "err" : "mute"}>{f.level}: {f.detail}</div>)}</details>
        <details><summary>Storyboard ({sb.length} scenes)</summary>{sb.map((c: Row) => <p key={c.id}><b>{c.id}</b> [{c.visualType}] {c.heading ?? c.text}<br /><span className="mute">{c.narration}</span></p>)}</details></div>,
      <span>{x.status === "draft" && <button className="b" onClick={() => act("Approve script", () => call("POST", `/api/scripts/${x.id}/approve`))}>Approve</button>} {x.status !== "rejected" && <button className="b d" onClick={() => act("Reject script", () => call("POST", `/api/scripts/${x.id}/reject`))}>Reject</button>}</span>];
  })} />);
};

const Production = ({ tick, act }: PP) => {
  const jobs = useApi("/api/jobs", tick) ?? []; const running = useApi<string[]>("/api/running", tick) ?? [];
  const by: Record<string, Row[]> = {}; jobs.forEach((j) => (by[j.idea_id] ??= []).push(j));
  return (<>{Object.keys(by).length === 0 && <p className="mute">No production jobs yet. Run a pipeline from Content Ideas.</p>}
    {Object.entries(by).map(([id, js]) => (
      <div className="card" key={id} style={{ marginBottom: 12 }}>
        <b>{js[0]!.idea_title}</b> <span className="mute">{id}</span>
        <div style={{ margin: "8px 0" }}>{STAGES.map((st) => { const j = js.find((x) => x.stage === st); return <span key={st} className={`pill ${j?.status ?? ""}`}>{st}: {j?.status ?? "–"}{j && j.attempts > 1 ? ` (x${j.attempts})` : ""}</span>; })}</div>
        {js.filter((j) => j.error).map((j) => <div key={j.stage} className={j.status === "failed" ? "err" : "mute"}>{j.stage}: {j.error} {j.status === "failed" && <button className="b s" onClick={() => act(`Retry ${j.stage}`, () => call("POST", `/api/pipeline/${id}/retry/${j.stage}`))}>Reset for retry</button>}</div>)}
        <div style={{ marginTop: 8 }}><button className="b" disabled={running.includes(id)} onClick={() => act("Run / resume", () => call("POST", `/api/pipeline/${id}/run`))}>{running.includes(id) ? "Running…" : "Run / resume"}</button></div>
      </div>))}</>);
};

const Renders = ({ tick }: PP) => {
  const r = useApi("/api/renders", tick) ?? []; const runs = useApi("/api/runs", tick) ?? [];
  const rel = (p: string) => "/files/" + p.replace(/^.*?output\//, "");
  return (<>
    {r.map((x) => <div className="card" key={x.id} style={{ marginBottom: 12 }}>
      <b>{x.idea_title}</b> <span className="pill">{x.format}</span> <span className="pill">{x.width}x{x.height} · {Number(x.duration_s).toFixed(1)}s</span> {x.is_mock ? <span className="pill mock">MOCK AUDIO</span> : null} <Pill s={x.qc_passed ? "ok" : "bad"} />
      <div style={{ margin: "8px 0" }}><video controls preload="metadata" src={rel(x.path)} /></div>
      <details><summary>Quality report</summary>{JSON.parse(x.qc_checks ?? "[]").map((c: Row) => <div key={c.name} className={c.passed ? "mute" : "err"}>{c.passed ? "✓" : "✗"} {c.name}: {c.detail}</div>)}</details>
    </div>)}
    {r.length === 0 && <p className="mute">No renders yet.</p>}
    <h2>Recent automation runs</h2>
    <T head={["Run", "Mode", "Status", "Log"]} rows={runs.map((x) => [x.id, x.mode, <Pill s={x.status} />, <details><summary>log</summary><pre>{JSON.parse(x.log_json).join("\n")}</pre></details>])} />
  </>);
};

const Publishing = ({ tick, act }: PP) => {
  const p = useApi("/api/publishing", tick) ?? []; const r = useApi("/api/renders", tick) ?? [];
  const [url, setUrl] = useState<Record<string, string>>({}); const [ok, setOk] = useState<Record<string, boolean>>({});
  return (<><p className="mute">Nothing is published by this system. Approve a package, upload it yourself (or via an API adapter once configured), then confirm the URL here.</p>
    {p.map((x) => { const pk = JSON.parse(x.package_json); const qc = r.find((q) => q.id === x.render_id)?.qc_passed; return (
      <div className="card" key={x.id} style={{ marginBottom: 12 }}>
        <b>{x.idea_title}</b> <span className="pill">{x.platform}</span> <Pill s={x.approval_status} /> <Pill s={x.status} /> <span className="pill">{x.privacy}</span>
        <details open><summary>Package</summary><div><b>{pk.title}</b></div><pre>{pk.description}</pre><div className="mute">Tags: {pk.tags.join(", ")} · {pk.aiDisclosure}</div></details>
        {x.approval_status !== "approved" && <button className="b" disabled={!qc} title={qc ? "" : "Quality check must pass first"} onClick={() => act("Approve", () => call("POST", `/api/publishing/${x.id}/approve`))}>Approve for publishing</button>}
        {x.approval_status === "approved" && x.status !== "published" && <form className="f" onSubmit={(e) => { e.preventDefault(); act("Mark published", () => call("POST", `/api/publishing/${x.id}/published`, { url: url[x.id], confirmedByUser: !!ok[x.id] })); }}>
          <input required type="url" placeholder="Final published URL" value={url[x.id] ?? ""} onChange={(e) => setUrl({ ...url, [x.id]: e.target.value })} />
          <label><input type="checkbox" checked={!!ok[x.id]} onChange={(e) => setOk({ ...ok, [x.id]: e.target.checked })} /> I confirm this is live</label><button className="b">Record</button></form>}
      </div>); })}
    {p.length === 0 && <p className="mute">No publishing packages yet. They appear after a render passes quality checks.</p>}</>);
};

const Published = ({ tick }: PP) => { const v = useApi("/api/published", tick) ?? []; return <T head={["Idea", "Platform", "URL", "Published", "Confirmed"]} rows={v.map((x) => [x.idea_title, x.platform, <a style={{ color: "var(--acc)" }} href={x.url} target="_blank" rel="noreferrer">{x.url}</a>, x.published_at, x.confirmed_by_user ? "yes" : "no"])} />; };

const Analytics = ({ tick, act }: PP) => {
  const a = useApi("/api/analytics", tick) ?? []; const v = useApi("/api/published", tick) ?? [];
  const [f, setF] = useState<Record<string, string>>({ publishedVideoId: "" });
  const [per, setPer] = useState("week"); const sm = useApi<Row>(`/api/analytics/summary?period=${per}`, tick);
  const num = (k: string) => (f[k] ? Number(f[k]) : undefined);
  return (<>
    <div className="cards" style={{ marginBottom: 12 }}>{sm && [["Views", sm.views], ["Watch min", sm.watchTimeMin.toFixed(1)], ["Avg retention %", sm.avgRetentionPct ?? "n/a"], ["Subs gained", sm.subsGained], ["Videos w/ data", sm.videos]].map(([l, v]) => <div className="card" key={String(l)}><div className="n">{String(v)}</div><div className="l">{l} · {per}</div></div>)}</div>
    <div style={{ marginBottom: 12 }}><select value={per} onChange={(e) => setPer(e.target.value)}><option value="week">Last 7 days</option><option value="month">Last 30 days</option></select> {sm?.notes?.map((n: string) => <span key={n} className="mute"> {n}</span>)}</div>
    <p className="mute">Enter numbers from YouTube Studio / Instagram Insights (manual source). API sync arrives with the platform adapters.</p>
    <form className="f" onSubmit={(e) => { e.preventDefault(); act("Save snapshot", () => call("POST", "/api/analytics", { publishedVideoId: f.publishedVideoId, views: num("views"), watchTimeMin: num("watchTimeMin"), avgViewDurationS: num("avgViewDurationS"), retentionPct: num("retentionPct"), likes: num("likes"), comments: num("comments"), shares: num("shares"), saves: num("saves"), subsGained: num("subsGained") })); }}>
      <select required value={f.publishedVideoId} onChange={(e) => setF({ ...f, publishedVideoId: e.target.value })}><option value="">Published video…</option>{v.map((x) => <option key={x.id} value={x.id}>{x.idea_title} ({x.platform})</option>)}</select>
      {["views", "watchTimeMin", "avgViewDurationS", "retentionPct", "likes", "comments", "shares", "saves", "subsGained"].map((k) => <input key={k} type="number" step="any" min="0" placeholder={k} style={{ width: 120 }} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}
      <button className="b">Save snapshot</button></form>
    <T head={["Captured", "Idea", "Platform", "Views", "Watch min", "Avg dur s", "Retention %", "Likes", "Comments", "Shares", "Saves", "Subs"]} rows={a.map((x) => [x.captured_at, x.idea_title, x.platform, x.views, x.watch_time_min, x.avg_view_duration_s, x.retention_pct, x.likes, x.comments, x.shares, x.saves, x.subs_gained])} />
  </>);
};

const Settings = ({ tick, act }: PP) => {
  const s = useApi<Row>("/api/settings", tick); const p = useApi<Row>("/api/providers", tick); const [f, setF] = useState<Row>({});
  useEffect(() => { if (s) setF(s); }, [s]);
  if (!s) return <p className="mute">Loading…</p>;
  return (<>
    <form className="f" onSubmit={(e) => { e.preventDefault(); act("Save settings", () => call("PUT", "/api/settings", { automation_mode: f.automation_mode, max_attempts: f.max_attempts, stage_timeout_s: f.stage_timeout_s, daily_ai_request_limit: f.daily_ai_request_limit })); }}>
      <label>Automation mode <select value={f.automation_mode ?? "max"} onChange={(e) => setF({ ...f, automation_mode: e.target.value })}><option value="manual">Manual</option><option value="semi">Semi-automatic (you approve scripts)</option><option value="max">Maximum (final publish approval only)</option></select></label>
      <label>Max attempts <input type="number" min={1} max={10} value={f.max_attempts ?? ""} onChange={(e) => setF({ ...f, max_attempts: e.target.value })} style={{ width: 70 }} /></label>
      <label>Stage timeout (s) <input type="number" value={f.stage_timeout_s ?? ""} onChange={(e) => setF({ ...f, stage_timeout_s: e.target.value })} style={{ width: 90 }} /></label>
      <label>Daily AI request limit <input type="number" value={f.daily_ai_request_limit ?? ""} onChange={(e) => setF({ ...f, daily_ai_request_limit: e.target.value })} style={{ width: 90 }} /></label>
      <button className="b">Save</button></form>
    <h2>Provider credentials</h2><p className="mute">Set keys in the <code>.env</code> file (never in this UI). "Configured" only means a value is present.</p>
    {p && Object.entries(p).map(([k, v]) => <span key={k} className={`pill ${v ? "ok" : ""}`}>{k}: {v ? "configured" : "not configured"}</span>)}
  </>);
};
