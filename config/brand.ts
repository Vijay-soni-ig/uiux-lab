// Central brand tokens. Change here; every Remotion template and the dashboard read from this file.
export const brand = {
  name: "UI/UX LAB",
  tagline: "Design ko easy banao.",
  colors: {
    charcoal: "#14161A",
    charcoalRaised: "#1D2025",
    offWhite: "#F4F2EC",
    accent: "#3F8F5B", // Rama green
    accentSoft: "#1F4A31",
    grey: "#8A8F98",
    greyDark: "#3A3E45",
    danger: "#D2594B",
  },
  fonts: { sans: "Inter, 'Noto Sans Devanagari', system-ui, sans-serif" },
  radius: 16,
  motion: { fadeFrames: 8, springDamping: 200 },
  captions: { fontSizeLandscape: 46, fontSizePortrait: 58, maxCharsPerLine: 32 },
  safeZones: {
    // Portrait caption safe area (percent of height) so platform UI never covers captions
    portrait: { top: 0.1, bottom: 0.22, side: 0.06 },
  },
} as const;
export type Brand = typeof brand;
