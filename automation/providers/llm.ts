import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface LlmRequest { id: string; task: "script" | "storyboard" | "ideas" | "research"; prompt: string; schemaHint: string }
export interface LlmProvider {
  name: string;
  isMock: boolean;
  /** Returns parsed JSON, or null when the output is not available yet (file-drop mode). */
  complete(req: LlmRequest): Promise<unknown | null>;
}

/**
 * Claude Code mode (default, no API key needed): the pipeline writes a request file to content/requests/<id>.json.
 * Claude Code (or the human) writes the answer to content/responses/<id>.json, then the stage is retried and picks it up.
 */
export class FileDropProvider implements LlmProvider {
  name = "claude-code-file-drop";
  isMock = false;
  constructor(private root = "content") {}
  async complete(req: LlmRequest) {
    const reqDir = join(this.root, "requests"), resDir = join(this.root, "responses");
    mkdirSync(reqDir, { recursive: true }); mkdirSync(resDir, { recursive: true });
    const resPath = join(resDir, `${req.id}.json`);
    if (existsSync(resPath)) return JSON.parse(readFileSync(resPath, "utf8"));
    writeFileSync(join(reqDir, `${req.id}.json`), JSON.stringify(req, null, 2));
    return null;
  }
}

/** Deterministic mock for tests only. Output is always flagged is_mock. */
export class MockLlm implements LlmProvider {
  name = "mock-llm";
  isMock = true;
  constructor(private answers: Record<string, unknown>) {}
  async complete(req: LlmRequest) { return this.answers[req.task] ?? null; }
}
