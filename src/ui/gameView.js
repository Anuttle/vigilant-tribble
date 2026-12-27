import { MapView } from './mapView.js';
import { FilmHud } from './filmHud.js';
import { workDrive } from '../sim/drive.js';
import { esc, formatDuration, householdColor, needColor, CATEGORY_LABELS, OBJECT_ICONS, setHTML } from './format.js';
import { NEEDS, NEED_IDS } from '../sim/needs.js';
import { moodScore, moodLabel, dominantEmotion, activeMoodlets, EMOTIONS } from '../sim/mood.js';
import { objectActions, objectsAt, resolveObject, isBroken } from '../sim/objects.js';
import { fullName } from '../sim/character.js';
import { stageOf, ageLabel } from '../sim/lifeStages.js';
import { getRelationship, relationshipLabel } from '../sim/relationships.js';
import { canPerform, actionCost, makeContext, destinationOf } from '../sim/actions/engine.js';
import { resolveDestination, jobOf } from '../sim/locations.js';
import { buildingTypeOf, isIndoors, whereLabel } from '../sim/interiors.js';
import { rankOptions } from '../sim/ai/utility.js';
import { possess, release, enqueue, removeFromQueue, stopCurrent } from '../sim/control.js';
import { formatYear } from '../core/clock.js';

/** Ticks per real second for each speed setting. */
const SPEEDS = [0, 3, 10, 40];
const PANEL_INTERVAL_MS = 200;

/**
 * Browser front-end for one running game. Reads world state and calls the
 * same public sim APIs (possess / enqueue / release) that tests use.
 */
/** Keys that walk the controlled character: WASD and the arrow keys. */
const MOVE_KEYS = { w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down', a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right' };

export class GameView {
  constructor(root, game, { onSave, onLoad, onMenu, onRegion, onQuality, quality = 'auto', create3D = null, film = false }) {
    this.startInFilm = film;
    this.quality = quality;
    this.root = root;
    this.world = game.world;
    this.sim = game.sim;
    this.callbacks = { onSave, onLoad, onMenu, onRegion, onQuality, create3D };
    this.speed = 1;
    this.selectedId = this.world.possessedCharacters()[0]?.id ?? null;
    this.logTab = 'highlights';
    this.filter = '';
    this.modal = null;
    this.doNow = false;
    this.viewMode = this.callbacks.create3D ? '3d' : '2d';
    this.follow = true;
    this.collapsed = new Set(['work']);
    this.accumulator = 0;
    this.lastPanelRender = 0;
    this.unsubscribers = [];
    this.running = false;
  }

  // ---------------------------------------------------------------------
  // lifecycle
  // ---------------------------------------------------------------------

  mount() {
    const { era } = this.world;
    this.root.style.setProperty('--accent', era.theme?.accent ?? '#4fc3f7');
    this.root.style.setProperty('--ground', era.theme?.ground ?? '#1d2b22');
    this.root.innerHTML = `
      <header class="topbar">
        <div class="brand">Lifelines <span class="era-name">${esc(era.name)} · ${esc(era.settingName)}</span></div>
        <div class="clock"><span class="time" id="time"></span><span class="date" id="date"></span></div>
        <div class="speed" role="group" aria-label="Speed">
          ${['⏸', '▶', '▶▶', '▶▶▶'].map((s, i) => `<button data-speed="${i}" title="Hotkey ${i === 0 ? 'Space' : i}">${s}</button>`).join('')}
        </div>
        <div class="menu-buttons">
          <button data-cmd="film" title="Full-screen world with camera tools for recording video (F)">🎬 Film</button>
          <button data-cmd="save">💾 Save</button>
          <button data-cmd="load">📂 Load</button>
          ${era.map && this.callbacks.onRegion ? '<button data-cmd="region" title="Pull back to the whole Midwest">🗺️ Region</button>' : ''}
          <button data-cmd="menu">🏠 Eras</button>
        </div>
      </header>
      <div id="banner"></div>
      <main class="layout">
        <aside class="panel people">
          <input id="search" type="search" placeholder="Search people…" autocomplete="off">
          <div id="people"></div>
        </aside>
        <section class="center">
          <div class="map-wrap panel">
            ${this.world.era.map ? '<span class="map-credit">© OpenStreetMap contributors, Overture Maps · Elevation: USGS</span>' : ''}
            <div id="worldHost" class="world-host"></div>
            <div class="view-tools" id="viewTools"></div>
          </div>
          <div class="panel log-panel">
            <div class="tabs">
              <button data-log="highlights">Highlights</button>
              <button data-log="selected">Selected person</button>
              <button data-log="all">Everything</button>
            </div>
            <div id="log"></div>
          </div>
        </section>
        <aside class="panel inspector" id="inspector">
          <div id="inspHead"></div><div id="inspButton"></div><div id="inspTop"></div><div id="inspSuggest"></div><div id="inspControls"></div><div id="inspBottom"></div>
        </aside>
      </main>
      <div id="modal"></div>
      <div id="toasts"></div>`;

    this.el = Object.fromEntries(['time', 'date', 'banner', 'viewTools', 'people', 'inspHead', 'inspButton', 'inspTop', 'inspSuggest', 'inspControls', 'inspBottom', 'log', 'modal', 'toasts'].map((id) => [id, this.root.querySelector(`#${id}`)]));

    this.createWorldView();

    this.onClick = (e) => this.handleClick(e);
    this.onKey = (e) => this.handleKey(e);
    // Movement keys are held, not pressed: track which are down.
    this.held = new Set();
    this.onKeyUp = (e) => this.held.delete(e.key === 'Shift' ? 'run' : MOVE_KEYS[e.key.toLowerCase()]);
    this.onBlur = () => this.held.clear();
    this.root.addEventListener('click', this.onClick);
    // Lists re-render several times a second; selecting on pointerdown means a
    // click can't be lost when the row is replaced between press and release.
    this.onPointerDown = (e) => {
      const row = e.target.closest('.person[data-select], .rel[data-select]');
      if (row && e.button === 0) this.select(row.dataset.select, { focus: true });
    };
    this.root.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.onChange = (e) => {
      if (e.target.id === 'qualityPicker') {
        this.quality = e.target.value;
        this.callbacks.onQuality?.(this.quality);
        this.worldView.setQuality?.(this.quality);
        return this.renderPanels(true);
      }
      if (e.target.id !== 'enterPicker' || !e.target.value) return;
      this.follow = false;
      this.worldView.enter?.(e.target.value);
    };
    this.root.addEventListener('change', this.onChange);
    this.root.querySelector('#search').addEventListener('input', (e) => {
      this.filter = e.target.value.toLowerCase();
      this.renderPanels(true);
    });

    const { bus } = this.world;
    this.unsubscribers.push(
      bus.on('death', (e) => e.wasPossessed && this.onPossessedDeath(e)),
      bus.on('playerActionRejected', (e) => this.toast(`Can't do that: ${e.reason}`, 'warn')),
      bus.on('moodlet', (e) => this.onMoodlet(e)),
    );

    this.running = true;
    this.lastFrame = performance.now();
    if (this.startInFilm) this.setFilm(true);
    requestAnimationFrame((t) => this.frame(t));
    this.renderPanels(true);
  }

