const horse =
  "M45 59H15L17 52C19 44 29 40 29 30L15 39Q11 41 8 38L3 32L18 13L17 5L27 12C43 14 46 30 45 43Z";
function Knight({ dark = false }: { dark?: boolean }) {
  const fill = dark ? "#111318" : "#facc15";
  const detail = dark ? "#ffdf77" : "#111318";
  return (
    <g
      transform={dark ? "translate(96 0) scale(-1 1)" : undefined}
      strokeLinejoin="round"
    >
      <path
        d={horse}
        fill={fill}
        stroke={dark ? "#ffdf77" : fill}
        strokeWidth="2.6"
      />
      <path d="M18 22L25 19L21 25Z" fill={detail} />
      <path
        d="M21 52H40M32 20Q41 29 37 42"
        stroke={detail}
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />
      {dark && (
        <path
          fill="#facc15"
          stroke="#111318"
          strokeWidth="1.6"
          d="M15 3L23 8L29 0L35 9L43 6L38 18L18 14Z"
        />
      )}
    </g>
  );
}
export function BrandLogo({ height = 24 }: { height?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={height * 1.5}
      height={height}
      viewBox="0 -1 96 64"
      fill="none"
    >
      <Knight />
      <Knight dark />
    </svg>
  );
}
export function Lockup() {
  return (
    <>
      <BrandLogo />
      <span>2WinChess</span>
    </>
  );
}
