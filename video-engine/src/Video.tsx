import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Background, Captions, Chrome, Watermark } from "./components";
import { SceneView } from "./scenes/SceneView";
import type { VideoProps } from "./schema";

const LABEL: Record<VideoProps["template"], string> = {
  explainer: "Explainer",
  before_after: "Before / After",
  figma_tutorial: "Figma Tutorial",
  listicle: "Listicle",
  ux_case_study: "UX Case Study",
};

export const sceneFrames = (scenes: VideoProps["scenes"], fps: number) => scenes.map((s) => Math.max(1, Math.round(s.durationSec * fps)));

export const Video: React.FC<VideoProps> = (props) => {
  const { fps, durationInFrames } = useVideoConfig();
  const frame = useCurrentFrame();
  const frames = sceneFrames(props.scenes, fps);
  let from = 0;
  return (
    <AbsoluteFill>
      <Background />
      {props.scenes.map((scene, i) => {
        const start = from;
        from += frames[i]!;
        return (
          <Sequence key={scene.id} from={start} durationInFrames={frames[i]!}>
            <SceneView scene={scene} template={props.template} index={i} />
            {scene.audio && <Audio src={staticFile(scene.audio)} />}
          </Sequence>
        );
      })}
      <Chrome label={LABEL[props.template]} progress={frame / durationInFrames} />
      <Captions cues={props.cues} />
      {props.watermark && <Watermark text={props.watermark} />}
    </AbsoluteFill>
  );
};
