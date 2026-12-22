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
  repairAction,
  feel,
  ADULTS,
  YOUNG,
} from '../../sim/actions/library.js';
import { addMoodlet } from '../../sim/mood.js';
import { stageOf } from '../../sim/lifeStages.js';
import { applyNeedDeltas } from '../../sim/needs.js';
import { killCharacter } from '../../sim/death.js';
import { settlementActions, settlementJobs } from '../../sim/actions/settlement.js';

const MON_SAT = [0, 1, 2, 3, 4, 5];
const SUNDAY = [6];
const TEEN_UP = ['teen', 'adult', 'elder'];
const everyone = (world, deltas, mood) =>
  world.livingCharacters().forEach((c) => {
    applyNeedDeltas(c, deltas);
    if (mood) addMoodlet(world, c, mood);
  });
const skill = (c, id) => c.skills[id] ?? 0;
const earn = (ctx, amount) => {
  if (ctx.household) ctx.household.funds += amount;
  return ctx.world.era.formatMoney(amount);
};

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
    { id: 'fields', name: 'Common Fields', icon: '🌾', building: 'farmland', x: 88, y: 44, tags: ['work', 'outdoors', 'farm'] },
    { id: 'forest', name: 'Hollow Wood', icon: '🌲', building: 'woodland', x: 70, y: 50, tags: ['forage', 'outdoors', 'timber'] },
    { id: 'river', name: 'Riverbank', icon: '🏞️', building: 'riverbank', x: 6, y: 74, tags: ['bathing', 'outdoors'] },
    { id: 'green', name: 'Village Green', icon: '🔥', building: 'plaza', x: 34, y: 52, tags: ['gathering'] },
    { id: 'barn', name: 'Tithe Barn', icon: '📦', building: 'storehouse', x: 53, y: 50, tags: ['storage', 'work'] },
    { id: 'sawpit', name: 'Sawyers’ Mill', icon: '🪚', building: 'sawmill', x: 106, y: 26, tags: ['sawmill', 'work'] },
    { id: 'quarry', name: 'Greystone Quarry', icon: '⛏️', building: 'quarry', x: -15, y: 54, tags: ['quarry', 'work'] },
  ],
  terrain: { river: [[8, -40], [1, -14], [-3, 10], [3, 38], [0, 56], [5, 74], [-2, 96], [3, 140]], bridges: [54] },
  homes: { icon: '🛖', building: 'cottage', buildings: ['cottage', 'longhouse', 'croft'], labels: ['Cottage', 'Croft', 'Hut', 'Longhouse'], area: { x: [18, 94], y: [60, 93] } },
  school: null,

  jobs: [
    ...settlementJobs({
      wage: 0.95,
      minAge: 12,
      skills: { farm: 'farming', strength: 'fitness', wits: 'letters' },
      places: { farm: 'fields', timber: 'forest', quarry: 'quarry', storage: 'barn', gathering: 'green', sawmill: 'sawpit' },
      titles: { lumberjack: 'Woodcutter', quarryman: 'Quarryman', builder: 'Carpenter', guard: 'Watchman', explorer: 'Pathfinder' },
      hours: [6, 16],
    }),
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
    ...settlementActions({ chop: 'Fell timber', farm: 'Work the strips', mine: 'Quarry stone', patrol: 'Keep the watch', explore: 'Walk the wilds', campfire: 'Sit round the bonfire', festival: 'Make merry on the green' }),
    // needs
    sleepAction({ label: 'Sleep' }),
    napAction({ label: 'Doze by the hearth' }),
    mealAction({
      id: 'pottage',
      label: 'Cook pottage',
      stages: TEEN_UP,
      duration: 60,
      cost: 0.3,
      hunger: 45,
      skill: 'cooking',
      objects: ['hearth'],
      outcomes: [
        {
          chance: ({ actor }) => Math.max(0.04, 0.3 - skill(actor, 'cooking') * 0.05),
          mood: feel('embarrassed', 'Scorched the pottage', -6, 4),
          apply: ({ actor }) => {
            applyNeedDeltas(actor, { hunger: -15 });
            return `${actor.firstName} scorched the pottage. The whole cottage smells of it.`;
          },
        },
        { chance: ({ actor }) => skill(actor, 'cooking') / 10, mood: feel('happy', 'Hearty pottage', 6, 5), shared: feel('happy', 'Hearty pottage', 3, 4) },
      ],
    }),
    mealAction({ id: 'bread', label: 'Eat bread and cheese', duration: 20, hunger: 32 }),
    mealAction({
      id: 'tavernMeal',
      label: 'Eat and drink at the tavern',
      where: 'food',
      duration: 60,
      cost: 3,
      hunger: 45,
      hours: [10, 23],
      stages: TEEN_UP,
      extraNeeds: { social: 15, fun: 10 },
      outcomes: [
        { chance: 0.12, mood: feel('uncomfortable', 'Sour ale', -5, 4) },
        { chance: 1, mood: feel('happy', 'Good ale and company', 5, 4) },
      ],
    }),
    mealAction({ id: 'forage', label: 'Forage for berries and mushrooms', where: 'forage', duration: 90, hunger: 25, hours: [6, 19], extraNeeds: { energy: -10, fun: 5 }, tags: ['outdoors'] }),
    hygieneAction({
      id: 'riverBath',
      label: 'Bathe in the river',
      where: 'bathing',
      duration: 45,
      hygiene: 85,
      hours: [8, 19],
      extraNeeds: { fun: 5 },
      mood: ({ world }) => (world.clock.season === 'Winter' ? feel('uncomfortable', 'Freezing river', -6, 3) : feel('energized', 'Refreshing dip', 5, 3)),
    }),
    hygieneAction({ id: 'basin', label: 'Wash at the basin', duration: 15, hygiene: 35 }),
    ...babyActions({ fed: 'Be nursed', play: 'Play with a wooden rattle' }),

    // faith & pastimes
    activityAction({ id: 'pray', label: 'Pray', where: 'home', duration: 30, needs: { fun: 3 }, skills: { faith: 0.4 }, tags: ['faith', 'calming'], mood: feel('calm', 'Prayed', 4, 4) }),
    activityAction({
      id: 'confess',
      label: 'Confess your sins',
      where: 'worship',
      duration: 30,
      hours: [7, 18],
      stages: TEEN_UP,
      objects: ['shrine'],
      skills: { faith: 0.3 },
      tags: ['faith', 'calming'],
      score: ({ actor }) => ((actor.moodlets ?? []).some((m) => m.emotion === 'tense' || m.emotion === 'angry') ? 4 : -8),
      complete: ({ actor }) => {
        actor.moodlets = (actor.moodlets ?? []).filter((m) => m.emotion !== 'tense' && m.emotion !== 'angry');
        return `${actor.firstName} confessed to the priest and felt lighter.`;
      },
      mood: feel('calm', 'Absolved', 10, 12),
    }),
    activityAction({
      id: 'candle',
      label: 'Light a candle for the departed',
      where: 'worship',
      duration: 20,
      cost: 0.2,
      objects: ['shrine'],
      tags: ['faith'],
      available: ({ world, actor }) => Object.keys(actor.relationships).some((id) => world.getCharacter(id)?.alive === false) || 'no one to remember',
      score: () => -2,
      mood: [feel('sad', 'Remembering the departed', -3, 4), feel('calm', 'Lit a candle', 6, 6)],
    }),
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
      mood: feel('calm', 'Sunday Mass', 7, 10),
    }),
    activityAction({
      id: 'dice',
      label: 'Play dice at the tavern',
      where: 'nightlife',
      duration: 90,
      cost: 1,
      hours: [12, 23],
      stages: TEEN_UP,
      objects: ['tavernTable'],
      needs: { fun: 35, social: 15 },
      tags: ['gambling'],
      outcomes: [
        { chance: 0.4, mood: feel('confident', 'Lucky throw!', 8, 4), apply: (ctx) => `${ctx.actor.firstName} won ${earn(ctx, 3)} at dice.` },
        { chance: 1, mood: feel('angry', 'Lost at dice', -6, 4), text: ({ actor }) => `${actor.firstName} lost a penny at dice.` },
      ],
    }),
    activityAction({
      id: 'lute',
      label: 'Play the lute',
      where: 'here',
      duration: 60,
      objects: ['hearth', 'bench', 'armchair'],
      needs: { fun: 25 },
      skills: { music: 0.8 },
      tags: ['art', 'skill'],
      outcomes: [
        { chance: ({ actor }) => Math.max(0, 0.4 - skill(actor, 'music') * 0.07), mood: feel('embarrassed', 'Out of tune', -4, 3), shared: feel('uncomfortable', 'Terrible lute playing', -3, 2) },
        { chance: 1, mood: feel('inspired', 'Sweet music', 6, 4), shared: feel('happy', 'Music by the fire', 4, 4) },
      ],
    }),
    activityAction({ id: 'warmUp', label: 'Warm yourself by the fire', duration: 30, objects: ['hearth'], needs: { energy: 6, fun: 6 }, tags: ['rest', 'calming'], mood: ({ world }) => feel('calm', world.clock.season === 'Winter' ? 'Toasty by the fire' : 'By the fire', world.clock.season === 'Winter' ? 8 : 4, 4), score: ({ world }) => (world.clock.season === 'Winter' ? 4 : -4) }),
    activityAction({
      id: 'spinWool',
      label: 'Spin wool to sell',
      category: 'work',
      duration: 120,
      stages: [...TEEN_UP],
      objects: ['spinningWheel'],
      needs: { fun: -6, energy: -6 },
      tags: ['work', 'family'],
      score: ({ household }) => ((household?.funds ?? 0) < 20 ? 8 : -4),
      mood: feel('focused', 'Steady spinning', 3, 3),
      complete: (ctx) => `${ctx.actor.firstName} spun wool for market (${earn(ctx, 0.8)}).`,
    }),
    activityAction({
      id: 'countSavings',
      label: 'Count your savings',
      duration: 15,
      stages: ADULTS,
      objects: ['chest'],
      tags: ['gambling'],
      score: () => -6,
      mood: ({ household }) => ((household?.funds ?? 0) < 15 ? feel('tense', 'Worried about money', -6, 6) : feel('calm', 'A tidy nest egg', 5, 6)),
    }),
    activityAction({ id: 'putOnBest', label: 'Put on your Sunday best', duration: 20, objects: ['chest'], needs: { fun: 6 }, mood: feel('confident', 'Dressed in your best', 5, 8), score: ({ clock }) => (clock.dayOfWeek === 6 ? 2 : -8) }),
    activityAction({
      id: 'tendAnimals',
      label: 'Tend the animals',
      category: 'needs',
      duration: 45,
      stages: [...YOUNG, ...ADULTS],
      objects: ['trough', 'hayPile'],
      needs: { fun: -4, hygiene: -15 },
      skills: { farming: 0.3 },
      tags: ['family', 'chores'],
      score: () => 0,
      mood: feel('calm', 'Content beasts', 3, 4),
      complete: (ctx) => `${ctx.actor.firstName} fed and watered the animals (${earn(ctx, 0.3)} in eggs and milk).`,
    }),
    activityAction({
      id: 'fish',
      label: 'Fish in the river',
      where: 'bathing',
      duration: 90,
      hours: [6, 19],
      objects: ['shallows'],
      needs: { fun: 15, energy: -5 },
      skills: { farming: 0.2 },
      tags: ['outdoors', 'calming'],
      outcomes: [
        { chance: 0.55, mood: feel('happy', 'Caught a fat trout', 6, 4), apply: (ctx) => { applyNeedDeltas(ctx.actor, { hunger: 25 }); return `${ctx.actor.firstName} caught a fish and sold the rest (${earn(ctx, 0.5)}).`; } },
        { chance: 1, mood: feel('bored', 'Nothing biting', -3, 3) },
      ],
    }),
    activityAction({ id: 'skipStones', label: 'Skip stones', where: 'bathing', duration: 20, hours: [7, 20], objects: ['shallows'], needs: { fun: 15 }, tags: ['outdoors', 'play'], mood: feel('playful', 'Seven skips!', 4, 2) }),
    activityAction({ id: 'pickFlowers', label: 'Pick wildflowers', where: 'outdoors', duration: 30, hours: [7, 19], objects: ['lawn'], needs: { fun: 12 }, tags: ['outdoors', 'art'], mood: ({ world }) => (world.clock.season === 'Winter' ? feel('sad', 'Nothing in bloom', -2, 2) : feel('happy', 'A posy of wildflowers', 5, 6)) }),
    activityAction({
      id: 'firewood',
      label: 'Gather firewood',
      category: 'needs',
      where: 'forage',
      duration: 60,
      hours: [6, 18],
      stages: TEEN_UP,
      objects: ['clearing'],
      needs: { energy: -12, fun: -3 },
      skills: { fitness: 0.4 },
      tags: ['chores', 'outdoors'],
      mood: ({ world }) => feel('energized', 'Wood for the fire', world.clock.season === 'Winter' ? 6 : 3, 4),
      complete: (ctx) => `${ctx.actor.firstName} gathered firewood (${earn(ctx, 0.3)} saved).`,
    }),
    activityAction({
      id: 'haggle',
      label: 'Haggle at the stalls',
      where: 'shop',
      duration: 40,
      hours: [7, 17],
      stages: TEEN_UP,
      objects: ['stall'],
      needs: { fun: 12, social: 10 },
      skills: { charisma: 0.3 },
      tags: ['shopping'],
      outcomes: [
        { chance: ({ actor }) => 0.35 + skill(actor, 'charisma') * 0.06, mood: feel('confident', 'Drove a hard bargain', 6, 4), apply: (ctx) => `${ctx.actor.firstName} got a bargain at the market (saved ${earn(ctx, 0.6)}).` },
        { chance: 1, mood: feel('angry', 'Swindled', -5, 4), apply: (ctx) => `${ctx.actor.firstName} was swindled by a merchant (lost ${earn(ctx, -0.4)}).` },
      ],
    }),
    repairAction({ id: 'mend', label: 'Mend it', skill: 'smithing', duration: 60 }),
    activityAction({ id: 'ballads', label: 'Sing ballads at the tavern', where: 'nightlife', duration: 60, hours: [16, 23], stages: TEEN_UP, needs: { fun: 20, social: 25 }, skills: { music: 0.4, charisma: 0.2 }, tags: ['art', 'social'] }),
    activityAction({
      id: 'archery',
      label: 'Practice archery',
      where: 'outdoors',
      duration: 60,
      hours: [7, 19],
      stages: TEEN_UP,
      needs: { fun: 15, energy: -15, hygiene: -10 },
      skills: { fitness: 0.8 },
      tags: ['fitness', 'skill'],
      outcomes: [
        { chance: ({ actor }) => 0.1 + skill(actor, 'fitness') * 0.05, mood: feel('confident', 'Bullseye!', 7, 4) },
        { chance: 1, mood: feel('energized', 'Good practice', 4, 3) },
      ],
    }),
    activityAction({ id: 'stories', label: 'Tell stories by the hearth', where: 'home', duration: 60, needs: { fun: 20, social: 10 }, mood: feel('happy', 'Tales by the fire', 4, 4), shared: feel('happy', 'Tales by the fire', 4, 4) }),
    activityAction({ id: 'letters', label: 'Study letters with the priest', where: 'learning', duration: 90, hours: [9, 17], needs: { fun: -5 }, skills: { letters: 0.8 }, tags: ['learning', 'skill'] }),
    activityAction({ id: 'wanderMarket', label: 'Wander the market', where: 'shop', duration: 60, hours: [7, 17], needs: { fun: 15, social: 15 }, tags: ['shopping'], mood: feel('happy', 'Market-day bustle', 4, 3) }),
    activityAction({ id: 'playMud', label: 'Play in the mud', where: 'outdoors', duration: 60, hours: [7, 19], stages: ['child'], needs: { fun: 40, social: 10, hygiene: -35, energy: -10 }, tags: ['play'], mood: feel('playful', 'Mud fight!', 7, 4) }),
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
      mood: feel('uncomfortable', 'Endless chores', -2, 2),
      shared: feel('happy', 'A tidy home', 3, 8),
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
        compliment: { label: 'Pay a compliment' },
        gift: { label: 'Give a small gift', cost: 1, successText: ({ actor, target }) => `${actor.firstName} gave ${target.firstName} a carved trinket. ${target.firstName} was touched.` },
        boardGame: { label: 'Play nine men’s morris' },
        danceTogether: { label: 'Dance a carole' },
        helpHomework: { label: 'Teach your letters', stages: ADULTS, targetStages: YOUNG },
        bedtimeStory: { label: 'Tell a bedtime tale' },
        playWithChild: { label: 'Play hoodman-blind' },
        cuddle: { label: 'Snuggle' },
      },
    }),
    interaction({
      id: 'gossip',
      label: 'Gossip about the lord',
      duration: 30,
      tags: ['humor'],
      friendship: [4, 9],
      needs: { social: 25, fun: 10 },
      mood: feel('playful', 'Juicy gossip', 4, 3),
      targetMood: feel('playful', 'Juicy gossip', 4, 3),
      successText: ({ actor, target }) => `${actor.firstName} and ${target.firstName} traded juicy gossip about the lord of the manor.`,
    }),
    interaction({
      id: 'buyRound',
      label: 'Buy a round of ale',
      cost: 0.6,
      duration: 30,
      hours: [12, 23],
      stages: TEEN_UP,
      targetStages: TEEN_UP,
      objects: ['serviceCounter', 'tavernTable'],
      tags: ['nightlife', 'kindness'],
      baseChance: 0.9,
      friendship: [5, 9],
      needs: { social: 20, fun: 15 },
      targetNeeds: { social: 15, fun: 15 },
      mood: feel('confident', 'Stood a round', 4, 3),
      targetMood: feel('happy', 'Free ale', 5, 3),
      successText: ({ actor, target }) => `${actor.firstName} bought ${target.firstName} a mug of ale.`,
    }),
    interaction({
      id: 'armWrestle',
      label: 'Arm-wrestle',
      duration: 15,
      stages: TEEN_UP,
      targetStages: TEEN_UP,
      objects: ['tavernTable', 'diningTable', 'longTable'],
      tags: ['fitness', 'play'],
      always: true,
      friendship: [1, 4],
      needs: { fun: 20, social: 10, energy: -5 },
      targetNeeds: { fun: 15, social: 10 },
      skills: { fitness: 0.2 },
      onSuccess: ({ world, actor, target, rng }) => {
        const actorWins = rng.chance(0.5 + (skill(actor, 'fitness') - skill(target, 'fitness')) / 12);
        const [winner, loser] = actorWins ? [actor, target] : [target, actor];
        addMoodlet(world, winner, feel('confident', 'Won the arm-wrestle', 7, 4));
        addMoodlet(world, loser, feel('embarrassed', 'Lost the arm-wrestle', -5, 3));
        return `${winner.firstName} beat ${loser.firstName} at arm-wrestling.`;
      },
    }),
  ],

  events: [
    {
      id: 'plague',
      icon: '☠️',
      chancePerDay: 0.006,
      apply: ({ world, rng }) => {
        const victims = world.livingCharacters().filter((c) => rng.chance(stageOf(world, c) === 'elder' ? 0.3 : 0.1));
        victims.forEach((c) => {
          applyNeedDeltas(c, { energy: -60, fun: -40 });
          addMoodlet(world, c, feel('uncomfortable', 'Stricken with fever', -15, 72));
        });
        world.livingCharacters().forEach((c) => addMoodlet(world, c, feel('tense', 'Fear of the pestilence', -8, 72)));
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
        everyone(world, { hunger: 20, fun: 10 }, feel('happy', 'Bountiful harvest', 8, 24));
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
        everyone(world, { fun: 25, social: 20, hunger: 25 }, feel('happy', 'Feast day', 10, 24));
        return 'A feast day! The whole village gathers on the green to eat, dance and drink.';
      },
    },
    {
      id: 'winter',
      icon: '❄️',
      chancePerDay: 0.1,
      condition: ({ world }) => world.clock.season === 'Winter',
      apply: ({ world }) => {
        everyone(world, { energy: -20, hunger: -15 }, feel('uncomfortable', 'Bitter frost', -6, 24));
        return 'A bitter frost grips Oakhurst. Villagers huddle around their hearths.';
      },
    },
  ],
});
