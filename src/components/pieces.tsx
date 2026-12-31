import type { PieceRenderObject } from "react-chessboard";
const paths = {
  P: "M13 39L18 28L18 24L14 18L17 10L24 7L31 10L34 18L30 24L30 28L35 39Z",
  R: "M10 39L15 32V22L9 18V7H15V12H21V7H27V12H33V7H39V18L33 22V32L38 39Z",
  N: "M9 39L14 31L24 23L12 26L6 20L16 10L15 5L29 9L38 21L36 39Z",
  B: "M10 39L19 29L13 21L15 14L24 4L28 9L21 19L25 21L31 13L35 21L29 29L38 39Z",
  Q: "M13 39L16 30L5 10L17 19L24 5L31 19L43 10L32 30L35 39Z",
  K: "M11 39L15 30L7 20L10 14L21 18V12H17V7H21V3H27V7H31V12H27V18L38 14L41 20L33 30L37 39Z",
};

const arc: typeof paths = {
  P: "M11 38Q19 33 19 23A9 9 0 1 1 29 23Q29 33 37 38Z",
  R: "M10 38Q17 31 16 20L10 16V6H16V12H21V6H27V12H32V6H38V16L32 20Q31 31 38 38Z",
  N: "M10 38Q13 32 24 21L12 25Q4 25 8 18L17 9L17 4Q40 6 37 38Z",
  B: "M9 38Q22 34 15 25Q8 17 24 4L28 9L21 20L24 22L32 13Q38 19 32 26Q26 34 39 38Z",
  Q: "M13 38Q18 28 6 10L18 19L24 4L30 19L42 10Q30 28 35 38Z",
  K: "M12 38Q3 15 14 15Q20 15 22 19V11H17V6H22V2H26V6H31V11H26V19Q28 15 34 15Q45 15 36 38Z",
};
// Each inline vector is created once per set. No sprite fetch on moves or theme changes.
function sprites(shapes: typeof paths, rounded = false) {
  const set: PieceRenderObject = {};
  for (const side of ["w", "b"])
    for (const [name, d] of Object.entries(shapes)) {
      const ink = rounded ? "#283849" : side === "w" ? "#14161a" : "#f9dc92";
      const icon = (
        <svg
          viewBox="0 0 48 48"
          width="100%"
          height="100%"
          aria-hidden="true"
          fill={side === "w" ? "#fffaf1" : rounded ? "#44586c" : "#15161a"}
          stroke={rounded && side === "b" ? "#dae3ea" : ink}
          strokeWidth="1.8"
          strokeLinejoin="round"
        >
          <path d={d} />
          <path
            d={
              rounded
                ? "M10 38H38Q44 44 37 44H11Q4 44 10 38Z"
                : "M9 39H39L41 44H7Z"
            }
          />
          <path d="M17 32H31" />
          {name === "N" && <circle cx="18" cy="16" r="1.3" fill={ink} />}
        </svg>
      );
      set[side + name] = () => icon;
    }

  return set;
}
export const pieceSets = {
  Classic: undefined,
  Facet: sprites(paths),
  Arc: sprites(arc, true),
};
