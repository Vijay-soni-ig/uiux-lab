# Architecture

Pipeline: Research -> Topic Scoring -> Script -> Storyboard -> Voiceover -> Visual Assets -> Render -> Subtitles -> QC -> Publishing Package -> **Approval gate** -> Publish -> Analytics.

## Layers
| Layer | Location | Notes |
|---|---|---|
| Config | `config/` | Zod-validated env, brand tokens, output formats |
| Data | `database/` | SQLite via better-sqlite3, 14 tables, `schema.sql` applied idempotently |
| Engines | `automation/engines/` | research, content, voice, visual, repurpose, qc, publish, analytics |
| Providers | `automation/providers/` | adapters (LLM, TTS, STT, publish); real + mock |
| Orchestrator | `automation/` | stage runner, retry, resume, gates, rate limits |
| Video | `video-engine/` | Remotion compositions (5 templates x 2 formats), FFmpeg post-processing |
| Dashboard | `dashboard/` | local server + React UI |

## Key decisions
- **better-sqlite3** over node:sqlite (still experimental in Node 22).
- **Remotion 4** with system Chrome (`CHROME_PATH`). Remotion licence: free for individuals / small teams; check remotion.pro/license if the brand becomes a company with 4+ people.
- **Claude auth**: adapter uses `ANTHROPIC_API_KEY` if set; otherwise stage runs in "manual/Claude Code" mode where Claude Code writes the JSON artifact and the system validates + stores it.
- **Resumability**: one `production_jobs` row per (idea, stage); orchestrator skips succeeded stages, retries failed ones up to `max_attempts`.
- **Mock labelling**: `is_mock` columns + visible watermark + QC hard-fail for publishing.
- **Approval gate**: `publishing_jobs.approval_status` must be `approved` by a human action, and QC must pass.
