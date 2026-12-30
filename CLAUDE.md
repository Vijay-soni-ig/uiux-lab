# UI/UX LAB: operating guide

Faceless Hinglish UI/UX education brand. This repo is the content production system. Owner: Vijay.

## Hard rules
- Never publish anything without explicit user approval (publishing gate is enforced in code, `automation/gates.ts`).
- Never mark a video published without user confirmation of the URL.
- Never invent personal experiences, client work, product features, screen recordings, stats or trends. Every factual claim needs a row in `research_sources`.
- Mock provider output is always labelled (`is_mock=1`, "MOCK" watermark in renders) and can never pass QC for publishing.
- No credentials in code. Use `.env` (see `.env.example`); read via `config/env.ts`.
- Don't claim an integration works until it has been tested; record the evidence in IMPLEMENTATION-STATUS.md.
- Don't overwrite existing files without reading them. No duplicate modules.

## Architecture (see ARCHITECTURE.md)
config/ brand tokens + env | database/ SQLite schema + access | research/ content/ voice/visual/repurpose/qc/publish/analytics engines live under `automation/engines/*` | video-engine/ Remotion project | dashboard/ local UI | output/ renders (gitignored) | knowledge/ brand + audience docs

## Commands
- `npm run typecheck` | `npm test` | `npm run db:init`
- `npm run remotion:studio` | `npm run render:sample`
- `npm run dashboard:build && npm run dashboard` (local UI)
- `npx tsx scripts/demo-hick.ts` (reproduces the first real sample from stored audio)
- Writing steps run in file-drop mode: requests in `content/requests/`, answers in `content/responses/`.
- Voice: generate narration (ElevenLabs connector/web), then `splitVoiceover` into `output/<idea>/audio/drop/<scene>.mp3` + `<scene>.words.json`.

## Development rules
- TypeScript strict, Zod at every boundary (config, provider output, API input).
- Provider adapters: one interface per capability (LLM, TTS, STT, publish, analytics) with real + mock implementations.
- Stages are idempotent and resumable: state lives in `production_jobs`; a failed stage never discards earlier outputs.
- Content IDs are predictable (`idea_xxxxxxxx`); files go to `output/<idea_id>/...`.
- Brand tokens only from `config/brand.ts`.
- After each phase: run tests, update IMPLEMENTATION-STATUS.md, CHANGELOG.md, NEXT-STEPS.md with evidence.
