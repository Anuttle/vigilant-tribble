import { ERAS, PLANNED_ERAS } from '../eras/index.js';
import { createGame, loadGame, saveGame } from '../game.js';
import { GameView } from './gameView.js';
import { esc } from './format.js';
import { formatYear } from '../core/clock.js';

const SAVE_KEY = 'lifelines.save.v1';
const app = document.getElementById('app');
let view = null;

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null; // sandboxed iframes may block storage
  }
}

function startGame(game) {
  view?.destroy();
  view = new GameView(app, game, {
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
      if (saved) startGame(loadGame(saved));
      else view.toast('No saved game yet.', 'warn');
    },
    onMenu: showMenu,
  });
  view.mount();
}

function showMenu() {
  view?.destroy();
  view = null;
  const saved = storage()?.getItem(SAVE_KEY);
  app.style.removeProperty('--accent');
  app.innerHTML = `
    <div class="menu">
      <h1>Lifelines</h1>
      <p class="tagline">A life simulation across the ages. Watch a town live, then step into anyone's shoes, at any time.</p>
      ${saved ? `<button class="big continue" data-continue>▶ Continue saved game</button>` : ''}
      <div class="eras">
        ${ERAS.map(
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
      <label class="seed">World seed <input id="seed" placeholder="random" autocomplete="off"></label>
    </div>`;

  app.querySelector('[data-continue]')?.addEventListener('click', () => startGame(loadGame(saved)));
  app.querySelectorAll('[data-era]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const seed = app.querySelector('#seed').value.trim() || Date.now();
      startGame(createGame({ eraId: btn.dataset.era, seed }));
    }),
  );
}

showMenu();

// Debug handle for the browser console: __lifelines.view.world, etc.
window.__lifelines = {
  get view() {
    return view;
  },
};
