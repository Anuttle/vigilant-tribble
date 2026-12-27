import { fullName } from './character.js';
import { stageOf } from './lifeStages.js';
import { addMoodlet, feel } from './mood.js';
import { applyNeedDeltas } from './needs.js';
import { canHaveChildren, giveBirth } from './family.js';
import { cancelActivity } from './actions/engine.js';
import { buildingTypeOf, isIndoors } from './interiors.js';
import { settlementOf, addStock, touchPlaces } from './settlement.js';

/**
 * Dramatic moments you can set off at will: a storm, a meteor, a baby boom
 * or a festival night. They change the world through the same moods, needs,
 * families and places as everything else, are saved with it, and announce
 * themselves on the event bus so a renderer can put on a show.
 */
const MAX_CRATERS = 3;

export const DRAMA = {
  storm: { label: 'Spawn Storm', icon: '⛈️', run: startStorm },
  meteor: { label: 'Meteor Strike', icon: '☄️', run: meteorStrike },
  babyBoom: { label: 'Baby Boom', icon: '👶', run: babyBoom },
  festival: { label: 'Festival Night', icon: '🎆', run: startFestival },
};

/** @returns {{ok: boolean, reason?: string}} */
export function triggerEvent(world, id) {
  const event = DRAMA[id];
  if (!event) return { ok: false, reason: 'unknown event' };
  const result = event.run(world) ?? {};
  if (result.ok === false) return result;
  world.bus.emit('drama', { id, ...result });
  return { ok: true, ...result };
}

export function isStormy(world) {
  const w = world.settlement?.weather;
  return Boolean(w?.kind === 'storm' && world.clock.minutes < w.until);
}

export function festivalOn(world) {
  const f = world.settlement?.festival;
  return Boolean(f && world.clock.minutes >= f.from && world.clock.minutes < f.until);
}

function startStorm(world) {
  if (isStormy(world)) return { ok: false, reason: 'it is already storming' };
  settlementOf(world).weather = { kind: 'storm', from: world.clock.minutes, until: world.clock.minutes + world.rng.int(4, 7) * 60 };
  for (const c of world.livingCharacters()) {
    if (c.activity?.phase === 'perform' && isIndoors(world, c)) continue;
    addMoodlet(world, c, feel('uncomfortable', 'Caught in the storm', -7, 4));
    applyNeedDeltas(c, { hygiene: -10 });
    // Whatever they were doing out here can wait; people run for shelter.
    if (c.controller !== 'player' && c.activity?.phase === 'perform') cancelActivity(world, c);
  }
  world.record(`⛈️ A storm rolled in over ${world.era.settingName}. Everyone ran for shelter.`, { importance: 'major', kind: 'drama' });
  return {};
}

/** A spot in the open, clear of everything already standing. */
function openGround(world) {
  const { rng } = world;
  const places = [...world.locations.values()];
  let best = null;
  // In a real town, aim for the empty lots (nearby walls may still suffer).
  const { lots } = world.era.homes;
  for (let i = 0; i < 80; i++) {
    const [x, y] = lots ? rng.pick(lots) : [rng.int(6, 98), rng.int(18, 92)];
    const p = { x, y };
    const gap = Math.min(...places.filter((l) => !l.structure).map((l) => Math.hypot(l.x - p.x, l.y - p.y)));
    if (!best || gap > best.gap) best = { ...p, gap };
    if (gap > 13) break;
  }
  return best;
}

function meteorStrike(world) {
  const s = settlementOf(world);
  const craters = [...world.locations.values()].filter((l) => l.type === 'crater');
  let spot;
  let place;
  if (craters.length >= MAX_CRATERS) {
    place = world.rng.pick(craters);
    spot = place;
  } else {
    spot = openGround(world);
    s.craters += 1;
    place = world.addLocation({
      id: world.newId('crater'),
      name: s.craters === 1 ? 'Meteor Crater' : `Meteor Crater ${s.craters}`,
      type: 'crater',
      building: 'crater',
      icon: '☄️',
      tags: ['crater', 'outdoors'],
      x: spot.x,
      y: spot.y,
    });
    touchPlaces(world);
  }
  addStock(world, 'stone', 12);
  for (const c of world.livingCharacters()) {
    c.sawCrater = false;
    addMoodlet(world, c, feel('tense', 'The sky fell!', -6, 5));
    const at = world.locations.get(c.locationId);
    if (at && c.activity?.phase === 'perform' && Math.hypot(at.x - spot.x, at.y - spot.y) < 14 && c.controller !== 'player' && c.activity.actionId !== 'passOut') cancelActivity(world, c);
  }
  world.record(`☄️ A meteor struck ${world.era.settingName}! It left a smoking crater full of strange stone.`, { importance: 'major', kind: 'drama' });
  return { x: spot.x, y: spot.y, locationId: place.id };
}

