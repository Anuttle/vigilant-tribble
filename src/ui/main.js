import { ERAS, PLANNED_ERAS } from '../eras/index.js';
import { createGame, loadGame, saveGame } from '../game.js';
import { GameView } from './gameView.js';
import { esc } from './format.js';
import { formatYear } from '../core/clock.js';
import { MAPS, loadTerrain } from '../maps/index.js';

const SAVE_KEY = 'lifelines.save.v1';

// The 3D renderer (and Three.js) load in the background while the menu shows.
// If they can't load (offline, blocked CDN) the game uses the 2D map instead.
const view3dReady = import('./three/worldView3d.js')
  .then((m) => m.WorldView3D)
  .catch((err) => {
    console.warn('3D renderer unavailable, using 2D map:', err);
    return null;
  });
const app = document.getElementById('app');
let view = null;
let regionView = null;

/** Leave whatever is on screen: a game, or the region map. */
function clearScreen() {
  view?.destroy();
  regionView?.destroy();
  view = regionView = null;
}

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null; // sandboxed iframes may block storage
  }
}

const BAD_SAVE = 'That saved game can’t be opened. It may be damaged or from another version.';

/** Open a save, or null if it is damaged or from another version. The save itself is left alone. */
function readSave(saved) {
  try {
    return loadGame(saved);
  } catch (err) {
    console.warn('Could not open the saved game:', err);
    return null;
  }
}

async function startGame(game, { film = false } = {}) {
  const { map } = game.world.era;
  if (map) app.innerHTML = `<div class="menu"><p class="tagline">Building ${esc(game.world.era.settingName)}, block by block…</p></div>`;
  const [View3D, land] = await Promise.all([view3dReady, map ? loadTerrain(map.id).catch((err) => (console.warn('Map unavailable:', err), null)) : null]);
  clearScreen();
  view = new GameView(app, game, {
    create3D: View3D && hasWebGL() && (!map || land) ? (host, world, opts) => new View3D(host, world, { ...opts, land }) : null,
    onSave: (world) => {
      try {
        storage()?.setItem(SAVE_KEY, saveGame(world));
        return true;
      } catch {
        return false;
      }
    },
    onLoad: () => {
      const saved = storage()?.getItem(SAVE_KEY);
      if (!saved) return view.toast('No saved game yet.', 'warn');
      const game = readSave(saved);
      if (game) startGame(game);
      else view.toast(BAD_SAVE, 'warn');
    },
    onMenu: showMenu,
    onRegion: View3D && hasWebGL() ? () => showRegion(map?.id) : null,
    film,
    quality: readQuality(),
    onQuality: (q) => {
      try {
        storage()?.setItem(QUALITY_KEY, q);
      } catch {
        /* storage blocked: the choice just won't persist */
      }
    },
  });
  view.mount();
}

const QUALITY_KEY = 'lifelines.quality';
function readQuality() {
  try {
    const q = storage()?.getItem(QUALITY_KEY);
    return ['auto', 'high', 'medium', 'low'].includes(q) ? q : 'auto';
  } catch {
    return 'auto';
  }
}

