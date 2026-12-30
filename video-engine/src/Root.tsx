import React from "react";
import { Composition } from "remotion";
import { Video, sceneFrames } from "./Video";
import { TEMPLATES, VideoPropsSchema, type VideoProps, type Template } from "./schema";
import { formats } from "../../config/formats";
import { sampleProps } from "./sampleData";

const fmtKey = (f: "youtube" | "short") => formats[f];

export const compositionId = (t: Template, f: "youtube" | "short") => `${t.replace(/_/g, "-")}-${f}`;

export const Root: React.FC = () => (
  <>
    {TEMPLATES.flatMap((t) =>
      (["youtube", "short"] as const).map((f) => (
        <Composition
          key={compositionId(t, f)}
          id={compositionId(t, f)}
          component={Video as unknown as React.FC<Record<string, unknown>>}
          width={fmtKey(f).width}
          height={fmtKey(f).height}
          fps={fmtKey(f).fps}
          durationInFrames={300}
          defaultProps={sampleProps(t, f) as unknown as Record<string, unknown>}
          calculateMetadata={({ props }) => {
            const p = VideoPropsSchema.parse(props) as VideoProps;
            const total = sceneFrames(p.scenes, fmtKey(f).fps).reduce((a, b) => a + b, 0);
            return { durationInFrames: total, props: p as unknown as Record<string, unknown> };
          }}
        />
      )),
    )}
  </>
);
