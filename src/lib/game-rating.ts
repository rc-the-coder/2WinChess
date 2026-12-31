// Accuracy-only estimates are intentionally independent of PGN rating tags.
export function estimatedRating(accuracy: number, anchor?: number) {
  const raw = 400 + 2200 * (Math.max(0, Math.min(100, accuracy)) / 100) ** 3;
  if (!anchor || !Number.isFinite(anchor) || anchor < 0)
    return Math.round(raw / 10) * 10;
  return Math.round(
    anchor + Math.max(-300, Math.min(300, (raw - anchor) * 0.25)),
  );
}
