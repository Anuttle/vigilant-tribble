import { region } from './region/index.js';
import { inflate, MAPS } from './index.js';

export { region };

const rad = Math.PI / 180;
const { lat1, lat2, lat0, lon0, R } = region.projection;
const n = (Math.sin(lat1 * rad) + Math.sin(lat2 * rad)) / 2;
const C = Math.cos(lat1 * rad) ** 2 + 2 * n * Math.sin(lat1 * rad);
const rho = (lat) => (R * Math.sqrt(C - 2 * n * Math.sin(lat * rad))) / n;

/** Latitude/longitude to block column and row (Albers equal-area, as in build_region.py). */
export function toRegion(lat, lon) {
  const t = n * (lon - lon0) * rad;
  const x = rho(lat) * Math.sin(t);
  const y = rho(lat0) - rho(lat) * Math.cos(t);
  return [(x - region.x0) / region.cell, (region.y0 - y) / region.cell];
}

/** Every town that can be visited, where it really is. */
export const towns = () =>
  Object.values(MAPS).map((m) => {
    const [x, y] = toRegion(...m.center);
    return { id: m.id, name: m.name, region: m.region, blurb: m.blurb, x, y };
  });

/** Unpack the region's layers: one byte per block. */
export async function loadRegion() {
  const { layers } = await import('./region/data.js');
  const out = Object.fromEntries(await Promise.all(Object.entries(layers).map(async ([k, v]) => [k, await inflate(v)])));
  // Heights are differences along each row.
  for (let j = 0; j < region.depth; j++) {
    let h = 0;
    for (let i = 0; i < region.width; i++) out.height[j * region.width + i] = h = (h + out.height[j * region.width + i]) & 255;
  }
  return out;
}
