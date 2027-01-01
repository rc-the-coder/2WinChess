import type { GameRecord } from "../types/chess";
export function PlayerName({
  game,
  side,
}: {
  game: GameRecord;
  side: "white" | "black";
}) {
  const source = game.source;
  const player =
    source?.verified && source.provider === "chesscom"
      ? source[side]
      : undefined;
  const { flair, country } = player ?? {};
  const label = country
    ? country.startsWith("gb-")
      ? ({
          eng: "England",
          wls: "Wales",
          sct: "Scotland",
          nir: "Northern Ireland",
        }[country.slice(3)] ?? country)
      : country.length === 2
        ? new Intl.DisplayNames("en", { type: "region" }).of(
            country.toUpperCase(),
          )
        : country
    : undefined;
  return (
    <>
      {game[side]}
      {country && (
        <img
          className="playerFlag"
          width={20}
          height={15}
          alt={label}
          title={label}
          src={"/flags/" + country + ".svg"}
        />
      )}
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
