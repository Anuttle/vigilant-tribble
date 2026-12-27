import { esc, needColor, householdColor, setHTML } from './format.js';
import { thoughtOf } from './thoughts.js';
import { NEEDS } from '../sim/needs.js';
import { workDrive } from '../sim/drive.js';
import { dominantEmotion } from '../sim/mood.js';
import { fullName } from '../sim/character.js';
import { stageOf, ageLabel } from '../sim/lifeStages.js';
import { jobOf } from '../sim/locations.js';
import { whereLabel } from '../sim/interiors.js';
import { settlementOf, projectProgress, RESOURCES } from '../sim/settlement.js';
import { DRAMA, triggerEvent } from '../sim/drama.js';

/**
 * Film mode: the world fills the screen under a small glass overlay made
 * for recording video. Camera modes, a speed slider, dramatic events, a bio
 * card for whoever you click and a live ticker; H hides all of it.
 *
 * It only talks to the renderer's camera modes and the sim's public
 * functions, so it works for every era.
 */
export const FILM_SPEEDS = [
  { label: '0×', rate: 0 },
  { label: '1×', rate: 0.6 },
  { label: '2×', rate: 1.2 },
  { label: '5×', rate: 3 },
];
/** Ticks per second while time-lapsing to the evening for a festival. */
const TIMELAPSE = 20;

const CAMERAS = [
  { id: 'orbit', label: 'Free Orbit', icon: '🖐️', hint: 'Drag to rotate, scroll to zoom, right-drag to pan' },
  { id: 'director', label: 'Auto-Director', icon: '🎬', hint: 'Smooth cinematic shots, chosen for you' },
  { id: 'follow', label: 'Follow-Cam', icon: '👤', hint: 'Click any citizen to follow them' },
];

const NEWS = new Set(['building', 'drama', 'friendship', 'family', 'romance', 'discovery', 'event', 'death', 'aging']);
const NEWS_SECONDS = 16;

export class FilmHud {
  constructor(root, world, { onExit, onMenu, onRegion, getView, setSpeed }) {
    this.world = world;
    this.getView = getView;
    this.setSpeed = setSpeed;
    this.camera = 'director';
    this.speed = 1;
    this.followId = null;
    this.hidden = false;
    this.news = [];
    this.until = null;
    this.root = root;
    this.el = document.createElement('div');
    this.el.className = 'film-hud';
    this.el.innerHTML = `
      <div class="glass film-top"><div id="fClock"></div><div id="fTown"></div></div>
      <div class="film-corner">
        ${onRegion ? '<button class="glass" data-film="region">🗺️ Region</button>' : ''}
        <button class="glass" data-film="menu">🏠 Menu</button>
        <button class="glass" data-film="exit" title="Back to playing (F)">🎮 Play mode</button>
      </div>
      <div id="fCard"></div>
      <div class="film-ticker" id="fTicker" aria-live="polite"></div>
      <div class="glass film-bar">
        <div class="film-group" role="group" aria-label="Camera"><span class="film-label">Camera</span>
          ${CAMERAS.map((c) => `<button data-film="camera" data-mode="${c.id}" title="${c.hint}">${c.icon} ${c.label}</button>`).join('')}</div>
        <div class="film-group"><label class="film-label" for="fSpeed">Time</label>
          <span class="film-slider"><input id="fSpeed" type="range" min="0" max="${FILM_SPEEDS.length - 1}" step="1" value="1">
          <span class="film-ticks">${FILM_SPEEDS.map((s, i) => `<button data-film="speed" data-i="${i}">${s.label}</button>`).join('')}</span></span></div>
        <div class="film-group" role="group" aria-label="Trigger event"><span class="film-label">Event</span>
          ${Object.entries(DRAMA).map(([id, d]) => `<button data-film="event" data-id="${id}">${d.icon} ${d.label}</button>`).join('')}</div>
        <button class="film-hide" data-film="hide">Hide UI <kbd>H</kbd></button>
      </div>
      <div class="glass film-note" id="fNote" hidden></div>`;
    root.appendChild(this.el);
    this.parts = Object.fromEntries(['fClock', 'fTown', 'fCard', 'fTicker', 'fSpeed', 'fNote'].map((id) => [id, this.el.querySelector(`#${id}`)]));

    this.onClick = (e) => {
      const t = e.target.closest('[data-film]');
      if (!t) return;
      e.stopPropagation();
      const d = t.dataset;
      if (d.film === 'exit') onExit();
      else if (d.film === 'menu') onMenu();
      else if (d.film === 'region') onRegion();
      else if (d.film === 'camera') this.setCamera(d.mode);
      else if (d.film === 'speed') this.changeSpeed(Number(d.i));
      else if (d.film === 'event') this.trigger(d.id);
      else if (d.film === 'hide') this.setHidden(true);
      t.blur(); // so Space and H go to the film, not the button
    };
    this.el.addEventListener('click', this.onClick);
    this.parts.fSpeed.addEventListener('input', (e) => this.changeSpeed(Number(e.target.value)));
    this.parts.fSpeed.addEventListener('change', (e) => e.target.blur());
    // No H key on a touch screen: a tap brings the menus back.
    this.onTap = (e) => this.hidden && e.pointerType === 'touch' && this.setHidden(false);
    root.addEventListener('pointerdown', this.onTap, true);
    this.off = world.bus.on('log', (entry) => this.report(entry));
    root.classList.add('film');
    this.setCamera(this.camera);
    this.render();
  }

