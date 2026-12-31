export const themes = {
  Walnut: ["#f7edd6", "#a88958"],
  Slate: ["#dfe6ee", "#75849b"],
  Sage: ["#edf1d6", "#79956b"],
  Ocean: ["#d9ebf5", "#5281a2"],
  Ember: ["#ffe4c3", "#b36851"],
  Midnight: ["#b7bac7", "#53546c"],
};
export const packs = ["Wood", "Glass", "Soft", "Stone"] as const;
export type Pack = (typeof packs)[number];
export type Preferences = {
  theme: keyof typeof themes;
  pieces: "Classic" | "Facet" | "Arc";
  pack: Pack;
  mutedPacks?: Pack[];
  muted: boolean;
  hypeFX?: boolean;
};
export function preferences(input?: Partial<Preferences>): Preferences {
  return {
    theme:
      input?.theme && Object.hasOwn(themes, input.theme)
        ? input.theme
        : "Walnut",
    pieces:
      input?.pieces === "Arc"
        ? "Arc"
        : input?.pieces === "Facet"
          ? "Facet"
          : "Classic",
    pack: input?.pack && packs.includes(input.pack) ? input.pack : "Wood",
    ...(Array.isArray(input?.mutedPacks)
      ? { mutedPacks: packs.filter((p) => input.mutedPacks?.includes(p)) }
      : {}),
    muted: input?.muted === true,
    ...(typeof input?.hypeFX === "boolean" ? { hypeFX: input.hypeFX } : {}),
  };
}

type Stored = Partial<Preferences> & {
  board_theme?: Preferences["theme"];
  piece_set?: Preferences["pieces"];
  sound_pack?: Pack;
};
export function profileSettings(raw: Stored = {}) {
  const input = {
    ...raw,
    theme: raw.board_theme ?? raw.theme,
    pieces: raw.piece_set ?? raw.pieces,
    pack: raw.sound_pack ?? raw.pack,
  };
  const clean = preferences(input);
  return Object.fromEntries(
    Object.entries(clean).filter(
      ([key]) => input[key as keyof Preferences] !== undefined,
    ),
  ) as Partial<Preferences>;
}
