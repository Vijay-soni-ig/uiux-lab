# Implementation status
Legend: DONE (evidence given) / PARTIAL / TODO / BLOCKED

| Phase | Status | Evidence |
|---|---|---|
| 1 Foundation | DONE | `npm run db:init` creates 14 tables; `tsc --noEmit` clean |
| 2 Video engine | DONE | 5 templates x (1920x1080 + 1080x1920) = 10 compositions; all 10 rendered with `npm run render:sample`; ffprobe confirmed size/30fps/h264; frames visually checked (landscape + portrait). FFmpeg helpers (probe, concat, loudnorm, mux) tested in `tests/ffmpeg.test.ts` |
| 3 Content engine | DONE (core) | idea create+dedupe, source registry, script validate/store/approve, storyboard completeness check, storyboard->Remotion props; Hinglish validator (ratio, banned phrases, invented-experience guard, hook/section length); 4 new tests (7 total passing). LLM providers: file-drop (Claude Code mode, no key) + mock. Anthropic API adapter NOT built/tested (no key). |
| 4 AI media | PARTIAL | TTS adapter interface + mock (labelled) + manual-drop + ElevenLabs REST adapter; per-scene voiceover cache/regeneration; SRT/VTT writer + subtitle readability checks; asset registry requiring licence. 11 tests pass. NOT DONE: no real audio generated yet; ElevenLabs REST untested (api.elevenlabs.io blocked here, no key); Whisper adapter not built; visual-generation interface not built |
| 5 Automation | DONE (core) | `automation/orchestrator.ts`: 10 stages, per-stage job rows, resume (done stages skipped), retry limit, timeouts, run log, modes manual/semi/max. Also built: Remotion render stage w/ audio, subtitles stage (SRT/VTT), QC engine (11 checks, blocking), publishing package + approval + confirm-before-published gates. `tests/pipeline.e2e.test.ts` (real Remotion render, 1080x1920, audio present, QC pass) proves: pause for inputs, resume, forced render failure keeps earlier outputs, retry reruns only render, voiceover not regenerated, mock audio blocked by QC, publish gates. 13 tests total passing. Gaps: no cost tracking beyond column, no rate limiter yet, 'manual' mode only partly enforced, scoring/analytics stages not wired |
| 6 Dashboard | DONE (functional) | `npm run dashboard:build && npm run dashboard` (default http://127.0.0.1:4173). All 11 sections wired to SQLite via 20 API routes; controls: create/reject ideas, add sources, run/resume pipeline, retry failed stage, approve/reject scripts, schedule, view renders + QC report, approve package (blocked unless QC passed), record published URL (needs confirm checkbox), manual analytics entry, settings. `tests/dashboard.test.ts` (5 API tests incl. path traversal, validation, 409 dupes). Visually checked desktop 1280 + mobile 390 via headless Chrome. Not tested: clicking through every control in a real browser session; no auth (localhost-only bind) |
| 7 Publishing | PARTIAL | package + manual fallback + approval gates done and tested; YouTube/Instagram API adapters NOT built or tested |
| 8 Analytics | TODO | |
| 9 Final verification | TODO | |

## Integrations (none claimed operational until tested)
All external integrations: NOT YET TESTED.

## Known gaps (Phase 2)
- Sample renders are SILENT and use sample text only (watermarked SAMPLE). Real audio arrives in Phase 4.
- Fonts: uses system Inter. Bundle font files before rendering on another machine.
- Transitions are fades only; richer transitions later if wanted.
- Tests: 3 passing (db, ffmpeg).

## Integration evidence
- ElevenLabs connector (free tier, 7,889/10,000 chars used this month): list voices works; one speech generation returned 'Free generations are busy', nothing charged. Not yet proven.
- Container network blocks api.elevenlabs.io, huggingface.co, speech.platform.bing.com (so no local/online free TTS here).
- ElevenLabs connector (free tier) generated real Hinglish audio with Anant voice (5.3s, 60 credits) AND word-level timestamps; audio downloaded into container via the signed fallback URL (storage.googleapis.com). Primary host elevenlabsusercontent.com is blocked. Connector sometimes returns 'free generations busy'. Full-script generation still pending.
- QC cannot judge audio content/quality: human listen required before approval. Test fixtures use tones.