  destroy() {
    this.off();
    this.root.removeEventListener('pointerdown', this.onTap, true);
    this.root.classList.remove('film', 'film-clean');
    this.el.remove();
    this.getView()?.setLabels?.(true);
    this.getView()?.setCameraMode?.('orbit');
  }

  // ---- controls

  setCamera(mode, id = this.followId) {
    const view = this.getView();
    if (mode === 'follow') {
      // Nobody picked yet: start with someone who is up and about.
      if (!this.world.getCharacter(id)?.alive) id = this.someoneBusy()?.id;
      this.followId = id;
    }
    this.camera = mode;
    view?.setLabels?.(false);
    view?.setCameraMode?.(mode, mode === 'follow' ? id : null);
    this.render();
  }

  someoneBusy() {
    const people = this.world.livingCharacters().filter((c) => stageOf(this.world, c) !== 'baby');
    return people.find((c) => c.carrying) ?? people.find((c) => this.world.era.actionsById[c.activity?.actionId]?.tool) ?? people.find((c) => c.activity) ?? people[0];
  }

  /** Clicking a citizen locks the camera on them and opens their card. */
  follow(id) {
    this.followId = id;
    this.setCamera('follow', id);
  }

  changeSpeed(i) {
    this.speed = i;
    this.setSpeed();
    this.render();
  }

  togglePause() {
    if (this.speed) {
      this.resume = this.speed;
      this.changeSpeed(0);
    } else this.changeSpeed(this.resume ?? 1);
  }

  trigger(id) {
    const result = triggerEvent(this.world, id);
    if (!result.ok) return this.note(`Not now: ${result.reason}.`);
    if (this.speed === 0 && id !== 'meteor') this.changeSpeed(1);
    // A festival belongs to the night: time-lapse there.
    if (id === 'festival' && result.from > this.world.clock.minutes) {
      this.until = result.from;
      this.note('Time-lapse to tonight’s festival…', 3000);
    }
    this.render();
  }

  setHidden(hidden) {
    this.hidden = hidden;
    this.root.classList.toggle('film-clean', hidden);
  }

  note(text, ms = 2600) {
    const { fNote } = this.parts;
    fNote.textContent = text;
    fNote.hidden = false;
    clearTimeout(this.noteTimer);
    this.noteTimer = setTimeout(() => (fNote.hidden = true), ms);
  }

  /** @returns {boolean} whether the key meant something here */
  handleKey(e) {
    const key = e.key.toLowerCase();
    const speed = { 0: 0, 1: 1, 2: 2, 5: 3 }[key];
    if (key === 'h') this.setHidden(!this.hidden);
    else if (key === 'escape' && this.hidden) this.setHidden(false);
    else if (key === 'c') this.setCamera(CAMERAS[(CAMERAS.findIndex((c) => c.id === this.camera) + 1) % CAMERAS.length].id);
    else if (key === ' ') this.togglePause();
    else if (speed !== undefined) this.changeSpeed(speed);
    else return false;
    e.preventDefault();
    return true;
  }

