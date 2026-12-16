import { NEEDS, NEED_IDS } from './needs.js';

/**
 * Mood. A character's mood is the sum of their "moodlets": short-lived
 * feelings with a value (+ or -), an emotion and an expiry. Some come from
 * what they did ("Enjoyed a good book", "Burnt dinner"), others are read
 * live from their needs ("Hungry", "Well rested"). The strongest emotion
 * among them is how the character feels right now, and emotions feed back
 * into behaviour: what they want to do, how fast they learn, how well
 * conversations go and how much they get done at work.
 *
 * Moodlets are plain data on the character, so they save and replay.
 */

/**
 * Emotions are universal across eras.
 *   affinity  action tag -> AI preference while feeling this way (like traits)
 *   skills    skill id -> learning multiplier
 *   social    added to the success chance of social interactions
 *   romance   extra success chance for romantic interactions
 *   work      multiplier on what a work shift earns
 */
export const EMOTIONS = {
  fine: { label: 'Fine', emoji: '🙂', positive: true },
  happy: { label: 'Happy', emoji: '😊', positive: true, affinity: { social: 2, leisure: 2 }, social: 0.03 },
  energized: { label: 'Energized', emoji: '⚡', positive: true, affinity: { fitness: 8, work: 2 }, skills: { fitness: 1.5 }, work: 1.05 },
  inspired: { label: 'Inspired', emoji: '💡', positive: true, affinity: { art: 9 }, skills: { creativity: 1.6, music: 1.6, cooking: 1.2 } },
  focused: { label: 'Focused', emoji: '🎯', positive: true, affinity: { learning: 7, work: 4, skill: 3 }, skills: { logic: 1.6, letters: 1.6, faith: 1.3, smithing: 1.3, farming: 1.3 }, work: 1.15 },
  confident: { label: 'Confident', emoji: '😎', positive: true, affinity: { social: 4, romance: 3, career: 4 }, skills: { charisma: 1.5 }, social: 0.1, work: 1.1 },
  flirty: { label: 'Flirty', emoji: '😘', positive: true, affinity: { romance: 12 }, romance: 0.15 },
  playful: { label: 'Playful', emoji: '😜', positive: true, affinity: { humor: 9, play: 6, screens: 2 }, social: 0.05 },
  calm: { label: 'Calm', emoji: '😌', positive: true, affinity: { reading: 3, faith: 3, conflict: -6 } },
  sad: { label: 'Sad', emoji: '😢', positive: false, affinity: { social: -3, rest: 4, screens: 3, comfort: 6 }, social: -0.05, work: 0.9 },
  angry: { label: 'Angry', emoji: '😠', positive: false, affinity: { conflict: 12, fitness: 5, kindness: -6, romance: -6 }, social: -0.15, work: 0.95 },
  tense: { label: 'Tense', emoji: '😬', positive: false, affinity: { rest: 4, fitness: 3, faith: 3, calming: 6 }, work: 0.9 },
  embarrassed: { label: 'Embarrassed', emoji: '😳', positive: false, affinity: { social: -6, solo: 4 }, social: -0.08 },
  uncomfortable: { label: 'Uncomfortable', emoji: '😣', positive: false, affinity: { hygiene: 4, rest: 3 }, work: 0.95 },
  bored: { label: 'Bored', emoji: '🥱', positive: false, affinity: { leisure: 4, social: 3, humor: 4 } },
};

/** Feelings read straight from needs: [threshold, label, emotion, value]. */
const NEED_FEELINGS = {
  hunger: { critical: ['Starving', 'uncomfortable'], low: ['Hungry', 'uncomfortable'], high: 'Well fed' },
  energy: { critical: ['Exhausted', 'uncomfortable'], low: ['Tired', 'uncomfortable'], high: 'Well rested' },
  hygiene: { critical: ['Stinky', 'embarrassed'], low: ['Grimy', 'embarrassed'], high: 'Fresh and clean' },
  social: { critical: ['Very lonely', 'sad'], low: ['Lonely', 'sad'], high: 'Good company' },
  fun: { critical: ['Bored stiff', 'bored'], low: ['Bored', 'bored'], high: 'Entertained' },
};

const MAX_MOODLETS = 12;

function needMoodlets(c) {
  const out = [];
  for (const id of NEED_IDS) {
    const value = c.needs[id];
    const f = NEED_FEELINGS[id];
    if (!f) continue;
    if (value < 10) out.push({ id: `need:${id}`, label: f.critical[0], emotion: f.critical[1], value: -18, need: id });
    else if (value < 30) out.push({ id: `need:${id}`, label: f.low[0], emotion: f.low[1], value: -8, need: id });
    else if (value > 85) out.push({ id: `need:${id}`, label: f.high, emotion: 'happy', value: 2, need: id, icon: NEEDS[id].icon });
  }
  return out;
}

