import { cpSync, mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/engine", { recursive: true });
for (const ext of ["js", "wasm"]) {
  const file = "stockfish-19-lite-single." + ext;
  copyFileSync("node_modules/stockfish/bin/" + file, "public/engine/" + file);
}
copyFileSync("node_modules/stockfish/Copying.txt", "public/engine/Copying.txt");

cpSync("node_modules/flag-icons/flags/4x3", "public/flags", {
  recursive: true,
});
copyFileSync("node_modules/flag-icons/LICENSE", "public/flags/LICENSE.txt");
