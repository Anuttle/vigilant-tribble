/**
 * Furniture kinds: what a piece is *for* and where people stand, sit or lie
 * around it. Building layouts (types.js) place furniture by kind; the
 * simulation assigns people to seats (interiors.js) and any renderer draws
 * them from the same seat geometry, so the rules live in one place.
 *
 * Fields
 *   label     shown in the inspector ("at the stove")
 *   size      [width, depth] footprint in metres; the front faces +z
 *   height    top surface (beds, tables) in metres
 *   seats     places for ordinary users
 *   staff     extra places reserved for people working there (behind it)
 *   layout    where the ordinary seats are:
 *               'front'  standing or sitting in front (desk, stove, shelf)
 *               'on'     on top of it (bed, sofa-like but lying)
 *               'row'    sitting along it (bench, sofa, pew)
 *               'around' around a table
 *               'spread' scattered across an area (playmat, crop rows)
 *   pose      'sit' | 'lie' | 'stand' | 'work' | 'walk' for ordinary seats
 *   staffPose pose for staff seats (default 'work')
 *   seatY     seat height when sitting (default 0.45)
 *   chairs    draw chairs/stools for 'front'/'around' sitters
 *   uses      action ids or action tags this piece serves (ids score higher)
 *   fallback  uses that only apply when nothing better is free
 *   stages    only these life stages may use it (e.g. cribs)
 *   comfort   -2..2: how good it is to sleep or sit on (moods after sleeping)
 *   breakable wears out with use at home and then needs repairing
 *   breakChance  per use (default 0.015)
 *   useVia    kinds used to sit while using this (a TV is watched from the sofa)
 */