  /** Film mode: full-screen world under a small overlay (see filmHud.js). */
  setFilm(on) {
    if (on === Boolean(this.film)) return;
    if (!on) {
      this.film.destroy();
      this.film = null;
      return this.renderPanels(true);
    }
    if (this.viewMode !== '3d') {
      if (!this.callbacks.create3D) return this.toast('Film mode needs 3D graphics, which are not available here.', 'warn');
      this.viewMode = '3d';
      this.createWorldView();
    }
    // Everyone lives their own life on film.
    const hero = this.world.possessedCharacters()[0];
    if (hero) release(this.world, hero.id);
    this.closeModal();
    this.film = new FilmHud(this.root, this.world, {
      getView: () => this.worldView,
      setSpeed: () => (this.accumulator %= 1),
      onExit: () => this.setFilm(false),
      onMenu: () => this.callbacks.onMenu(),
      onRegion: this.world.era.map && this.callbacks.onRegion ? () => this.callbacks.onRegion() : null,
    });
  }

  /** Build the 3D view (or the 2D map as a fallback). Both share one interface. */
  createWorldView() {
    this.worldView?.dispose();
    const host = this.root.querySelector('#worldHost');
    const onSelect = (id) => (this.film ? this.film.follow(id) : this.select(id));
    // Looking inside a building by hand stops the camera chasing the player.
    const onModeChange = ({ auto }) => {
      if (!auto) this.follow = false;
      this.renderPanels(true);
    };
    this.worldView = null;
    if (this.viewMode === '3d' && this.callbacks.create3D) {
      try {
        const onObject = (ref) => !this.film && this.openObjectMenu(ref);
        this.worldView = this.callbacks.create3D(host, this.world, { onSelect, onModeChange, onObject, quality: this.quality });
        this.worldView.onQualityChange = () => this.renderPanels(true);
      } catch (err) {
        console.warn('3D view failed, using 2D map:', err);
        this.viewMode = '2d';
        this.callbacks.create3D = null;
        this.toast('3D is not available here, showing the 2D map.', 'warn');
      }
    }
    this.worldView ??= new MapView(host, this.world, { onSelect });
  }

  destroy() {
    this.film?.destroy();
    this.film = null;
    this.worldView?.dispose();
    this.running = false;
    this.root.removeEventListener('click', this.onClick);
    this.root.removeEventListener('pointerdown', this.onPointerDown);
    this.root.removeEventListener('change', this.onChange);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.unsubscribers.forEach((off) => off());
  }

