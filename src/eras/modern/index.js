import { defineEra } from '../defineEra.js';
import { names } from './names.js';
import { actions } from './actions.js';
import { events } from './events.js';
import { settlementActions, settlementJobs } from '../../sim/actions/settlement.js';

const WEEKDAYS = [0, 1, 2, 3, 4];
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export const modern = defineEra({
  id: 'modern',
  name: 'Modern Day',
  settingName: 'Maple Hollow',
  startYear: 2026,
  blurb: 'Smartphones, side hustles and Saturday brunch in a small American town.',
  theme: { accent: '#4fc3f7', ground: '#1d2b22', style: 'modern', sky: '#8ec5ff', grass: '#6aa352', trees: 45 },

  daysPerYear: 28,
  lifeStages: [
    { id: 'baby', label: 'Baby', from: 0 },
    { id: 'child', label: 'Child', from: 3 },
    { id: 'teen', label: 'Teen', from: 13 },
    { id: 'adult', label: 'Adult', from: 18 },
    { id: 'elder', label: 'Elder', from: 65 },
  ],
  lifespan: { mean: 82, sd: 8 },
  fertility: { maxAge: 45, chance: 0.5, pregnancyDays: 7 },
  marriage: { marriedChance: 0.6, takeSurname: false },
  retirement: true,
  travel: { minutesPerUnit: 0.45, minimum: 10, mode: 'car & bus' },

  currency: { symbol: '$' },
  economy: { startingFunds: 1500, dailyCostPerPerson: 55, pension: 90 },

  skills: {
    cooking: 'Cooking',
    fitness: 'Fitness',
    charisma: 'Charisma',
    logic: 'Logic',
    creativity: 'Creativity',
  },

  names,

  locations: [
    { id: 'techhub', name: 'Northside Tech Campus', icon: '💻', building: 'office', x: 14, y: 12, tags: ['work'] },
    { id: 'cityhall', name: 'City Hall', icon: '🏛️', building: 'cityHall', x: 36, y: 10, tags: ['work'] },
    { id: 'hospital', name: 'Mercy General Hospital', icon: '🏥', building: 'hospital', x: 60, y: 12, tags: ['work', 'health'] },
    { id: 'school', name: 'Lincoln School', icon: '🏫', building: 'school', x: 86, y: 14, tags: ['school', 'work'] },
    { id: 'cafe', name: 'Bean There Café', icon: '☕', building: 'cafe', x: 26, y: 32, tags: ['food', 'social', 'work'] },
    { id: 'gym', name: 'IronWorks Gym', icon: '🏋️', building: 'gym', x: 46, y: 30, tags: ['fitness', 'work'] },
    { id: 'park', name: 'Riverside Park', icon: '🌳', building: 'park', x: 68, y: 34, tags: ['outdoors', 'social'] },
    { id: 'market', name: 'FreshMart', icon: '🛒', building: 'store', x: 88, y: 38, tags: ['shop', 'work'] },
    { id: 'bar', name: 'The Copper Fox', icon: '🍸', building: 'bar', x: 8, y: 40, tags: ['nightlife', 'food', 'social', 'work'] },
    { id: 'library', name: 'Public Library', icon: '📚', building: 'library', x: 52, y: 46, tags: ['learning', 'work'] },
    { id: 'plaza', name: 'Founders’ Plaza', icon: '🔥', building: 'plaza', x: 34, y: 50, tags: ['gathering'] },
    { id: 'depot', name: 'Town Depot', icon: '📦', building: 'storehouse', x: 71, y: 51, tags: ['storage', 'work'] },
    { id: 'sawmill', name: 'Maple Lumber Mill', icon: '🪚', building: 'sawmill', x: -14, y: 26, tags: ['sawmill', 'work'] },
    { id: 'pines', name: 'Hollow Pines', icon: '🌲', building: 'woodland', x: -15, y: 54, tags: ['timber', 'outdoors'] },
    { id: 'quarry', name: 'Granite Quarry', icon: '⛏️', building: 'quarry', x: 112, y: 22, tags: ['quarry', 'work'] },
    { id: 'farm', name: 'Sunrise Farm', icon: '🌾', building: 'farmland', x: 112, y: 58, tags: ['farm', 'work'] },
  ],
  terrain: { river: [[4, -40], [-3, -14], [-6, 10], [-2, 30], [-3, 52], [0, 74], [-6, 96], [-2, 140]], bridges: [40] },
  homes: { icon: '🏠', building: 'house', buildings: ['house', 'bungalow'], labels: ['House', 'Apartment', 'Townhouse', 'Bungalow'], area: { x: [6, 94], y: [58, 93] } },
  school: { locationId: 'school', hours: [8, 15], days: WEEKDAYS, skill: 'logic' },

  jobs: [
    ...settlementJobs({
      wage: 24,
      skills: { farm: 'fitness', strength: 'fitness', wits: 'logic' },
      places: { farm: 'farm', timber: 'pines', quarry: 'quarry', storage: 'depot', gathering: 'plaza', sawmill: 'sawmill' },
      titles: { guard: 'Town Guard', explorer: 'Trail Explorer' },
    }),
    { id: 'developer', title: 'Software Developer', locationId: 'techhub', wage: 48, skill: 'logic', hours: [9, 17], slots: 3, station: 'workDesk' },
    { id: 'designer', title: 'Graphic Designer', locationId: 'techhub', wage: 36, skill: 'creativity', hours: [10, 18], station: 'workDesk' },
    { id: 'clerk', title: 'City Clerk', locationId: 'cityhall', wage: 26, skill: 'charisma', hours: [8, 16], station: 'serviceCounter' },
    { id: 'nurse', title: 'Nurse', locationId: 'hospital', wage: 38, skill: 'logic', hours: [7, 15], days: [0, 1, 2, 4, 5], slots: 3, station: 'nurseStation' },
    { id: 'doctor', title: 'Doctor', locationId: 'hospital', wage: 75, skill: 'logic', hours: [8, 18], slots: 1, requires: (c) => c.skills.logic >= 3, station: 'workDesk' },
    { id: 'teacher', title: 'Teacher', locationId: 'school', wage: 32, skill: 'charisma', hours: [8, 16], slots: 3, station: 'lectern' },
    { id: 'barista', title: 'Barista', locationId: 'cafe', wage: 16, skill: 'cooking', hours: [6, 14], days: EVERY_DAY, minAge: 16, station: 'serviceCounter' },
    { id: 'bartender', title: 'Bartender', locationId: 'bar', wage: 19, skill: 'charisma', hours: [17, 24], days: [2, 3, 4, 5, 6], station: 'barCounter' },
    { id: 'trainer', title: 'Personal Trainer', locationId: 'gym', wage: 26, skill: 'fitness', hours: [7, 15], station: 'serviceCounter' },
    { id: 'cashier', title: 'Cashier', locationId: 'market', wage: 15, skill: 'charisma', hours: [8, 16], days: EVERY_DAY, minAge: 16, station: 'checkout' },
    { id: 'librarian', title: 'Librarian', locationId: 'library', wage: 24, skill: 'logic', hours: [9, 17], slots: 1, station: 'serviceCounter' },
  ],

  traits: {
    techie: { label: 'Tech-Savvy', affinity: { screens: 8 } },
    influencer: { label: 'Wannabe Influencer', affinity: { screens: 6, social: 4, shopping: 5 } },
  },

  actions: [...actions, ...settlementActions({ chop: 'Fell pines', patrol: 'Walk the beat', farm: 'Harvest the crops' })],
  events,
});
