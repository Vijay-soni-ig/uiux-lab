import { describe, it, expect } from "vitest";
import { planSplit } from "../automation/engines/voice/split";
const w = (t: string, s: number, e: number) => ({ text: t, start: s, end: e });
describe("voiceover split", () => {
  const words = [w("a", 0, 1), w("b", 1.1, 2), w("c", 3, 4), w("d", 4.1, 5)];
  it("cuts in the gap and rebases word times", () => {
    const p = planSplit([{ id: "x", narration: "a b" }, { id: "y", narration: "c d" }], words, 5.5);
    expect(p[0]).toMatchObject({ startS: 0, endS: 2.5 }); expect(p[1]!.startS).toBe(2.5); expect(p[1]!.endS).toBe(5.5);
    expect(p[1]!.words[0]).toMatchObject({ text: "c", start: 0.5 });
  });
  it("refuses a narration/audio word-count mismatch", () => {
    expect(() => planSplit([{ id: "x", narration: "a b c" }], words, 5)).toThrow(/mismatch/);
  });
});
