import { defineEra } from '../defineEra.js';
import {
  sleepAction,
  napAction,
  mealAction,
  hygieneAction,
  activityAction,
  babyActions,
  workAction,
  findJobAction,
  quitJobAction,
  standardSocialActions,
  interaction,
  defineAction,
  ADULTS,
  YOUNG,
} from '../../sim/actions/library.js';
import { stageOf } from '../../sim/lifeStages.js';
import { applyNeedDeltas } from '../../sim/needs.js';
import { killCharacter } from '../../sim/death.js';

const MON_SAT = [0, 1, 2, 3, 4, 5];
const SUNDAY = [6];
const TEEN_UP = ['teen', 'adult', 'elder'];
const everyone = (world, deltas) => world.livingCharacters().forEach((c) => applyNeedDeltas(c, deltas));

export const medieval = defineEra({
  id: 'medieval',
  name: 'Medieval England',
  settingName: 'Oakhurst',
  startYear: 1350,
  blurb: 'Fields, feast days and the ever-present fear of pestilence in an English village.',
  theme: { accent: '#e0b15b', ground: '#2b2618', style: 'medieval', sky: '#a9c8e8', grass: '#7a9a48', trees: 110 },

  daysPerYear: 28,
  lifeStages: [
    { id: 'baby', label: 'Babe', from: 0 },
    { id: 'child', label: 'Child', from: 2 },
    { id: 'teen', label: 'Youth', from: 12 },
    { id: 'adult', label: 'Adult', from: 16 },
    { id: 'elder', label: 'Elder', from: 45 },
  ],
  lifespan: { mean: 58, sd: 12 },
  fertility: { maxAge: 40, chance: 0.55, pregnancyDays: 7 },
  marriage: { marriedChance: 0.95, takeSurname: true },
  retirement: false,
  travel: { minutesPerUnit: 1.1, minimum: 10, mode: 'on foot' },
  needDecay: { hygiene: 0.8 },

  currency: { symbol: 'd', suffix: true, decimals: 1 },
  economy: { startingFunds: 60, dailyCostPerPerson: 1.5, pension: 0 },

  skills: {
    cooking: 'Cooking',
    fitness: 'Strength',
    charisma: 'Charisma',
    farming: 'Husbandry',
    smithing: 'Smithing',
    faith: 'Faith',
    letters: 'Letters',
    music: 'Music',
  },

  names: {
    female: ['Agnes', 'Alice', 'Joan', 'Matilda', 'Isabel', 'Margery', 'Cecily', 'Emma', 'Beatrice', 'Edith', 'Maud', 'Avice', 'Juliana', 'Rose'],
    male: ['John', 'William', 'Thomas', 'Richard', 'Robert', 'Walter', 'Hugh', 'Geoffrey', 'Henry', 'Roger', 'Ralph', 'Simon', 'Adam', 'Gilbert'],
    surnames: ['Smith', 'Miller', 'Baker', 'Fletcher', 'Cooper', 'Thatcher', 'Wright', 'Carter', 'Shepherd', 'Ward', 'Fisher', 'Tanner', 'Mason', 'Atwood', 'Brewer'],
  },

  locations: [
    { id: 'manor', name: 'Oakhurst Manor', icon: '🏰', building: 'manor', x: 50, y: 8, tags: ['work'] },
    { id: 'church', name: "St. Edmund's Church", icon: '⛪', building: 'church', x: 20, y: 14, tags: ['worship', 'learning', 'social', 'work'] },
    { id: 'tavern', name: "The Boar's Head", icon: '🍺', building: 'tavern', x: 80, y: 18, tags: ['food', 'nightlife', 'social', 'work'] },
    { id: 'smithy', name: 'The Smithy', icon: '⚒️', building: 'smithy', x: 36, y: 34, tags: ['work'] },
    { id: 'market', name: 'Market Square', icon: '🧺', building: 'marketSquare', x: 58, y: 30, tags: ['shop', 'social', 'work'] },
    { id: 'mill', name: 'Water Mill', icon: '🌀', building: 'mill', x: 8, y: 38, tags: ['work'] },
    { id: 'fields', name: 'Common Fields', icon: '🌾', building: 'farmland', x: 88, y: 44, tags: ['work', 'outdoors'] },
    { id: 'forest', name: 'Hollow Wood', icon: '🌲', building: 'woodland', x: 70, y: 50, tags: ['forage', 'outdoors'] },
    { id: 'river', name: 'Riverbank', icon: '🏞️', building: 'riverbank', x: 6, y: 74, tags: ['bathing', 'outdoors'] },
  ],
  homes: { icon: '🛖', building: 'cottage', buildings: ['cottage', 'longhouse', 'croft'], labels: ['Cottage', 'Croft', 'Hut', 'Longhouse'], area: { x: [18, 94], y: [60, 93] } },
  school: null,

  jobs: [
    { id: 'farmer', title: 'Farmer', locationId: 'fields', wage: 0.9, skill: 'farming', hours: [6, 16], days: MON_SAT, slots: 6, minAge: 12, station: 'cropRows' },
    { id: 'blacksmith', title: 'Blacksmith', locationId: 'smithy', wage: 1.5, skill: 'smithing', hours: [7, 17], days: MON_SAT, slots: 1, station: 'anvil' },
    { id: 'apprentice', title: 'Apprentice Smith', locationId: 'smithy', wage: 0.4, skill: 'smithing', hours: [7, 17], days: MON_SAT, slots: 1, minAge: 12, station: 'anvil' },
    { id: 'miller', title: 'Miller', locationId: 'mill', wage: 1.2, skill: 'farming', hours: [6, 16], days: MON_SAT, slots: 1, station: 'millstone' },
    { id: 'taverner', title: 'Alewife', locationId: 'tavern', wage: 1.0, skill: 'cooking', hours: [12, 21], days: [0, 1, 2, 3, 4, 5, 6], station: 'serviceCounter' },
    { id: 'priest', title: 'Parish Priest', locationId: 'church', wage: 1.2, skill: 'faith', hours: [6, 14], days: [0, 1, 2, 3, 4, 5, 6], slots: 1, station: 'altar' },
    { id: 'steward', title: 'Steward', locationId: 'manor', wage: 2.0, skill: 'letters', hours: [8, 17], days: MON_SAT, slots: 1, requires: (c) => c.skills.letters >= 2, station: 'writingDesk' },
    { id: 'servant', title: 'Manor Servant', locationId: 'manor', wage: 0.6, skill: 'cooking', hours: [7, 16], days: MON_SAT, slots: 3, minAge: 12, station: 'workTable' },
    { id: 'merchant', title: 'Merchant', locationId: 'market', wage: 1.4, skill: 'charisma', hours: [7, 17], days: MON_SAT, station: 'stall' },
  ],

  traits: {
    pious: { label: 'Pious', affinity: { faith: 12, gambling: -8 } },
    greedy: { label: 'Greedy', affinity: { work: 5, gambling: 6, kindness: -4 } },
  },

  actions: [
    // needs
    sleepAction({ label: 'Sleep on a straw mattress' }),
    napAction({ label: 'Doze by the hearth' }),
    mealAction({ id: 'pottage', label: 'Cook pottage', stages: TEEN_UP, duration: 60, cost: 0.3, hunger: 45, skill: 'cooking' }),
    mealAction({ id: 'bread', label: 'Eat bread and cheese', duration: 20, hunger: 32 }),
    mealAction({ id: 'tavernMeal', label: 'Eat and drink at the tavern', where: 'food', duration: 60, cost: 3, hunger: 45, hours: [10, 23], stages: TEEN_UP, extraNeeds: { social: 15, fun: 10 } }),
    mealAction({ id: 'forage', label: 'Forage for berries and mushrooms', where: 'forage', duration: 90, hunger: 25, hours: [6, 19], extraNeeds: { energy: -10, fun: 5 }, tags: ['outdoors'] }),
    hygieneAction({ id: 'riverBath', label: 'Bathe in the river', where: 'bathing', duration: 45, hygiene: 85, hours: [8, 19], extraNeeds: { fun: 5 } }),
    hygieneAction({ id: 'basin', label: 'Wash at the basin', duration: 15, hygiene: 35 }),
    ...babyActions({ fed: 'Be nursed', play: 'Play with a wooden rattle' }),

    // faith & pastimes
    activityAction({ id: 'pray', label: 'Pray', where: 'home', duration: 30, needs: { fun: 3 }, skills: { faith: 0.4 }, tags: ['faith'] }),
    activityAction({
      id: 'mass',
      label: 'Attend Mass',
      where: 'worship',
      duration: 90,
      days: SUNDAY,
      hours: [7, 12],
      needs: { social: 25, fun: 5 },
      skills: { faith: 0.6 },
      tags: ['faith', 'social'],
      score: () => 25,
    }),
    activityAction({ id: 'dice', label: 'Play dice at the tavern', where: 'nightlife', duration: 90, cost: 1, hours: [12, 23], stages: TEEN_UP, needs: { fun: 35, social: 15 }, tags: ['gambling'] }),
    activityAction({ id: 'lute', label: 'Play the lute', where: 'home', duration: 60, needs: { fun: 25 }, skills: { music: 0.8 }, tags: ['art', 'skill'] }),
    activityAction({ id: 'ballads', label: 'Sing ballads at the tavern', where: 'nightlife', duration: 60, hours: [16, 23], stages: TEEN_UP, needs: { fun: 20, social: 25 }, skills: { music: 0.4, charisma: 0.2 }, tags: ['art', 'social'] }),
    activityAction({ id: 'archery', label: 'Practice archery', where: 'outdoors', duration: 60, hours: [7, 19], stages: TEEN_UP, needs: { fun: 15, energy: -15, hygiene: -10 }, skills: { fitness: 0.8 }, tags: ['fitness', 'skill'] }),
    activityAction({ id: 'stories', label: 'Tell stories by the hearth', where: 'home', duration: 60, needs: { fun: 20, social: 10 } }),
    activityAction({ id: 'letters', label: 'Study letters with the priest', where: 'learning', duration: 90, hours: [9, 17], needs: { fun: -5 }, skills: { letters: 0.8 }, tags: ['learning', 'skill'] }),
    activityAction({ id: 'wanderMarket', label: 'Wander the market', where: 'shop', duration: 60, hours: [7, 17], needs: { fun: 15, social: 15 }, tags: ['shopping'] }),
    activityAction({ id: 'playMud', label: 'Play in the mud', where: 'outdoors', duration: 60, hours: [7, 19], stages: ['child'], needs: { fun: 40, social: 10, hygiene: -35, energy: -10 } }),
    defineAction({
      id: 'chores',
      label: 'Do chores',
      category: 'work',
      where: 'home',
      duration: 60,
      stages: [...YOUNG, ...ADULTS],
      needs: { fun: -8, energy: -10 },
      skills: { farming: 0.2, cooking: 0.1 },
      tags: ['family'],
      score: ({ stage, clock }) => (YOUNG.includes(stage) && clock.isWithin([7, 17]) ? 10 : -6),
      complete: ({ household, actor }) => {
        if (household) household.funds += 0.5;
        return `${actor.firstName} helped with chores around the house.`;
      },
    }),

    // work
    workAction({ label: 'Go to work' }),
    findJobAction({ label: 'Seek work at the market', where: 'shop' }),
    quitJobAction({ label: 'Leave your trade' }),

    // social
    ...standardSocialActions({
      overrides: {
        joke: { label: 'Share a jest' },
        deepTalk: { label: 'Share confidences' },
        date: { label: 'Court' },
        propose: { label: 'Ask for a hand in marriage' },
        breakUp: { label: 'End the courtship' },
      },
    }),
    interaction({
      id: 'gossip',
      label: 'Gossip about the lord',
      duration: 30,
      tags: ['humor'],
      friendship: [4, 9],
      needs: { social: 25, fun: 10 },
      successText: ({ actor, target }) => `${actor.firstName} and ${target.firstName} traded juicy gossip about the lord of the manor.`,
    }),
    interaction({
      id: 'gift',
      label: 'Give a small gift',
      cost: 1,
      tags: ['kindness'],
      friendship: [8, 14],
      baseChance: 0.9,
      successText: ({ actor, target }) => `${actor.firstName} gave ${target.firstName} a carved trinket. ${target.firstName} was touched.`,
    }),
  ],

  events: [
    {
      id: 'plague',
      icon: '☠️',
      chancePerDay: 0.006,
      apply: ({ world, rng }) => {
        const victims = world.livingCharacters().filter((c) => rng.chance(stageOf(world, c) === 'elder' ? 0.3 : 0.1));
        victims.forEach((c) => applyNeedDeltas(c, { energy: -60, fun: -40 }));
        const dead = victims.filter(() => rng.chance(0.35));
        dead.forEach((c) => killCharacter(world, c, 'the pestilence'));
        return `The pestilence has come to Oakhurst. ${victims.length} fell ill${dead.length ? ` and ${dead.length} perished` : ''}.`;
      },
    },
    {
      id: 'harvest',
      icon: '🌾',
      chancePerDay: 0.15,
      condition: ({ world }) => world.clock.season === 'Autumn',
      apply: ({ world }) => {
        const farmers = world.livingCharacters().filter((c) => c.jobId === 'farmer' || c.jobId === 'miller');
        farmers.forEach((c) => (world.householdOf(c).funds += 6));
        everyone(world, { hunger: 20, fun: 10 });
        return `A bountiful harvest! Farming families earn extra (+${world.era.formatMoney(6)}).`;
      },
    },
    {
      id: 'taxes',
      icon: '📜',
      chancePerDay: 0.03,
      apply: ({ world }) => {
        for (const h of world.households.values()) if (h.funds > 0) h.funds *= 0.9;
        return "The lord's steward came to collect the tithe. Every household paid a tenth of its savings.";
      },
    },
    {
      id: 'feast',
      icon: '🍖',
      chancePerDay: 0.2,
      condition: ({ world }) => world.clock.dayOfWeek === 6,
      apply: ({ world }) => {
        everyone(world, { fun: 25, social: 20, hunger: 25 });
        return 'A feast day! The whole village gathers on the green to eat, dance and drink.';
      },
    },
    {
      id: 'winter',
      icon: '❄️',
      chancePerDay: 0.1,
      condition: ({ world }) => world.clock.season === 'Winter',
      apply: ({ world }) => {
        everyone(world, { energy: -20, hunger: -15 });
        return 'A bitter frost grips Oakhurst. Villagers huddle around their hearths.';
      },
    },
  ],
});
