import { loadTerrain } from '../maps/index.js';
import { esc, householdColor } from './format.js';
import { stageOf } from '../sim/lifeStages.js';
import { fullName } from '../sim/character.js';
import { startRoaming, roamTo } from '../sim/roaming.js';

const SVG = 'http://www.w3.org/2000/svg';
const GOLDEN_ANGLE = 2.399963;

/** Map colours by surface code (see tools/gis/build_map.py): dark, so markers stand out. */
const SURFACES = ['#1d4560', '#2f4a33', '#6b727c', '#434a50', '#6b6248', '#4a4a4a', '#4d545b', '#28442f', '#5a4d40', '#57584e', '#57584e', '#27506c'];
const BUILDING = [94, 84, 80];

/**
 * 2D SVG town map: the lightweight renderer, and the fallback when WebGL or
 * the 3D library is unavailable. Same interface as WorldView3D:
 *   new View(container, world, { onSelect }); view.render(state); view.dispose()
 * Places are drawn once; each character is a persistent element whose
 * transform is updated (so CSS can animate movement).
 */
export class MapView {
  constructor(container, world) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Town map');
    svg.classList.add('map-svg');
    container.appendChild(svg);
    this.svg = svg;
    this.world = world;
    this.dots = new Map();
    this.frame();
    svg.innerHTML = `<g class="ground"></g><g class="places"></g><g class="people"></g>`;
    this.placesLayer = svg.querySelector('.places');
    this.peopleLayer = svg.querySelector('.people');
    this.drawPlaces();
    this.drawGround().catch((err) => console.warn('No map picture:', err));
  }

  /** Fit the town: the island, or wherever the places of a real map are. */
  frame() {
    this.unit = 1;
    if (!this.world.era.map) return this.svg.setAttribute('viewBox', '-24 -4 146 108');
    const spots = [...this.world.locations.values()];
    const [x0, x1] = [Math.min(...spots.map((l) => l.x)), Math.max(...spots.map((l) => l.x))];
    const [y0, y1] = [Math.min(...spots.map((l) => l.y)), Math.max(...spots.map((l) => l.y))];
    this.unit = Math.max(x1 - x0, (y1 - y0) * 1.35) / 95;
    const m = this.unit * 12;
    this.svg.setAttribute('viewBox', `${x0 - m} ${y0 - m} ${x1 - x0 + m * 2} ${y1 - y0 + m * 2}`);
  }

  /** A real map's land, water and streets, painted once as a picture. */
  async drawGround() {
    const { map } = this.world.era;
    if (!map) return;
    const land = await loadTerrain(map.id);
    const { width, depth } = land;
    const canvas = Object.assign(document.createElement('canvas'), { width, height: depth });
    const g = canvas.getContext('2d');
    const image = g.createImageData(width, depth);
    const colors = SURFACES.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    for (let k = 0; k < width * depth; k++) {
      const c = land.building[k] ? BUILDING : colors[land.deck[k] ? 2 : land.surface[k]];
      image.data.set([...c, 255], k * 4);
    }
    g.putImageData(image, 0, 0);
    this.svg.querySelector('.ground').innerHTML = `<image href="${canvas.toDataURL()}" x="${50 - width / 2}" y="${50 - depth / 2}" width="${width}" height="${depth}"></image>`;
  }

  drawPlaces() {
    this.placeVersion = this.world.settlement?.version;
    const html = [...this.world.locations.values()]
      .map((loc) => {
        const home = loc.type === 'home';
        return `<g class="place ${home ? 'home' : ''}" transform="translate(${loc.x} ${loc.y}) scale(${this.unit})">
          <circle r="${home ? 3.2 : 4.6}" class="place-bg"></circle>
          <text class="place-icon" y="1.3">${loc.icon ?? '📍'}</text>
          <text class="place-name" y="${home ? 5.6 : 7.4}">${esc(loc.name)}</text>
        </g>`;
      })
      .join('');
    this.placesLayer.innerHTML = html;
  }

  /** Where a character should be drawn right now. */
  positionOf(c, slot) {
    const { locations } = this.world;
    const a = c.activity;
    if (c.position && !c.position.inside) return { x: c.position.x, y: c.position.y };
    if (a?.phase === 'travel') {
      const from = locations.get(a.from);
      const to = locations.get(a.destination);
      if (from && to) {
        const t = 1 - a.remaining / a.travelTotal;
        return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      }
    }
    const loc = locations.get(c.locationId) ?? { x: 50, y: 50 };
    const radius = (2.6 + Math.sqrt(slot) * 1.5) * this.unit;
    return { x: loc.x + Math.cos(slot * GOLDEN_ANGLE) * radius, y: loc.y + Math.sin(slot * GOLDEN_ANGLE) * radius };
  }

  dispose() {
    this.svg.remove();
  }

  focus() {}

  /** WASD on the 2D map: up is north. Buildings aren't entered here. */
  steer(id, { forward = 0, right = 0, run = false }, dt) {
    const c = this.world.getCharacter(id);
    if (!c?.alive || c.controller !== 'player') return false;
    if (!forward && !right) return true;
    if (!c.position || c.position.inside) {
      const loc = this.world.locations.get(c.locationId) ?? { x: 50, y: 50 };
      if (!startRoaming(this.world, id, { x: loc.x, y: loc.y + 3 })) return false;
    }
    const speed = (run ? 14 : 7) * dt * this.unit;
    const len = Math.hypot(forward, right) || 1;
    roamTo(this.world, id, { x: c.position.x + (right / len) * speed, y: c.position.y - (forward / len) * speed });
    return true;
  }

  render({ selectedId }) {
    // The town grows: redraw when a place appears or changes.
    if (this.placeVersion !== this.world.settlement?.version) this.drawPlaces();
    const slots = new Map();
    const seen = new Set();
    for (const c of this.world.livingCharacters()) {
      seen.add(c.id);
      const key = c.activity?.phase === 'travel' || (c.position && !c.position.inside) ? null : c.locationId;
      const slot = key ? (slots.get(key) ?? 0) : 0;
      if (key) slots.set(key, slot + 1);
      const { x, y } = this.positionOf(c, slot);

      let dot = this.dots.get(c.id);
      if (!dot) {
        dot = document.createElementNS(SVG, 'g');
        dot.dataset.select = c.id;
        dot.classList.add('dot');
        dot.innerHTML = `<circle class="ring" r="2.4"></circle><circle class="body"></circle><title></title>`;
        this.peopleLayer.appendChild(dot);
        this.dots.set(c.id, dot);
      }
      const baby = stageOf(this.world, c) === 'baby';
      dot.style.transform = `translate(${x}px, ${y}px) scale(${this.unit})`;
      const body = dot.querySelector('.body');
      body.setAttribute('r', baby ? 0.8 : 1.3);
      body.setAttribute('fill', householdColor(c.householdId));
      dot.classList.toggle('selected', c.id === selectedId);
      dot.classList.toggle('possessed', c.controller === 'player');
      dot.querySelector('title').textContent = `${fullName(c)} — ${c.activity?.label ?? 'idle'}`;
    }
    for (const [id, dot] of this.dots) {
      if (!seen.has(id)) {
        dot.remove();
        this.dots.delete(id);
      }
    }
    // Keep the selected/possessed dots on top.
    for (const id of [selectedId]) {
      const dot = this.dots.get(id);
      if (dot && dot !== this.peopleLayer.lastChild) this.peopleLayer.appendChild(dot);
    }
  }
}
