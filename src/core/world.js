import { Random } from './random.js';
import { EventBus } from './eventBus.js';
import { SimClock } from './clock.js';

export const SAVE_VERSION = 1;
const MAX_LOG = 600;

/**
 * The World is the single source of truth for a running simulation.
 *
 * It deliberately holds only plain data (characters, households, locations)
 * plus a few services (clock, rng, event bus). Behaviour lives in the
 * `sim/` modules and in systems, which keeps the world trivially
 * serializable and makes every rule reusable across eras.
 */
export class World {
  /**
   * @param {object} opts
   * @param {object} opts.era   An era built with defineEra()
   * @param {number|string} [opts.seed]
   */
  constructor({ era, seed = Date.now(), tickMinutes = 10 }) {
    this.era = era;
    this.seed = seed;
    this.tickMinutes = tickMinutes;
    this.rng = new Random(seed);
    this.bus = new EventBus();
    this.clock = new SimClock({ startYear: era.startYear, daysPerYear: era.daysPerYear });
    /** @type {Map<string, object>} */
    this.characters = new Map();
    /** @type {Map<string, object>} */
    this.households = new Map();
    /** @type {Map<string, object>} */
    this.locations = new Map(era.locations.map((loc) => [loc.id, { ...loc }]));
    this.log = [];
    /** Per-object state ("locationId/furnitureId" -> { broken }) for world objects. */
    this.objects = {};
    /** Shared stock, building projects, weather (see sim/settlement.js). */
    this.settlement = null;
    this.nextId = 1;
    this.settings = {
      /** When a possessed character has nothing queued, let the AI fill in. */
      autonomyWhenIdle: false,
    };
  }

  newId(prefix) {
    return `${prefix}${this.nextId++}`;
  }

  // ---- characters -------------------------------------------------------

  addCharacter(character) {
    this.characters.set(character.id, character);
    return character;
  }

  getCharacter(id) {
    return id == null ? undefined : this.characters.get(id);
  }

  livingCharacters() {
    return [...this.characters.values()].filter((c) => c.alive);
  }

  /** Characters physically present at a location (not travelling). */
  charactersAt(locationId) {
    return this.livingCharacters().filter(
      (c) => c.locationId === locationId && c.activity?.phase !== 'travel',
    );
  }

  possessedCharacters() {
    return this.livingCharacters().filter((c) => c.controller === 'player');
  }

  // ---- households & places ---------------------------------------------

  addHousehold(household) {
    this.households.set(household.id, household);
    return household;
  }

  householdOf(character) {
    return this.households.get(character.householdId);
  }

  addLocation(location) {
    this.locations.set(location.id, location);
    return location;
  }

  // ---- logging ----------------------------------------------------------

  /**
   * Record something that happened.
   * @param {string} text
   * @param {{characters?: string[], importance?: 'minor'|'major', kind?: string}} [meta]
   */
  record(text, { characters = [], importance = 'minor', kind = 'activity' } = {}) {
    const entry = {
      minutes: this.clock.minutes,
      time: this.clock.timeLabel(),
      day: this.clock.day,
      text,
      characters,
      importance,
      kind,
    };
    this.log.push(entry);
    if (this.log.length > MAX_LOG) this.log.splice(0, this.log.length - MAX_LOG);
    this.bus.emit('log', entry);
    return entry;
  }

  // ---- persistence -------------------------------------------------------

  toJSON() {
    return {
      version: SAVE_VERSION,
      eraId: this.era.id,
      seed: this.seed,
      tickMinutes: this.tickMinutes,
      rngState: this.rng.getState(),
      clock: this.clock.toJSON(),
      nextId: this.nextId,
      settings: this.settings,
      locations: [...this.locations.values()],
      households: [...this.households.values()],
      characters: [...this.characters.values()],
      objects: this.objects,
      settlement: this.settlement,
      log: this.log.slice(-200),
    };
  }

  /**
   * @param {object} data   output of toJSON()
   * @param {(id: string) => object} resolveEra
   */
  static fromJSON(data, resolveEra) {
    if (data.version !== SAVE_VERSION) {
      throw new Error(`Unsupported save version ${data.version}`);
    }
    const era = resolveEra(data.eraId);
    const world = new World({ era, seed: data.seed, tickMinutes: data.tickMinutes });
    world.rng.setState(data.rngState);
    world.clock = SimClock.fromJSON(data.clock);
    world.nextId = data.nextId;
    world.settings = { ...world.settings, ...data.settings };
    // Places the era has gained since the save was made are added in.
    world.locations = new Map([...data.locations, ...era.locations.filter((l) => !data.locations.some((d) => d.id === l.id)).map((l) => ({ ...l }))].map((l) => [l.id, l]));
    world.households = new Map(data.households.map((h) => [h.id, h]));
    world.characters = new Map(data.characters.map((c) => [c.id, c]));
    world.objects = data.objects ?? {};
    world.settlement = data.settlement ?? null;
    world.log = data.log ?? [];
    return world;
  }
}