  frame(now) {
    if (!this.running) return;
    const dt = Math.min(0.25, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (!this.modal) {
      this.accumulator += dt * (this.film ? this.film.rate() : SPEEDS[this.speed] * (this.world.era.pace ?? 1));
      while (this.accumulator >= 1) {
        this.sim.tick();
        this.accumulator -= 1;
      }
    }
    const hero = this.world.possessedCharacters()[0];
    this.steerHero(hero, dt);
    this.worldView.render({
      selectedId: this.film ? this.film.selectedId : this.selectedId,
      followId: this.follow && hero ? hero.id : null,
      tickFraction: Math.min(1, this.accumulator),
    });
    if (now - this.lastPanelRender > PANEL_INTERVAL_MS) {
      if (this.film) {
        this.lastPanelRender = now;
        this.film.render();
      } else this.renderPanels();
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------------------------------------------------------------------
  // input
  // ---------------------------------------------------------------------

  handleClick(e) {
    const t = e.target.closest('[data-select],[data-speed],[data-cmd],[data-act],[data-target-for],[data-log],[data-heir],[data-close],[data-objact],[data-obj]');
    if (!t) return;
    const d = t.dataset;
    if (d.close !== undefined) return this.closeModal();
    if (d.select) return this.select(d.select, { focus: true });
    if (d.speed) return this.setSpeed(Number(d.speed));
    if (d.log) {
      this.logTab = d.log;
      return this.renderPanels(true);
    }
    if (d.heir) {
      this.closeModal();
      possess(this.world, d.heir);
      this.follow = true;
      this.worldView.focus(d.heir);
      this.select(d.heir);
      return this.setSpeed(1);
    }
    if (d.act) return this.chooseAction(d.act);
    if (d.targetFor) {
      const object = this.pendingObject;
      this.closeModal();
      return this.order(d.targetFor, d.target, object);
    }
    if (d.objact) return this.chooseObjectAction(d.objact, JSON.parse(d.ref));
    if (d.obj) {
      const [locationId, furnitureId] = d.obj.split('|');
      const r = t.getBoundingClientRect();
      return this.openObjectMenu({ locationId, furnitureId: furnitureId || null, x: r.left, y: r.bottom });
    }
    if (d.cmd) return this.command(d.cmd, d);
  }

  handleKey(e) {
    if (e.target.matches('input:not([type=range]), textarea, select')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.film?.handleKey(e)) return;
    if (e.key.toLowerCase() === 'f') return this.setFilm(!this.film);
    if (this.film) return;
    const move = MOVE_KEYS[e.key.toLowerCase()];
    if (move) {
      if (e.key.startsWith('Arrow')) e.preventDefault();
      this.held.add(move);
      if (e.shiftKey) this.held.add('run');
      return;
    }
    if (e.key === 'Shift') this.held.add('run');
    if (e.key === ' ') {
      e.preventDefault();
      this.setSpeed(this.speed === 0 ? this.resumeSpeed ?? 1 : 0);
    } else if (['1', '2', '3'].includes(e.key)) this.setSpeed(Number(e.key));
    else if (e.key.toLowerCase() === 'p' && this.selectedId) this.command('possess');
    else if (e.key === 'e' || e.key === 'E') this.interactNearby();
    else if (e.key === 'Escape') {
      if (this.modal) this.closeModal();
      else this.command('release');
    }
  }

  /** WASD / arrow keys walk the character you control (camera-relative). */
  steerHero(hero, dt) {
    const h = this.held;
    const forward = (h.has('up') ? 1 : 0) - (h.has('down') ? 1 : 0);
    const right = (h.has('right') ? 1 : 0) - (h.has('left') ? 1 : 0);
    if (!forward && !right) return;
    if (this.modal || !this.worldView.steer) return;
    if (!hero) {
      if (!this.steerHint) this.toast('Take control of someone first (select them, then press P), then walk with WASD.');
      this.steerHint = true;
      return;
    }
    if (!this.follow) this.follow = true;
    this.worldView.steer(hero.id, { forward, right, run: h.has('run') }, dt);
  }

  command(cmd, data = {}) {
    const { world } = this;
    const possessed = world.possessedCharacters()[0];
    switch (cmd) {
      case 'possess':
        if (this.selectedId && possess(world, this.selectedId)) {
          this.follow = true;
          this.worldView.focus(this.selectedId);
          this.toast(`You are now ${fullName(world.getCharacter(this.selectedId))}.`);
        }
        break;
      case 'film':
        this.setFilm(true);
        return;
      case 'view':
        this.viewMode = data.mode;
        this.createWorldView();
        break;
      case 'follow':
        this.follow = !this.follow;
        break;
      case 'focus':
        if (this.selectedId) this.worldView.focus(this.selectedId);
        break;
      case 'enter': {
        const id = data.loc ?? world.getCharacter(this.selectedId)?.locationId;
        if (id) this.worldView.enter?.(id);
        break;
      }
      case 'exit':
        this.follow = false;
        this.worldView.exit?.();
        break;
      case 'release':
        if (possessed) release(world, possessed.id);
        break;
      case 'stop':
        if (possessed) stopCurrent(world, possessed.id);
        break;
      case 'unqueue':
        if (possessed) removeFromQueue(world, possessed.id, Number(data.index));
        break;
      case 'autonomy':
        world.settings.autonomyWhenIdle = !world.settings.autonomyWhenIdle;
        break;
      case 'donow':
        this.doNow = !this.doNow;
        break;
      case 'togglecat':
        if (this.collapsed.has(data.cat)) this.collapsed.delete(data.cat);
        else this.collapsed.add(data.cat);
        break;
      case 'save':
        if (this.callbacks.onSave(world)) this.toast('Game saved.');
        else this.toast('Saving is not available in this browser.', 'warn');
        break;
      case 'load':
        this.callbacks.onLoad();
        return;
      case 'menu':
        this.callbacks.onMenu();
        break;
      case 'region':
        this.callbacks.onRegion();
        return;
    }
    this.renderPanels(true);
  }

  /**
   * Select a character. Picks from the side panels also move the camera to
   * them (clicks in the world already have the person in view).
   */
  select(id, { focus = false } = {}) {
    const changed = this.selectedId !== id;
    this.selectedId = id;
    if (focus && (changed || !this.lastFocus || performance.now() - this.lastFocus > 400)) this.focusOn(id);
    this.renderPanels(true);
  }

  focusOn(id) {
    const c = this.world.getCharacter(id);
    if (!c?.alive) return;
    // Looking at someone else means the camera stops chasing the player.
    const hero = this.world.possessedCharacters()[0];
    if (hero && hero.id !== id) this.follow = false;
    this.lastFocus = performance.now();
    this.worldView.focus?.(id);
  }

  setSpeed(speed) {
    if (speed > 0) this.resumeSpeed = speed;
    this.speed = speed;
    this.renderPanels(true);
  }

  /** Clicked an action in the palette. Social actions need a target first. */
  chooseAction(actionId) {
    const action = this.world.era.actionsById[actionId];
    if (action.target) this.openTargetPicker(action);
    else this.order(actionId, null);
  }

  order(actionId, targetId, object = null) {
    const hero = this.world.possessedCharacters()[0];
    if (!hero) return;
    const now = !hero.activity || this.doNow;
    const result = enqueue(this.world, hero.id, actionId, targetId, { now, object });
    if (!result.ok) this.toast(`Queued, but right now: ${result.reason}`, 'warn');
    this.renderPanels(true);
  }

  // ---------------------------------------------------------------------
  // modals & toasts
  // ---------------------------------------------------------------------

  openTargetPicker(action, object = null) {
    const { world } = this;
    const hero = world.possessedCharacters()[0];
    const people = world
      .livingCharacters()
      .filter((c) => c.id !== hero.id)
      .map((c) => ({ c, rel: getRelationship(hero, c.id), check: canPerform(world, hero, action, c, { object }) }))
      .sort((a, b) => Number(b.check.ok) - Number(a.check.ok) || b.rel.friendship + b.rel.romance - (a.rel.friendship + a.rel.romance));

    this.showModal(`
      <h2>${esc(action.label)} with…</h2>
      <div class="target-list">
        ${people
          .map(({ c, rel, check }) => {
            const where = world.locations.get(c.activity?.phase === 'travel' ? c.activity.destination : c.locationId)?.name ?? '';
            return `<button class="target ${check.ok ? '' : 'unavailable'}" data-target-for="${action.id}" data-target="${c.id}" ${check.ok ? '' : 'disabled'}>
              <span class="swatch" style="background:${householdColor(c.householdId)}"></span>
              <span class="t-name">${esc(fullName(c))}<small>${esc(relationshipLabel(hero, c))} · ${esc(where)}</small></span>
              <span class="t-rel">❤️ ${Math.round(rel.romance)} · 🤝 ${Math.round(rel.friendship)}</span>
              ${check.ok ? '' : `<span class="t-reason">${esc(check.reason)}</span>`}
            </button>`;
          })
          .join('')}
      </div>
      <button class="secondary" data-close>Cancel</button>`);
    this.pendingObject = object;
  }

  // ---------------------------------------------------------------------
  // world objects (click the stove, the TV, the park...)
  // ---------------------------------------------------------------------

  /** E: use whatever is within reach, or anything at the place you're at. */
  interactNearby() {
    const hero = this.world.possessedCharacters()[0];
    if (!hero) return this.toast('Take control of someone first, then press E next to something to use it.');
    const outdoors = !buildingTypeOf(this.world, this.world.locations.get(hero.locationId))?.indoor;
    const ref = this.worldView.nearestObject?.(hero.id) ?? (!hero.position && outdoors ? { locationId: hero.locationId } : null);
    if (!ref) return this.toast('Nothing within reach. Walk up to something with WASD and press E, or click it.');
    const r = this.root.querySelector('#worldHost').getBoundingClientRect();
    this.openObjectMenu({ ...ref, x: r.left + r.width / 2 - 140, y: r.top + r.height / 2 - 120 });
  }

  /**
   * Pop up what can be done with an object. `furnitureId` null means "this
   * whole open-air place" (the park, the riverbank): all its objects.
   */
  openObjectMenu({ locationId, furnitureId = null, x = 200, y = 200 }) {
    const { world } = this;
    const hero = world.possessedCharacters()[0];
    const location = world.locations.get(locationId);
    if (!location) return;
    const refs = furnitureId ? [{ locationId, furnitureId }] : objectsAt(world, locationId).map((o) => ({ locationId, furnitureId: o.furnitureId }));
    const seen = new Set();
    const sections = [];
    for (const ref of refs) {
      const found = resolveObject(world, ref);
      if (!found) continue;
      const actions = objectActions(world, hero, ref).filter((a) => !seen.has(a.id));
      actions.forEach((a) => seen.add(a.id));
      if (!actions.length && !furnitureId) continue;
      sections.push({ ref, piece: found.piece, room: found.type.roomsById[found.piece.roomId], type: found.type, actions });
    }
    const button = (action, ref) => {
      if (!hero) return `<div class="obj-act unavailable">${esc(action.label)}</div>`;
      const check = action.target ? this.anyoneFor(hero, action, ref) : canPerform(world, hero, action, null, { object: ref });
      const ctx = makeContext(world, hero);
      const cost = actionCost(action, ctx);
      const dest = world.locations.get(destinationOf(world, hero, action, null, ref));
      const meta = [typeof action.duration === 'number' ? formatDuration(action.duration) : '', cost ? world.era.formatMoney(cost) : '', action.target ? 'with someone…' : '', dest && dest.id !== hero.locationId ? `go to ${dest.name}` : '']
        .filter(Boolean)
        .join(' · ');
      return `<button class="obj-act ${check.ok ? '' : 'unavailable'}" data-objact="${action.id}" data-ref='${esc(JSON.stringify(ref))}' ${check.ok ? '' : 'disabled'}>
        ${esc(action.label)}<small>${esc(check.ok ? meta : check.reason)}</small></button>`;
    };
    const section = ({ ref, piece, room, type, actions }) => {
      const broken = isBroken(world, ref.locationId, ref.furnitureId);
      const where = [type.rooms.length > 1 ? room.label : '', location.name].filter(Boolean).join(' · ');
      return `<div class="obj-section">
        <h3>${OBJECT_ICONS[piece.kind] ?? '🧩'} ${esc(capitalize(piece.def.label))}${broken ? ' <span class="broken">⚠️ broken</span>' : ''}</h3>
        ${furnitureId ? `<div class="muted">${esc(where)}</div>` : ''}
        <div class="obj-acts">${actions.length ? actions.map((a) => button(a, ref)).join('') : '<p class="muted">Nothing to do here.</p>'}</div>
      </div>`;
    };
    const head = furnitureId ? '' : `<h2>${esc(location.icon ?? '')} ${esc(location.name)}</h2>`;
    const note = hero ? '' : `<p class="muted">Take control of someone to use this.</p>`;
    this.showModal(`${head}${note}${sections.map(section).join('') || '<p class="muted">Nothing to do here.</p>'}<button class="secondary" data-close>Close</button>`, {
      className: 'obj-menu',
      x,
      y,
    });
  }

  /** Is there anyone this social action could be done with, using this object? */
  anyoneFor(hero, action, ref) {
    const { world } = this;
    // Problems with the object itself are the same whoever you ask.
    const solo = canPerform(world, hero, { ...action, target: null, available: undefined }, null, { object: ref });
    if (!solo.ok) return solo;
    const here = world.livingCharacters().filter((c) => c.id !== hero.id && (c.activity?.phase === 'travel' ? c.activity.destination : c.locationId) === ref.locationId);
    let reason = null;
    for (const c of here) {
      const check = canPerform(world, hero, action, c, { object: ref });
      if (check.ok) return check;
      reason ??= check.reason;
    }
    return { ok: false, reason: here.length ? reason : 'nobody here to do it with' };
  }

  chooseObjectAction(actionId, ref) {
    const action = this.world.era.actionsById[actionId];
    if (!action) return;
    if (action.target) return this.openTargetPicker(action, ref);
    this.closeModal();
    this.order(actionId, null, ref);
  }

  /** Feelings that come and go for the person you're playing pop up as toasts. */
  onMoodlet({ characterId, moodlet }) {
    const c = this.world.getCharacter(characterId);
    if (c?.controller !== 'player' || Math.abs(moodlet.value) < 3) return;
    this.toasted ??= new Map();
    const now = this.world.clock.minutes;
    if (now - (this.toasted.get(moodlet.id) ?? -Infinity) < 120) return;
    this.toasted.set(moodlet.id, now);
    const emoji = EMOTIONS[moodlet.emotion]?.emoji ?? '';
    this.toast(`${emoji} ${moodlet.label} (${moodlet.value > 0 ? '+' : ''}${moodlet.value})`, moodlet.value < 0 ? 'warn' : 'mood');
  }

  onPossessedDeath({ characterId, heirs }) {
    const { world } = this;
    const dead = world.getCharacter(characterId);
    const living = heirs.map((id) => world.getCharacter(id)).filter((c) => c?.alive);
    const others = world.livingCharacters().filter((c) => !heirs.includes(c.id)).slice(0, 12);
    const btn = (c) =>
      `<button class="target" data-heir="${c.id}"><span class="swatch" style="background:${householdColor(c.householdId)}"></span>
        <span class="t-name">${esc(fullName(c))}<small>${ageLabel(world, c)} · ${esc(relationshipLabel(dead, c))}</small></span></button>`;
    this.showModal(`
      <h2>🕯️ ${esc(fullName(dead))} has died</h2>
      <p>${esc(dead.firstName)} passed away (${esc(dead.causeOfDeath)}) at ${ageLabel(world, dead)}. Who will you live as next?</p>
      ${living.length ? `<h3>Family</h3><div class="target-list">${living.map(btn).join('')}</div>` : ''}
      <h3>Someone else</h3><div class="target-list">${others.map(btn).join('')}</div>
      <button class="secondary" data-close>Just watch for a while</button>`);
  }

  showModal(html, { className = '', x = null, y = null } = {}) {
    this.modal = true;
    this.pendingObject = null;
    this.el.modal.innerHTML = `<div class="modal-backdrop ${className ? 'light' : ''}" data-close></div><div class="modal ${className}">${html}</div>`;
    if (x != null) {
      // Pop up next to what was clicked, kept on screen.
      const box = this.el.modal.querySelector('.modal');
      const w = box.offsetWidth;
      const h = box.offsetHeight;
      box.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, x + 12))}px`;
      box.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, y - 20))}px`;
    }
    this.el.modal.querySelector('.modal').addEventListener('click', (e) => {
      if (!e.target.closest('[data-close],[data-heir],[data-target-for],[data-objact]')) e.stopPropagation();
    });
  }

