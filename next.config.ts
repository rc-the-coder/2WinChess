import { existsSync } from "node:fs";
const clips = ["stunningRiser", "stunningBass"].filter((name) =>
  existsSync("public/sounds/" + name + ".mp3"),
);
export default {
  devIndicators: false,
  env: { NEXT_PUBLIC_STUNNING_CLIPS: clips.join(",") },
};
