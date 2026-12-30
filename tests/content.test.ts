import { describe, it, expect } from "vitest";
import { openDb } from "../database/db";
import { createIdea, addSource, saveScript, approveScript, saveStoryboard, DuplicateIdeaError } from "../automation/engines/content/store";
import { toVideoProps } from "../automation/engines/content/toVideoProps";
import { hinglishRatio } from "../automation/engines/content/hinglish";

const SRC = "https://lawsofux.com/hicks-law/";
const idea = { title: "Hick's Law in 60 seconds", pillar: "ux_psychology", format: "explainer", kind: "short", scores: { relevance: 5, education: 4, visual: 4, originality: 3, engagement: 4 } };
const script = (over: object = {}) => ({
  title: "Hick's Law in 60 seconds", hook: "Jitne zyada options, utna slow decision. Yeh Hick's Law hai.",
  sections: [
    { id: "s1", narration: "Hick's Law kehta hai ki decision lene ka time choices ki sankhya aur complexity ke saath badhta hai.", visual: "Statement card with the law", claimSourceUrls: [SRC] },
    { id: "s2", narration: "Toh critical screen par choices kam rakho, aur bade task ko chhote steps mein todo.", visual: "Cluttered vs clean wireframe", claimSourceUrls: [SRC] },
  ],
  cta: "Apni sabse busy screen kholo aur ginti karo ki kitne choices hain.", ...over,
});
const sb = { template: "explainer", scenes: [
  { id: "c0", sectionId: "hook", visualType: "title", heading: "Zyada options = slow decisions", narration: "Jitne zyada options, utna slow decision." },
  { id: "c1", sectionId: "s1", visualType: "statement", text: "Choices badhe, decision time badhe", narration: "Hick's Law kehta hai ki decision lene ka time badhta hai." },
  { id: "c2", sectionId: "s2", visualType: "compare", heading: "Kam choices", narration: "Choices kam rakho." },
] };

describe("content engine", () => {
  it("dedupes ideas", () => {
    const db = openDb(":memory:");
    createIdea(db, idea);
    expect(() => createIdea(db, { ...idea, title: "Hick's  law in 60 seconds!" })).toThrow(DuplicateIdeaError);
  });
  it("stores a valid script, blocks bad ones, requires known sources", () => {
    const db = openDb(":memory:");
    const id = createIdea(db, idea);
    expect(saveScript(db, id, script(), { provider: "t", isMock: true }).blocked).toBe(true); // source not registered yet
    addSource(db, id, { url: SRC, title: "Laws of UX: Hick's Law", kind: "article", claim: "Decision time increases with number and complexity of choices" });
    const ok = saveScript(db, id, script(), { provider: "t", isMock: true });
    expect(ok.blocked).toBe(false);
    const bad = saveScript(db, id, script({ hook: "In this video you won't believe this game changer" }), { provider: "t", isMock: true });
    expect(bad.blocked).toBe(true);
    expect(() => approveScript(db, bad.scriptId, "vijay")).toThrow(/cannot be approved/);
    approveScript(db, ok.scriptId, "vijay");
    expect((db.prepare("SELECT status FROM content_ideas WHERE id=?").get(id) as { status: string }).status).toBe("approved");
  });
  it("rejects pure-English scripts", () => {
    expect(hinglishRatio("The time it takes to make a decision increases with the number of choices")).toBeLessThan(0.12);
  });
  it("validates storyboard completeness and converts to Remotion props", () => {
    const db = openDb(":memory:");
    const id = createIdea(db, idea);
    addSource(db, id, { url: SRC, claim: "Decision time increases with choices" });
    const { scriptId } = saveScript(db, id, script(), { provider: "t", isMock: true });
    expect(() => saveStoryboard(db, scriptId, { ...sb, scenes: sb.scenes.slice(0, 2) })).toThrow(/no scene/);
    saveStoryboard(db, scriptId, sb);
    const props = toVideoProps(sb as never, { title: "t", format: "short" });
    expect(props.scenes).toHaveLength(3);
    expect(props.cues.length).toBeGreaterThan(2);
  });
});