  closeModal() {
    this.modal = null;
    this.pendingObject = null;
    this.el.modal.innerHTML = '';
  }

  toast(text, kind = 'info') {
    if (this.film) return this.film.note(text);
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    this.el.toasts.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  // ---------------------------------------------------------------------
  // rendering
  // ---------------------------------------------------------------------

  renderPanels(force = false) {
    this.lastPanelRender = performance.now();
    const { world } = this;
    if (force) for (const el of Object.values(this.el)) if (el) el.__html = null;

    this.el.time.textContent = world.clock.timeLabel();
    this.el.date.textContent = world.clock.dateLabel();
    this.root.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === this.speed));
    this.root.querySelectorAll('[data-log]').forEach((b) => b.classList.toggle('active', b.dataset.log === this.logTab));

    const hero = world.possessedCharacters()[0];
    setHTML(
      this.el.banner,
      hero
        ? `<div class="banner">🎮 You are playing as <strong>${esc(fullName(hero))}</strong> — ${esc(hero.activity?.label ?? (hero.position ? 'walking around (WASD to move, Shift to run, E to use things)' : 'waiting for your orders — pick an action, click an object, or walk with WASD'))}
           <button data-select="${hero.id}">Show</button><button data-cmd="release">Release (Esc)</button></div>`
        : `<div class="banner idle">Click anyone on the map or in the list, then press <strong>Take control</strong> (or <kbd>P</kbd>) to live their life.</div>`,
    );
    setHTML(this.el.viewTools, this.viewToolsHTML(hero));
    setHTML(this.el.people, this.peopleHTML());
    const inspector = this.inspectorSections();
    // The take-control button lives in its own section so frequent updates
    // elsewhere (progress bars, money) never replace it mid-click.
    setHTML(this.el.inspHead, inspector.head);
    setHTML(this.el.inspButton, inspector.button);
    setHTML(this.el.inspTop, inspector.top);
    setHTML(this.el.inspSuggest, inspector.suggest);
    setHTML(this.el.inspControls, inspector.controls);
    setHTML(this.el.inspBottom, inspector.bottom);
    setHTML(this.el.log, this.logHTML());
  }

  viewToolsHTML(hero) {
    const { world } = this;
    const view = this.worldView;
    const insideId = view?.interiorId ?? null;
    const modes = this.callbacks.create3D
      ? `<button data-cmd="view" data-mode="3d" class="${this.viewMode === '3d' ? 'active' : ''}">3D</button><button data-cmd="view" data-mode="2d" class="${this.viewMode === '2d' ? 'active' : ''}">2D</button>`
      : '';
    if (this.viewMode !== '3d') return modes;
    const q = this.quality ?? 'auto';
    const effective = { high: 'High', medium: 'Medium', low: 'Low' }[view?.quality] ?? '';
    const quality = view?.setQuality
      ? `<select id="qualityPicker" title="Graphics quality">${[['auto', `✨ Auto${q === 'auto' && effective ? ` (${effective})` : ''}`], ['high', '✨ High'], ['medium', '✨ Medium'], ['low', '✨ Low']]
          .map(([v, label]) => `<option value="${v}" ${v === q ? 'selected' : ''}>${label}</option>`)
          .join('')}</select>`
      : '';
    const follow = hero ? `<button data-cmd="follow" class="${this.follow ? 'active' : ''}">🎥 Follow ${esc(hero.firstName)}</button>` : '';
    const focus = this.selectedId ? '<button data-cmd="focus">🔍 Focus selected</button>' : '';
    if (insideId) {
      const loc = world.locations.get(insideId);
      const type = buildingTypeOf(world, loc);
      return `${modes}<button data-cmd="exit" class="primary-ghost">⬅ Back to town</button>
        <span class="inside-title">${esc(loc.icon ?? '🏠')} Inside <strong>${esc(loc.name)}</strong> <span class="muted">${esc(type.label)} · ${type.rooms.length} room${type.rooms.length > 1 ? 's' : ''}</span></span>
        ${follow}${focus}${quality}`;
    }
    const selected = world.getCharacter(this.selectedId);
    const lookInside =
      selected && view?.canEnter?.(selected.locationId) && isIndoors(world, selected)
        ? `<button data-cmd="enter">🏠 Look inside with ${esc(selected.firstName)}</button>`
        : '';
    const places = [...world.locations.values()].filter((l) => view?.canEnter?.(l.id));
    const picker = view?.enter
      ? `<select id="enterPicker" title="Look inside a building"><option value="">🏢 Look inside…</option>${places
          .map((l) => `<option value="${esc(l.id)}">${esc(l.name)}</option>`)
          .join('')}</select>`
      : '';
    return `${modes}${follow}${focus}${lookInside}${picker}${quality}
      <span class="hint">Drag to orbit · scroll to zoom · double-click a person to zoom in, a building to look inside</span>`;
  }

  peopleHTML() {
    const { world } = this;
    return [...world.households.values()]
      .map((h) => {
        const members = h.memberIds
          .map((id) => world.getCharacter(id))
          .filter((c) => c?.alive && (!this.filter || fullName(c).toLowerCase().includes(this.filter)));
        if (!members.length) return '';
        return `<div class="household">
          <div class="hh-head"><span class="swatch" style="background:${householdColor(h.id)}"></span>${esc(h.name)}
            <span class="funds ${h.funds < 0 ? 'neg' : ''}">${esc(world.era.formatMoney(h.funds))}</span></div>
          ${members
            .map(
              (c) => `<button class="person ${c.id === this.selectedId ? 'selected' : ''}" data-select="${c.id}">
                <span class="p-name">${c.controller === 'player' ? '🎮 ' : ''}${esc(c.firstName)}</span>
                <span class="p-meta">${ageLabel(world, c)} <span title="${esc(dominantEmotion(c).label)}">${dominantEmotion(c).emoji}</span></span>
                <span class="p-activity">${esc(c.activity?.label ?? 'idle')}</span>
              </button>`,
            )
            .join('')}
        </div>`;
      })
      .join('');
  }

  inspectorSections() {
    const { world } = this;
    const c = world.getCharacter(this.selectedId);
    const none = { head: '', button: '', top: '', suggest: '', controls: '', bottom: '' };
    if (!c) {
      return { ...none, top: `<div class="empty"><h2>${esc(world.era.settingName)}, ${formatYear(world.era.startYear)}</h2>
        <p>${esc(world.era.blurb ?? '')}</p>
        <p>Select a person to see their life. Take control of anyone, anytime: they keep their needs, relationships and history; you just make the choices.</p>
        <ul class="keys"><li><kbd>Space</kbd> pause / resume</li><li><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> speed</li><li><kbd>P</kbd> take control of selected</li><li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk (<kbd>Shift</kbd> runs), through front doors too</li><li><kbd>E</kbd> use what's in front of you (or click any object)</li><li><kbd>Esc</kbd> release control</li><li><kbd>F</kbd> film mode: clean, cinematic, full screen</li></ul></div>` };
    }
    if (!c.alive) {
      return { ...none, top: `<h2>${esc(fullName(c))}</h2><p class="muted">Died on day ${c.diedOnDay + 1} (${esc(c.causeOfDeath)}).</p>`, bottom: this.relationshipsHTML(c) + this.memoriesHTML(c) };
    }

    const stage = stageOf(world, c);
    const stageLabel = world.era.lifeStages.find((s) => s.id === stage)?.label ?? stage;
    const household = world.householdOf(c);
    const job = jobOf(world, c);
    const partner = world.getCharacter(c.partnerId);
    const mood = moodScore(c);
    const emotion = dominantEmotion(c);
    const isHero = c.controller === 'player';
    const activity = c.activity;
    const pct = activity ? Math.round(100 * (1 - activity.remaining / (activity.phase === 'travel' ? activity.travelTotal : activity.duration))) : 0;

    const head = `
      <div class="who">
        <div>
          <h2>${esc(fullName(c))}</h2>
          <div class="muted">${ageLabel(world, c)}-year-old ${esc(stageLabel.toLowerCase())} · ${esc(household?.name ?? '')} household (${esc(world.era.formatMoney(household?.funds ?? 0))})</div>
          <div class="muted">${job ? `${esc(job.title)} at ${esc(world.locations.get(job.locationId)?.name)}` : c.retired ? 'Retired' : stage === 'adult' ? 'Unemployed' : ''}
            ${partner ? ` · ${c.married ? 'Married to' : 'Dating'} <a data-select="${partner.id}">${esc(partner.firstName)}</a>` : ''}
            ${c.pregnancy ? ' · 🤰 Expecting' : ''}</div>
        </div>
        <div class="mood" title="Mood ${mood}/100">${emotion.emoji}<small>${esc(emotion.label)}</small><small class="muted">${moodLabel(mood)} mood</small></div>
      </div>
      <div class="chips">${c.traits.map((t) => `<span class="chip">${esc(world.era.traits[t]?.label ?? t)}</span>`).join('')}</div>`;
    const button = isHero
      ? `<button class="big release" data-cmd="release">Release to autopilot</button>`
      : `<button class="big possess" data-cmd="possess">🎮 Take control of ${esc(c.firstName)}</button>`;
    const top = `
      <div class="now">
        <div class="now-label">${activity ? `${activity.phase === 'travel' ? '🚶 Heading to' : 'Now'}: <strong>${esc(activity.label)}</strong>` : '<em>Idle</em>'}
          ${activity && isHero ? '<button class="mini" data-cmd="stop">Stop</button>' : ''}</div>
        ${activity ? `<div class="bar"><div style="width:${pct}%"></div></div>` : ''}
        <div class="muted">📍 ${esc(whereLabel(world, c))}</div>
      </div>
      <h3>Needs</h3>
      <div class="needs">${NEED_IDS.map((id) => `<div class="need"><span>${NEEDS[id].icon} ${NEEDS[id].label}</span><div class="bar"><div style="width:${Math.round(c.needs[id])}%;background:${needColor(c.needs[id])}"></div></div></div>`).join('')}<div class="need" title="How much they feel like working: energy, mood and temperament"><span>💪 Work Drive</span><div class="bar"><div style="width:${workDrive(world, c)}%;background:${needColor(workDrive(world, c))}"></div></div></div></div>
      ${this.feelingsHTML(c)}`;
    const bottom = `
      <h3>Skills</h3>
      <div class="skills">${Object.entries(world.era.skills)
        .map(([id, label]) => `<div class="skill"><span>${esc(label)}</span><span class="pips">${'●'.repeat(Math.floor(c.skills[id]))}${'○'.repeat(10 - Math.floor(c.skills[id]))}</span></div>`)
        .join('')}</div>
      ${this.relationshipsHTML(c)}
      ${this.memoriesHTML(c)}`;
    return { head, button, top, bottom, suggest: isHero ? this.suggestHTML(c) : '', controls: isHero ? this.controlsHTML(c) : '' };
  }

  /** Moodlets: what's making them feel the way they do. */
  feelingsHTML(c) {
    const list = activeMoodlets(c);
    if (!list.length) return '';
    const now = this.world.clock.minutes;
    return `<h3>Feelings</h3><div class="moodlets">${list
      .map((m) => {
        const left = m.until ? Math.max(0, Math.ceil((m.until - now) / 60)) : null;
        const emotion = EMOTIONS[m.emotion];
        return `<div class="moodlet ${m.value > 0 ? 'pos' : 'neg'}" title="${esc(emotion?.label ?? '')}${left != null ? ` · wears off in ${left}h` : ' · from needs'}">
          <span>${emotion?.emoji ?? ''} ${esc(m.label)}</span><span class="mv">${m.value > 0 ? '+' : ''}${m.value}${left != null ? `<small>${left}h</small>` : ''}</span></div>`;
      })
      .join('')}</div>`;
  }

  /** Things at the hero's current place they can click to use. */
  objectsHereHTML(c) {
    const { world } = this;
    const locationId = c.position?.inside ?? c.locationId;
    const objects = objectsAt(world, locationId).filter((o) => objectActions(world, c, o).length);
    if (!objects.length || c.activity?.phase === 'travel') return '';
    const seen = new Set();
    const chips = objects
      .filter((o) => {
        const key = o.piece.kind;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((o) => `<button class="chip-btn obj ${o.broken ? 'broken' : ''}" data-obj="${locationId}|${o.furnitureId}">${OBJECT_ICONS[o.piece.kind] ?? '🧩'} ${esc(capitalize(o.piece.def.label.replace(/^(the|a|an) /, '')))}${o.broken ? ' ⚠️' : ''}</button>`)
      .join('');
    return `<div class="objects-here"><div class="muted">🧩 Use something here (or click it in 3D, or walk up and press <kbd>E</kbd>):</div>${chips}</div>`;
  }

  suggestHTML(c) {
    const suggestions = rankOptions(this.world, c, { limit: 3 });
    const queue = c.queue.length
      ? `<ol class="queue">${c.queue
          .map((q, i) => {
            const a = this.world.era.actionsById[q.actionId];
            const t = this.world.getCharacter(q.targetId);
            return `<li>${esc(a?.label)}${t ? ` → ${esc(t.firstName)}` : ''} <button class="mini" data-cmd="unqueue" data-index="${i}">✕</button></li>`;
          })
          .join('')}</ol>`
      : '';
    return `<h3>Your choices</h3>${queue}
      ${
        suggestions.length
          ? `<div class="suggest">💡 ${esc(c.firstName)} would like to:
            ${suggestions.map((s) => `<button class="chip-btn" data-target-for="${s.action.id}" data-target="${s.target?.id ?? ''}">${esc(s.action.label)}${s.target ? ` (${esc(s.target.firstName)})` : ''}</button>`).join('')}</div>`
          : ''
      }`;
  }

  controlsHTML(c) {
    const { world } = this;
    const stage = stageOf(world, c);
    const groups = {};
    for (const action of world.era.actions) {
      if (action.selectable === false || !action.stages.includes(stage)) continue;
      (groups[action.category] ??= []).push(action);
    }

    const actionButton = (action) => {
      const check = action.target ? { ok: true } : canPerform(world, c, action, null);
      const ctx = makeContext(world, c);
      const cost = actionCost(action, ctx);
      const dest = action.target ? null : world.locations.get(resolveDestination(world, c, action, null));
      const meta = [
        typeof action.duration === 'number' ? formatDuration(action.duration) : '',
        cost ? world.era.formatMoney(cost) : '',
        action.target ? 'pick someone' : dest && dest.id !== c.locationId ? `@ ${dest.name}` : '',
      ].filter(Boolean);
      return `<button class="act ${check.ok ? '' : 'unavailable'}" data-act="${action.id}" title="${esc(check.ok ? meta.join(' · ') : check.reason)}">
        ${esc(action.label)}<small>${esc(check.ok ? meta.join(' · ') : check.reason)}</small></button>`;
    };

    return `
      <div class="controls">
        ${this.objectsHereHTML(c)}
        <button class="toggle ${this.doNow ? 'on' : ''}" data-cmd="donow">${this.doNow ? '☑' : '☐'} Do it now (interrupt current activity)</button>
        <button class="toggle ${world.settings.autonomyWhenIdle ? 'on' : ''}" data-cmd="autonomy">${world.settings.autonomyWhenIdle ? '☑' : '☐'} Let ${esc(c.firstName)} act on their own when I give no orders</button>
        ${Object.entries(CATEGORY_LABELS)
          .filter(([cat]) => groups[cat])
          .map(([cat, label]) => {
            const open = !this.collapsed.has(cat);
            return `<div class="group"><button class="group-head" data-cmd="togglecat" data-cat="${cat}">${open ? '▾' : '▸'} ${label}</button>
              ${open ? `<div class="acts">${groups[cat].map(actionButton).join('')}</div>` : ''}</div>`;
          })
          .join('')}
      </div>`;
  }

  relationshipsHTML(c) {
    const { world } = this;
    const rels = Object.entries(c.relationships)
      .map(([id, rel]) => ({ other: world.getCharacter(id), rel }))
      .filter((x) => x.other)
      .sort((a, b) => b.rel.friendship + b.rel.romance - (a.rel.friendship + a.rel.romance))
      .slice(0, 10);
    if (!rels.length) return '';
    return `<h3>Relationships</h3><div class="rels">${rels
      .map(
        ({ other, rel }) => `<a class="rel ${other.alive ? '' : 'dead'}" data-select="${other.id}">
          <span>${esc(fullName(other))}${other.alive ? '' : ' †'}<small>${esc(relationshipLabel(c, other))}</small></span>
          <span class="rel-bars"><span title="Friendship" class="${rel.friendship < 0 ? 'neg' : ''}">🤝 ${Math.round(rel.friendship)}</span>${rel.romance > 0 ? `<span title="Romance">❤️ ${Math.round(rel.romance)}</span>` : ''}</span>
        </a>`,
      )
      .join('')}</div>`;
  }

  memoriesHTML(c) {
    if (!c.memories.length) return '';
    return `<h3>Life story</h3><ul class="memories">${c.memories.map((m) => `<li><small>${formatYear(m.year)}</small> ${esc(m.text)}</li>`).join('')}</ul>`;
  }

  logHTML() {
    const { world } = this;
    const selected = this.selectedId;
    const entries = world.log.filter((e) => {
      if (this.logTab === 'highlights') return e.importance === 'major' || (e.kind === 'control') || e.characters.some((id) => world.getCharacter(id)?.controller === 'player');
      if (this.logTab === 'selected') return selected && e.characters.includes(selected);
      return true;
    });
    if (!entries.length) return `<p class="muted">Nothing yet.</p>`;
    return entries
      .slice(-80)
      .reverse()
      .map((e) => `<div class="entry ${e.importance}"><span class="when">Day ${e.day + 1} ${e.time}</span> ${esc(e.text)}</div>`)
      .join('');
  }
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
