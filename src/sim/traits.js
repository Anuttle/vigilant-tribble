/**
 * Personality traits. A trait nudges the AI's preferences through
 * `affinity`: a map of action tag -> score bonus. Every action is tagged
 * (its category is always one of its tags), so a trait like "active" works
 * with a modern gym and a medieval archery range alike.
 *
 * Eras add their own traits via `era.traits`; they are merged with these.
 */
export const BASE_TRAITS = {
  outgoing: { label: 'Outgoing', affinity: { social: 6 }, opposite: 'shy' },
  shy: { label: 'Shy', affinity: { social: -5, solo: 4 }, opposite: 'outgoing' },
  lazy: { label: 'Lazy', affinity: { rest: 6, work: -6, skill: -4 }, opposite: 'ambitious' },
  ambitious: { label: 'Ambitious', affinity: { work: 6, skill: 7 }, opposite: 'lazy' },
  active: { label: 'Active', affinity: { fitness: 9, rest: -2 } },
  bookworm: { label: 'Bookworm', affinity: { reading: 9, learning: 6 } },
  foodie: { label: 'Foodie', affinity: { food: 7 } },
  romantic: { label: 'Romantic', affinity: { romance: 10 } },
  hothead: { label: 'Hothead', affinity: { conflict: 12, kindness: -4 }, opposite: 'kind' },
  kind: { label: 'Kind', affinity: { kindness: 10, conflict: -10 }, opposite: 'hothead' },
  creative: { label: 'Creative', affinity: { art: 10 } },
  neat: { label: 'Neat', affinity: { hygiene: 6 }, opposite: 'slob' },
  slob: { label: 'Slob', affinity: { hygiene: -6 }, opposite: 'neat' },
  familyOriented: { label: 'Family-Oriented', affinity: { family: 10 } },
};

/** Pairs that get along / clash; used for relationship compatibility. */
const CLASHES = [
  ['hothead', 'kind'],
  ['hothead', 'hothead'],
  ['neat', 'slob'],
  ['lazy', 'ambitious'],
];

export function pickTraits(rng, traits, count = 3) {
  const chosen = [];
  for (const id of rng.shuffle(Object.keys(traits))) {
    if (chosen.length >= count) break;
    const opposite = traits[id].opposite;
    if (opposite && chosen.includes(opposite)) continue;
    chosen.push(id);
  }
  return chosen;
}

/** Sum of trait affinities for an action's tags. */
export function traitAffinity(traitDefs, character, tags) {
  let bonus = 0;
  for (const traitId of character.traits) {
    const affinity = traitDefs[traitId]?.affinity;
    if (!affinity) continue;
    for (const tag of tags) bonus += affinity[tag] ?? 0;
  }
  return bonus;
}

/** -1 (oil and water) .. +1 (kindred spirits). */
export function traitCompatibility(a, b) {
  let score = 0;
  for (const t of a.traits) if (b.traits.includes(t)) score += 0.25;
  for (const [x, y] of CLASHES) {
    if ((a.traits.includes(x) && b.traits.includes(y)) || (a.traits.includes(y) && b.traits.includes(x))) {
      score -= 0.35;
    }
  }
  return Math.max(-1, Math.min(1, score));
}
