// Source https://github.com/lichess-org/chess-openings (CC0)
import { readFileSync, writeFileSync } from "node:fs";
import { Chess } from "chess.js";
const entries = {};
for (const volume of "abcde") {
  for (const row of readFileSync("openings/" + volume + ".tsv", "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1)) {
    const [eco, name, pgn] = row.split("\t");
    const c = new Chess();
    c.loadPgn(pgn);
    entries[c.fen().split(" ").slice(0, 4).join(" ")] = [eco, name];
  }
}
writeFileSync("src/lib/eco.json", JSON.stringify(entries, null, 0) + "\n");
console.log(Object.keys(entries).length);
