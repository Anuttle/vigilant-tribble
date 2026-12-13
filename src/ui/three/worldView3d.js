import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Kit, styleFor, textSprite, hash } from './kit.js';
import { BUILDINGS, buildTree } from './buildings.js';
import { buildPerson, animatePerson, appearanceOf, STAGE_SCALE } from './people.js';
import { Random } from '../../core/random.js';
import { stageOf } from '../../sim/lifeStages.js';
import { fullName } from '../../sim/character.js';
import { householdHue } from '../format.js';

const MAP_CENTER = 50;
const SLOTS_PER_RING = 9;

/** Emoji bubble shown above a character, chosen from the action's tags. */
const ICONS = [
  ['romance', '❤️'], ['hygiene', '🛁'], ['food', '🍽️'], ['faith', '🙏'], ['fitness', '💪'],
  ['art', '🎨'], ['screens', '📱'], ['learning', '📖'], ['conflict', '💢'], ['social', '💬'],
  ['work', '💼'], ['rest', '💤'], ['leisure', '🎈'],
];

/**
 * 3D renderer for any World. It only *reads* simulation state, exactly like
 * the 2D MapView, so the two are interchangeable (see GameView).
 */
export class WorldView3D {
  constructor(container, world, { onSelect } = {}) {
    this.world = world;
    this.onSelect = onSelect;
    this.container = container;
    this.style = styleFor(world.era);
    this.kit = new Kit(this.style);
    this.people = new Map();
    this.places = new Map();
    this.animated = [];
    this.iconTextures = new Map();
    this.start = performance.now();
    this.lastFrame = this.start;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.domElement.className = 'world-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.skyDay = new THREE.Color(world.era.theme?.sky ?? '#8ec5ff');
    this.skyNight = new THREE.Color('#0b1430');
    this.skyDusk = new THREE.Color('#f08a5d');
    this.dayTint = new THREE.Color('#dfefff');
    this.moonTint = new THREE.Color('#6f86c9');
    this.scene.background = this.skyDay.clone();
    this.scene.fog = new THREE.Fog(this.skyDay.clone(), 90, 190);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);
    this.camera.position.set(0, 52, 66);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 4);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.08;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 170;
    this.controls.screenSpacePanning = false;

    this.buildLights();
    this.buildGround();
    this.buildPlaces();
    this.buildPaths();
    this.scatterTrees();
    this.peopleLayer = new THREE.Group();
    this.scene.add(this.peopleLayer);

    this.ringMats = {
      selected: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }),
      possessed: new THREE.MeshBasicMaterial({ color: world.era.theme?.accent ?? '#4fc3f7', transparent: true, opacity: 0.9, depthWrite: false }),
    };
    this.hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });

    this.bindPointer();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  // ------------------------------------------------------------------ build

  toScene(x, y) {
    return new THREE.Vector3(x - MAP_CENTER, 0, y - MAP_CENTER);
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight('#dfefff', '#4a5a3a', 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -70;
    c.right = c.top = 70;
    c.near = 1;
    c.far = 260;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun, this.sun.target);
  }

  buildGround() {
    const grass = this.world.era.theme?.grass ?? '#6a9c4f';
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), this.kit.mat(grass, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  buildPlaces() {
    let homeIndex = 0;
    for (const loc of this.world.locations.values()) {
      const isHome = loc.type === 'home';
      const modelName = isHome ? this.world.era.homes.model : loc.model;
      const builder = BUILDINGS[modelName] ?? BUILDINGS.generic;
      const g = new THREE.Group();
      const pos = this.toScene(loc.x, loc.y);
      g.position.copy(pos);
      // Face the centre of town, roughly, so fronts are visible.
      g.rotation.y = isHome ? ((hash(loc.id) % 3) - 1) * 0.25 : 0;
      const ctx = {
        key: loc.id,
        variant: homeIndex++,
        local: pos,
        tree: (parent, kind, x, z, s) => buildTree(this.kit, parent, kind, x, z, s),
      };
      const result = builder(this.kit, g, ctx);
      const radius = typeof result === 'number' ? result : result.radius;
      if (result?.animate) this.animated.push(result.animate);
      this.scene.add(g);

      // Labels keep a constant on-screen size, so they read at any zoom.
      const label = textSprite(loc.name, { size: 40, height: isHome ? 0.017 : 0.026, screen: true });
      label.position.set(pos.x, isHome ? 6 : 12, pos.z);
      label.material.opacity = isHome ? 0.75 : 0.95;
      this.scene.add(label);
      this.places.set(loc.id, { pos, radius, rotation: g.rotation.y });
    }
  }

  /** Paths: a minimum spanning tree over all places, so every place connects. */
  buildPaths() {
    const nodes = [...this.places.values()].map((p) => p.pos);
    const inTree = [0];
    const edges = [];
    while (inTree.length < nodes.length) {
      let best = null;
      for (const i of inTree) {
        for (let j = 0; j < nodes.length; j++) {
          if (inTree.includes(j)) continue;
          const d = nodes[i].distanceTo(nodes[j]);
          if (!best || d < best.d) best = { i, j, d };
        }
      }
      inTree.push(best.j);
      edges.push([nodes[best.i], nodes[best.j]]);
    }
    this.pathEdges = edges;
    const mat = this.kit.mat(this.style.path, { roughness: 1 });
    for (const [a, b] of edges) {
      const len = a.distanceTo(b);
      const road = new THREE.Mesh(new THREE.BoxGeometry(this.style.pathWidth, 0.04, len), mat);
      road.position.set((a.x + b.x) / 2, 0.02, (a.z + b.z) / 2);
      road.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      road.receiveShadow = true;
      this.scene.add(road);
    }
  }

  scatterTrees() {
    const rng = new Random(`${this.world.seed}-trees`);
    const count = this.world.era.theme?.trees ?? 50;
    const places = [...this.places.values()];
    const nearRoad = (p) =>
      this.pathEdges.some(([a, b]) => {
        const ab = b.clone().sub(a);
        const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
        return a.clone().add(ab.multiplyScalar(t)).distanceTo(p) < 2;
      });
    let placed = 0;
    for (let tries = 0; tries < count * 12 && placed < count; tries++) {
      const p = new THREE.Vector3(rng.float(-62, 62), 0, rng.float(-62, 62));
      if (places.some((pl) => pl.pos.distanceTo(p) < pl.radius + 3.5)) continue;
      if (nearRoad(p)) continue;
      buildTree(this.kit, this.scene, rng.chance(this.style.tunic ? 0.6 : 0.3) ? 'pine' : 'round', p.x, p.z, rng.float(0.8, 1.4));
      placed++;
    }
  }

  // ------------------------------------------------------------------ people

  personView(c) {
    let view = this.people.get(c.id);
    if (view) return view;
    const shirt = `#${new THREE.Color().setHSL(householdHue(c.householdId) / 360, 0.6, 0.5).getHexString()}`;
    const look = appearanceOf(c, this.style, shirt);
    const group = buildPerson(this.kit, look);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 28), this.ringMats.selected);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    ring.visible = false;
    group.add(ring);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 2, 8), this.hitMat);
    hit.position.y = 1;
    hit.userData.characterId = c.id;
    group.add(hit);
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, transparent: true }));
    icon.visible = false;
    this.scene.add(icon);
    this.peopleLayer.add(group);
    view = { group, ring, hit, icon, label: null, labelText: '', iconKey: '', pos: null, heading: 0, phase: (hash(c.id) % 100) / 10, look };
    this.people.set(c.id, view);
    return view;
  }

  removePerson(id) {
    const v = this.people.get(id);
    if (!v) return;
    this.peopleLayer.remove(v.group);
    this.scene.remove(v.icon);
    if (v.label) this.scene.remove(v.label);
    this.people.delete(id);
  }

  /** Point outside a place where its `slot`-th visitor stands. */
  standPoint(locationId, slot) {
    const place = this.places.get(locationId);
    if (!place) return new THREE.Vector3();
    const ring = Math.floor(slot / SLOTS_PER_RING);
    const i = slot % SLOTS_PER_RING;
    const r = place.radius + 1 + ring * 1.1;
    const a = Math.PI / 2 + place.rotation * -1 + (i - (SLOTS_PER_RING - 1) / 2) * (1.15 / (1 + ring * 0.3));
    return place.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }

  iconFor(action) {
    if (!action) return null;
    for (const [tag, emoji] of ICONS) if (action.tags.includes(tag)) return emoji;
    return null;
  }

  iconTexture(emoji) {
    if (!this.iconTextures.has(emoji)) {
      const sprite = textSprite(emoji, { size: 64, background: 'rgba(255,255,255,0.85)', padding: 10 });
      this.iconTextures.set(emoji, sprite.material.map);
    }
    return this.iconTextures.get(emoji);
  }

  // ------------------------------------------------------------------ frame

  /**
   * @param {{selectedId?: string, followId?: string, tickFraction?: number}} state
   */
  render({ selectedId = null, followId = null, tickFraction = 0 } = {}) {
    const now = performance.now();
    const t = (now - this.start) / 1000;
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const { world } = this;

    this.updateDaylight(world.clock.hour + (tickFraction * world.tickMinutes) / 60);
    for (const animate of this.animated) animate(t);

    // Who stands where: group present characters per place, stable order.
    const atPlace = new Map();
    const living = world.livingCharacters();
    for (const c of living) {
      if (c.activity?.phase === 'travel') continue;
      if (!atPlace.has(c.locationId)) atPlace.set(c.locationId, []);
      atPlace.get(c.locationId).push(c);
    }

    const seen = new Set();
    for (const c of living) {
      seen.add(c.id);
      const view = this.personView(c);
      const activity = c.activity;
      const action = activity ? world.era.actionsById[activity.actionId] : null;
      const stage = stageOf(world, c);
      const scale = STAGE_SCALE[stage] ?? 1;
      let target;
      let pose = 'idle';
      let hidden = false;

      if (activity?.phase === 'travel') {
        const from = this.standPoint(activity.from, 0);
        const to = this.standPoint(activity.destination, 0);
        const done = 1 - (activity.remaining - tickFraction * world.tickMinutes) / activity.travelTotal;
        target = from.lerp(to, Math.max(0, Math.min(1, done)));
        pose = 'walk';
      } else {
        const slot = atPlace.get(c.locationId).indexOf(c);
        target = this.standPoint(c.locationId, slot);
        const home = world.locations.get(c.locationId)?.type === 'home';
        if (action?.category === 'rest' && action.id !== 'wait') {
          if (home) hidden = true;
          else pose = 'lie';
        } else if (action?.category === 'work' && activity) pose = 'work';
        else if (action?.target) pose = 'talk';
      }

      // Smoothly approach the target; snap if far (load, teleport).
      if (!view.pos || view.pos.distanceTo(target) > 25) view.pos = target.clone();
      const before = view.pos.clone();
      view.pos.lerp(target, Math.min(1, dt * (pose === 'walk' ? 14 : 5)));
      const moved = view.pos.clone().sub(before);
      if (moved.lengthSq() > 1e-5) view.heading = Math.atan2(moved.x, moved.z);
      else if (action?.target && activity?.phase === 'perform') {
        const other = this.people.get(activity.targetId)?.pos;
        if (other) view.heading = Math.atan2(other.x - view.pos.x, other.z - view.pos.z);
      } else if (pose !== 'walk') {
        const place = this.places.get(c.locationId);
        if (place) view.heading = Math.atan2(view.pos.x - place.pos.x, view.pos.z - place.pos.z);
      }

      const g = view.group;
      g.visible = !hidden;
      g.position.copy(view.pos);
      g.rotation.y = lerpAngle(g.rotation.y, view.heading, Math.min(1, dt * 8));
      g.scale.setScalar(scale);
      animatePerson(g, moved.lengthSq() > 1e-6 ? 'walk' : pose, t, view.phase);

      const isSelected = c.id === selectedId;
      const isHero = c.controller === 'player';
      view.ring.visible = isSelected || isHero;
      view.ring.material = isHero ? this.ringMats.possessed : this.ringMats.selected;
      if (isHero) view.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.12);

      const headY = hidden ? 6.2 : 1.95 * scale + 0.45;
      const emoji = activity?.phase === 'perform' ? this.iconFor(action) : null;
      view.icon.visible = Boolean(emoji);
      if (emoji) {
        if (view.iconKey !== emoji) {
          view.icon.material.map = this.iconTexture(emoji);
          view.icon.material.needsUpdate = true;
          view.iconKey = emoji;
        }
        const s = isSelected || isHero ? 1 : 0.7;
        view.icon.scale.set(s, s, 1);
        view.icon.position.set(view.pos.x, headY + (isSelected || isHero ? 1.1 : 0.35), view.pos.z);
      }

      const wantLabel = isSelected || isHero;
      const text = wantLabel ? `${isHero ? '🎮 ' : ''}${fullName(c)}` : '';
      if (view.labelText !== text) {
        if (view.label) this.scene.remove(view.label);
        view.label = text ? textSprite(text, { size: 40, height: 0.028, screen: true, background: isHero ? 'rgba(6,36,51,0.85)' : undefined }) : null;
        if (view.label) this.scene.add(view.label);
        view.labelText = text;
      }
      if (view.label) view.label.position.set(view.pos.x, headY + 0.25, view.pos.z);
    }
    for (const id of [...this.people.keys()]) if (!seen.has(id)) this.removePerson(id);

    this.updateCamera(followId, dt);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  updateDaylight(hour) {
    const angle = ((hour - 6) / 12) * Math.PI; // 6am sunrise, 6pm sunset
    const elevation = Math.sin(angle);
    const day = smoothstep(-0.15, 0.3, elevation);
    const dusk = Math.max(0, 1 - Math.abs(elevation) / 0.3) * (elevation > -0.2 ? 1 : 0);

    const sky = this.skyNight.clone().lerp(this.skyDay, day).lerp(this.skyDusk, dusk * 0.35);
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    // By night the same light becomes a cool moon on the other side of the sky.
    const moon = day < 0.5;
    const skyAngle = moon ? angle + Math.PI : angle;
    this.sun.position.set(Math.cos(skyAngle) * 80, Math.max(0.35, Math.abs(Math.sin(skyAngle))) * 90 + 8, 35);
    this.sun.intensity = moon ? 0.55 * (1 - day * 2) + 0.1 : 0.15 + 2.3 * day;
    this.sun.color.set(moon ? '#9db4ff' : dusk > 0.4 ? '#ffc08a' : '#fff4e0');
    this.hemi.intensity = 0.7 + 0.45 * day;
    this.hemi.color.copy(this.moonTint).lerp(this.dayTint, day);
    this.kit.setNight(1 - day);
  }

  updateCamera(followId, dt) {
    const id = followId ?? this.focusId;
    const view = id && this.people.get(id);
    if (!view?.pos) return;
    const goal = view.pos.clone().setY(0.8);
    const delta = goal.sub(this.controls.target).multiplyScalar(Math.min(1, dt * 3));
    this.controls.target.add(delta);
    this.camera.position.add(delta);
    if (!followId && this.controls.target.distanceTo(view.pos) < 0.5) this.focusId = null;
  }

  /** Glide the camera to a character (and zoom in a little). */
  focus(id) {
    this.focusId = id;
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (offset.length() > 18) {
      offset.setLength(14);
      this.camera.position.copy(this.controls.target).add(offset);
    }
  }

  // ------------------------------------------------------------------ input

  bindPointer() {
    const el = this.renderer.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const pick = (e) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const hits = ray.intersectObjects([...this.people.values()].filter((v) => v.group.visible).map((v) => v.hit), false);
      // In a crowd several hit-cylinders overlap: take the body nearest the ray.
      let best = null;
      for (const h of hits) {
        const view = this.people.get(h.object.userData.characterId);
        const centre = view.pos.clone().setY(view.group.scale.y);
        const d = ray.ray.distanceToPoint(centre);
        if (!best || d < best.d) best = { d, id: h.object.userData.characterId };
      }
      return best?.id ?? null;
    };
    let down = null;
    this.onPointerDown = (e) => (down = { x: e.clientX, y: e.clientY });
    this.onPointerUp = (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const id = pick(e);
      if (id) this.onSelect?.(id);
    };
    this.onDblClick = (e) => {
      const id = pick(e);
      if (id) this.focus(id);
    };
    let lastMove = 0;
    this.onPointerMove = (e) => {
      if (e.buttons || performance.now() - lastMove < 80) return;
      lastMove = performance.now();
      el.style.cursor = pick(e) ? 'pointer' : 'grab';
    };
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('dblclick', this.onDblClick);
    el.addEventListener('pointermove', this.onPointerMove);
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      if (o.material?.map) o.material.map.dispose();
    });
    for (const m of this.kit.materials.values()) m.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function lerpAngle(a, b, t) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}
