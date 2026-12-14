/**
 * Plates per side for a target total, greedy from the heaviest available plate.
 * All values are in the same display unit. Returns the plates and anything that can't be made.
 */
export const platesPerSide = (target: number, bar: number, plates: number[]): { plates: number[]; remainder: number; achieved: number } => {
  const sorted = [...plates].filter((p) => p > 0).sort((a, b) => b - a);
  let side = Math.round(((target - bar) / 2) * 1000) / 1000;
  const out: number[] = [];
  if (side <= 0) return { plates: [], remainder: Math.max(0, target - bar), achieved: bar };
  for (const p of sorted) {
    while (side >= p - 1e-9) {
      out.push(p);
      side = Math.round((side - p) * 1000) / 1000;
    }
  }
  const achieved = bar + 2 * out.reduce((a, b) => a + b, 0);
  return { plates: out, remainder: Math.round(side * 2 * 1000) / 1000, achieved };
};

export const COMMON_PLATES = {
  lb: [55, 45, 35, 25, 15, 10, 5, 2.5, 1.25],
  kg: [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5],
};

/** Plate colour by size so the visual matches what's on the bar (kept muted, labels carry the value). */
export const plateSize = (p: number, unit: 'lb' | 'kg'): number => {
  const max = unit === 'lb' ? 55 : 25;
  return 0.35 + 0.65 * Math.min(1, p / max);
};
