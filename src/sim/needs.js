/**
 * Needs are the core motivational model shared by every era. Each runs 0-100
 * (100 = fully satisfied) and decays over time. Eras can scale decay rates
 * (`era.needDecay`) without redefining the needs themselves.
 */
export const NEEDS = {
  hunger: { label: 'Hunger', icon: '🍲', decayPerHour: 4 },
  energy: { label: 'Energy', icon: '⚡', decayPerHour: 3.5 },
  hygiene: { label: 'Hygiene', icon: '🧼', decayPerHour: 2.5 },
  social: { label: 'Social', icon: '💬', decayPerHour: 2.5 },
  fun: { label: 'Fun', icon: '🎈', decayPerHour: 3 },
};

export const NEED_IDS = Object.keys(NEEDS);

/** Per-life-stage multipliers: babies get hungry and tired fast. */
const STAGE_DECAY = {
  baby: { hunger: 1.6, energy: 1.4, social: 0.5, fun: 0.8 },
  child: { energy: 1.1, fun: 1.2 },
  elder: { energy: 1.15 },
};

export function clampNeed(value) {
  return Math.max(0, Math.min(100, value));
}

export function createNeeds(rng) {
  return Object.fromEntries(NEED_IDS.map((id) => [id, rng.int(60, 95)]));
}

export function decayNeeds(character, minutes, { era, stage, resting = false }) {
  const hours = minutes / 60;
  for (const id of NEED_IDS) {
    if (resting && id === 'energy') continue;
    const eraScale = era.needDecay?.[id] ?? 1;
    const stageScale = STAGE_DECAY[stage]?.[id] ?? 1;
    character.needs[id] = clampNeed(character.needs[id] - NEEDS[id].decayPerHour * eraScale * stageScale * hours);
  }
}

/** Apply a { needId: delta } map, clamped. */
export function applyNeedDeltas(character, deltas, scale = 1) {
  for (const [id, delta] of Object.entries(deltas)) {
    if (id in character.needs) character.needs[id] = clampNeed(character.needs[id] + delta * scale);
  }
}

/**
 * How much the AI cares about topping up a need. Grows quadratically as the
 * need empties, so a starving character drops everything to eat.
 */
export function urgency(value) {
  return 1 + ((100 - value) / 24) ** 2;
}

export function moodScore(character) {
  const values = NEED_IDS.map((id) => character.needs[id]);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const worst = Math.min(...values);
  return Math.round(avg * 0.7 + worst * 0.3);
}

export function moodLabel(score) {
  if (score < 20) return 'Miserable';
  if (score < 40) return 'Unhappy';
  if (score < 60) return 'Okay';
  if (score < 80) return 'Good';
  return 'Great';
}
