export const FPS = 30;
export const formats = {
  youtube: { width: 1920, height: 1080, fps: FPS, orientation: "landscape" as const },
  short: { width: 1080, height: 1920, fps: FPS, orientation: "portrait" as const },
};
export type FormatName = keyof typeof formats;
