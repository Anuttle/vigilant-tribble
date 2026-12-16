import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from './sky.js';
import { TEXTURES } from './textures.js';
import { QUALITY, PostFX, AdaptiveQuality } from './graphics.js';
import { Kit, styleFor, textSprite, hash, pickBy, bakeStatic } from './kit.js';
import { BUILDINGS, buildTree } from './buildings.js';
import { buildExterior } from './architecture.js';
import { STAGE_SCALE } from './people.js';
import { PeopleLayer, iconFor } from './personView.js';
import { InteriorModel } from './interior.js';
import { Random } from '../../core/random.js';
import { stageOf } from '../../sim/lifeStages.js';
import { buildingTypeOf, isIndoors, occupantsOf } from '../../sim/interiors.js';
import { dominantEmotion } from '../../sim/mood.js';
import { isBroken } from '../../sim/objects.js';
import { startRoaming, roamTo, stepInside, enterBuilding } from '../../sim/roaming.js';

const WALK_SPEED = 3.4; // metres per second, town scale
const RUN_SPEED = 7;
const INDOOR_SPEED = 2.6;
const BODY_RADIUS = 0.32;

const MAP_CENTER = 50;
const SLOTS_PER_RING = 9;

/**
 * 3D renderer for any World. It only *reads* simulation state, exactly like
 * the 2D MapView, so the two are interchangeable (see GameView).
 */
