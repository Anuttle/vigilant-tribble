#!/usr/bin/env node
/**
 * Run a world without a browser and print what happened.
 *   node tools/headless.js --era medieval --days 30 --seed oakhurst
 */
import { createGame } from '../src/game.js';
import { fullName } from '../src/sim/character.js';
import { stageOf, ageLabel } from '../src/sim/lifeStages.js';
import { moodScore } from '../src/sim/needs.js';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => {
    if (arg.startsWith('--')) pairs.push([arg.slice(2), all[i + 1]?.startsWith('--') ? true : all[i + 1] ?? true]);
    return pairs;
  }, []),
);

const eraId = args.era ?? 'modern';
const days = Number(args.days ?? 14);
const { world, sim } = createGame({ eraId, seed: args.seed ?? 'headless' });

if (!args.quiet) world.bus.on('log', (e) => e.importance === 'major' && console.log(`[day ${e.day} ${e.time}] ${e.text}`));

const started = performance.now();
sim.runDays(days);
const ms = performance.now() - started;

console.log(`\n=== ${world.era.name}: ${world.clock.dateLabel()} ${world.clock.timeLabel()} (simulated ${days} days in ${ms.toFixed(0)}ms) ===`);
for (const h of world.households.values()) {
  const members = h.memberIds.map((id) => world.getCharacter(id)).filter((c) => c?.alive);
  if (!members.length) continue;
  console.log(`\n${h.name} household — ${world.era.formatMoney(h.funds)}`);
  for (const c of members) {
    const job = c.jobId ? world.era.jobsById[c.jobId].title : c.retired ? 'retired' : '-';
    console.log(`  ${fullName(c).padEnd(22)} ${String(ageLabel(world, c)).padStart(3)}y ${stageOf(world, c).padEnd(6)} mood ${String(moodScore(c)).padStart(3)}  ${job.padEnd(20)} ${c.activity?.label ?? 'idle'}`);
  }
}
const dead = [...world.characters.values()].filter((c) => !c.alive);
if (dead.length) console.log(`\nDeceased: ${dead.map((c) => `${fullName(c)} (${c.causeOfDeath})`).join(', ')}`);
