import type { ScriptInput } from "./schemas";

export interface Finding { level: "error" | "warn"; rule: string; detail: string }

// Common romanised-Hindi function words. A real Hinglish script mixes these with English design terms.
const HINDI_MARKERS = new Set("hai hain ho hota hoti hote nahi nahin toh to aur ya ki ka ke ko se mein me par pe kya kyun kyunki kaise karo karna karte kar kiya kare chahiye jab tab agar lekin bhi hi ek yeh ye woh wo isko iska iske sirf bas abhi jaldi zyada kam sab kuch koi apna apne aap tum hum mat dekho dekhna samjho samajh matlab isliye jaise waise rakho rakhna banao banana kehte".split(" "));
const BANNED_PHRASES = ["in this video", "welcome back", "don't forget to like", "smash that", "game changer", "game-changer", "mind-blowing", "you won't believe", "secret trick", "10x your", "revolutionary", "unlock the power", "in today's fast-paced"];
const FAKE_EXPERIENCE = /\b(maine (client|company|startup) ke (liye|saath)|when i worked at|at my previous company|my client)\b/i;

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, " ").split(/\s+/).filter(Boolean);

export function hinglishRatio(text: string): number {
  const w = words(text);
  if (!w.length) return 0;
  return w.filter((x) => HINDI_MARKERS.has(x)).length / w.length;
}

/** Validates script quality rules. Errors block approval; warnings are shown in the dashboard. */
export function validateHinglishScript(s: ScriptInput, opts: { maxSectionWords?: number } = {}): Finding[] {
  const out: Finding[] = [];
  const maxW = opts.maxSectionWords ?? 55;
  const all = [s.hook, ...s.sections.map((x) => x.narration), s.cta].join(" ");
  const ratio = hinglishRatio(all);
  if (ratio < 0.12) out.push({ level: "error", rule: "hinglish-ratio", detail: `Only ${(ratio * 100).toFixed(0)}% Hindi function words; reads as English, not Hinglish (need >= 12%).` });
  if (ratio > 0.6) out.push({ level: "warn", rule: "hinglish-ratio", detail: `${(ratio * 100).toFixed(0)}% Hindi words; check design terms stay in English.` });
  if (/[\u0900-\u097F]/.test(all)) out.push({ level: "warn", rule: "script", detail: "Devanagari found. Brand style is Roman-script Hinglish; also check TTS/font support." });
  if (words(s.hook).length > 16) out.push({ level: "error", rule: "hook-length", detail: "Hook longer than 16 words." });
  const lower = all.toLowerCase();
  for (const p of BANNED_PHRASES) if (lower.includes(p)) out.push({ level: "error", rule: "banned-phrase", detail: `Generic/clickbait phrase: "${p}"` });
  if (FAKE_EXPERIENCE.test(all)) out.push({ level: "error", rule: "invented-experience", detail: "Possible invented personal/client experience. Only use experiences Vijay confirmed." });
  for (const sec of s.sections) {
    const n = words(sec.narration).length;
    if (n > maxW) out.push({ level: "warn", rule: "section-length", detail: `Section ${sec.id} has ${n} words (> ${maxW}); split it for pacing.` });
  }
  const sentences = all.split(/[.!?]+/).map((x) => words(x).length).filter(Boolean);
  const longest = Math.max(...sentences, 0);
  if (longest > 28) out.push({ level: "warn", rule: "sentence-length", detail: `Longest sentence has ${longest} words; hard to narrate.` });
  return out;
}
export const hasErrors = (f: Finding[]) => f.some((x) => x.level === "error");
