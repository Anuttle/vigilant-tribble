/**
 * Drives a World forward in fixed time steps by running an ordered list of
 * systems. A system is any object with optional hooks:
 *
 *   { name, onTick(world, ctx), onHour(world, ctx), onNewDay(world, ctx) }
 *
 * Systems are the main extension point: shared rules (needs, aging,
 * economy...) live in sim/systems, and an era can append its own systems
 * (e.g. a plague model) without touching the engine.
 */
export class Simulation {
  constructor(world, { systems = [] } = {}) {
    this.world = world;
    this.systems = systems;
  }

  addSystem(system) {
    this.systems.push(system);
    return this;
  }

  tick() {
    const { world } = this;
    const minutes = world.tickMinutes;
    const boundaries = world.clock.advance(minutes);
    const ctx = { minutes, sim: this };

    if (boundaries.newDay) this.#run('onNewDay', ctx);
    if (boundaries.newHour) this.#run('onHour', ctx);
    this.#run('onTick', ctx);
    world.bus.emit('tick', { minutes: world.clock.minutes });
  }

  /** Run n ticks (handy for tests and headless runs). */
  run(ticks) {
    for (let i = 0; i < ticks; i++) this.tick();
  }

  runHours(hours) {
    this.run(Math.round((hours * 60) / this.world.tickMinutes));
  }

  runDays(days) {
    this.runHours(days * 24);
  }

  #run(hook, ctx) {
    for (const system of this.systems) system[hook]?.(this.world, ctx);
  }
}
