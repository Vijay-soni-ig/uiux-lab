# Implementation status
Legend: DONE (evidence given) / PARTIAL / TODO / BLOCKED

| Phase | Status | Evidence |
|---|---|---|
| 1 Foundation | DONE | `npm run db:init` creates 14 tables; `tsc --noEmit` clean |
| 2 Video engine | DONE | 5 templates x (1920x1080 + 1080x1920) = 10 compositions; all 10 rendered with `npm run render:sample`; ffprobe confirmed size/30fps/h264; frames visually checked (landscape + portrait). FFmpeg helpers (probe, concat, loudnorm, mux) tested in `tests/ffmpeg.test.ts` |
| 3 Content engine | DONE (core) | idea create+dedupe, source registry, script validate/store/approve, storyboard completeness check, storyboard->Remotion props; Hinglish validator (ratio, banned phrases, invented-experience guard, hook/section length); 4 new tests (7 total passing). LLM providers: file-drop (Claude Code mode, no key) + mock. Anthropic API adapter NOT built/tested (no key). |
| 4 AI media | DONE (free path) | TTS adapters (mock/manual-drop/ElevenLabs REST untested); voice engine with per-scene cache; voiceover splitter (one narration -> per-scene audio via word timings, `automation/engines/voice/split.ts`); word-timed captions; SRT/VTT; asset registry. REAL audio produced through the ElevenLabs connector (free plan, Anant voice) and used in the first real video. NOT DONE: Whisper adapter, visual-generation interface (visuals are procedural Remotion only), ElevenLabs REST path untested |
| 5 Automation | DONE (core) | `automation/orchestrator.ts`: 10 stages, per-stage job rows, resume (done stages skipped), retry limit, timeouts, run log, modes manual/semi/max. Also built: Remotion render stage w/ audio, subtitles stage (SRT/VTT), QC engine (11 checks, blocking), publishing package + approval + confirm-before-published gates. `tests/pipeline.e2e.test.ts` (real Remotion render, 1080x1920, audio present, QC pass) proves: pause for inputs, resume, forced render failure keeps earlier outputs, retry reruns only render, voiceover not regenerated, mock audio blocked by QC, publish gates. 13 tests total passing. Gaps: no cost tracking beyond column, no rate limiter yet, 'manual' mode only partly enforced, scoring/analytics stages not wired |
| 6 Dashboard | DONE (functional) | `npm run dashboard:build && npm run dashboard` (default http://127.0.0.1:4173). All 11 sections wired to SQLite via 20 API routes; controls: create/reject ideas, add sources, run/resume pipeline, retry failed stage, approve/reject scripts, schedule, view renders + QC report, approve package (blocked unless QC passed), record published URL (needs confirm checkbox), manual analytics entry, settings. `tests/dashboard.test.ts` (5 API tests incl. path traversal, validation, 409 dupes). Visually checked desktop 1280 + mobile 390 via headless Chrome. Not tested: clicking through every control in a real browser session; no auth (localhost-only bind) |
| 7 Publishing | PARTIAL | Package + manual-publish fallback + approval/confirmation gates tested. YouTube (resumable upload) and Instagram Reels adapters written and unit-tested with a FAKE fetch only: request shape + gate behaviour, NOT proof the real APIs work. Needs Vijay's OAuth credentials; Instagram additionally needs a public URL host for the MP4 (API fetches video_url). Private/unlisted YouTube test still TODO |
| 8 Analytics | PARTIAL | Manual snapshot entry, weekly/monthly summaries with previous-period comparison (tested), dashboard cards. API sync (YouTube Analytics / IG Insights) NOT built. Cost/rate limiting: daily request cap + usage counters tested; cost only recorded when a provider reports it |
| 9 Final verification | PARTIAL | 27 tests pass (tsc clean). Acceptance criteria: 1 topic created OK; 2 script generated+stored OK (written by Claude Code, validated); 3 storyboard OK; 4 voiceover with a configured provider OK via ElevenLabs connector (not the REST adapter); 5 video rendered with real assets (real narration; visuals are procedural, no screenshots); 6 vertical OK; landscape path not exercised end-to-end for real content; 7 subtitles OK; 8 QC OK; 9 publishing package OK; 10 resume after interrupted stage OK (e2e test). Gaps: AV sync verified by duration + word-timed captions, not by waveform analysis; QC cannot judge voice quality |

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

## First real sample (evidence)
`output/idea_e9449ae1/short/video.mp4` (copy in /mnt/project-files/uiux-lab/first-real-sample/): 1080x1920, 30fps, h264+aac, 34.9s, 18 word-timed captions, QC all blocking checks pass, 1 non-blocking warning (one fast caption at 21.7 cps). Idea title: "Hick's Law in 30 seconds". Source: lawsofux.com/hicks-law. Status: awaiting Vijay's listen/approval; NOT published.

## Licensing warning
Narration is from ElevenLabs FREE plan. Free-plan terms may require attribution and restrict commercial use: verify current terms before publishing monetised content. Package metadata includes an AI-voice disclosure line.
