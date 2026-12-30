import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  ANTHROPIC_API_KEY: z.string().optional(),
  ELEVENLABS_API_KEY: z.string().optional(),
  ELEVENLABS_VOICE_ID: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  YOUTUBE_CLIENT_ID: z.string().optional(),
  YOUTUBE_CLIENT_SECRET: z.string().optional(),
  YOUTUBE_REFRESH_TOKEN: z.string().optional(),
  INSTAGRAM_ACCESS_TOKEN: z.string().optional(),
  INSTAGRAM_BUSINESS_ACCOUNT_ID: z.string().optional(),
  UIUX_LAB_DB: z.string().default("database/uiux-lab.sqlite"),
  UIUX_LAB_AUTOMATION_MODE: z.enum(["manual", "semi", "max"]).default("max"),
  CHROME_PATH: z.string().default("/usr/bin/google-chrome"),
  DASHBOARD_PORT: z.coerce.number().default(4173),
});
export type Env = z.infer<typeof schema>;
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return schema.parse(source);
}
/** Never log secrets: returns only booleans for each credential. */
export function providerStatus(env: Env) {
  return {
    anthropic: !!env.ANTHROPIC_API_KEY,
    elevenlabs: !!env.ELEVENLABS_API_KEY && !!env.ELEVENLABS_VOICE_ID,
    whisperApi: !!env.OPENAI_API_KEY,
    youtube: !!(env.YOUTUBE_CLIENT_ID && env.YOUTUBE_CLIENT_SECRET && env.YOUTUBE_REFRESH_TOKEN),
    instagram: !!(env.INSTAGRAM_ACCESS_TOKEN && env.INSTAGRAM_BUSINESS_ACCOUNT_ID),
  };
}