  /** Simulation ticks per real second right now. */
  rate() {
    const { rate } = FILM_SPEEDS[this.speed];
    if (this.until == null || rate === 0) return rate;
    if (this.world.clock.minutes < this.until) return TIMELAPSE;
    this.until = null;
    return rate;
  }

  get selectedId() {
    return !this.hidden && this.camera === 'follow' ? this.followId : null;
  }

  // ---- drawing

  report(entry) {
    if (entry.importance !== 'major' || !NEWS.has(entry.kind)) return;
    this.news.push({ text: `Day ${entry.day + 1}: ${entry.text}`, at: performance.now() });
    this.news = this.news.slice(-5);
  }

  render() {
    const { world, parts } = this;
    const s = settlementOf(world);
    setHTML(parts.fClock, `<strong>${world.clock.timeLabel()}</strong> <span>Day ${world.clock.day + 1} · ${esc(world.era.settingName)}</span>`);
    const p = s.project;
    setHTML(
      parts.fTown,
      `<span title="Citizens">👥 ${world.livingCharacters().length}</span>${Object.entries(RESOURCES)
        .map(([id, r]) => `<span title="${r.label}">${r.icon} ${Math.floor(s.stock[id])}</span>`)
        .join('')}${p ? `<span title="${esc(p.label)}">🏗️ ${Math.round(projectProgress(p) * 100)}%</span>` : ''}`,
    );
    this.el.querySelectorAll('[data-film="camera"]').forEach((b) => b.classList.toggle('active', b.dataset.mode === this.camera));
    this.el.querySelectorAll('[data-film="speed"]').forEach((b) => b.classList.toggle('active', Number(b.dataset.i) === this.speed));
    if (Number(parts.fSpeed.value) !== this.speed) parts.fSpeed.value = this.speed;
    const now = performance.now();
    this.news = this.news.filter((n) => now - n.at < NEWS_SECONDS * 1000);
    setHTML(parts.fTicker, this.news.map((n) => `<div class="glass" ${now - n.at > (NEWS_SECONDS - 1.5) * 1000 ? 'data-old' : ''}>${esc(n.text)}</div>`).join(''));
    setHTML(parts.fCard, this.camera === 'follow' ? this.cardHTML() : '');
  }

  cardHTML() {
    const { world } = this;
    const c = world.getCharacter(this.followId);
    if (!c) return '';
    if (!c.alive) return `<div class="glass film-card"><h2>${esc(fullName(c))}</h2><p>Passed away. Click someone else to follow them.</p></div>`;
    const stage = stageOf(world, c);
    const role = jobOf(world, c)?.title ?? (c.retired ? 'Retired' : world.era.lifeStages.find((s) => s.id === stage)?.label ?? 'Citizen');
    const bar = (icon, label, value) =>
      `<div class="film-need"><span>${icon} ${label}</span><div class="bar"><div style="width:${Math.round(value)}%;background:${needColor(value)}"></div></div></div>`;
    const need = (id) => bar(NEEDS[id].icon, NEEDS[id].label, c.needs[id]);
    return `<div class="glass film-card">
      <div class="film-who"><span class="swatch" style="background:${householdColor(c.householdId)}"></span>
        <div><h2>${esc(fullName(c))}</h2><small>${esc(role)} · age ${esc(ageLabel(world, c))}</small></div>
        <span class="film-face" title="${esc(dominantEmotion(c).label)}">${dominantEmotion(c).emoji}</span></div>
      <p class="film-thought">“${esc(thoughtOf(world, c))}”</p>
      <p class="film-doing">${esc(c.activity?.label ?? 'Taking a moment')}<small>${esc(whereLabel(world, c))}</small></p>
      ${need('hunger')}${need('energy')}${need('social')}${need('fun')}${bar('💪', 'Work Drive', workDrive(world, c))}
    </div>`;
  }
}
