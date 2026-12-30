PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS content_ideas (
  id TEXT PRIMARY KEY,                 -- content ID, e.g. idea_ab12cd34
  slug TEXT NOT NULL UNIQUE,           -- dedupe key (normalised title)
  title TEXT NOT NULL,
  pillar TEXT NOT NULL CHECK (pillar IN ('ui_figma','ux_audit','designer_life','ai_workflows','ux_psychology')),
  format TEXT NOT NULL DEFAULT 'explainer' CHECK (format IN ('explainer','before_after','figma_tutorial','listicle','ux_case_study')),
  kind TEXT NOT NULL DEFAULT 'long' CHECK (kind IN ('long','short')),
  parent_id TEXT REFERENCES content_ideas(id),  -- repurposed short -> long parent
  status TEXT NOT NULL DEFAULT 'researched' CHECK (status IN ('researched','drafted','approved','produced','published','rejected')),
  score_relevance INTEGER, score_education INTEGER, score_visual INTEGER, score_originality INTEGER, score_engagement INTEGER,
  score_total REAL,
  notes TEXT,
  scheduled_for TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS research_sources (
  id TEXT PRIMARY KEY,
  idea_id TEXT REFERENCES content_ideas(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  title TEXT,
  kind TEXT NOT NULL DEFAULT 'article' CHECK (kind IN ('article','video','official_doc','competitor','dataset','other')),
  claim TEXT,                          -- the factual claim this source supports
  retrieved_at TEXT NOT NULL DEFAULT (datetime('now')),
  license_note TEXT,
  UNIQUE (idea_id, url)
);

CREATE TABLE IF NOT EXISTS scripts (
  id TEXT PRIMARY KEY,
  idea_id TEXT NOT NULL REFERENCES content_ideas(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  language TEXT NOT NULL DEFAULT 'hinglish',
  title TEXT NOT NULL,
  hook TEXT NOT NULL,
  body_json TEXT NOT NULL,             -- validated ScriptSchema JSON
  cta TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','rejected')),
  provider TEXT NOT NULL DEFAULT 'unknown',
  is_mock INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (idea_id, version)
);

CREATE TABLE IF NOT EXISTS storyboards (
  id TEXT PRIMARY KEY,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  template TEXT NOT NULL,
  scenes_json TEXT NOT NULL,           -- validated StoryboardSchema JSON
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','rejected')),
  is_mock INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (script_id)
);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  idea_id TEXT REFERENCES content_ideas(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('image','figma_export','screenshot','illustration','font','music','sfx','other')),
  path TEXT NOT NULL,
  sha256 TEXT,
  source TEXT,                         -- provenance
  license TEXT,                        -- licensing metadata (required for QC)
  attribution TEXT,
  is_mock INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (idea_id, path)
);

CREATE TABLE IF NOT EXISTS voiceovers (
  id TEXT PRIMARY KEY,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  scene_index INTEGER NOT NULL,
  provider TEXT NOT NULL,
  voice_id TEXT,
  settings_json TEXT,
  text_hash TEXT NOT NULL,             -- regenerate only when text/settings change
  audio_path TEXT NOT NULL,
  duration_ms INTEGER,
  cost_usd REAL,
  is_mock INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (script_id, scene_index, text_hash)
);

CREATE TABLE IF NOT EXISTS production_jobs (
  id TEXT PRIMARY KEY,
  idea_id TEXT NOT NULL REFERENCES content_ideas(id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('research','scoring','script','storyboard','voiceover','visuals','render','subtitles','quality','package','approval','publish','analytics')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','succeeded','failed','skipped','awaiting_approval')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  error TEXT,
  output_ref TEXT,                     -- id/path of the produced artifact
  started_at TEXT, finished_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (idea_id, stage)
);

CREATE TABLE IF NOT EXISTS render_outputs (
  id TEXT PRIMARY KEY,
  idea_id TEXT NOT NULL REFERENCES content_ideas(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('youtube','short')),
  path TEXT NOT NULL,
  width INTEGER, height INTEGER, fps REAL, duration_s REAL,
  has_audio INTEGER NOT NULL DEFAULT 0,
  subtitles_path TEXT,
  is_mock INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (idea_id, format)
);

CREATE TABLE IF NOT EXISTS quality_reports (
  id TEXT PRIMARY KEY,
  idea_id TEXT NOT NULL REFERENCES content_ideas(id) ON DELETE CASCADE,
  render_id TEXT REFERENCES render_outputs(id) ON DELETE CASCADE,
  passed INTEGER NOT NULL,
  checks_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS publishing_jobs (
  id TEXT PRIMARY KEY,
  idea_id TEXT NOT NULL REFERENCES content_ideas(id) ON DELETE CASCADE,
  render_id TEXT NOT NULL REFERENCES render_outputs(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('youtube','youtube_shorts','instagram_reels')),
  package_json TEXT NOT NULL,          -- title, description, tags, thumbnail, schedule
  privacy TEXT NOT NULL DEFAULT 'private',
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected')),
  approved_by TEXT, approved_at TEXT,
  status TEXT NOT NULL DEFAULT 'prepared' CHECK (status IN ('prepared','published','failed','manual_pending')),
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (render_id, platform)
);

CREATE TABLE IF NOT EXISTS published_videos (
  id TEXT PRIMARY KEY,
  publishing_job_id TEXT NOT NULL REFERENCES publishing_jobs(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  url TEXT NOT NULL,
  external_id TEXT,
  published_at TEXT NOT NULL,
  confirmed_by_user INTEGER NOT NULL DEFAULT 0,  -- never mark published without confirmation
  UNIQUE (platform, external_id)
);

CREATE TABLE IF NOT EXISTS analytics_snapshots (
  id TEXT PRIMARY KEY,
  published_video_id TEXT NOT NULL REFERENCES published_videos(id) ON DELETE CASCADE,
  captured_at TEXT NOT NULL,
  views INTEGER, watch_time_min REAL, avg_view_duration_s REAL, retention_pct REAL,
  likes INTEGER, comments INTEGER, shares INTEGER, saves INTEGER, subs_gained INTEGER,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('api','manual','mock')),
  UNIQUE (published_video_id, captured_at)
);

CREATE TABLE IF NOT EXISTS automation_runs (
  id TEXT PRIMARY KEY,
  idea_id TEXT REFERENCES content_ideas(id) ON DELETE SET NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','succeeded','failed','paused','awaiting_approval')),
  log_json TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_jobs_idea ON production_jobs(idea_id);
CREATE INDEX IF NOT EXISTS idx_scripts_idea ON scripts(idea_id);
CREATE INDEX IF NOT EXISTS idx_sources_idea ON research_sources(idea_id);
