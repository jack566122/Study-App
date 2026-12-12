export const scatterDiameter = 10;
export const scatterBodyDiameter = 8;
export const scatterCoverageFull = 2.5;

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function scatterBridgeWidth(indexGap: number, dx: number, dy: number) {
  if (indexGap !== 1) return 0;
  return scatterBodyDiameter * ease((scatterDiameter - Math.hypot(dx, dy)) / 4);
}
