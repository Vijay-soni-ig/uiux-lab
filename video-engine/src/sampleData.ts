import type { Scene, Template, VideoProps } from "./schema";

// SAMPLE content for template verification only. Generic, factual UX principles; no invented case studies or product demos.
const S = (s: Scene) => s;
const scenesFor = (t: Template): Scene[] => {
  const hook = S({ id: "s1", type: "title", durationSec: 3, heading: "Zyada options = slow decisions", text: "Hick's Law, 60 seconds mein" });
  const outro = S({ id: "sN", type: "statement", durationSec: 3, heading: "Yaad rakho", text: "Choices kam karo. Clarity badhao." });
  switch (t) {
    case "explainer":
      return [hook, S({ id: "s2", type: "statement", durationSec: 4, heading: "Hick's Law", text: "Choices badhte hain to decision time badhta hai." }), S({ id: "s3", type: "wireframe", durationSec: 4, heading: "Ek screen, bahut saare options", wireframe: "cluttered", text: "Illustrative wireframe" }), outro];
    case "before_after":
      return [hook, S({ id: "s2", type: "compare", durationSec: 5, heading: "Menu ka simplification", before: { label: "Before", wireframe: "cluttered", text: "Sab kuch ek saath" }, after: { label: "After", wireframe: "clean", text: "Ek primary action" } }), outro];
    case "figma_tutorial":
      return [hook, S({ id: "s2", type: "bullets", durationSec: 4, heading: "Auto layout ke steps", items: ["Frame select karo", "Shift + A dabao", "Gap aur padding set karo"] }), outro];
    case "listicle":
      return [hook, S({ id: "s2", type: "bullets", durationSec: 6, heading: "3 quick fixes", items: ["Primary CTA ek hi rakho", "Options ko group karo", "Defaults smart rakho"] }), outro];
    case "ux_case_study":
      return [hook, S({ id: "s2", type: "metric", durationSec: 4, heading: "Illustrative example", metric: { value: "5 → 3", label: "steps in checkout flow", note: "Sample numbers for template preview only" } }), outro];
  }
};

export const sampleProps = (template: Template, format: "youtube" | "short"): VideoProps => ({
  template,
  format,
  title: "Sample: " + template,
  scenes: scenesFor(template),
  cues: [
    { text: "Zyada options matlab slow decisions.", startMs: 300, endMs: 2800 },
    { text: "Isko kehte hain Hick's Law.", startMs: 3200, endMs: 6000 },
  ],
  watermark: "SAMPLE",
});
