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
 */
const f = (kind, x, z, rot = 0) => ({ kind, x, z, rot });

export const BUILDING_TYPES = {
  // ------------------------------------------------------------------ homes
  house: {
    label: 'House',
    category: 'home',
    model: 'house',
    indoor: true,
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
  cottage: {
    label: 'Cottage',
    category: 'home',
    model: 'cottage',
    indoor: true,
    rooms: [
      {
        id: 'hall', label: 'Hall', x: 0, z: 0, w: 9, d: 6.5, floor: 'earth', entry: true, door: 4.5,
        furniture: [
          f('hearth', 4.5, 0.55), f('diningTable', 2.2, 3.1), f('bed', 7.8, 1.3), f('singleBed', 8.4, 4.3),
          f('crib', 6.9, 5.0), f('pallet', 6.2, 3.1, 1), f('basin', 0.5, 0.5), f('shrine', 2.0, 0.25),
          f('spinningWheel', 0.8, 5.4, 1), f('bench', 2.4, 5.8, 2), f('chest', 6.0, 0.35),
        ],
      },
    ],
  },

  // ------------------------------------------------------------- modern venues
  office: {
    label: 'Office',
    category: 'work',
    model: 'tower',
    indoor: true,
    rooms: [
      {
        id: 'floor', label: 'Open-plan office', x: 0, z: 0, w: 10, d: 7, floor: 'carpet',
        furniture: [
          f('workDesk', 1.8, 1.2), f('workDesk', 5, 1.2), f('workDesk', 8.2, 1.2),
          f('workDesk', 1.8, 4.2), f('workDesk', 5, 4.2), f('workDesk', 8.2, 4.2),
        ],
      },
      { id: 'meeting', label: 'Meeting room', x: 10, z: 0, w: 5, d: 7, floor: 'carpet', furniture: [f('conferenceTable', 2.5, 3.5, 1)] },
      {
        id: 'lobby', label: 'Lobby', x: 0, z: 7, w: 15, d: 4, floor: 'tile', entry: true, door: 7.5,
        furniture: [f('waitingChairs', 3, 0.5), f('sofa', 11.5, 0.6), f('fridge', 14.3, 0.4)],
      },
    ],
  },
  cityHall: {
    label: 'Civic hall',
    category: 'work',
    model: 'civic',
    indoor: true,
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
    rooms: [
      { id: 'ward', label: 'Ward', x: 0, z: 0, w: 9, d: 5, floor: 'tile', furniture: [f('hospitalBed', 1.2, 1.2), f('hospitalBed', 3.4, 1.2), f('hospitalBed', 5.6, 1.2), f('hospitalBed', 7.8, 1.2)] },
      { id: 'office', label: 'Doctor’s office', x: 9, z: 0, w: 4, d: 5, floor: 'tile', furniture: [f('workDesk', 2, 1.2), f('hospitalBed', 2.6, 3.7, 1)] },
      {
        id: 'reception', label: 'Reception', x: 0, z: 5, w: 13, d: 4.5, floor: 'tile', entry: true, door: 6.5,
        furniture: [f('nurseStation', 4, 1), f('waitingChairs', 10, 1, 2), f('workDesk', 10, 3.4)],
      },
    ],
  },
  school: {
    label: 'School',
    category: 'learning',
    model: 'school',
    indoor: true,
    rooms: [
      {
        id: 'classA', label: 'Classroom A', x: 0, z: 0, w: 7, d: 7, floor: 'wood',
        furniture: [f('lectern', 3.5, 1.2), ...grid('schoolDesk', 3, 3, 1.6, 2.6, 2, 1.6)],
      },
      {
        id: 'classB', label: 'Classroom B', x: 7, z: 0, w: 7, d: 7, floor: 'wood',
        furniture: [f('lectern', 3.5, 1.2), ...grid('schoolDesk', 3, 3, 1.6, 2.6, 2, 1.6)],
      },
      {
        id: 'hallway', label: 'Hallway', x: 0, z: 7, w: 14, d: 3, floor: 'tile', entry: true, door: 7,
        furniture: [f('lectern', 12.5, 1.5, 3), f('bench', 3, 2.5, 2), f('bookshelf', 9, 0.3)],
      },
    ],
  },
  cafe: {
    label: 'Café',
    category: 'food',
    model: 'cafe',
    indoor: true,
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
    rooms: [
      { id: 'hall', label: 'Great hall', x: 0, z: 0, w: 10, d: 8, floor: 'stone', entry: true, door: 5, furniture: [f('longTable', 5, 3.2), f('hearth', 5, 0.55), f('bench', 2, 7.2, 2), f('bench', 8, 7.2, 2)] },
      { id: 'solar', label: 'Solar', x: 10, z: 0, w: 5, d: 4, floor: 'wood', furniture: [f('writingDesk', 2.5, 1), f('chest', 4.2, 3.4), f('bed', 1.2, 2.6, 1)] },
      { id: 'kitchen', label: 'Kitchen', x: 10, z: 4, w: 5, d: 4, floor: 'stone', furniture: [f('workTable', 2.5, 2), f('hearth', 2.5, 0.5)] },
    ],
  },
  church: {
    label: 'Church',
    category: 'worship',
    model: 'church',
    indoor: true,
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
    rooms: [{ id: 'wood', label: 'Woodland', x: 0, z: 0, w: 14, d: 12, floor: 'grass', entry: true, door: 7, furniture: [f('clearing', 7, 6), f('lawn', 7, 6)] }],
  },
  riverbank: {
    label: 'Riverbank',
    category: 'outdoors',
    model: 'river',
    indoor: false,
    rooms: [{ id: 'bank', label: 'Riverbank', x: 0, z: 0, w: 14, d: 10, floor: 'grass', entry: true, door: 7, furniture: [f('shallows', 7, 2.5), f('lawn', 7, 7)] }],
  },

  // Fallback for unknown places and old saves.
  generic: {
    label: 'Building',
    category: 'other',
    model: 'generic',
    indoor: true,
    rooms: [{ id: 'room', label: 'Main room', x: 0, z: 0, w: 8, d: 6, floor: 'wood', entry: true, door: 4, furniture: [f('bench', 4, 1), f('diningTable', 4, 3.5)] }],
  },
};

/** Lay out `cols` x `rows` copies of a piece, starting at (x0, z0). */
function grid(kind, cols, rows, x0, z0, dx, dz, rot = 0) {
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push(f(kind, x0 + c * dx, z0 + r * dz, rot));
  return out;
}