/** Every feeling affecting a character right now, strongest first. */
export function activeMoodlets(c) {
  return [...(c.moodlets ?? []), ...needMoodlets(c)].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

/** 0 (miserable) .. 100 (ecstatic); 50 is neutral. */
export function moodScore(c) {
  const total = activeMoodlets(c).reduce((sum, m) => sum + m.value, 0);
  return Math.max(0, Math.min(100, Math.round(50 + total)));
}

export function moodLabel(score) {
  if (score < 20) return 'Miserable';
  if (score < 40) return 'Unhappy';
  if (score < 60) return 'Okay';
  if (score < 80) return 'Good';
  return 'Great';
}

/**
 * The emotion that wins out: the one with the most weight behind it.
 * @returns {{id, label, emoji, positive, strength: number, very: boolean}}
 */
export function dominantEmotion(c) {
  const weight = {};
  for (const m of activeMoodlets(c)) {
    const e = EMOTIONS[m.emotion];
    if (!e) continue;
    // Negative feelings only count when they hurt; positive when they help.
    if (e.positive !== m.value > 0) continue;
    weight[m.emotion] = (weight[m.emotion] ?? 0) + Math.abs(m.value);
  }
  let best = 'fine';
  let strength = 0;
  for (const [id, w] of Object.entries(weight)) {
    if (w > strength) {
      best = id;
      strength = w;
    }
  }
  if (strength < 6) {
    best = 'fine';
  }
  const e = EMOTIONS[best];
  const very = strength >= 25;
  return { id: best, ...e, label: very && best !== 'fine' ? `Very ${e.label.toLowerCase()}` : e.label, strength, very };
}

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/**
 * Give a character a feeling.
 * @param {{id?, label, emotion, value, hours?, stacks?}} spec
 *   stacks: how many times it may stack (value grows with each).
 */
export function addMoodlet(world, c, spec) {
  if (!spec || !c?.alive) return null;
  c.moodlets ??= [];
  const id = spec.id ?? slug(spec.label);
  const until = world.clock.minutes + (spec.hours ?? 4) * 60;
  let m = c.moodlets.find((x) => x.id === id);
  if (m) {
    m.until = Math.max(m.until, until);
    if (spec.stacks && m.stacks < spec.stacks) {
      m.stacks += 1;
      m.value = spec.value * m.stacks;
    }
  } else {
    m = { id, label: spec.label, emotion: spec.emotion ?? (spec.value >= 0 ? 'happy' : 'sad'), value: spec.value, until, stacks: 1 };
    c.moodlets.push(m);
    if (c.moodlets.length > MAX_MOODLETS) {
      c.moodlets.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
      c.moodlets.length = MAX_MOODLETS;
    }
  }
  world.bus.emit('moodlet', { characterId: c.id, moodlet: m });
  return m;
}

export function removeMoodlets(c, predicate) {
  if (c.moodlets) c.moodlets = c.moodlets.filter((m) => !predicate(m));
}

/** Drop feelings that have worn off. */
export function pruneMoodlets(world, c) {
  if (!c.moodlets?.length) return;
  const now = world.clock.minutes;
  c.moodlets = c.moodlets.filter((m) => m.until > now);
}

// ---------------------------------------------------------------------------
// How feelings change behaviour
// ---------------------------------------------------------------------------

/** AI preference from the current emotion (stronger feelings pull harder). */
export function emotionAffinity(c, tags) {
  const e = dominantEmotion(c);
  const affinity = EMOTIONS[e.id]?.affinity;
  if (!affinity) return 0;
  const scale = e.very ? 1.5 : 1;
  let bonus = 0;
  for (const tag of tags) bonus += affinity[tag] ?? 0;
  return bonus * scale;
}

export function skillMultiplier(c, skillId) {
  return EMOTIONS[dominantEmotion(c).id]?.skills?.[skillId] ?? 1;
}

export function workMultiplier(c) {
  return EMOTIONS[dominantEmotion(c).id]?.work ?? 1;
}

/** Extra success chance for a social interaction. */
export function socialBonus(c, action) {
  const e = EMOTIONS[dominantEmotion(c).id] ?? {};
  let bonus = e.social ?? 0;
  if (action?.tags?.includes('romance')) bonus += e.romance ?? 0;
  return bonus;
}

/**
 * Normalise a mood field from an action (a spec, a list, or a function of
 * the action context returning either) into a list of specs.
 */
export function resolveMoods(field, ctx) {
  if (!field) return [];
  const value = typeof field === 'function' ? field(ctx) : field;
  if (!value) return [];
  return (Array.isArray(value) ? value : [value]).filter(Boolean);
}

export function applyMoods(world, c, field, ctx) {
  for (const spec of resolveMoods(field, ctx)) addMoodlet(world, c, spec);
}

/** A mood spec, for action definitions: feel('happy', 'Good book', 6). */
export function feel(emotion, label, value, hours = 4, extra = {}) {
  return { emotion, label, value, hours, ...extra };
}
