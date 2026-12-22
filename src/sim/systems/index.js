import { decayNeeds } from '../needs.js';
import { pruneMoodlets, addMoodlet } from '../mood.js';
import { stageOf, ageInYears } from '../lifeStages.js';
import { startActivity, progressActivity, cancelActivity } from '../actions/engine.js';
import { DEFAULT_CONTROLLERS } from '../control.js';
import { killCharacter } from '../death.js';
import { giveBirth } from '../family.js';
import { fullName, remember } from '../character.js';
import { settlementSystem } from '../settlement.js';
import { dramaSystem, milestoneSystem } from '../drama.js';

/**
 * The shared rules of life, as independent systems. Order matters:
 * needs decay, activities progress, then idle characters decide.
 */

export const needsSystem = {
  name: 'needs',
  onTick(world, { minutes }) {
    for (const c of world.livingCharacters()) {
      const resting = c.activity?.phase === 'perform' && world.era.actionsById[c.activity.actionId]?.category === 'rest';
      decayNeeds(c, minutes, { era: world.era, stage: stageOf(world, c), resting });
      pruneMoodlets(world, c);

      c.starvingMinutes = c.needs.hunger <= 0 ? c.starvingMinutes + minutes : 0;
      if (c.starvingMinutes >= world.era.starvationDays * 1440) {
        killCharacter(world, c, 'starvation');
        continue;
      }

      if (c.needs.energy <= 0 && !resting) {
        cancelActivity(world, c);
        startActivity(world, c, world.era.actionsById.passOut, null, { internal: true });
        world.record(`${fullName(c)} collapsed from exhaustion!`, { characters: [c.id], importance: 'major' });
      }
    }
  },
};

export const activitySystem = {
  name: 'activity',
  onTick(world, { minutes }) {
    for (const c of world.livingCharacters()) if (c.activity) progressActivity(world, c, minutes);
  },
};

export function createDecisionSystem(controllers = DEFAULT_CONTROLLERS) {
  return {
    name: 'decision',
    controllers,
    onTick(world) {
      for (const c of world.livingCharacters()) {
        if (c.activity) continue;
        const controller = controllers[c.controller] ?? controllers.ai;
        const choice = controller.decide(world, c);
        if (choice) startActivity(world, c, choice.action, choice.target, { object: choice.object ?? null });
      }
    },
  };
}

export const lifecycleSystem = {
  name: 'lifecycle',
  onNewDay(world) {
    for (const c of world.livingCharacters()) {
      const stage = stageOf(world, c);
      if (c.lastStage && c.lastStage !== stage) {
        const label = world.era.lifeStages.find((s) => s.id === stage)?.label ?? stage;
        remember(world, c, `Became ${article(label)} ${label.toLowerCase()}.`);
        world.record(`🎂 ${fullName(c)} grew into ${article(label)} ${label.toLowerCase()}.`, {
          characters: [c.id],
          importance: 'major',
          kind: 'aging',
        });
      }
      c.lastStage = stage;

      if (c.pregnancy && world.clock.day >= c.pregnancy.dueDay) giveBirth(world, c);
      if (ageInYears(world, c) >= c.lifespanYears) killCharacter(world, c, 'old age');
    }
  },
};

export const economySystem = {
  name: 'economy',
  onNewDay(world) {
    const { economy } = world.era;
    for (const household of world.households.values()) {
      const members = household.memberIds.map((id) => world.getCharacter(id)).filter((c) => c?.alive);
      if (!members.length) continue;
      household.funds -= economy.dailyCostPerPerson * members.length;
      household.funds += members.filter((m) => m.retired).length * (economy.pension ?? 0);

      if (household.funds < 0) {
        for (const m of members) {
          m.needs.fun = Math.max(0, m.needs.fun - 15);
          addMoodlet(world, m, { label: 'Money worries', emotion: 'tense', value: -10, hours: 24 });
        }
        world.record(`The ${household.name} household is struggling to pay the bills.`, {
          characters: members.map((m) => m.id),
          importance: household.inDebt ? 'minor' : 'major',
          kind: 'money',
        });
        household.inDebt = true;
      } else {
        household.inDebt = false;
      }
    }
  },
};

/** Era-specific random events ("a heat wave", "the plague"...). */
export const eventsSystem = {
  name: 'events',
  onNewDay(world) {
    for (const event of world.era.events) {
      if (!world.rng.chance(event.chancePerDay)) continue;
      const ctx = { world, rng: world.rng, era: world.era };
      if (event.condition && !event.condition(ctx)) continue;
      const text = event.apply(ctx);
      if (text) world.record(`${event.icon ?? '📣'} ${text}`, { importance: 'major', kind: 'event' });
    }
  },
};

export function createDefaultSystems({ controllers } = {}) {
  return [needsSystem, activitySystem, createDecisionSystem(controllers), lifecycleSystem, economySystem, settlementSystem, dramaSystem, milestoneSystem, eventsSystem];
}

function article(word) {
  return /^[aeiou]/i.test(word) ? 'an' : 'a';
}
