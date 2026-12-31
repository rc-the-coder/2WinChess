import { existsSync } from "node:fs";
const clips = ["stunningRiser", "stunningBass"].filter((name) =>
  existsSync("public/sounds/" + name + ".mp3"),
);
export default {
  devIndicators: false,
  env: {
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      "",
    NEXT_PUBLIC_STUNNING_CLIPS: clips.join(","),
  },
};
