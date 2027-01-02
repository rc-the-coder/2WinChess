import { strict as assert } from "node:assert";
import { Readable } from "node:stream";
import { zstdCompressSync } from "node:zlib";
import { DEFAULT_POSITION } from "chess.js";
import { importPack } from "../scripts/import-puzzles.mjs";
const header =
  "PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate";
function row(id, rating, plays = 500, pop = 70, line = "e2e4 e7e5") {
  return [
    id,
    DEFAULT_POSITION,
    line,
    rating,
    50,
    pop,
    plays,
    "short opening",
    "https://lichess.org/abcdefgh",
    "Kings_Pawn_Game",
    "",
  ].join(",");
}
const rows = [
  header,
  row("rare1", 800, 499),
  row("weak1", 800, 500, 69),
  row("bad01", 800, 600, 90, "e2e4 e7e3"),
  row("good1", 800),
  row("extra", 940),
  row("good1", 1000),
  ...[1000, 1300, 1600, 1900].map((rating, i) => row("valid" + i, rating)),
];
const csv = rows.join("\n");
const stream = Readable.from([
  Buffer.from([80, 42, 77, 24, 0, 0, 0, 0]),
  zstdCompressSync(csv.slice(0, 140)),
  zstdCompressSync(csv.slice(140)),
]);
const saved = [];
const result = await importPack(stream, (batch) => saved.push(...batch), 5);
assert.deepEqual(result, { count: 5, bands: [1, 1, 1, 1, 1] });
assert.deepEqual(
  saved.map((x) => x.puzzle_id),
  ["good1", "valid0", "valid1", "valid2", "valid3"],
);
assert.deepEqual(saved[0].themes, ["short", "opening"]);
assert.equal(saved[0].moves, "e2e4 e7e5");
console.log(
  "Passed streaming puzzle curation, multi-frame decoding and legality checks.",
);