function hasWebGL() {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

function showMenu() {
  clearScreen();
  const saved = storage()?.getItem(SAVE_KEY);
  app.style.removeProperty('--accent');
  app.innerHTML = `
    <div class="menu">
      <h1>Lifelines</h1>
      <p class="tagline">A life simulation across the ages. Watch a town live, then step into anyone's shoes, at any time.</p>
      ${saved ? `<button class="big continue" data-continue>▶ Continue saved game</button>` : ''}
      <div class="real">
        <button class="real-map" data-region-map><span>🗺️</span><strong>The real Midwest</strong><em>All twelve states and the Great Lakes in blocks. Pick a town and fly down into it.</em></button>
        <div class="towns">${ERAS.filter((e) => e.map)
          .map((e) => `<span class="town"><button data-era="${e.id}" title="${esc(e.blurb)}">${esc(e.map.title)}</button><button data-film-era="${e.id}" title="Film in ${esc(e.settingName)}" aria-label="Film in ${esc(e.settingName)}">🎬</button></span>`)
          .join('')}</div>
      </div>
      <div class="eras">
        ${ERAS.filter((e) => !e.map).map(
          (era) => `<button class="era-card" data-era="${era.id}" style="--accent:${era.theme?.accent}">
            <span class="year">${formatYear(era.startYear)}</span>
            <strong>${esc(era.name)}</strong>
            <span>${esc(era.blurb ?? '')}</span>
            <span class="go">Start in ${esc(era.settingName)} →</span>
          </button>`,
        ).join('')}
        ${PLANNED_ERAS.map(
          (era) => `<div class="era-card planned">
            <span class="year">${formatYear(era.year)}</span>
            <strong>${esc(era.name)}</strong>
            <span>${esc(era.blurb)}</span>
            <span class="go">Coming soon</span>
          </div>`,
        ).join('')}
      </div>
      <div class="film-start">
        <strong>🎬 Film a miniature society</strong>
        <span>A founding village of 14, on a floating island. (For a real town, use 🎬 above.) They gather, build and grow on their own while you direct the camera.</span>
        <div>${ERAS.filter((e) => !e.map).map((era) => `<button data-film-era="${era.id}" style="--accent:${era.theme?.accent}">${esc(era.settingName)}, ${formatYear(era.startYear)}</button>`).join('')}</div>
      </div>
      <p class="credits">Real map data: ${[...new Set(Object.values(MAPS).flatMap((m) => m.credits))].map(esc).join(' · ')}. <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">Licence</a></p>
      <label class="seed">World seed <input id="seed" placeholder="random" autocomplete="off"></label>
    </div>`;

  app.querySelector('[data-continue]')?.addEventListener('click', (e) => {
    const game = readSave(saved);
    if (game) return startGame(game);
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = BAD_SAVE;
  });
  app.querySelectorAll('[data-era]').forEach((btn) =>
    btn.addEventListener('click', () => startGame(createGame({ eraId: btn.dataset.era, seed: chosenSeed() }))),
  );
  app.querySelector('[data-region-map]').addEventListener('click', () => showRegion());
  app.querySelectorAll('[data-film-era]').forEach((btn) => btn.addEventListener('click', () => startFilm(btn.dataset.filmEra, chosenSeed())));
}

/** The whole Midwest from above; `from` is the town just left. */
async function showRegion(from = null) {
  const seed = chosenSeed();
  if (!hasWebGL()) return;
  clearScreen();
  app.innerHTML = '<div class="menu"><p class="tagline">Laying out twelve states…</p></div>';
  try {
    const [{ RegionView }, { loadRegion }] = await Promise.all([import('./three/regionView.js'), import('../maps/region.js')]);
    const layers = await loadRegion();
    regionView = new RegionView(app, layers, {
      from,
      onMenu: showMenu,
      onEnter: (id, { film }) => (film ? startFilm(id, seed) : startGame(createGame({ eraId: id, seed }))),
    });
  } catch (err) {
    console.warn('Region map unavailable:', err);
    showMenu();
    app.querySelector('.real em').textContent = 'The region map needs 3D graphics and an internet connection. The towns below can still be opened.';
  }
}

const chosenSeed = () => app.querySelector('#seed')?.value.trim() || Date.now();

function startFilm(eraId, seed) {
  return startGame(createGame({ eraId, seed, size: 'village' }), { film: true });
}

// The single-file build opens straight into film mode (see tools/bundle.js).
const { film } = document.documentElement.dataset;
if (film) startFilm(film, Date.now());
else showMenu();

// Debug handle for the browser console: __lifelines.view.world, etc.
window.__lifelines = {
  get region() {
    return regionView;
  },
  get view() {
    return view;
  },
};
