import type { PieceRenderObject } from "react-chessboard";
const paths = {
  P: "M13 39L18 28L18 24L14 18L17 10L24 7L31 10L34 18L30 24L30 28L35 39Z",
  R: "M10 39L15 32V22L9 18V7H15V12H21V7H27V12H33V7H39V18L33 22V32L38 39Z",
  N: "M9 39L14 31L24 23L12 26L6 20L16 10L15 5L29 9L38 21L36 39Z",
  B: "M10 39L19 29L13 21L15 14L24 4L28 9L21 19L25 21L31 13L35 21L29 29L38 39Z",
  Q: "M13 39L16 30L5 10L17 19L24 5L31 19L43 10L32 30L35 39Z",
  K: "M11 39L15 30L7 20L10 14L21 18V12H17V7H21V3H27V7H31V12H27V18L38 14L41 20L33 30L37 39Z",
};
export const facet: PieceRenderObject = {};
for (const side of ["w", "b"])
  for (const [name, d] of Object.entries(paths)) {
    const ink = side === "w" ? "#14161a" : "#f9dc92";
    facet[side + name] = () => (
      <svg
        viewBox="0 0 48 48"
        width="100%"
        height="100%"
        aria-hidden="true"
        fill={side === "w" ? "#fffaf1" : "#15161a"}
        stroke={ink}
        strokeWidth="1.8"
        strokeLinejoin="round"
      >
        <path d={d} />
        <path d="M9 39H39L41 44H7Z" />
        <path d="M17 32H31" />
        {name === "N" && <circle cx="18" cy="16" r="1.3" fill={ink} />}
      </svg>
    );
  }
