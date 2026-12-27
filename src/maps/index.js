import { MAPS, TERRAIN } from './registry.js';

/**
 * Real places, made by tools/gis/build_map.py. Each has a small part the
 * simulation uses (`map`: where places, homes and free lots are) and a big
 * part only the 3D view needs (the block grid), loaded on demand.
 */
export { MAPS };

/** Load and unpack a map's block grid. */
export async function loadTerrain(id) {
  const { layers, streets, lift, extras } = await TERRAIN[id]();
  const { width, depth } = MAPS[id];
  const raw = Object.fromEntries(await Promise.all(Object.entries(layers).map(async ([k, v]) => [k, await inflate(v)])));
  // Heights are stored as differences along each row, offset by 8.
  const ground = new Int16Array(width * depth);
  for (let j = 0; j < depth; j++) {
    let h = 0;
    for (let i = 0; i < width; i++) {
      h = (h + raw.ground[j * width + i]) & 255;
      ground[j * width + i] = h - 8;
    }
  }
  return {
    ...MAPS[id],
    ground,
    surface: raw.surface,
    deck: raw.deck,
    building: new Uint16Array(raw.building.buffer),
    buildings: new Uint16Array(raw.buildings.buffer), // [base, top, style] per building id
    trees: new Uint16Array(raw.trees.buffer), // x, y in eighths of a metre
    streets,
    lift,
    extras, // bridge piers, domes, and landmarks that aren't buildings
  };
}

export async function inflate(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