export class WorldView3D {
  constructor(container, world, { onSelect, onModeChange, onObject, quality = 'auto' } = {}) {
    this.world = world;
    this.onSelect = onSelect;
    this.onObject = onObject;
    this.onModeChange = onModeChange;
    this.interior = null;
    this.daylight = 1;
    this.container = container;
    this.style = styleFor(world.era);
    this.kit = new Kit(this.style);
    this.places = new Map();
    this.animated = [];
    this.trees = [];
    this.iconTextures = new Map();
    this.start = performance.now();
    this.lastFrame = this.start;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.domElement.className = 'world-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.skyDay = new THREE.Color(world.era.theme?.sky ?? '#8ec5ff');
    this.dayTint = new THREE.Color('#dfefff');
    this.moonTint = new THREE.Color('#6f86c9');
    this.scene.background = this.skyDay.clone();
    this.scene.fog = new THREE.Fog(this.skyDay.clone(), 150, 320);
    // Soft image-based light so materials pick up gentle reflections.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.35;
    this.sky = new Sky(this.scene, { day: world.era.theme?.sky });
    this.scene.background = null;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);
    this.camera.position.set(0, 52, 66);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 4);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.08;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 170;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('start', () => {
      this.focusId = null;
      this.zoomGoal = null;
    });

    this.buildLights();
    this.buildGround();
    this.buildPlaces();
    this.buildPaths();
    this.scatterTrees();
    this.scatterGrass();
    this.accent = world.era.theme?.accent ?? '#4fc3f7';
    this.townPeople = new PeopleLayer(this.scene, this.kit, this.style, { accent: this.accent, iconTextures: this.iconTextures });

    this.qualitySetting = quality;
    this.adaptive = new AdaptiveQuality((next) => this.applyQuality(next));
    this.applyQuality(quality === 'auto' ? 'high' : quality);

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
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
  }

  buildGround() {
    const grass = this.world.era.theme?.grass ?? '#6a9c4f';
    const map = TEXTURES.grass(grass).clone();
    map.needsUpdate = true;
    map.repeat.set(70, 70);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), new THREE.MeshStandardMaterial({ map, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  buildPlaces() {
    let homeIndex = 0;
    this.buildingGroups = [];
    for (const loc of this.world.locations.values()) {
      const isHome = loc.type === 'home';
      const type = buildingTypeOf(this.world, loc);
      const modelName = loc.model ?? type.model;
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
      // Buildings with an `exterior` are drawn from their floor plan, so the
      // outside matches the rooms inside; the rest keep a hand-built model.
      const result = !loc.model && type.exterior ? buildExterior(this.kit, g, type, { ...ctx, name: loc.name, accent: this.world.era.theme?.accent }) : builder(this.kit, g, ctx);
      bakeStatic(g);
      g.userData.locationId = loc.id;
      this.buildingGroups.push(g);
      const radius = typeof result === 'number' ? result : result.radius;
      if (result?.animate) this.animated.push(result.animate);
      this.scene.add(g);

      // Labels keep a constant on-screen size, so they read at any zoom.
      this.places.set(loc.id, {
        loc, pos, radius, rotation: g.rotation.y, count: 0,
        height: result?.height ?? (isHome ? 4 : 10),
        footprint: result?.footprint ?? null,
        door: result?.door ?? null,
      });
      const place = this.places.get(loc.id);
      place.label = this.placeLabel(loc, 0);
      this.scene.add(place.label);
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
    const roadTex = (this.style.tunic ? TEXTURES.earth : TEXTURES.road)(this.style.path);
    const mat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 1 });
    for (const [a, b] of edges) {
      const len = a.distanceTo(b);
      const geo = new THREE.BoxGeometry(this.style.pathWidth, 0.04, len);
      // Tile the texture along the road instead of stretching it.
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (this.style.pathWidth / 3), uv.getY(i) * (len / 3));
      const road = new THREE.Mesh(geo, mat);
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
      const tree = buildTree(this.kit, this.scene, rng.chance(this.style.tunic ? 0.6 : 0.3) ? 'pine' : 'round', p.x, p.z, rng.float(0.8, 1.4));
      tree.rotation.y = rng.float(0, Math.PI * 2);
      this.trees.push({ tree, phase: rng.float(0, 6) });
      placed++;
    }
    this.animated.push((t) => {
      for (const { tree, phase } of this.trees) tree.rotation.z = Math.sin(t * 1.1 + phase) * 0.025;
    });
  }

  /** Instanced grass tufts, flowers and pebbles across open ground. */
  scatterGrass() {
    const rng = new Random(`${this.world.seed}-grass`);
    const places = [...this.places.values()];
    const grass = new THREE.Color(this.world.era.theme?.grass ?? '#6a9c4f');
    const tuftGeo = new THREE.ConeGeometry(0.16, 0.38, 4);
    tuftGeo.translate(0, 0.19, 0);
    const flowerGeo = new THREE.IcosahedronGeometry(0.09, 0);
    flowerGeo.translate(0, 0.32, 0);
    const make = (geo, color, count) => {
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }), count);
      mesh.userData.noAO = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    const tufts = make(tuftGeo, '#ffffff', 2600);
    const flowers = make(flowerGeo, '#ffffff', 500);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    const palette = ['#f6e05e', '#f4a7c0', '#ffffff', '#b9a4f5', '#f28c5b'];
    const fill = (mesh, count, colorOf, scaleRange) => {
      let i = 0;
      for (let tries = 0; i < count && tries < count * 6; tries++) {
        const p = new THREE.Vector3(rng.float(-75, 75), 0, rng.float(-75, 75));
        if (places.some((pl) => pl.pos.distanceTo(p) < pl.radius + 1.5)) continue;
        if (this.pathEdges.some(([a, b]) => distToSegment(p, a, b) < this.style.pathWidth)) continue;
        // Cluster: tufts like company.
        const n = 1 + Math.floor(rng.float(0, 4));
        for (let k = 0; k < n && i < count; k++, i++) {
          const s = rng.float(...scaleRange);
          q.setFromEuler(new THREE.Euler(rng.float(-0.25, 0.25), rng.float(0, 6), rng.float(-0.25, 0.25)));
          m.compose(new THREE.Vector3(p.x + rng.float(-0.6, 0.6), 0, p.z + rng.float(-0.6, 0.6)), q, new THREE.Vector3(s, s * rng.float(0.8, 1.4), s));
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, colorOf(c));
        }
      }
      mesh.userData.max = i;
      mesh.count = i;
      mesh.instanceMatrix.needsUpdate = true;
      this.scene.add(mesh);
    };
    fill(tufts, 2600, (col) => col.copy(grass).offsetHSL(rng.float(-0.03, 0.03), 0.05, rng.float(-0.12, 0.04)), [0.7, 1.4]);
    fill(flowers, this.style.tunic ? 380 : 260, (col) => col.set(rng.pick(palette)), [0.8, 1.3]);
    this.groundDetail = [tufts, flowers];
  }

  // ------------------------------------------------------------------ quality

  /** 'auto' | 'high' | 'medium' | 'low' as chosen by the player. */
  setQuality(setting) {
    this.qualitySetting = setting;
    this.adaptive.samples = [];
    this.adaptive.cooldown = 2;
    this.applyQuality(setting === 'auto' ? 'high' : setting);
  }

  applyQuality(name) {
    const preset = QUALITY[name] ?? QUALITY.high;
    this.quality = name;
    this.preset = preset;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.pixelRatio));
    if (this.sun.shadow.mapSize.x !== preset.shadowMapSize) {
      this.sun.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    for (const mesh of this.groundDetail ?? []) mesh.count = Math.floor(mesh.userData.max * preset.details);
    this.post?.dispose();
    this.post = new PostFX(this.renderer, this.scene, this.camera, preset, { aoRadius: 1.6 });
    if (this.interior) {
      this.interior.post.dispose();
      this.interior.post = new PostFX(this.renderer, this.interior.scene, this.camera, preset, { aoRadius: 0.7, indoor: true });
    }
    this.resize();
    this.onQualityChange?.(name);
  }

  // ------------------------------------------------------------------ town people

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
    const frame = { t, dt, selectedId, tickFraction };

    this.updateDaylight(world.clock.hour + (tickFraction * world.tickMinutes) / 60, t, dt);
    for (const animate of this.animated) animate(t);
    this.followInside(followId);

    if (this.interior) this.renderInterior(frame);
    else this.renderTown(frame);

    this.updateCamera(followId, dt);
    this.controls.update();
    this.sky.follow(this.camera);
    (this.interior?.post ?? this.post).render();
    if (this.qualitySetting === 'auto') this.adaptive.sample(dt, this.quality);
  }

  renderTown({ t, dt, selectedId, tickFraction }) {
    const { world } = this;
    // Who stands where outdoors: group present characters per place, stable order.
    const atPlace = new Map();
    const living = world.livingCharacters();
    const inside = new Map();
    for (const c of living) {
      if (c.activity?.phase === 'travel' || (c.position && !c.position.inside)) continue;
      if (isIndoors(world, c)) {
        inside.set(c.locationId, (inside.get(c.locationId) ?? 0) + 1);
        continue;
      }
      if (!atPlace.has(c.locationId)) atPlace.set(c.locationId, []);
      atPlace.get(c.locationId).push(c);
    }
    this.updateOccupancy(inside);

    const seen = new Set();
    for (const c of living) {
      seen.add(c.id);
      const activity = c.activity;
      const action = activity ? world.era.actionsById[activity.actionId] : null;
      const scale = STAGE_SCALE[stageOf(world, c)] ?? 1;
      let target;
      let pose = 'idle';
      let hidden = false;
      let faceTowards = null;
      let direct = false;

      if (c.position && !c.position.inside) {
        // Walked around by hand: exactly where the player put them.
        target = this.toScene(c.position.x, c.position.y);
        pose = this.walkPose(c.id);
        direct = true;
      } else if (activity?.phase === 'travel') {
        const start = activity.fromPosition;
        const from = start && !start.inside ? this.toScene(start.x, start.y) : this.standPoint(activity.from, 0);
        const to = this.standPoint(activity.destination, 0);
        const done = 1 - (activity.remaining - tickFraction * world.tickMinutes) / activity.travelTotal;
        target = from.lerp(to, Math.max(0, Math.min(1, done)));
        pose = 'walk';
      } else if (isIndoors(world, c)) {
        // Indoors: hidden in town; parked at the door so leaving looks right.
        target = this.standPoint(c.locationId, 0);
        hidden = true;
      } else {
        const slot = atPlace.get(c.locationId).indexOf(c);
        target = this.standPoint(c.locationId, slot);
        if (action?.category === 'rest' && action.id !== 'wait') pose = 'lie';
        else if (action?.category === 'work' && activity) pose = 'work';
        else if (action?.target) pose = 'talk';
        const other = action?.target && activity?.phase === 'perform' ? this.townPeople.positionOf(activity.targetId) : null;
        const place = this.places.get(c.locationId);
        faceTowards = other ?? (place ? view2(place.pos, target) : null);
      }
      const hero = c.controller === 'player';
      this.townPeople.update(c, {
        target, pose, hidden, scale, faceTowards, t, dt, direct, stage: stageOf(world, c),
        selected: c.id === selectedId, hero,
        emoji: activity?.phase === 'perform' ? iconFor(action) : feelingIcon(c),
      });
    }
    this.townPeople.prune(seen);
  }

  /** Show "· 3 inside" on building labels when the count changes. */
  updateOccupancy(inside) {
    for (const [id, place] of this.places) {
      const n = inside.get(id) ?? 0;
      if (place.count === n) continue;
      place.count = n;
      this.scene.remove(place.label);
      place.label = this.placeLabel(place.loc, n);
      this.scene.add(place.label);
    }
  }

  placeLabel(loc, count) {
    const isHome = loc.type === 'home';
    const text = count ? `${loc.name} · ${count} inside` : loc.name;
    const label = textSprite(text, { size: 40, height: isHome ? 0.017 : 0.026, screen: true });
    const place = this.places.get(loc.id);
    label.position.set(place?.pos.x ?? 0, (place?.height ?? (isHome ? 4 : 10)) + (isHome ? 1.6 : 2.4), place?.pos.z ?? 0);
    label.material.opacity = isHome ? 0.75 : 0.95;
    return label;
  }

  // ------------------------------------------------------------------ interiors

  /** Can this place be looked inside? */
  canEnter(locationId) {
    const loc = this.world.locations.get(locationId);
    return Boolean(loc && buildingTypeOf(this.world, loc)?.indoor);
  }

  get interiorId() {
    return this.interior?.locationId ?? null;
  }

  /** Switch to a cut-away view of a building's inside. */
  enter(locationId, { auto = false } = {}) {
    if (!this.canEnter(locationId)) return false;
    if (this.interior?.locationId === locationId) {
      this.interior.auto = auto;
      return true;
    }
    const saved = this.interior?.saved ?? { pos: this.camera.position.clone(), target: this.controls.target.clone() };
    this.closeInterior();
    const loc = this.world.locations.get(locationId);
    const type = buildingTypeOf(this.world, loc);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(this.style.tunic ? '#1c1712' : '#1a1f27');
    const model = new InteriorModel(this.kit, type, this.style, { walls: this.wallColorOf(loc) });
    scene.add(model.group);
    const hemi = new THREE.HemisphereLight('#fff6e8', '#4a4036', 1.5);
    const key = new THREE.DirectionalLight('#fff1dc', 1.6);
    key.position.set(type.width * 0.3, 14, type.depth * 0.9);
    key.castShadow = true;
    const size = Math.max(type.width, type.depth);
    const c = key.shadow.camera;
    c.left = c.bottom = -size;
    c.right = c.top = size;
    c.near = 1;
    c.far = 50;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 3;
    key.shadow.bias = -0.0008;
    scene.add(hemi, key, key.target);
    for (const room of type.rooms) {
      const lamp = new THREE.PointLight(this.style.tunic ? '#ffb15e' : '#fff0d2', 0, Math.max(room.w, room.d) * 1.8, 1.2);
      lamp.position.copy(model.at(room.x + room.w / 2, 2.4, room.z + room.d / 2));
      scene.add(lamp);
      model.lamps = [...(model.lamps ?? []), lamp];
    }
    const people = new PeopleLayer(scene, this.kit, this.style, { accent: this.accent, iconTextures: this.iconTextures, iconScale: 0.7 });
    scene.environment = this.envMap;
    scene.environmentIntensity = 0.45;
    const post = new PostFX(this.renderer, scene, this.camera, this.preset, { aoRadius: 0.7, indoor: true });
    const buffer = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    post.setSize(buffer.x, buffer.y);
    this.interior = { locationId, type, scene, model, people, hemi, key, saved, auto, post };

    this.camera.position.set(0, size * 0.78 + 2.5, size * 0.72 + 3);
    this.controls.target.set(0, 0.6, 0.5);
    this.controls.minDistance = 3;
    this.controls.maxDistance = 45;
    this.focusId = null;
    this.onModeChange?.({ inside: locationId, auto });
    return true;
  }

  /** Back to the town view, restoring the camera. */
  exit({ auto = false } = {}) {
    if (!this.interior) return;
    const { saved } = this.interior;
    this.closeInterior();
    this.camera.position.copy(saved.pos);
    this.controls.target.copy(saved.target);
    this.controls.minDistance = 6;
    this.controls.maxDistance = 170;
    this.onModeChange?.({ inside: null, auto });
  }

  closeInterior() {
    if (!this.interior) return;
    for (const sprite of this.interior.markers?.values() ?? []) {
      sprite.material.map.dispose();
      sprite.material.dispose();
    }
    this.interior.people.dispose();
    this.interior.model.dispose();
    this.interior.post.dispose();
    this.interior = null;
  }

  wallColorOf(loc) {
    if (loc.type !== 'home') return undefined;
    return this.style.tunic ? '#d9c7a0' : pickBy(['#ece6da', '#e4ece6', '#ece4ea', '#efe9d6'], loc.id);
  }

  /** While following the player, look inside wherever they are. */
  followInside(followId) {
    if (!followId) return;
    const hero = this.world.getCharacter(followId);
    if (!hero) return;
    if (isIndoors(this.world, hero)) {
      if (this.interior?.locationId !== hero.locationId) this.enter(hero.locationId, { auto: true });
    } else if (this.interior) this.exit({ auto: true });
  }

  renderInterior({ t, dt, selectedId }) {
    const { world } = this;
    const { locationId, model, people } = this.interior;
    const night = 1 - this.daylight;
    this.interior.hemi.intensity = 1.1 - night * 0.5;
    this.interior.key.intensity = 1.3 - night * 1.05;
    for (const lamp of model.lamps ?? []) lamp.intensity = 0.8 + night * 4.5;

    const occupants = occupantsOf(world, locationId);
    const seen = new Set();
    for (const c of occupants) {
      seen.add(c.id);
      const activity = c.activity?.phase === 'perform' ? c.activity : null;
      const action = activity ? world.era.actionsById[activity.actionId] : null;
      const spot = activity?.spot;
      const seat = spot?.furnitureId ? model.seatPoint(spot.furnitureId, spot.seat) : spot?.near ? model.nearPoint(spot.near) : null;
      let target;
      let pose = 'idle';
      let heading = null;
      let faceTowards = null;
      const direct = Boolean(c.position?.inside);
      if (direct) {
        target = model.planPoint(c.position.x, c.position.z);
        pose = this.walkPose(c.id);
      } else if (seat) {
        target = seat.pos;
        pose = seat.pose === 'walk' ? 'run' : seat.pose ?? (action?.category === 'work' || action?.repairs ? 'work' : 'stand');
        heading = seat.heading;
      } else {
        target = model.roomPoint(spot?.roomId ?? model.type.entry.id, c.id);
        if (action?.category === 'rest' && action.id !== 'wait') pose = 'lie';
        else if (action?.category === 'work') pose = 'work';
        else if (action?.target) pose = 'talk';
      }
      if (action?.target && !seat) faceTowards = people.positionOf(activity.targetId);
      people.update(c, {
        target, pose, heading, faceTowards, t, dt, direct, stage: stageOf(world, c),
        appearAt: model.doorPoint(),
        scale: (STAGE_SCALE[stageOf(world, c)] ?? 1) * 0.9,
        selected: c.id === selectedId,
        hero: c.controller === 'player',
        emoji: activity ? iconFor(action) : feelingIcon(c),
        speed: 3,
        snapDistance: 40,
      });
    }
    people.prune(seen);
    this.syncBrokenMarkers();
  }

  /** A little ⚠️ over anything broken in the building you're looking into. */
  syncBrokenMarkers() {
    const { locationId, model, scene } = this.interior;
    const markers = (this.interior.markers ??= new Map());
    for (const id of Object.keys(model.type.furnitureById)) {
      const broken = isBroken(this.world, locationId, id);
      if (broken && !markers.has(id)) {
        const sprite = textSprite('⚠️ broken', { size: 40, background: 'rgba(120,20,10,0.85)', padding: 10, height: 0.42 });
        sprite.position.copy(model.piecePoint(id)).add(new THREE.Vector3(0, 0.55, 0));
        sprite.renderOrder = 10;
        scene.add(sprite);
        markers.set(id, sprite);
      } else if (!broken && markers.has(id)) {
        const sprite = markers.get(id);
        scene.remove(sprite);
        sprite.material.map.dispose();
        sprite.material.dispose();
        markers.delete(id);
      }
    }
    const bob = Math.sin(performance.now() / 300) * 0.04;
    for (const [id, sprite] of markers) sprite.position.y = model.piecePoint(id).y + 0.55 + bob;
  }

  updateDaylight(hour, t = 0, dt = 0) {
    const angle = ((hour - 6) / 12) * Math.PI; // 6am sunrise, 6pm sunset
    const elevation = Math.sin(angle);
    const day = smoothstep(-0.15, 0.3, elevation);
    const dusk = Math.max(0, 1 - Math.abs(elevation) / 0.3) * (elevation > -0.2 ? 1 : 0);

    const sunDir = new THREE.Vector3(Math.cos(angle) * 80, Math.sin(angle) * 90 + 8, 35).normalize();
    const horizon = this.sky.update({ day, dusk, sunDir, t, dt });
    this.scene.fog.color.copy(horizon);
    this.scene.environmentIntensity = 0.08 + 0.17 * day;
    this.post?.setNight(1 - day);
    this.interior?.post.setNight(1 - day);
    // Indoors, the world beyond the cut-away is a dimmed version of the sky.
    if (this.interior) this.interior.scene.background.copy(horizon).multiplyScalar(0.45);
    // By night the same light becomes a cool moon on the other side of the sky.
    const moon = day < 0.5;
    const skyAngle = moon ? angle + Math.PI : angle;
    this.sun.position.set(Math.cos(skyAngle) * 80, Math.max(0.35, Math.abs(Math.sin(skyAngle))) * 90 + 8, 35);
    this.sun.intensity = moon ? 0.55 * (1 - day * 2) + 0.1 : 0.15 + 2.1 * day;
    this.sun.color.set(moon ? '#9db4ff' : dusk > 0.4 ? '#ffc08a' : '#fff4e0');
    this.hemi.intensity = 0.6 + 0.3 * day;
    this.hemi.color.copy(this.moonTint).lerp(this.dayTint, day);
    this.kit.setNight(1 - day);
    this.daylight = day;
  }

  updateCamera(followId, dt) {
    const id = followId ?? this.focusId;
    const layer = this.interior?.people ?? this.townPeople;
    const pos = id && layer.positionOf(id);
    if (!pos) return;
    const hiddenInTown = !this.interior && !layer.views.get(id)?.group.visible;
    if (hiddenInTown && followId) return;
    const goal = pos.clone().setY(this.interior ? 0.6 : 0.8);
    const steering = this.steering && performance.now() - this.steering.last < 600;
    const delta = goal.clone().sub(this.controls.target).multiplyScalar(Math.min(1, dt * (steering ? 9 : 3)));
    this.controls.target.add(delta);
    this.camera.position.add(delta);
    // Ease the zoom in, too, rather than jumping.
    if (this.zoomGoal) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      const len = offset.length();
      const next = len + (this.zoomGoal - len) * Math.min(1, dt * 2.5);
      this.camera.position.copy(this.controls.target).add(offset.setLength(next));
      if (Math.abs(next - this.zoomGoal) < 0.2) this.zoomGoal = null;
    }
  }

  /** Glide the camera to a character (and zoom in a little). */
  focus(id) {
    const c = this.world.getCharacter(id);
    if (c && isIndoors(this.world, c)) this.enter(c.locationId, { auto: true });
    else if (this.interior) this.exit({ auto: true });
    // Keep tracking them until the player moves the camera themselves.
    this.focusId = id;
    const distance = this.camera.position.distanceTo(this.controls.target);
    // Indoors the whole cut-away stays in frame; outdoors, zoom in a little.
    this.zoomGoal = !this.interior && distance > 20 ? 16 : null;
  }

  // ------------------------------------------------------------------ walking (WASD)

  /** 'walk' / 'run' while the player is moving someone, else standing. */
  walkPose(id) {
    const s = this.steering;
    if (!s || s.id !== id || performance.now() - s.last > 150) return 'idle';
    return s.run ? 'run' : 'walk';
  }

  /**
   * Move a character you control, relative to the camera: forward/right in
   * -1..1. Starts roaming where they stand, bumps into buildings, walls and
   * furniture, and walks in and out through front doors.
   * @returns {boolean} whether they could be moved
   */
  steer(id, { forward = 0, right = 0, run = false }, dt) {
    const { world } = this;
    const c = world.getCharacter(id);
    if (!c?.alive || c.controller !== 'player') return false;
    if (!forward && !right) return true;
    if (!c.position && !this.beginRoaming(c)) return false;

    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const move = fwd.multiplyScalar(forward).add(side.multiplyScalar(right));
    if (move.lengthSq() > 1) move.normalize();
    this.steering = { id, run, last: performance.now() };
    // Walking needs a close camera: ease in if it is zoomed far out.
    if (!this.interior && this.camera.position.distanceTo(this.controls.target) > 26) this.zoomGoal = 18;

    if (c.position.inside) {
      const step = move.multiplyScalar((run ? INDOOR_SPEED * 1.7 : INDOOR_SPEED) * dt);
      const result = stepInside(world, id, step.x, step.z);
      if (result.outside) this.walkOut(c);
      return true;
    }
    const step = move.multiplyScalar((run ? RUN_SPEED : WALK_SPEED) * dt);
    const here = this.toScene(c.position.x, c.position.y);
    const door = this.doorAt(here.clone().add(step), step);
    if (door) {
      enterBuilding(world, id, door);
      return true;
    }
    const next = here.clone();
    if (!this.blockedAt(next.clone().setX(next.x + step.x))) next.x += step.x;
    if (!this.blockedAt(next.clone().setZ(next.z + step.z))) next.z += step.z;
    next.x = Math.max(-72, Math.min(72, next.x));
    next.z = Math.max(-72, Math.min(72, next.z));
    roamTo(world, id, { x: next.x + MAP_CENTER, y: next.z + MAP_CENTER });
    return true;
  }

  /** Start roaming from wherever the character is drawn right now. */
  beginRoaming(c) {
    const { world } = this;
    if (isIndoors(world, c)) {
      const loc = c.locationId;
      const view = this.interior?.locationId === loc ? this.interior.people.views.get(c.id) : null;
      const type = buildingTypeOf(world, world.locations.get(loc));
      const plan = view?.pos ? view.pos.clone().sub(this.interior.model.offset) : null;
      const inside = plan ? { x: plan.x, z: plan.z } : { x: type.door.x, z: type.door.z - 0.6 };
      return startRoaming(world, c.id, { inside: loc, ...inside });
    }
    const pos = this.townPeople.positionOf(c.id) ?? this.standPoint(c.locationId, 0);
    return startRoaming(world, c.id, { x: pos.x + MAP_CENTER, y: pos.z + MAP_CENTER });
  }

  /** Back out of a front door into town. */
  walkOut(c) {
    const place = this.places.get(c.locationId);
    let pos = place ? this.standPoint(c.locationId, 0) : new THREE.Vector3();
    if (place?.door) pos = this.localToWorld(place, place.door.x, place.door.z + 1.1);
    roamTo(this.world, c.id, { x: pos.x + MAP_CENTER, y: pos.z + MAP_CENTER });
  }

  localToWorld(place, lx, lz) {
    const r = place.rotation;
    return new THREE.Vector3(place.pos.x + lx * Math.cos(r) + lz * Math.sin(r), 0, place.pos.z - lx * Math.sin(r) + lz * Math.cos(r));
  }

  worldToLocal(place, p) {
    const r = place.rotation;
    const dx = p.x - place.pos.x;
    const dz = p.z - place.pos.z;
    return { x: dx * Math.cos(r) - dz * Math.sin(r), z: dx * Math.sin(r) + dz * Math.cos(r) };
  }

  /** Is a town point inside a building's walls? */
  blockedAt(p) {
    for (const place of this.places.values()) {
      if (!place.footprint || p.distanceTo(place.pos) > place.radius + 2) continue;
      const l = this.worldToLocal(place, p);
      if (place.footprint.some((f) => l.x > f.x0 - BODY_RADIUS && l.x < f.x1 + BODY_RADIUS && l.z > f.z0 - BODY_RADIUS && l.z < f.z1 + BODY_RADIUS)) return true;
    }
    return false;
  }

  /** The building whose front door this step walks into, if any. */
  doorAt(p, step) {
    for (const [id, place] of this.places) {
      if (!place.door || !this.canEnter(id) || p.distanceTo(place.pos) > place.radius + 2) continue;
      const l = this.worldToLocal(place, p);
      const s = this.worldToLocal({ ...place, pos: new THREE.Vector3() }, step);
      const atDoor = Math.abs(l.x - place.door.x) < 0.75 && l.z > place.door.z - 0.2 && l.z < place.door.z + 0.9;
      if (atDoor && s.z < 0) return id;
    }
    return null;
  }

  // ------------------------------------------------------------------ objects

  /**
   * The world object nearest to a character you're walking around (E key):
   * the closest furniture piece within reach indoors, or the open-air place
   * they're standing in outdoors.
   */
  nearestObject(id) {
    const c = this.world.getCharacter(id);
    if (!c?.position) return null;
    if (c.position.inside) {
      const type = buildingTypeOf(this.world, this.world.locations.get(c.position.inside));
      let best = null;
      for (const room of type?.rooms ?? []) {
        for (const piece of room.furniture) {
          const [w, d] = piece.def.size;
          const rot = piece.rot % 2 ? [d, w] : [w, d];
          const dx = Math.max(0, Math.abs(c.position.x - (room.x + piece.x)) - rot[0] / 2);
          const dz = Math.max(0, Math.abs(c.position.z - (room.z + piece.z)) - rot[1] / 2);
          const dist = Math.hypot(dx, dz);
          if (dist < 1.3 && (!best || dist < best.dist)) best = { dist, furnitureId: piece.id };
        }
      }
      return best ? { locationId: c.position.inside, furnitureId: best.furnitureId } : null;
    }
    const place = this.places.get(c.locationId);
    if (!place || this.canEnter(c.locationId)) return null;
    const p = this.toScene(c.position.x, c.position.y);
    return p.distanceTo(place.pos) < place.radius + 3 ? { locationId: c.locationId } : null;
  }

  // ------------------------------------------------------------------ input

  bindPointer() {
    const el = this.renderer.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const aim = (e) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
    };
    const pick = (e) => {
      aim(e);
      return (this.interior?.people ?? this.townPeople).pick(ray);
    };
    /** The enterable building under the pointer (town view only). */
    const pickBuilding = (e) => {
      if (this.interior) return null;
      aim(e);
      const hit = ray.intersectObjects(this.buildingGroups, true)[0];
      let o = hit?.object;
      while (o && !o.userData.locationId) o = o.parent;
      return o && this.canEnter(o.userData.locationId) ? o.userData.locationId : null;
    };
    /** A world object under the pointer: furniture indoors, open-air places in town. */
    const pickObject = (e) => {
      aim(e);
      if (this.interior) {
        const furnitureId = this.interior.model.pickFurniture(ray);
        return furnitureId ? { locationId: this.interior.locationId, furnitureId } : null;
      }
      const hit = ray.intersectObjects(this.buildingGroups, true)[0];
      let o = hit?.object;
      while (o && !o.userData.locationId) o = o.parent;
      const id = o?.userData.locationId;
      return id && !this.canEnter(id) ? { locationId: id } : null;
    };
    const objectName = (ref) => {
      const loc = this.world.locations.get(ref.locationId);
      const piece = ref.furnitureId ? buildingTypeOf(this.world, loc)?.furnitureById[ref.furnitureId] : null;
      return piece ? piece.def.label : loc?.name ?? '';
    };
    let down = null;
    this.onPointerDown = (e) => (down = { x: e.clientX, y: e.clientY });
    this.onPointerUp = (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const id = pick(e);
      if (id) return this.onSelect?.(id);
      const object = e.button === 0 ? pickObject(e) : null;
      if (object) this.onObject?.({ ...object, x: e.clientX, y: e.clientY });
    };
    this.onDblClick = (e) => {
      const id = pick(e);
      if (id) return this.focus(id);
      const building = pickBuilding(e);
      if (building) this.enter(building);
    };
    let lastMove = 0;
    this.onPointerMove = (e) => {
      if (e.buttons || performance.now() - lastMove < 80) return;
      lastMove = performance.now();
      if (pick(e)) {
        el.style.cursor = 'pointer';
        el.title = '';
        return;
      }
      const building = pickBuilding(e);
      if (building) {
        el.style.cursor = 'zoom-in';
        el.title = `Double-click to look inside ${this.world.locations.get(building).name}`;
        return;
      }
      const object = pickObject(e);
      el.style.cursor = object ? 'pointer' : 'grab';
      el.title = object ? `Click to interact with ${objectName(object)}` : '';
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
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post?.setSize(size.x, size.y);
    this.interior?.post.setSize(size.x, size.y);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.closeInterior();
    this.post?.dispose();
    this.sky.dispose();
    this.envMap.dispose();
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [o.material].flat()) m?.map?.dispose?.();
    });
    for (const m of this.kit.materials.values()) m.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** An idle person shows how they feel, when they feel strongly. */
function feelingIcon(c) {
  const e = dominantEmotion(c);
  return e.id !== 'fine' && e.strength >= 12 ? e.emoji : null;
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function distToSegment(p, a, b) {
  const ab = b.clone().sub(a);
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return a.clone().add(ab.multiplyScalar(t)).distanceTo(p);
}

/** A point `from` → beyond `to`, used to face away from a building. */
function view2(from, to) {
  return to.clone().multiplyScalar(2).sub(from);
}
