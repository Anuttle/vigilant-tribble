import { ageInYears } from './lifeStages.js';
import { fullName, remember } from './character.js';

/** Job helpers shared by every era. Jobs themselves are era data. */

/** "a Teacher", "an Apprentice Smith". */
export function withArticle(title) {
  return `${/^[aeiou]/i.test(title) ? 'an' : 'a'} ${title}`;
}

export function jobHolders(world, jobId) {
  return world.livingCharacters().filter((c) => c.jobId === jobId);
}

export function openJobs(world, character) {
  const age = ageInYears(world, character);
  return world.era.jobs.filter(
    (job) => age >= job.minAge && jobHolders(world, job.id).length < job.slots && (job.requires?.(character, world) ?? true),
  );
}

export function isShiftTime(world, job) {
  return job.days.includes(world.clock.dayOfWeek) && world.clock.isWithin(job.hours);
}

export function minutesLeftInShift(world, job) {
  return world.clock.minutesUntilHour(job.hours[1] % 24);
}

export function hourlyPay(job, character) {
  return job.wage * (1 + (character.skills[job.skill] ?? 0) / 20);
}

export function assignJob(world, character, job) {
  character.jobId = job.id;
  character.retired = false;
  const place = world.locations.get(job.locationId)?.name ?? 'town';
  remember(world, character, `Started working as ${withArticle(job.title)} at ${place}.`);
  world.record(`${fullName(character)} got a job as ${withArticle(job.title)} at ${place}.`, {
    characters: [character.id],
    importance: 'major',
    kind: 'career',
  });
}

export function leaveJob(world, character, verb = 'quit') {
  const job = world.era.jobsById[character.jobId];
  if (!job) return;
  character.jobId = null;
  remember(world, character, `${verb === 'retired' ? 'Retired' : 'Left the job'} as ${withArticle(job.title)}.`);
  world.record(`${fullName(character)} ${verb} ${verb === 'retired' ? 'from being' : 'the job as'} ${withArticle(job.title)}.`, {
    characters: [character.id],
    importance: 'major',
    kind: 'career',
  });
}
