export const themes = {
  Walnut: ["#f7edd6", "#a88958"],
  Slate: ["#dfe6ee", "#75849b"],
  Sage: ["#edf1d6", "#79956b"],
  Midnight: ["#b7bac7", "#53546c"],
};
export type Preferences = {
  theme: keyof typeof themes;
  pieces: "Classic" | "Facet";
  pack: "Wood" | "Glass" | "Soft";
  muted: boolean;
  hypeFX?: boolean;
};
export function preferences(input?: Partial<Preferences>): Preferences {
  return {
    theme:
      input?.theme && Object.hasOwn(themes, input.theme)
        ? input.theme
        : "Walnut",
    pieces: input?.pieces === "Facet" ? "Facet" : "Classic",
    pack:
      input?.pack === "Glass" || input?.pack === "Soft" ? input.pack : "Wood",
    muted: input?.muted === true,
    ...(typeof input?.hypeFX === "boolean" ? { hypeFX: input.hypeFX } : {}),
  };
}