function babyBoom(world) {
  const mothers = world.livingCharacters().filter((c) => {
    if (c.sex !== 'female') return false;
    if (c.pregnancy) return true;
    const partner = world.getCharacter(c.partnerId);
    return Boolean(partner?.alive && canHaveChildren(world, c, partner) === true);
  });
  if (!mothers.length) return { ok: false, reason: 'no couples who could have a baby right now' };
  const chosen = world.rng.sample(mothers, Math.min(4, mothers.length));
  world.record(`👶 Baby boom! ${chosen.length === 1 ? 'A new arrival' : `${chosen.length} new arrivals`} in one day.`, { importance: 'major', kind: 'drama' });
  const babies = chosen.map((mother) => {
    mother.pregnancy ??= { dueDay: world.clock.day, otherParentId: mother.partnerId };
    const father = world.getCharacter(mother.pregnancy.otherParentId);
    const baby = giveBirth(world, mother);
    baby.lastStage = stageOf(world, baby);
    for (const p of [mother, father]) if (p?.alive) addMoodlet(world, p, feel('happy', `Welcomed ${baby.firstName}`, 15, 48));
    return baby.id;
  });
  return { babies };
}

/** Tonight's festival: from dusk (or right now, if it is evening) to 1am. */
function startFestival(world) {
  const s = settlementOf(world);
  const { clock } = world;
  if (s.festival && clock.minutes < s.festival.until) return { ok: false, reason: 'a festival is already planned' };
  const early = clock.hour < 1 ? 0 : clock.minutesUntilHour(18);
  const evening = clock.hour >= 18 || clock.hour < 1;
  const from = clock.minutes + (evening ? 0 : early);
  const until = from + (evening ? Math.max(180, clock.minutesUntilHour(1)) : 7 * 60);
  s.festival = { from, until };
  world.record(evening ? '🎆 Festival night! Everyone is heading to the square.' : '🎏 A festival is called for tonight. Bunting goes up around the square.', { importance: 'major', kind: 'drama' });
  return { from, until };
}

/** Storms come on their own now and then, pass, and festivals begin and end. */
export const dramaSystem = {
  name: 'drama',
  onHour(world) {
    const s = settlementOf(world);
    if (s.weather && world.clock.minutes >= s.weather.until) {
      s.weather = null;
      world.record('🌤️ The storm passed.', { importance: 'major', kind: 'drama' });
    }
    if (s.festival) {
      if (!s.festival.opened && festivalOn(world)) {
        s.festival.opened = true;
        for (const c of world.livingCharacters()) {
          if (c.controller !== 'player' && c.activity?.phase === 'perform' && stageOf(world, c) !== 'baby' && c.activity.actionId !== 'passOut') cancelActivity(world, c);
        }
        world.record('🎆 The festival has begun!', { importance: 'major', kind: 'drama' });
        world.bus.emit('drama', { id: 'festivalOpened' });
      } else if (world.clock.minutes >= s.festival.until) s.festival = null;
    }
    if (!s.weather && !s.festival && world.rng.chance(0.003)) triggerEvent(world, 'storm');
  },
};

const FRIENDS_AT = 45;

/** Notices when two people have become friends, and says where. */
export const milestoneSystem = {
  name: 'milestones',
  onHour(world) {
    const s = settlementOf(world);
    const quiet = !s.friendsKnown; // people who start out as friends aren't news
    s.friendsKnown = true;
    for (const c of world.livingCharacters()) {
      for (const [id, rel] of Object.entries(c.relationships)) {
        if (rel.friends || rel.friendship < FRIENDS_AT || id < c.id) continue;
        const other = world.getCharacter(id);
        if (!other?.alive) continue;
        rel.friends = true;
        if (other.relationships[c.id]) other.relationships[c.id].friends = true;
        if (quiet || c.householdId === other.householdId || stageOf(world, c) === 'baby' || stageOf(world, other) === 'baby') continue;
        const place = c.locationId === other.locationId ? world.locations.get(c.locationId) : null;
        const where = !place ? '' : place.tags?.includes('gathering') ? ' at the campfire' : ` at ${place.name}`;
        world.record(`🤝 ${fullName(c)} and ${fullName(other)} became friends${where}.`, { characters: [c.id, other.id], importance: 'major', kind: 'friendship' });
      }
    }
  },
};

/** How exposed a place is: true when rain falls on people there. */
export function isExposed(world, locationId) {
  return !buildingTypeOf(world, world.locations.get(locationId))?.indoor;
}