export const FURNITURE = {
  // ---- sleeping
  bed: { label: 'the bed', size: [1.8, 2.1], height: 0.5, seats: 2, layout: 'on', pose: 'lie', uses: ['sleep', 'nap', 'passOut', 'tryForBaby'] , comfort: 2 },
  singleBed: { label: 'a bed', size: [1, 2], height: 0.45, seats: 1, layout: 'on', pose: 'lie', uses: ['sleep', 'nap', 'passOut'] , comfort: 1 },
  crib: { label: 'the crib', size: [0.8, 1.2], height: 0.6, seats: 1, layout: 'on', pose: 'lie', uses: ['sleep', 'nap', 'passOut'], stages: ['baby'] , comfort: 1 },
  pallet: { label: 'a straw pallet', size: [1.8, 2], height: 0.12, seats: 2, layout: 'on', pose: 'lie', uses: ['sleep', 'nap', 'passOut'], fallback: ['sleep'] },
  hospitalBed: { label: 'a hospital bed', size: [1, 2.1], height: 0.6, seats: 1, layout: 'on', pose: 'lie', uses: ['passOut'] },

  // ---- kitchen & dining
  stove: { label: 'the stove', size: [1.2, 0.7], height: 0.9, seats: 1, layout: 'front', pose: 'work', uses: ['cook', 'cookingVideo'] , breakable: true },
  fridge: { label: 'the fridge', size: [0.8, 0.7], height: 1.9, seats: 1, layout: 'front', pose: 'stand', uses: ['snack'] , breakable: true },
  counter: { label: 'the counter', size: [1.8, 0.7], height: 0.9, seats: 1, layout: 'front', pose: 'work', uses: ['sandwich', 'beFed'] },
  hearth: { label: 'the hearth', size: [1.8, 0.9], height: 0.5, seats: 3, layout: 'front', pose: 'sit', seatY: 0.25, uses: ['pottage', 'stories', 'nap', 'lute', 'beFed', 'social'] },
  diningTable: { label: 'the table', size: [1.6, 0.9], height: 0.78, seats: 4, layout: 'around', pose: 'sit', chairs: true, uses: ['food', 'homework', 'letters', 'findJob', 'social', 'beFed'] },
  cafeTable: { label: 'a table', size: [0.8, 0.8], height: 0.75, seats: 2, layout: 'around', pose: 'sit', chairs: true, uses: ['food', 'cafe', 'social', 'phone', 'study', 'videoCall', 'meme'] },
  tavernTable: { label: 'a trestle table', size: [2.2, 0.9], height: 0.75, seats: 6, layout: 'around', pose: 'sit', chairs: true, uses: ['tavernMeal', 'dice', 'gambling', 'food', 'social', 'ballads'] },
  longTable: { label: 'the long table', size: [4.2, 1.1], height: 0.78, seats: 10, layout: 'around', pose: 'sit', chairs: true, uses: ['food', 'social', 'letters'] },
  booth: { label: 'a booth', size: [1.6, 1.4], height: 0.75, seats: 4, layout: 'around', pose: 'sit', chairs: true, uses: ['drinks', 'food', 'social', 'nightlife'] },

  // ---- living
  sofa: { label: 'the sofa', size: [2.2, 0.9], height: 0.45, seats: 3, layout: 'row', pose: 'sit', uses: ['stream', 'videoGames', 'screens', 'phone', 'social', 'videoCall', 'meme', 'read'], fallback: ['nap', 'sleep'] , comfort: -1 },
  armchair: { label: 'the armchair', size: [0.9, 0.9], height: 0.45, seats: 1, layout: 'row', pose: 'sit', uses: ['read', 'reading', 'stories', 'phone', 'lute'] },
  tv: { label: 'the TV', size: [1.6, 0.4], height: 1.2, seats: 0, layout: 'front', uses: [] , breakable: true, useVia: ['sofa', 'armchair'] },
  desk: { label: 'the desk', size: [1.1, 0.6], height: 0.75, seats: 1, layout: 'front', pose: 'sit', chairs: true, uses: ['homework', 'onlineCourse', 'study', 'findJob', 'makeMusic', 'learning', 'letters'] },
  easel: { label: 'the easel', size: [0.8, 0.5], height: 1.6, seats: 1, layout: 'front', pose: 'work', uses: ['paint', 'art'] },
  playmat: { label: 'the play mat', size: [1.6, 1.6], height: 0.02, seats: 3, layout: 'spread', pose: 'sit', seatY: 0.05, uses: ['babyPlay', 'babble', 'play'] },
  bench: { label: 'a bench', size: [1.8, 0.5], height: 0.45, seats: 3, layout: 'row', pose: 'sit', uses: ['social', 'stories', 'read', 'phone', 'lute', 'nap'] , comfort: -1 },
  shrine: { label: 'the shrine', size: [0.8, 0.4], height: 1.1, seats: 1, layout: 'front', pose: 'stand', uses: ['pray', 'faith'] },
  spinningWheel: { label: 'the spinning wheel', size: [0.9, 0.7], height: 0.9, seats: 1, layout: 'front', pose: 'sit', chairs: true, uses: ['chores'] , breakable: true },
  wardrobe: { label: 'the wardrobe', size: [1.2, 0.6], height: 2, seats: 1, pose: 'stand', layout: 'front', uses: [] },
  chest: { label: 'a chest', size: [1, 0.5], height: 0.5, seats: 1, pose: 'work', layout: 'front', uses: [] },
  hayPile: { label: 'the hay', size: [2, 1.6], height: 0.6, seats: 2, layout: 'on', pose: 'lie', uses: ['nap'], fallback: ['sleep', 'passOut'] , comfort: -1 },
  trough: { label: 'the trough', size: [2, 0.5], height: 0.5, seats: 1, pose: 'work', layout: 'front', uses: [] },

  // ---- washing
  shower: { label: 'the shower', size: [1, 1], height: 2.1, seats: 1, layout: 'on', pose: 'stand', uses: ['shower'] , breakable: true },
  bathtub: { label: 'the bathtub', size: [1.6, 0.8], height: 0.55, seats: 1, layout: 'on', pose: 'bathe', uses: ['bath', 'bathed'] , breakable: true, breakChance: 0.01 },
  toilet: { label: 'the toilet', size: [0.5, 0.7], height: 0.45, seats: 1, pose: 'work', layout: 'front', uses: [] , breakable: true, breakChance: 0.01 },
  basin: { label: 'the wash basin', size: [0.7, 0.5], height: 0.85, seats: 1, layout: 'front', pose: 'work', uses: ['basin', 'hygiene', 'bathed'] },

  // ---- work stations (staff seats sit behind, customers in front)
  workDesk: { label: 'a desk', size: [1.4, 0.7], height: 0.75, staff: 1, seats: 0, layout: 'front', staffPose: 'sit', chairs: true, uses: [] },
  serviceCounter: { label: 'the counter', size: [2.6, 0.7], height: 1.05, staff: 2, seats: 3, layout: 'front', pose: 'stand', staffPose: 'work', uses: ['cafe', 'shopping', 'findJob', 'drinks', 'tavernMeal'] },
  barCounter: { label: 'the bar', size: [3.4, 0.7], height: 1.05, staff: 2, seats: 5, layout: 'front', pose: 'sit', seatY: 0.75, chairs: true, staffPose: 'work', uses: ['drinks', 'nightlife', 'social', 'tavernMeal', 'food'] },
  checkout: { label: 'a checkout', size: [1.8, 0.8], height: 0.9, staff: 1, seats: 1, layout: 'front', pose: 'stand', staffPose: 'work', uses: ['shopping'] },
  nurseStation: { label: 'the nurses’ station', size: [2.4, 0.8], height: 1.05, staff: 3, seats: 1, layout: 'front', pose: 'stand', staffPose: 'work', uses: [] },
  lectern: { label: 'the front of the class', size: [0.9, 0.6], height: 1.1, staff: 1, seats: 0, layout: 'front', staffPose: 'talk', uses: [] },
  altar: { label: 'the altar', size: [2, 0.9], height: 1, staff: 1, seats: 0, layout: 'front', staffPose: 'talk', uses: [] },
  writingDesk: { label: 'the writing desk', size: [1.3, 0.7], height: 0.78, staff: 1, seats: 0, layout: 'front', staffPose: 'sit', chairs: true, uses: [] },
  workTable: { label: 'the work table', size: [2, 0.9], height: 0.85, staff: 3, seats: 0, layout: 'front', staffPose: 'work', uses: [] },
  anvil: { label: 'the anvil', size: [0.9, 0.5], height: 0.7, staff: 2, seats: 0, layout: 'front', staffPose: 'work', uses: [] },
  forge: { label: 'the forge', size: [1.6, 1.2], height: 1, seats: 0, layout: 'front', uses: [] },
  millstone: { label: 'the millstones', size: [1.8, 1.8], height: 0.8, staff: 2, seats: 0, layout: 'front', staffPose: 'work', uses: [] },
  stall: { label: 'a market stall', size: [2.4, 1.2], height: 0.9, staff: 1, seats: 2, layout: 'front', pose: 'stand', staffPose: 'talk', uses: ['wanderMarket', 'shopping', 'findJob'] },
  shelf: { label: 'the shelves', size: [2.6, 0.6], height: 1.8, seats: 2, layout: 'front', pose: 'stand', uses: ['shopping', 'wanderMarket'] },
  bookshelf: { label: 'the bookshelves', size: [2.4, 0.5], height: 2.1, seats: 2, layout: 'front', pose: 'stand', uses: ['read', 'reading'] },
  readingTable: { label: 'a reading table', size: [1.8, 1], height: 0.76, seats: 6, layout: 'around', pose: 'sit', chairs: true, uses: ['study', 'learning', 'read', 'reading', 'letters', 'onlineCourse'] },
  schoolDesk: { label: 'a school desk', size: [1.3, 0.55], height: 0.7, seats: 2, layout: 'front', pose: 'sit', chairs: true, uses: ['school'] },
  waitingChairs: { label: 'the waiting chairs', size: [2.4, 0.6], height: 0.45, seats: 4, layout: 'row', pose: 'sit', uses: ['social', 'phone', 'findJob', 'meme', 'videoCall'] },
  conferenceTable: { label: 'the meeting table', size: [3, 1.2], height: 0.76, seats: 8, layout: 'around', pose: 'sit', chairs: true, uses: ['social', 'study'] },
  pew: { label: 'a pew', size: [3, 0.6], height: 0.45, seats: 4, layout: 'row', pose: 'sit', uses: ['mass', 'pray', 'faith'] },
  treadmill: { label: 'a treadmill', size: [0.9, 1.8], height: 0.2, seats: 1, layout: 'on', pose: 'run', uses: ['gym'] },
  weightBench: { label: 'a weight bench', size: [0.6, 1.6], height: 0.45, seats: 1, layout: 'on', pose: 'lift', uses: ['gym', 'fitness'] },
  exerciseMat: { label: 'the mats', size: [3, 2.4], height: 0.03, seats: 4, layout: 'spread', pose: 'stretch', uses: ['gym', 'fitness'] },
  danceFloor: { label: 'the dance floor', size: [3.6, 3], height: 0.03, seats: 6, layout: 'spread', pose: 'dance', uses: ['drinks', 'nightlife'] },

  // ---- outdoor areas
  cropRows: { label: 'the crop rows', size: [14, 10], height: 0.02, staff: 8, seats: 8, layout: 'spread', pose: 'work', staffPose: 'work', uses: ['farmCrops'] },
  clearing: { label: 'the undergrowth', size: [12, 10], height: 0.02, seats: 8, layout: 'spread', pose: 'work', uses: ['forage', 'outdoors'] },
  shallows: { label: 'the shallows', size: [10, 4], height: 0.02, seats: 6, layout: 'spread', pose: 'bathe', uses: ['riverBath', 'hygiene'] },
  lawn: { label: 'the green', size: [10, 8], height: 0.02, seats: 10, layout: 'spread', pose: 'stand', uses: ['park', 'jog', 'playMud', 'archery', 'social', 'outdoors'] },
  treeStand: { label: 'the standing timber', size: [12, 10], height: 0.02, seats: 8, layout: 'spread', pose: 'work', uses: ['chopWood', 'fetchTimber'] },
  rockFace: { label: 'the rock face', size: [12, 6], height: 0.02, seats: 8, layout: 'spread', pose: 'work', uses: ['mineStone'] },
  stockpile: { label: 'the stockpile', size: [8, 4], height: 0.6, seats: 6, layout: 'spread', pose: 'work', uses: ['deliver'] },
  sawbench: { label: 'the saw bench', size: [4, 2], height: 0.9, seats: 4, layout: 'spread', pose: 'work', uses: ['sawPlanks'] },
  campfire: { label: 'the campfire', size: [6, 6], height: 0.3, seats: 16, layout: 'spread', pose: 'sit', uses: ['campfire', 'social'] },
  dancingGreen: { label: 'the square', size: [14, 12], height: 0.02, seats: 40, layout: 'spread', pose: 'dance', uses: ['festival'] },
  scaffold: { label: 'the scaffolding', size: [8, 6], height: 0.02, seats: 8, layout: 'spread', pose: 'work', uses: ['build'] },
  craterRim: { label: 'the crater', size: [10, 10], height: 0.02, seats: 12, layout: 'spread', pose: 'stand', uses: ['visitCrater', 'outdoors'] },
  playground: { label: 'the playground', size: [5, 4], height: 0.02, seats: 6, layout: 'spread', pose: 'play', uses: ['playground', 'playMud'] },
};

export const POSES = ['sit', 'lie', 'stand', 'work', 'walk', 'talk', 'run', 'lift', 'stretch', 'dance', 'bathe', 'play'];
