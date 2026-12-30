import { createHash } from "node:crypto";
import { join } from "node:path";
import type { DB } from "../../../database/db";
import { newId } from "../../../database/db";
import type { TtsProvider } from "../../providers/tts";
import { audioDurationMs } from "../../media/ffmpeg";
import { countRequest, recordCost } from "../../limits";

export interface SceneLine { sceneId: string; text: string }
const hash = (text: string, voice: string, settings: unknown) => createHash("sha256").update(JSON.stringify([text, voice, settings])).digest("hex").slice(0, 16);

/**
 * Generates one audio file per scene. Scenes whose (text, voice, settings) hash already has a row are skipped,
 * so regenerating one scene never touches the others. Returns scenes still pending (e.g. manual-drop audio not provided).
 */
export async function generateVoiceovers(db: DB, p: { scriptId: string; ideaId: string; lines: SceneLine[]; provider: TtsProvider; voiceId?: string; settings?: Record<string, unknown>; outRoot?: string }) {
  const st = p.provider.ready(); if (!st.ok) throw new Error(`TTS provider ${p.provider.name} not ready: ${st.reason}`);
  const done: Record<string, { path: string; ms: number }> = {}; const pending: string[] = [];
  for (const [i, l] of p.lines.entries()) {
    const h = hash(l.text, p.voiceId ?? "", p.settings ?? {});
    const row = db.prepare("SELECT audio_path, duration_ms FROM voiceovers WHERE script_id=? AND scene_index=? AND text_hash=?").get(p.scriptId, i, h) as { audio_path: string; duration_ms: number } | undefined;
    if (row) { done[l.sceneId] = { path: row.audio_path, ms: row.duration_ms }; continue; }
    const out = join(p.outRoot ?? "output", p.ideaId, "audio", `${String(i).padStart(2, "0")}-${h}.${p.provider.name === "mock-tone" ? "wav" : "mp3"}`);
    if (!p.provider.isMock && p.provider.name !== "manual-drop") countRequest(db, p.provider.name);
    const r = await p.provider.synthesize({ text: l.text, outPath: out, key: l.sceneId, dropDir: join(p.outRoot ?? "output", p.ideaId, "audio", "drop"), voiceId: p.voiceId, settings: p.settings });
    if (!r) { pending.push(l.sceneId); continue; }
    if (r.costUsd) recordCost(db, p.provider.name, r.costUsd);
    const ms = await audioDurationMs(r.audioPath);
    db.prepare("INSERT INTO voiceovers(id,script_id,scene_index,provider,voice_id,settings_json,text_hash,audio_path,duration_ms,cost_usd,is_mock) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(newId("vo"), p.scriptId, i, p.provider.name, p.voiceId ?? null, JSON.stringify(p.settings ?? {}), h, r.audioPath, ms, r.costUsd ?? null, p.provider.isMock ? 1 : 0);
    done[l.sceneId] = { path: r.audioPath, ms };
  }
  return { done, pending };
}
