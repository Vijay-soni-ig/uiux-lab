import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { makeTone } from "../media/ffmpeg";

export interface TtsRequest { text: string; outPath: string; key?: string; dropDir?: string; voiceId?: string; settings?: Record<string, unknown> }
export interface TtsResult { audioPath: string; costUsd?: number }
export interface TtsProvider { name: string; isMock: boolean; ready(): { ok: boolean; reason?: string }; synthesize(r: TtsRequest): Promise<TtsResult | null> }

/** Mock: sine tone whose length follows word count. For tests only; engine marks rows is_mock=1. */
export class MockTts implements TtsProvider {
  name = "mock-tone"; isMock = true;
  ready() { return { ok: true }; }
  async synthesize(r: TtsRequest) {
    mkdirSync(dirname(r.outPath), { recursive: true });
    const words = r.text.trim().split(/\s+/).length;
    await makeTone(r.outPath, Math.max(1, words / 2.4));
    return { audioPath: r.outPath };
  }
}

/**
 * Manual-drop provider (free path): audio generated elsewhere (ElevenLabs free web/connector, a recording)
 * is placed at outPath. Returns null (stage pending) until the file exists.
 */
export class ManualDropTts implements TtsProvider {
  name = "manual-drop"; isMock = false;
  ready() { return { ok: true }; }
  async synthesize(r: TtsRequest) {
    const dir = r.dropDir ?? dirname(r.outPath);
    mkdirSync(dir, { recursive: true });
    const base = join(dir, r.key ?? "scene");
    writeFileSync(base + ".txt", r.text); // the line to record/generate for this scene
    for (const ext of ["mp3", "wav", "m4a"]) if (existsSync(`${base}.${ext}`)) return { audioPath: `${base}.${ext}` };
    return null;
  }
}

/** ElevenLabs REST adapter. NOT TESTED: api.elevenlabs.io is blocked in this container and no key is configured. */
export class ElevenLabsTts implements TtsProvider {
  name = "elevenlabs"; isMock = false;
  constructor(private apiKey?: string, private voiceId?: string, private model = "eleven_multilingual_v2") {}
  ready() { return this.apiKey && this.voiceId ? { ok: true } : { ok: false, reason: "ELEVENLABS_API_KEY / ELEVENLABS_VOICE_ID not set" }; }
  async synthesize(r: TtsRequest) {
    const st = this.ready(); if (!st.ok) throw new Error(st.reason);
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${r.voiceId ?? this.voiceId}?output_format=mp3_44100_128`, {
      method: "POST", headers: { "xi-api-key": this.apiKey!, "content-type": "application/json" },
      body: JSON.stringify({ text: r.text, model_id: this.model, voice_settings: r.settings }), signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 200)}`);
    mkdirSync(dirname(r.outPath), { recursive: true });
    writeFileSync(r.outPath, Buffer.from(await res.arrayBuffer()));
    return { audioPath: r.outPath, costUsd: undefined };
  }
}
