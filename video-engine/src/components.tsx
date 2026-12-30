import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig, Img, staticFile } from "remotion";
import { brand, c, font } from "./theme";
import type { Cue } from "./schema";

export const useLayout = () => {
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  const u = portrait ? width / 1080 : width / 1920; // unit scale
  return { width, height, portrait, u, pad: (portrait ? 80 : 120) * u };
};

export const useReveal = (delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: brand.motion.springDamping, stiffness: 120 } });
  return { opacity: interpolate(s, [0, 1], [0, 1]), y: interpolate(s, [0, 1], [24, 0]), s };
};

export const Background: React.FC = () => (
  <AbsoluteFill style={{ background: c.charcoal }}>
    <AbsoluteFill style={{ background: `radial-gradient(1200px 700px at 85% -10%, ${c.accentSoft}55, transparent 60%)` }} />
  </AbsoluteFill>
);

export const Chrome: React.FC<{ label: string; progress: number }> = ({ label, progress }) => {
  const { portrait, u, pad } = useLayout();
  return (
    <>
      <div style={{ position: "absolute", top: (portrait ? 70 : 44) * u, left: pad, right: pad, display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: font, color: c.offWhite }}>
        <div style={{ fontWeight: 800, fontSize: 30 * u, letterSpacing: 1 * u }}>
          UI/UX <span style={{ color: c.accent }}>LAB</span>
        </div>
        <div style={{ fontSize: 20 * u, color: c.grey, letterSpacing: 3 * u, textTransform: "uppercase", border: `1px solid ${c.greyDark}`, padding: `${6 * u}px ${14 * u}px`, borderRadius: 999 }}>{label}</div>
      </div>
      <div style={{ position: "absolute", left: 0, bottom: 0, height: 6 * u, width: `${progress * 100}%`, background: c.accent }} />
    </>
  );
};

export const Heading: React.FC<{ children: React.ReactNode; size?: number; color?: string; delay?: number }> = ({ children, size = 76, color = c.offWhite, delay = 0 }) => {
  const { u } = useLayout();
  const r = useReveal(delay);
  return (
    <div style={{ fontFamily: font, fontWeight: 800, fontSize: size * u, lineHeight: 1.12, color, opacity: r.opacity, transform: `translateY(${r.y}px)`, letterSpacing: -1 * u }}>{children}</div>
  );
};

export const Body: React.FC<{ children: React.ReactNode; delay?: number; size?: number }> = ({ children, delay = 6, size = 38 }) => {
  const { u } = useLayout();
  const r = useReveal(delay);
  return <div style={{ fontFamily: font, fontSize: size * u, color: c.grey, lineHeight: 1.4, opacity: r.opacity, transform: `translateY(${r.y}px)` }}>{children}</div>;
};

/** Generic illustrative wireframes. Deliberately abstract: they illustrate a concept, never a real product UI. */
export const Wireframe: React.FC<{ variant: "cluttered" | "clean" | "plain"; w: number; h: number }> = ({ variant, w, h }) => {
  const { u } = useLayout();
  const bar = (key: number, bw: number, bh: number, color: string = c.greyDark) => (
    <div key={key} style={{ width: bw, height: bh, background: color, borderRadius: 6 * u }} />
  );
  const items =
    variant === "cluttered"
      ? Array.from({ length: 9 }, (_, i) => bar(i, (0.35 + ((i * 17) % 55) / 100) * w * 0.85, 22 * u, i % 3 === 0 ? c.accentSoft : c.greyDark))
      : variant === "clean"
        ? [bar(0, w * 0.6, 34 * u, c.offWhite), bar(1, w * 0.8, 18 * u), bar(2, w * 0.7, 18 * u), bar(3, w * 0.4, 48 * u, c.accent)]
        : [bar(0, w * 0.7, 26 * u), bar(1, w * 0.5, 18 * u), bar(2, w * 0.6, 18 * u)];
  return (
    <div style={{ width: w, height: h, background: c.charcoalRaised, border: `1px solid ${c.greyDark}`, borderRadius: brand.radius * u, padding: 28 * u, display: "flex", flexDirection: "column", gap: (variant === "cluttered" ? 12 : 22) * u, boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 8 * u }}>{[0, 1, 2].map((i) => <div key={i} style={{ width: 12 * u, height: 12 * u, borderRadius: 99, background: c.greyDark }} />)}</div>
      {items}
      <div style={{ marginTop: "auto", fontFamily: font, fontSize: 16 * u, color: c.grey, letterSpacing: 2 * u, textTransform: "uppercase" }}>illustrative wireframe</div>
    </div>
  );
};

export const ImageBox: React.FC<{ src: string; w: number; h: number }> = ({ src, w, h }) => {
  const { u } = useLayout();
  return <Img src={staticFile(src)} style={{ width: w, height: h, objectFit: "contain", borderRadius: brand.radius * u, background: c.charcoalRaised }} />;
};

export const Captions: React.FC<{ cues: Cue[] }> = ({ cues }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { portrait, u, width, height } = useLayout();
  const ms = (frame / fps) * 1000;
  const cue = cues.find((q) => ms >= q.startMs && ms < q.endMs);
  if (!cue) return null;
  const sz = (portrait ? brand.captions.fontSizePortrait : brand.captions.fontSizeLandscape) * u;
  const sz2 = brand.safeZones.portrait;
  const bottom = portrait ? height * sz2.bottom + 24 * u : 70 * u;
  const side = portrait ? width * sz2.side : 220 * u;
  return (
    <div style={{ position: "absolute", left: side, right: side, bottom, display: "flex", justifyContent: "center" }}>
      <div style={{ fontFamily: font, fontWeight: 700, fontSize: sz, lineHeight: 1.25, textAlign: "center", color: c.offWhite, background: "rgba(20,22,26,0.82)", padding: `${10 * u}px ${22 * u}px`, borderRadius: 12 * u }}>{cue.text}</div>
    </div>
  );
};

export const Watermark: React.FC<{ text: string }> = ({ text }) => {
  const { u, portrait } = useLayout();
  return (
    <div style={{ position: "absolute", right: 24 * u, top: (portrait ? 150 : 110) * u, fontFamily: font, fontWeight: 800, fontSize: 22 * u, letterSpacing: 3 * u, color: c.danger, border: `2px solid ${c.danger}`, padding: `${6 * u}px ${12 * u}px`, borderRadius: 8 * u, background: "rgba(20,22,26,0.7)" }}>{text}</div>
  );
};
