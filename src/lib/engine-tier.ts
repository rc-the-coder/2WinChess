export type EngineTier = "free" | "premium";
export const tiers = {
  free: { name: "Stockfish 19", depths: [18, 19, 20], cap: 20, locked: false },
  premium: {
    name: "Stockfish 22 (Planned / Preview)",
    depths: [21, 22],
    cap: 22,
    locked: true,
  },
} as const;
// There is no premium entitlement issuer in this release.
export function engineEntitlement(requested: EngineTier = "free") {
  return tiers[requested].locked ? tiers.free : tiers[requested];
}
export function allowedDepth(requested: number, tier: EngineTier = "free") {
  const { depths, cap } = engineEntitlement(tier);
  return Number.isFinite(requested)
    ? Math.max(depths[0], Math.min(cap, Math.floor(requested)))
    : depths[0];
}
