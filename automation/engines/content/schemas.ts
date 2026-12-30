import { z } from "zod";
import { TemplateSchema } from "../../../video-engine/src/schema";

export const PILLARS = ["ui_figma", "ux_audit", "designer_life", "ai_workflows", "ux_psychology"] as const;
export const IdeaInput = z.object({
  title: z.string().min(5),
  pillar: z.enum(PILLARS),
  format: TemplateSchema.default("explainer"),
  kind: z.enum(["long", "short"]).default("long"),
  scores: z.object({ relevance: z.number().min(1).max(5), education: z.number().min(1).max(5), visual: z.number().min(1).max(5), originality: z.number().min(1).max(5), engagement: z.number().min(1).max(5) }).optional(),
  notes: z.string().optional(),
});
export type IdeaInput = z.infer<typeof IdeaInput>;

export const SourceInput = z.object({
  url: z.string().url(),
  title: z.string().optional(),
  kind: z.enum(["article", "video", "official_doc", "competitor", "dataset", "other"]).default("article"),
  claim: z.string().min(5), // which factual claim this supports
  licenseNote: z.string().optional(),
});
export type SourceInput = z.infer<typeof SourceInput>;

export const ScriptSection = z.object({
  id: z.string(),
  narration: z.string().min(3),        // Hinglish, spoken
  onScreenText: z.string().optional(),
  visual: z.string().min(3),           // description of what is shown (must be creatable, never a fake real-product demo)
  claimSourceUrls: z.array(z.string().url()).default([]), // sources for factual claims in this section
});
export const ScriptInput = z.object({
  title: z.string().min(5),
  hook: z.string().min(5),
  sections: z.array(ScriptSection).min(2),
  cta: z.string().min(3),
  language: z.literal("hinglish").default("hinglish"),
});
export type ScriptInput = z.infer<typeof ScriptInput>;

export const SceneSpec = z.object({
  id: z.string(),
  sectionId: z.string(),
  visualType: z.enum(["title", "statement", "bullets", "compare", "screenshot", "metric", "wireframe"]),
  heading: z.string().optional(), text: z.string().optional(), items: z.array(z.string()).optional(),
  wireframe: z.enum(["cluttered", "clean", "plain"]).optional(),
  narration: z.string(),
});
export const StoryboardInput = z.object({ template: TemplateSchema, scenes: z.array(SceneSpec).min(2) });
export type StoryboardInput = z.infer<typeof StoryboardInput>;
