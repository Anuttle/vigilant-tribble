/**
 * Life stages are era data (a medieval teen is an adult at 16; a modern one
 * at 18), but the logic to read them is shared.
 */
export const STAGE_ORDER = ['baby', 'child', 'teen', 'adult', 'elder'];

export function ageInYears(world, character) {
  const days = world.clock.minutes / 1440 - character.birthDay;
  return days / world.era.daysPerYear;
}

export function ageLabel(world, character) {
  return Math.floor(ageInYears(world, character));
}

export function stageForAge(era, years) {
  let stage = era.lifeStages[0].id;
  for (const s of era.lifeStages) if (years >= s.from) stage = s.id;
  return stage;
}

export function stageOf(world, character) {
  return stageForAge(world.era, ageInYears(world, character));
}

export function isAdultStage(stage) {
  return stage === 'adult' || stage === 'elder';
}

/** Age range (years) of a stage, used when generating people. */
export function stageAgeRange(era, stageId) {
  const i = era.lifeStages.findIndex((s) => s.id === stageId);
  const from = era.lifeStages[i].from;
  const to = era.lifeStages[i + 1]?.from ?? era.lifespan.mean;
  return [from, Math.max(from, to - 1)];
}
