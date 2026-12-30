import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnv } from "../config/env";
import { TEMPLATES } from "../video-engine/src/schema";

const env = loadEnv();
const only = process.argv[2]; // optional template filter
const outDir = resolve("output/_samples");
mkdirSync(outDir, { recursive: true });

const serveUrl = await bundle({ entryPoint: resolve("video-engine/src/index.ts"), publicDir: resolve("video-engine/public") });
for (const t of TEMPLATES) {
  if (only && only !== t) continue;
  for (const f of ["youtube", "short"] as const) {
    const id = `${t.replace(/_/g, "-")}-${f}`;
    const comp = await selectComposition({ serveUrl, id, browserExecutable: env.CHROME_PATH });
    const out = resolve(outDir, `${id}.mp4`);
    await renderMedia({ composition: comp, serveUrl, codec: "h264", outputLocation: out, browserExecutable: env.CHROME_PATH, concurrency: 2 });
    console.log("rendered", id, `${comp.width}x${comp.height}@${comp.fps} ${comp.durationInFrames}f ->`, out);
  }
}
