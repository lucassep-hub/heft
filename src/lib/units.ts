import type { Unit } from '../types';

/** kilograms per pound */
export const LB = 0.45359237;

export const toDisplay = (kg: number, unit: Unit): number => {
  const v = unit === 'lb' ? kg / LB : kg;
  return Math.round(v * 100) / 100;
};

export const fromDisplay = (v: number, unit: Unit): number => (unit === 'lb' ? v * LB : v);

/** Format a kg value in the chosen unit, dropping needless decimals. */
export const fmtWeight = (kg: number | null | undefined, unit: Unit): string => {
  if (kg == null) return '';
  const v = toDisplay(kg, unit);
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '');
};

/** Smallest sensible jump: a pair of the smallest common plates. */
export const weightStep = (unit: Unit): number => (unit === 'lb' ? 5 : 2.5);

export const fmtVolume = (kg: number, unit: Unit): string => {
  const v = Math.round(toDisplay(kg, unit));
  return v >= 10000 ? `${(v / 1000).toFixed(1)}k` : v.toLocaleString();
};
