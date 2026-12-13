/**
 * Seeded pseudo-random number generator (mulberry32).
 *
 * Every random decision in the simulation goes through one of these so that a
 * world created from the same seed plays out identically. This makes bugs
 * reproducible and lets saved games resume deterministically.
 */
export class Random {
  /** @param {number|string} [seed] */
  constructor(seed = Date.now()) {
    const numeric = typeof seed === 'string' ? hashString(seed) : Number(seed);
    this.state = numeric >>> 0 || 1;
  }

  /** @returns {number} float in [0, 1) */
  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  float(min = 0, max = 1) {
    return min + this.next() * (max - min);
  }

  /** Integer in [min, max] inclusive. */
  int(min, max) {
    return Math.floor(this.float(min, max + 1));
  }

  chance(probability) {
    return this.next() < probability;
  }

  pick(items) {
    if (!items.length) return undefined;
    return items[Math.floor(this.next() * items.length)];
  }

  /** Pick an item where each item's odds come from weightFn(item). */
  weighted(items, weightFn) {
    const weights = items.map((item) => Math.max(0, weightFn(item)));
    const total = weights.reduce((sum, w) => sum + w, 0);
    if (total <= 0) return this.pick(items);
    let roll = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      roll -= weights[i];
      if (roll < 0) return items[i];
    }
    return items[items.length - 1];
  }

  /** Returns a shuffled copy. */
  shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  sample(items, count) {
    return this.shuffle(items).slice(0, count);
  }

  /** Normally distributed number (Box–Muller). */
  gaussian(mean = 0, sd = 1) {
    const u = 1 - this.next();
    const v = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  getState() {
    return this.state;
  }

  setState(state) {
    this.state = state >>> 0;
  }
}

/** Stable 32-bit hash so text seeds like "my-town" work. */
export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
