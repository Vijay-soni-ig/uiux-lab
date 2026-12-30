import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve, join, basename } from "node:path";
import type { VideoProps } from "../../../video-engine/src/schema";

export interface RenderInput { props: VideoProps; outPath: string; publicDir: string; chromePath: string; audioFiles?: Record<string, string> }

/** Copies scene audio into the render's public dir, rewrites props to use relative paths, renders with Remotion. */
export async function renderVideo(i: RenderInput): Promise<string> {
  mkdirSync(join(i.publicDir, "audio"), { recursive: true });
  const props: VideoProps = { ...i.props, scenes: i.props.scenes.map((s) => {
    const src = i.audioFiles?.[s.id];
    if (!src) return s;
    const rel = `audio/${basename(src)}`;
    if (!existsSync(join(i.publicDir, rel))) cpSync(src, join(i.publicDir, rel));
    return { ...s, audio: rel };
  }) };
  const serveUrl = await bundle({ entryPoint: resolve("video-engine/src/index.ts"), publicDir: resolve(i.publicDir) });
  const id = `${props.template.replace(/_/g, "-")}-${props.format}`;
  const composition = await selectComposition({ serveUrl, id, inputProps: props as unknown as Record<string, unknown>, browserExecutable: i.chromePath });
  mkdirSync(dirname(resolve(i.outPath)), { recursive: true });
  await renderMedia({ composition, serveUrl, codec: "h264", audioCodec: "aac", outputLocation: resolve(i.outPath), inputProps: props as unknown as Record<string, unknown>, browserExecutable: i.chromePath, concurrency: 2 });
  return i.outPath;
}
