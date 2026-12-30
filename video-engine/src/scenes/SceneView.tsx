import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Body, Heading, ImageBox, Wireframe, useLayout, useReveal } from "../components";
import { c, font, brand } from "../theme";
import type { Scene, Template } from "../schema";

const Stack: React.FC<{ children: React.ReactNode; center?: boolean }> = ({ children, center }) => {
  const { pad, portrait, u } = useLayout();
  return (
    <AbsoluteFill style={{ padding: `${(portrait ? 260 : 190) * u}px ${pad}px ${(portrait ? 520 : 220) * u}px`, justifyContent: "center", alignItems: center ? "center" : "flex-start", gap: 28 * u, display: "flex", flexDirection: "column" }}>{children}</AbsoluteFill>
  );
};

const Bullets: React.FC<{ items: string[]; numbered: boolean }> = ({ items, numbered }) => {
  const { u } = useLayout();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 26 * u, marginTop: 12 * u }}>
      {items.map((it, i) => <BulletRow key={i} text={it} n={i + 1} numbered={numbered} delay={14 + i * 14} />)}
    </div>
  );
};
const BulletRow: React.FC<{ text: string; n: number; numbered: boolean; delay: number }> = ({ text, n, numbered, delay }) => {
  const { u } = useLayout();
  const r = useReveal(delay);
  return (
    <div style={{ display: "flex", gap: 22 * u, alignItems: "center", opacity: r.opacity, transform: `translateY(${r.y}px)` }}>
      <div style={{ flex: "none", width: 56 * u, height: 56 * u, borderRadius: 14 * u, background: c.accent, color: c.charcoal, fontFamily: font, fontWeight: 800, fontSize: 30 * u, display: "flex", alignItems: "center", justifyContent: "center" }}>{numbered ? n : "✓"}</div>
      <div style={{ fontFamily: font, fontSize: 44 * u, color: c.offWhite, lineHeight: 1.25 }}>{text}</div>
    </div>
  );
};

const PanelView: React.FC<{ p: NonNullable<Scene["before"]>; w: number; h: number; tone: "bad" | "good"; delay: number }> = ({ p, w, h, tone, delay }) => {
  const { u } = useLayout();
  const r = useReveal(delay);
  return (
    <div style={{ width: w, opacity: r.opacity, transform: `translateY(${r.y}px)` }}>
      <div style={{ fontFamily: font, fontWeight: 800, fontSize: 26 * u, letterSpacing: 4 * u, textTransform: "uppercase", color: tone === "good" ? c.accent : c.danger, marginBottom: 14 * u }}>{p.label}</div>
      {p.image ? <ImageBox src={p.image} w={w} h={h} /> : <Wireframe variant={p.wireframe ?? "plain"} w={w} h={h} />}
      {p.text && <div style={{ fontFamily: font, fontSize: 30 * u, color: c.offWhite, marginTop: 16 * u }}>{p.text}</div>}
    </div>
  );
};

export const SceneView: React.FC<{ scene: Scene; template: Template; index: number }> = ({ scene, template, index }) => {
  const { portrait, u, width, pad } = useLayout();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const f = brand.motion.fadeFrames;
  const fade = interpolate(frame, [0, f, durationInFrames - f, durationInFrames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  void fps;
  let body: React.ReactNode;
  switch (scene.type) {
    case "title":
      body = (<Stack><Heading size={portrait ? 92 : 104}>{scene.heading}</Heading>{scene.text && <Body size={42}>{scene.text}</Body>}</Stack>);
      break;
    case "statement":
      body = (<Stack>{scene.heading && <Body delay={0} size={30}>{scene.heading}</Body>}<Heading size={portrait ? 70 : 80} delay={6}>{scene.text}</Heading></Stack>);
      break;
    case "bullets":
      body = (<Stack>{scene.heading && <Heading size={portrait ? 64 : 70}>{scene.heading}</Heading>}<Bullets items={scene.items ?? []} numbered={template === "listicle"} /></Stack>);
      break;
    case "compare": {
      const gap = 40 * u;
      const avail = width - pad * 2;
      const pw = portrait ? avail : (avail - gap) / 2;
      const ph = portrait ? 360 * u : 440 * u;
      body = (
        <Stack>
          {scene.heading && <Heading size={portrait ? 56 : 60}>{scene.heading}</Heading>}
          <div style={{ display: "flex", flexDirection: portrait ? "column" : "row", gap }}>
            {scene.before && <PanelView p={scene.before} w={pw} h={ph} tone="bad" delay={10} />}
            {scene.after && <PanelView p={scene.after} w={pw} h={ph} tone="good" delay={30} />}
          </div>
        </Stack>
      );
      break;
    }
    case "screenshot": {
      const w = width - pad * 2;
      const h = portrait ? 620 * u : 560 * u;
      body = (
        <Stack>
          {scene.heading && <Heading size={portrait ? 52 : 56}>{scene.heading}</Heading>}
          <div style={{ position: "relative", width: w, border: `1px solid ${c.greyDark}`, borderRadius: brand.radius * u, overflow: "hidden", background: c.charcoalRaised }}>
            <div style={{ height: 40 * u, display: "flex", alignItems: "center", gap: 8 * u, padding: `0 ${16 * u}px`, borderBottom: `1px solid ${c.greyDark}`, fontFamily: font, fontSize: 18 * u, color: c.grey }}>
              {[0, 1, 2].map((i) => <div key={i} style={{ width: 11 * u, height: 11 * u, borderRadius: 99, background: c.greyDark }} />)}
              <span style={{ marginLeft: 12 * u }}>{scene.frameLabel ?? "Screen"}</span>
            </div>
            {scene.image && <ImageBox src={scene.image} w={w} h={h} />}
            {scene.highlight && <HighlightBox hl={scene.highlight} w={w} h={h} top={40 * u} />}
          </div>
          {scene.text && <Body delay={20} size={34}>{scene.text}</Body>}
        </Stack>
      );
      break;
    }
    case "metric":
      body = (
        <Stack>
          {scene.heading && <Body delay={0} size={30}>{scene.heading}</Body>}
          <Heading size={portrait ? 150 : 170} color={c.accent} delay={4}>{scene.metric?.value}</Heading>
          <Heading size={portrait ? 54 : 56} delay={10}>{scene.metric?.label}</Heading>
          {scene.metric?.note && <Body delay={18} size={28}>{scene.metric.note}</Body>}
        </Stack>
      );
      break;
    case "wireframe":
      body = (
        <Stack>
          {scene.heading && <Heading size={portrait ? 56 : 60}>{scene.heading}</Heading>}
          <Wireframe variant={scene.wireframe ?? "plain"} w={width - pad * 2 - (portrait ? 0 : 500 * u)} h={portrait ? 480 * u : 440 * u} />
          {scene.text && <Body delay={20} size={34}>{scene.text}</Body>}
        </Stack>
      );
      break;
  }
  void index;
  return <AbsoluteFill style={{ opacity: fade }}>{body}</AbsoluteFill>;
};

const HighlightBox: React.FC<{ hl: NonNullable<Scene["highlight"]>; w: number; h: number; top: number }> = ({ hl, w, h, top }) => {
  const { u } = useLayout();
  const r = useReveal(18);
  return <div style={{ position: "absolute", left: hl.x * w, top: top + hl.y * h, width: hl.w * w, height: hl.h * h, border: `${4 * u}px solid ${c.accent}`, borderRadius: 10 * u, boxShadow: `0 0 0 9999px rgba(20,22,26,${0.55 * r.opacity})`, opacity: r.opacity }} />;
};
