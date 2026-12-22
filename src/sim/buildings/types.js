/**
 * Building types: era-independent floor plans. An era's location says which
 * type it is (`building: 'cafe'`); the type supplies rooms, furniture and the
 * exterior model the renderer draws. New eras reuse these or add their own
 * through `era.buildingTypes`.
 *
 * Coordinates are metres. x runs left→right, z runs back→front; the front
 * door is on the front (max z) wall of the `entry` room, at `door` along it.
 * Furniture x/z are the centre of the piece relative to its room; `rot` is
 * quarter turns (0 = facing the front of the building).
 *
 * `indoor: false` types (fields, parks, a smithy yard) still have areas and
 * stations for the simulation, but people there are drawn out in the open.
 *
 * `exterior` describes the outside for renderers (see ui/three/architecture.js):
 * storeys, roof style, wall material, windows, porch/chimney/garden and
 * extra features. Rooms may set their own `storeys` and `roof`, which is
 * how a building gets wings of different heights. Types without one keep a
 * hand-built model (`model`).
 */
const f = (kind, x, z, rot = 0) => ({ kind, x, z, rot });

export const BUILDING_TYPES = {
  // ------------------------------------------------------------------ homes
  house: {
    label: 'House',
    category: 'home',
    model: 'house',
    indoor: true,
    exterior: { roof: 'gable', walls: 'siding', porch: true, chimney: true, garden: true },
    rooms: [
      {
        id: 'kitchen', label: 'Kitchen', x: 0, z: 0, w: 5, d: 4.5, floor: 'tile',
        furniture: [f('stove', 1.0, 0.4), f('fridge', 2.2, 0.4), f('counter', 3.7, 0.4), f('diningTable', 2.5, 2.9)],
      },
      {
        id: 'bath', label: 'Bathroom', x: 5, z: 0, w: 3, d: 4.5, floor: 'tile',
        furniture: [f('shower', 0.6, 0.6), f('bathtub', 2.1, 0.5), f('toilet', 2.5, 3.9, 2), f('basin', 0.5, 3.6, 1)],
      },
      {
        id: 'bedroom', label: 'Bedroom', x: 8, z: 0, w: 4, d: 4.5, floor: 'wood',
        furniture: [f('bed', 2.0, 1.2), f('crib', 3.4, 3.7), f('wardrobe', 0.7, 3.9, 1)],
      },
      {
        id: 'living', label: 'Living room', x: 0, z: 4.5, w: 7, d: 4.5, floor: 'wood', entry: true, door: 6.1,
        furniture: [f('tv', 3.5, 0.3), f('sofa', 3.5, 3.4, 2), f('armchair', 1.0, 2.4, 1), f('desk', 0.9, 0.45), f('playmat', 5.6, 2.0)],
      },
      {
        id: 'kids', label: 'Kids’ room', x: 7, z: 4.5, w: 5, d: 4.5, floor: 'wood',
        furniture: [f('singleBed', 0.75, 1.2), f('singleBed', 2.15, 1.2), f('desk', 4.2, 0.45), f('easel', 4.4, 3.4, 3), f('chest', 1.5, 3.9)],
      },
    ],
  },
  // An L-shaped bungalow: the bedroom wing juts forward beside a porch.
  bungalow: {
    label: 'Bungalow',
    category: 'home',
    model: 'house',
    indoor: true,
    exterior: { roof: 'hip', walls: 'brick', porch: true, chimney: true, garden: true },
    rooms: [
      {
        id: 'kitchen', label: 'Kitchen', x: 0, z: 0, w: 4.5, d: 4, floor: 'tile',
        furniture: [f('stove', 0.9, 0.4), f('fridge', 2.0, 0.4), f('counter', 3.5, 0.4), f('diningTable', 2.4, 2.3)],
      },
      {
        id: 'living', label: 'Living room', x: 4.5, z: 0, w: 6, d: 5, floor: 'wood', entry: true, door: 3,
        furniture: [f('tv', 3, 0.3), f('sofa', 3, 2.6, 2), f('armchair', 5.4, 1.6, 3), f('desk', 0.9, 0.4), f('playmat', 1.3, 4.0)],
      },
      {
        id: 'bath', label: 'Bathroom', x: 10.5, z: 0, w: 2.5, d: 5, floor: 'tile',
        furniture: [f('shower', 0.6, 0.6), f('bathtub', 1.7, 1.6), f('basin', 0.45, 3.9, 1), f('toilet', 2.0, 4.5, 2)],
      },
      {
        id: 'bedroom', label: 'Bedroom', x: 0, z: 4, w: 4.5, d: 5, floor: 'wood',
        furniture: [f('bed', 2.6, 3.6, 2), f('wardrobe', 0.4, 2.5, 1), f('crib', 4.0, 1.2)],
      },
    ],
  },
  cottage: {
    label: 'Cottage',
    category: 'home',
    model: 'cottage',
    indoor: true,
    exterior: { roof: 'thatch', walls: 'plaster', halfTimber: true, chimney: true, garden: true },
    rooms: [
      {
        id: 'hall', label: 'Hall', x: 0, z: 0, w: 9, d: 6.5, floor: 'earth', entry: true, door: 4.5,
        furniture: [
          f('hearth', 4.5, 0.55), f('diningTable', 2.2, 3.1), f('bed', 7.8, 1.3), f('singleBed', 8.4, 4.3),
          f('crib', 6.9, 5.0), f('pallet', 5.9, 3.3, 1), f('basin', 0.5, 0.5), f('shrine', 2.0, 0.25),
          f('spinningWheel', 0.8, 5.4, 1), f('bench', 2.4, 5.8, 2), f('chest', 6.0, 0.35),
        ],
      },
    ],
  },
  // A longhouse: family hall at one end, the animals' byre under a lower roof.
  longhouse: {
    label: 'Longhouse',
    category: 'home',
    model: 'cottage',
    indoor: true,
    exterior: { roof: 'thatch', walls: 'plaster', halfTimber: true, chimney: true, garden: true },
    rooms: [
      {
        id: 'hall', label: 'Hall', x: 0, z: 0, w: 10, d: 6.5, floor: 'earth', entry: true, door: 4.6,
        furniture: [
          f('hearth', 4.5, 0.55), f('diningTable', 2.2, 3.1), f('bed', 8.8, 1.3), f('singleBed', 9.4, 4.4),
          f('crib', 7.9, 5.4), f('pallet', 6.6, 3.2, 1), f('basin', 0.5, 0.5), f('shrine', 2.0, 0.25),
          f('spinningWheel', 0.8, 5.4, 1), f('bench', 2.4, 5.9, 2), f('chest', 6.6, 0.35),
        ],
      },
      {
        id: 'byre', label: 'Byre', x: 10, z: 0, w: 5, d: 6.5, floor: 'earth', storeys: 0.85, ridge: 'x',
        furniture: [f('hayPile', 2.5, 1.5), f('trough', 2.5, 5.9), f('chest', 4.2, 4.2, 3)],
      },
    ],
  },
  // A small croft with a stone lean-to store on the side.
  croft: {
    label: 'Croft',
    category: 'home',
    model: 'cottage',
    indoor: true,
    exterior: { roof: 'thatch', walls: 'stone', chimney: true, garden: true },
    rooms: [
      {
        id: 'hall', label: 'Hall', x: 0, z: 0, w: 7, d: 5.5, floor: 'earth', entry: true, door: 3.6,
        furniture: [
          f('hearth', 3.5, 0.55), f('bed', 5.8, 1.4), f('diningTable', 2.0, 3.2), f('crib', 6.3, 4.6),
          f('basin', 0.5, 0.5), f('chest', 0.7, 5.1),
        ],
      },
      {
        id: 'store', label: 'Store', x: 7, z: 0, w: 2.5, d: 5.5, floor: 'earth', storeys: 0.8, roof: 'shed',
        furniture: [f('chest', 1.25, 0.4), f('pallet', 1.25, 3.6)],
      },
    ],
  },

  // ------------------------------------------------------------- modern venues
  office: {
    label: 'Office',
    category: 'work',
    model: 'tower',
    indoor: true,
    exterior: { roof: 'flat', walls: 'glass', features: ['rooftop', 'canopy', 'sign'] },
    rooms: [
      {
        id: 'floor', label: 'Open-plan office', x: 0, z: 0, w: 10, d: 7, floor: 'carpet', storeys: 6,
        furniture: [
          f('workDesk', 1.8, 1.2), f('workDesk', 5, 1.2), f('workDesk', 8.2, 1.2),
          f('workDesk', 1.8, 4.2), f('workDesk', 5, 4.2), f('workDesk', 8.2, 4.2),
        ],
      },
      { id: 'meeting', label: 'Meeting room', x: 10, z: 0, w: 5, d: 7, floor: 'carpet', storeys: 3, furniture: [f('conferenceTable', 2.5, 3.5, 1)] },
      {
        id: 'lobby', label: 'Lobby', x: 0, z: 7, w: 15, d: 4, floor: 'tile', entry: true, door: 7.5, storeys: 1.4,
        furniture: [f('waitingChairs', 3, 0.5), f('sofa', 11.5, 0.6), f('fridge', 14.3, 0.4)],
      },
    ],
  },
  cityHall: {
    label: 'Civic hall',
    category: 'work',
    model: 'civic',
    indoor: true,
    exterior: { storeys: 2, roof: 'hip', walls: 'stone', windows: 'tall', features: ['columns', 'steps', 'dome', 'flag'] },
    rooms: [
      {
        id: 'hall', label: 'Service hall', x: 0, z: 0, w: 12, d: 9, floor: 'stone', entry: true, door: 6,
        furniture: [f('serviceCounter', 6, 1.6), f('waitingChairs', 3, 6.2, 2), f('waitingChairs', 9, 6.2, 2), f('workDesk', 1.4, 0.6), f('workDesk', 10.6, 0.6)],
      },
    ],
  },
  hospital: {
    label: 'Hospital',
    category: 'work',
    model: 'hospital',
    indoor: true,
    exterior: { roof: 'flat', walls: 'concrete', windows: 'band', features: ['cross', 'canopy', 'rooftop', 'sign'] },
    rooms: [
      { id: 'ward', label: 'Ward', x: 0, z: 0, w: 9, d: 5, floor: 'tile', storeys: 4, furniture: [f('hospitalBed', 1.2, 1.2), f('hospitalBed', 3.4, 1.2), f('hospitalBed', 5.6, 1.2), f('hospitalBed', 7.8, 1.2)] },
      { id: 'office', label: 'Doctor’s office', x: 9, z: 0, w: 4, d: 5, floor: 'tile', storeys: 4, furniture: [f('workDesk', 2, 1.2), f('hospitalBed', 2.6, 3.7, 1)] },
      {
        id: 'reception', label: 'Reception', x: 0, z: 5, w: 13, d: 4.5, floor: 'tile', entry: true, door: 6.5, storeys: 1.4,
        furniture: [f('nurseStation', 4, 1), f('waitingChairs', 10, 1, 2), f('workDesk', 10, 3.4)],
      },
    ],
  },
  school: {
    label: 'School',
    category: 'learning',
    model: 'school',
    indoor: true,
    exterior: { roof: 'flat', walls: 'brick', windows: 'tall', features: ['flag', 'sign'] },
    rooms: [
      {
        id: 'classA', label: 'Classroom A', x: 0, z: 0, w: 7, d: 7, floor: 'wood', storeys: 2,
        furniture: [f('lectern', 3.5, 1.2), ...grid('schoolDesk', 3, 3, 1.6, 2.6, 2, 1.6)],
      },
      {
        id: 'classB', label: 'Classroom B', x: 7, z: 0, w: 7, d: 7, floor: 'wood', storeys: 2,
        furniture: [f('lectern', 3.5, 1.2), ...grid('schoolDesk', 3, 3, 1.6, 2.6, 2, 1.6)],
      },
      {
        id: 'hallway', label: 'Hallway', x: 0, z: 7, w: 14, d: 3, floor: 'tile', entry: true, door: 7, storeys: 1.3,
        furniture: [f('lectern', 12.5, 1.5, 3), f('bench', 3, 2.5, 2), f('bookshelf', 9, 0.3)],
      },
    ],
  },
  cafe: {
    label: 'Café',
    category: 'food',
    model: 'cafe',
    indoor: true,
    exterior: { storeys: 2, roof: 'flat', walls: 'brick', windows: 'shop', features: ['awning', 'outdoorSeating', 'sign'] },
    rooms: [
      {
        id: 'cafe', label: 'Café', x: 0, z: 0, w: 10, d: 7, floor: 'wood', entry: true, door: 5,
        furniture: [
          f('serviceCounter', 3, 1.0), f('fridge', 5.6, 0.4), f('stove', 7.2, 0.4),
          f('cafeTable', 1.4, 4.2), f('cafeTable', 3.8, 4.2), f('cafeTable', 6.6, 3.6), f('cafeTable', 8.6, 5.4),
          f('sofa', 8.9, 2.6, 3),
        ],
      },
    ],
  },
  gym: {
    label: 'Gym',
    category: 'fitness',
    model: 'gym',
    indoor: true,
    exterior: { storeys: 1.6, roof: 'flat', walls: 'concrete', windows: 'shop', features: ['stripe', 'sign'] },
    rooms: [
      {
        id: 'floor', label: 'Gym floor', x: 0, z: 0, w: 12, d: 8, floor: 'rubber', entry: true, door: 9.5,
        furniture: [
          f('treadmill', 1, 1.2), f('treadmill', 2.3, 1.2), f('treadmill', 3.6, 1.2),
          f('weightBench', 5.6, 1.2), f('weightBench', 7, 1.2), f('exerciseMat', 9.8, 2.2),
          f('serviceCounter', 2.6, 6.6, 2), f('bench', 6.5, 5.5),
        ],
      },
    ],
  },
  store: {
    label: 'Store',
    category: 'shop',
    model: 'store',
    indoor: true,
    exterior: { storeys: 1.5, roof: 'flat', walls: 'concrete', windows: 'shop', features: ['canopy', 'sign'] },
    rooms: [
      {
        id: 'floor', label: 'Shop floor', x: 0, z: 0, w: 12, d: 8, floor: 'tile', entry: true, door: 6,
        furniture: [
          f('shelf', 2, 0.4), f('shelf', 5.5, 0.4), f('shelf', 9, 0.4),
          f('shelf', 3.2, 3.2, 2), f('shelf', 8.4, 3.2, 2),
          f('checkout', 2.4, 6.4, 1), f('checkout', 10, 6.4, 3), f('fridge', 11.5, 2.5, 3),
        ],
      },
    ],
  },
  bar: {
    label: 'Bar',
    category: 'nightlife',
    model: 'bar',
    indoor: true,
    exterior: { storeys: 2, roof: 'flat', walls: 'brick', features: ['neon'] },
    rooms: [
      {
        id: 'bar', label: 'Bar', x: 0, z: 0, w: 11, d: 8, floor: 'wood', entry: true, door: 9,
        furniture: [f('barCounter', 3.6, 1.0), f('booth', 9.5, 1.3), f('booth', 9.5, 3.6), f('danceFloor', 3.2, 5.2), f('cafeTable', 7.2, 6.2)],
      },
    ],
  },
  library: {
    label: 'Library',
    category: 'learning',
    model: 'library',
    indoor: true,
    exterior: { storeys: 2, roof: 'gable', ridge: 'z', walls: 'stone', windows: 'tall', features: ['columns', 'steps'] },
    rooms: [
      {
        id: 'stacks', label: 'Reading room', x: 0, z: 0, w: 12, d: 8.5, floor: 'carpet', entry: true, door: 6,
        furniture: [
          f('bookshelf', 1.8, 0.35), f('bookshelf', 4.6, 0.35), f('bookshelf', 7.4, 0.35), f('bookshelf', 10.2, 0.35),
          f('readingTable', 3, 3.4), f('readingTable', 9, 3.4), f('serviceCounter', 6, 6.8, 2), f('armchair', 1, 6.8), f('armchair', 11, 6.8),
        ],
      },
    ],
  },
  park: {
    label: 'Park',
    category: 'outdoors',
    model: 'park',
    indoor: false,
    rooms: [
      { id: 'park', label: 'Park', x: 0, z: 0, w: 18, d: 14, floor: 'grass', entry: true, door: 9, furniture: [f('lawn', 6, 6), f('playground', 14, 4), f('bench', 14, 10), f('bench', 4, 12, 2)] },
    ],
  },

  // ----------------------------------------------------------- medieval venues
  manor: {
    label: 'Manor house',
    category: 'work',
    model: 'castle',
    indoor: true,
    exterior: { roof: 'flat', walls: 'stone', windows: 'small', features: ['crenellations', 'towers', 'banner'] },
    rooms: [
      { id: 'hall', label: 'Great hall', x: 0, z: 0, w: 10, d: 8, floor: 'stone', entry: true, door: 5, storeys: 2.4, furniture: [f('longTable', 5, 3.2), f('hearth', 5, 0.55), f('bench', 2, 7.2, 2), f('bench', 8, 7.2, 2)] },
      { id: 'solar', label: 'Solar', x: 10, z: 0, w: 5, d: 4, floor: 'wood', storeys: 1.6, furniture: [f('writingDesk', 2.5, 1), f('chest', 0.7, 3.6), f('bed', 3.7, 2.85, 1)] },
      { id: 'kitchen', label: 'Kitchen', x: 10, z: 4, w: 5, d: 4, floor: 'stone', storeys: 1.6, furniture: [f('workTable', 2.5, 2), f('hearth', 2.5, 0.5)] },
    ],
  },
  church: {
    label: 'Church',
    category: 'worship',
    model: 'church',
    indoor: true,
    exterior: { storeys: 2.2, roof: 'gable', ridge: 'z', walls: 'stone', windows: 'lancet', bands: false, features: ['belfry'] },
    rooms: [
      {
        id: 'nave', label: 'Nave', x: 0, z: 0, w: 9, d: 13, floor: 'stone', entry: true, door: 4.5,
        furniture: [
          f('altar', 4.5, 1.3), f('shrine', 8.3, 0.3), f('readingTable', 1.6, 3.2, 1),
          f('pew', 2.6, 5.5, 2), f('pew', 6.4, 5.5, 2), f('pew', 2.6, 7.5, 2), f('pew', 6.4, 7.5, 2), f('pew', 2.6, 9.5, 2), f('pew', 6.4, 9.5, 2),
        ],
      },
    ],
  },
  tavern: {
    label: 'Tavern',
    category: 'food',
    model: 'tavern',
    indoor: true,
    exterior: { storeys: 2, roof: 'gable', walls: 'plaster', halfTimber: true, jetty: true, chimney: true, features: ['hangingSign'] },
    rooms: [
      {
        id: 'taproom', label: 'Taproom', x: 0, z: 0, w: 11, d: 8, floor: 'wood', entry: true, door: 5.5,
        furniture: [f('serviceCounter', 3, 1.1), f('hearth', 9, 0.55), f('tavernTable', 2.5, 4.2), f('tavernTable', 7.5, 4.2), f('bench', 9.8, 7.4, 2), f('tavernTable', 5, 6.6, 0)],
      },
    ],
  },
  smithy: {
    label: 'Smithy',
    category: 'work',
    model: 'smithy',
    indoor: false,
    rooms: [{ id: 'yard', label: 'Forge yard', x: 0, z: 0, w: 8, d: 6, floor: 'earth', entry: true, door: 4, furniture: [f('forge', 2, 1), f('anvil', 4.5, 2.6), f('chest', 7, 0.5)] }],
  },
  marketSquare: {
    label: 'Market',
    category: 'shop',
    model: 'stalls',
    indoor: false,
    rooms: [{ id: 'square', label: 'Market square', x: 0, z: 0, w: 14, d: 10, floor: 'stone', entry: true, door: 7, furniture: [f('stall', 2.5, 2), f('stall', 7, 2), f('stall', 11.5, 2), f('bench', 7, 8, 2)] }],
  },
  mill: {
    label: 'Mill',
    category: 'work',
    model: 'mill',
    indoor: true,
    exterior: { storeys: 2, roof: 'gable', walls: 'stone', windows: 'small', features: ['waterwheel'] },
    rooms: [{ id: 'floor', label: 'Mill floor', x: 0, z: 0, w: 7, d: 6, floor: 'wood', entry: true, door: 3.5, furniture: [f('millstone', 3.5, 2.2), f('chest', 1, 5.4), f('chest', 6, 5.4)] }],
  },
  farmland: {
    label: 'Fields',
    category: 'outdoors',
    model: 'fields',
    indoor: false,
    rooms: [{ id: 'fields', label: 'Strip fields', x: 0, z: 0, w: 16, d: 12, floor: 'grass', entry: true, door: 8, furniture: [f('cropRows', 8, 6)] }],
  },
  woodland: {
    label: 'Woods',
    category: 'outdoors',
    model: 'forest',
    indoor: false,
    rooms: [{ id: 'wood', label: 'Woodland', x: 0, z: 0, w: 14, d: 12, floor: 'grass', entry: true, door: 7, furniture: [f('clearing', 7, 6), f('lawn', 7, 6), f('treeStand', 7, 6)] }],
  },
  riverbank: {
    label: 'Riverbank',
    category: 'outdoors',
    model: 'river',
    indoor: false,
    rooms: [{ id: 'bank', label: 'Riverbank', x: 0, z: 0, w: 14, d: 10, floor: 'grass', entry: true, door: 7, furniture: [f('shallows', 7, 2.5), f('lawn', 7, 7)] }],
  },

  // Fallback for unknown places and old saves.
  // ---- settlement: resources, storage, the gathering place, building sites
  plaza: {
    label: 'Town plaza',
    category: 'outdoors',
    model: 'plaza',
    indoor: false,
    rooms: [{ id: 'ground', label: 'Town plaza', x: 0, z: 0, w: 18, d: 16, floor: 'grass', entry: true, door: 9, furniture: [f('campfire', 9, 8), f('dancingGreen', 9, 8), f('bench', 2, 14, 2), f('bench', 16, 14, 2)] }],
  },
  storehouse: {
    label: 'Storehouse',
    category: 'work',
    model: 'storehouse',
    indoor: false,
    rooms: [{ id: 'ground', label: 'Storehouse', x: 0, z: 0, w: 12, d: 9, floor: 'grass', entry: true, door: 6, furniture: [f('stockpile', 6, 6)] }],
  },
  sawmill: {
    label: 'Lumber mill',
    category: 'work',
    model: 'sawmill',
    indoor: false,
    rooms: [{ id: 'ground', label: 'Lumber mill', x: 0, z: 0, w: 10, d: 8, floor: 'grass', entry: true, door: 5, furniture: [f('sawbench', 5, 5)] }],
  },
  quarry: {
    label: 'Quarry',
    category: 'work',
    model: 'quarry',
    indoor: false,
    rooms: [{ id: 'ground', label: 'Quarry', x: 0, z: 0, w: 16, d: 12, floor: 'grass', entry: true, door: 8, furniture: [f('rockFace', 8, 6)] }],
  },
  site: {
    label: 'Building site',
    category: 'work',
    model: 'site',
    indoor: false,
    rooms: [{ id: 'ground', label: 'Building site', x: 0, z: 0, w: 10, d: 8, floor: 'grass', entry: true, door: 5, furniture: [f('scaffold', 5, 4)] }],
  },
  crater: {
    label: 'Crater',
    category: 'outdoors',
    model: 'crater',
    indoor: false,
    rooms: [{ id: 'ground', label: 'Crater', x: 0, z: 0, w: 14, d: 14, floor: 'grass', entry: true, door: 7, furniture: [f('craterRim', 7, 7)] }],
  },

  generic: {
    label: 'Building',
    category: 'other',
    model: 'generic',
    indoor: true,
    exterior: { roof: 'gable' },
    rooms: [{ id: 'room', label: 'Main room', x: 0, z: 0, w: 8, d: 6, floor: 'wood', entry: true, door: 4, furniture: [f('bench', 4, 1), f('diningTable', 4, 3.5)] }],
  },
};

/** Lay out `cols` x `rows` copies of a piece, starting at (x0, z0). */
function grid(kind, cols, rows, x0, z0, dx, dz, rot = 0) {
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push(f(kind, x0 + c * dx, z0 + r * dz, rot));
  return out;
}
