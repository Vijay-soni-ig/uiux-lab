// Reproducible first real sample: "Hick's Law" short with REAL ElevenLabs narration (Anant voice, free plan) + real word timings.
// Script/storyboard below were written by Claude Code (file-drop LLM mode), sources are real, audio was generated once and stored in assets/audio/samples.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { openDb, slugify } from "../database/db";
import { createIdea, addSource } from "../automation/engines/content/store";
import { FileDropProvider } from "../automation/providers/llm";
import { ManualDropTts } from "../automation/providers/tts";
import { runPipeline } from "../automation/orchestrator";
import { splitVoiceover } from "../automation/engines/voice/split";
import { audioDurationMs } from "../automation/media/ffmpeg";
import { loadEnv } from "../config/env";

const SRC = "https://lawsofux.com/hicks-law/";
const title = "Hick's Law in 30 seconds";
const script = { title, hook: "Jitne zyada options, utna slow decision. Yeh Hick's Law hai.",
  sections: [
    { id: "s1", narration: "Hick's Law kehta hai ki decision lene ka time choices ki sankhya aur complexity ke saath badhta hai.", visual: "Statement card with the law", claimSourceUrls: [SRC] },
    { id: "s2", narration: "Toh critical screen par choices kam rakho.", visual: "Illustrative cluttered vs clean wireframe", claimSourceUrls: [SRC] },
    { id: "s3", narration: "Bade task ko chhote steps mein todo, taaki cognitive load kam ho.", visual: "Bullet: break big task into small steps", claimSourceUrls: [SRC] },
    { id: "s4", narration: "Aur recommended option ko highlight karo, taaki user ko pata ho kahan se shuru karna hai.", visual: "Illustrative clean wireframe with one primary action", claimSourceUrls: [SRC] },
  ], cta: "Apni sabse busy screen kholo aur ginti karo ki kitne choices hain." };
const storyboard = { template: "explainer", scenes: [
  { id: "c0", sectionId: "hook", visualType: "title", heading: "Zyada options = slow decisions", text: "Hick's Law", narration: script.hook },
  { id: "c1", sectionId: "s1", visualType: "statement", heading: "Hick's Law", text: "Choices aur complexity badhe, decision time badhe", narration: script.sections[0]!.narration },
  { id: "c2", sectionId: "s2", visualType: "compare", heading: "Critical screen par kam choices", narration: script.sections[1]!.narration },
  { id: "c3", sectionId: "s3", visualType: "bullets", heading: "Bade task ko todo", items: ["Ek bada task", "Chhote steps", "Kam cognitive load"], narration: script.sections[2]!.narration },
  { id: "c4", sectionId: "s4", visualType: "wireframe", heading: "Recommended option highlight karo", wireframe: "clean", narration: script.sections[3]!.narration },
  { id: "c5", sectionId: "cta", visualType: "statement", heading: "Try karo", text: "Apni busy screen ke choices ginti karo", narration: script.cta },
] };

const env = loadEnv(); const db = openDb(env.UIUX_LAB_DB);
const existing = db.prepare("SELECT id FROM content_ideas WHERE slug=?").get(slugify(title)) as { id: string } | undefined;
const id = existing?.id ?? createIdea(db, { title, pillar: "ux_psychology", format: "explainer", kind: "short", scores: { relevance: 5, education: 4, visual: 4, originality: 3, engagement: 4 } });
addSource(db, id, { url: SRC, title: "Laws of UX: Hick's Law", kind: "article", claim: "Decision time increases with the number and complexity of choices; minimize choices, break tasks into steps, highlight recommended options." });
mkdirSync("content/responses", { recursive: true });
writeFileSync(`content/responses/${id}-script.json`, JSON.stringify(script, null, 2)); writeFileSync(`content/responses/${id}-storyboard.json`, JSON.stringify(storyboard, null, 2));
const audio = "assets/audio/samples/hick-full.mp3";
await splitVoiceover(audio, storyboard.scenes, JSON.parse(readFileSync("assets/audio/samples/hick-full.words.json", "utf8")), (await audioDurationMs(audio)) / 1000, `output/${id}/audio/drop`);
const r = await runPipeline({ db, llm: new FileDropProvider("content"), tts: new ManualDropTts(), mode: "max", outRoot: "output", chromePath: env.CHROME_PATH, timeoutMs: 600_000 }, id);
console.log(JSON.stringify({ id, stopped: r.stopped, stages: r.stages }, null, 2));
process.exit(0);
