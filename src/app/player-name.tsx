import type { GameRecord } from "../types/chess";
export function PlayerName({
  game,
  side,
}: {
  game: GameRecord;
  side: "white" | "black";
}) {
  const source = game.source;
  const flair =
    source?.verified && source.provider === "chesscom"
      ? source[side]?.flair
      : undefined;
  return (
    <>
      {game[side]}
      {flair && (
        <img
          className="playerFlair"
          width={18}
          height={18}
          title={flair.description}
          alt={flair.description + " flair"}
          referrerPolicy="no-referrer"
          src={flair.image}
          onError={(e) => {
            e.currentTarget.hidden = true;
          }}
        />
      )}
    </>
  );
}
