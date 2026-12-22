import { World } from './core/world.js';
import { Simulation } from './core/simulation.js';
import { createDefaultSystems } from './sim/systems/index.js';
import { populateWorld } from './sim/generator.js';
import { getEra } from './eras/index.js';

/**
 * Composition root: the one place that wires engine + rules + era together.
 * The browser UI, the headless runner and the tests all start here.
 */
export function createGame({ eraId = 'modern', seed = Date.now(), households, size } = {}) {
  const era = getEra(eraId);
  const world = new World({ era, seed });
  populateWorld(world, { households, size });
  return { world, sim: buildSimulation(world) };
}

export function loadGame(saveData) {
  const data = typeof saveData === 'string' ? JSON.parse(saveData) : saveData;
  const world = World.fromJSON(data, getEra);
  return { world, sim: buildSimulation(world) };
}

export function saveGame(world) {
  return JSON.stringify(world);
}

function buildSimulation(world) {
  return new Simulation(world, { systems: [...createDefaultSystems(), ...world.era.systems] });
}
