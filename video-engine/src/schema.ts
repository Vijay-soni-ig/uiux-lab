import { z } from "zod";

export const TEMPLATES = ["explainer", "before_after", "figma_tutorial", "listicle", "ux_case_study"] as const;
export const TemplateSchema = z.enum(TEMPLATES);
export type Template = z.infer<typeof TemplateSchema>;

const Panel = z.object({
  label: z.string(),
  text: z.string().optional(),
  wireframe: z.enum(["cluttered", "clean", "plain"]).optional(),
  image: z.string().optional(), // relative to the render's public dir
});

export const SceneSchema = z.object({
  id: z.string(),
  type: z.enum(["title", "statement", "bullets", "compare", "screenshot", "metric", "wireframe"]),
  durationSec: z.number().positive(),
  heading: z.string().optional(),
  text: z.string().optional(),
  items: z.array(z.string()).optional(),
  before: Panel.optional(),
  after: Panel.optional(),
  image: z.string().optional(),
  frameLabel: z.string().optional(),
  highlight: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).optional(), // 0..1
  metric: z.object({ value: z.string(), label: z.string(), note: z.string().optional() }).optional(),
  wireframe: z.enum(["cluttered", "clean", "plain"]).optional(),
  audio: z.string().optional(), // relative to public dir
});
export type Scene = z.infer<typeof SceneSchema>;

export const CueSchema = z.object({ text: z.string(), startMs: z.number().nonnegative(), endMs: z.number().positive() });
export type Cue = z.infer<typeof CueSchema>;

export const VideoPropsSchema = z.object({
  template: TemplateSchema,
  format: z.enum(["youtube", "short"]),
  title: z.string(),
  scenes: z.array(SceneSchema).min(1),
  cues: z.array(CueSchema).default([]),
  watermark: z.string().optional(), // e.g. "MOCK / SAMPLE"; always shown when set
});
export type VideoProps = z.infer<typeof VideoPropsSchema>;
