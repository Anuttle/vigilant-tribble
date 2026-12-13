import { stageOf } from '../../sim/lifeStages.js';
import { leaveJob } from '../../sim/jobs.js';
import { applyNeedDeltas } from '../../sim/needs.js';

const everyone = (world, deltas) => world.livingCharacters().forEach((c) => applyNeedDeltas(c, deltas));
const adults = (world) => world.livingCharacters().filter((c) => ['adult', 'elder'].includes(stageOf(world, c)));

export const events = [
  {
    id: 'heatWave',
    icon: '🥵',
    chancePerDay: 0.04,
    condition: ({ world }) => world.clock.season === 'Summer',
    apply: ({ world }) => {
      everyone(world, { energy: -15, hygiene: -15 });
      return 'A heat wave hits Maple Hollow. Everyone feels drained.';
    },
  },
  {
    id: 'powerOutage',
    icon: '🔌',
    chancePerDay: 0.03,
    apply: ({ world }) => {
      everyone(world, { fun: -20 });
      return 'A power outage knocked out the Wi-Fi all over town. Chaos.';
    },
  },
  {
    id: 'viralPost',
    icon: '📈',
    chancePerDay: 0.05,
    apply: ({ world, rng }) => {
      const c = rng.pick(adults(world));
      if (!c) return null;
      world.householdOf(c).funds += 300;
      applyNeedDeltas(c, { fun: 30, social: 20 });
      return `${c.firstName} ${c.lastName}'s post went viral! Sponsorship money rolls in (+${world.era.formatMoney(300)}).`;
    },
  },
  {
    id: 'lottery',
    icon: '🎟️',
    chancePerDay: 0.005,
    apply: ({ world, rng }) => {
      const c = rng.pick(adults(world));
      if (!c) return null;
      world.householdOf(c).funds += 5000;
      return `${c.firstName} ${c.lastName} won the lottery! (+${world.era.formatMoney(5000)})`;
    },
  },
  {
    id: 'flu',
    icon: '🤧',
    chancePerDay: 0.04,
    condition: ({ world }) => world.clock.season === 'Winter' || world.clock.season === 'Autumn',
    apply: ({ world, rng }) => {
      const sick = rng.sample(world.livingCharacters(), 3);
      sick.forEach((c) => applyNeedDeltas(c, { energy: -40, fun: -15 }));
      return `Flu season: ${sick.map((c) => c.firstName).join(', ')} are feeling under the weather.`;
    },
  },
  {
    id: 'streetFestival',
    icon: '🎉',
    chancePerDay: 0.08,
    condition: ({ world }) => world.clock.dayOfWeek >= 5,
    apply: ({ world }) => {
      everyone(world, { social: 20, fun: 20 });
      return 'A weekend street festival fills Maple Hollow with food trucks and music.';
    },
  },
  {
    id: 'layoffs',
    icon: '📉',
    chancePerDay: 0.02,
    apply: ({ world, rng }) => {
      const c = rng.pick(world.livingCharacters().filter((x) => x.jobId));
      if (!c) return null;
      leaveJob(world, c, 'was laid off from');
      applyNeedDeltas(c, { fun: -30 });
      return `Budget cuts: ${c.firstName} ${c.lastName} lost their job.`;
    },
  },
];
