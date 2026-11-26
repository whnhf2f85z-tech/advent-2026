import { CONFIG } from '../config.js';

/** Tier key for a day: the content file's "tier" override, else the schedule in config. */
export function tierFor(day, puzzle) {
  const tier = puzzle?.tier ?? CONFIG.schedule[day];
  if (!CONFIG.tiers[tier]) throw new Error(`Unknown tier "${tier}" for day ${day}`);
  return tier;
}

export const tierRappen = (tier) => CONFIG.tiers[tier].rappen;
export const tierLabel = (tier) => CONFIG.tiers[tier].label;

/** 150 → "CHF 1.50" */
export function formatChf(rappen) {
  const r = Math.max(0, Math.round(rappen));
  return `CHF ${Math.floor(r / 100)}.${String(r % 100).padStart(2, '0')}`;
}
