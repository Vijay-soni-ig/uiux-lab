import { resolve } from "node:path";
import { openDb } from "../../database/db";
import { loadEnv } from "../../config/env";
import { FileDropProvider } from "../../automation/providers/llm";
import { ManualDropTts, ElevenLabsTts } from "../../automation/providers/tts";
import { createDashboard } from "./server";

const env = loadEnv(); const db = openDb(env.UIUX_LAB_DB);
const tts = env.ELEVENLABS_API_KEY && env.ELEVENLABS_VOICE_ID ? new ElevenLabsTts(env.ELEVENLABS_API_KEY, env.ELEVENLABS_VOICE_ID) : new ManualDropTts();
const timeout = Number((db.prepare("SELECT value FROM system_settings WHERE key='stage_timeout_s'").get() as { value: string }).value) * 1000;
const server = createDashboard({ db, outRoot: resolve("output"), uiDir: resolve("dashboard/ui/dist"), makeCtx: (mode) => ({ db, llm: new FileDropProvider("content"), tts, mode, outRoot: "output", chromePath: env.CHROME_PATH, voiceId: env.ELEVENLABS_VOICE_ID, timeoutMs: timeout }) });
server.listen(env.DASHBOARD_PORT, "127.0.0.1", () => console.log(`UI/UX LAB dashboard: http://127.0.0.1:${env.DASHBOARD_PORT}  (TTS: ${tts.name})`));
