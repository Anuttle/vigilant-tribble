import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from './sky.js';
import { TEXTURES } from './textures.js';
import { QUALITY, PostFX, AdaptiveQuality } from './graphics.js';
import { Kit, styleFor, textSprite, hash, pickBy, bakeStatic } from './kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILDINGS, buildTree, buildScaffold } from './buildings.js';
import { Terrain, segmentDistance } from './terrain.js';
import { VoxelTerrain } from './voxelTerrain.js';
import { Effects } from './effects.js';
import { Director } from './director.js';
import { buildExterior } from './architecture.js';
import { STAGE_SCALE, swingCycle } from './people.js';
import { PeopleLayer, iconFor } from './personView.js';
import { InteriorModel } from './interior.js';
import { Random } from '../../core/random.js';
import { stageOf } from '../../sim/lifeStages.js';
import { buildingTypeOf, isIndoors, occupantsOf } from '../../sim/interiors.js';
import { dominantEmotion } from '../../sim/mood.js';
import { isBroken } from '../../sim/objects.js';
import { settlementOf, projectProgress } from '../../sim/settlement.js';
import { isStormy, festivalOn } from '../../sim/drama.js';
import { jobOf } from '../../sim/locations.js';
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
  constructor(container, world, { onSelect, onModeChange, onObject, quality = 'auto', land = null } = {}) {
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
    this.scene.fog = new THREE.Fog(this.skyDay.clone(), 170, 420);
    // Soft image-based light so materials pick up gentle reflections.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.35;
    this.sky = new Sky(this.scene, { day: world.era.theme?.sky });
    this.scene.background = null;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 700);
    this.camera.position.set(0, 60, 84);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 4);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.08;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 210;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('start', () => {
      this.zoomGoal = null;
      if (this.cameraMode === 'follow') return; // re-angle, but stay with them
      this.focusId = null;
      this.zoomGoal = null;
    });

    /** 'orbit' (yours), 'director' (cinematic) or 'follow' (locked on someone). */
    this.cameraMode = 'orbit';
    this.director = new Director(this);
    this.storm = 0;
    this.wasCarrying = new Set();
    this.lastTree = new Map(); // who is working on which tree
    this.held = new Set(); // craters whose meteor is still in the air

    this.buildLights();
    this.terrain = land ? new VoxelTerrain(world, this.scene, this.style, land) : new Terrain(world, this.scene, this.style);
    if (this.terrain.isVoxel) this.frameCity();
    this.cars = new Map();
    this.effects = new Effects(this.scene);
    this.placeVersion = settlementOf(world).version;
    for (const loc of world.locations.values()) this.addPlace(loc);
    this.plantLand();
    this.layLand();
    this.accent = world.era.theme?.accent ?? '#4fc3f7';
    this.townPeople = new PeopleLayer(this.scene, this.kit, this.style, { accent: this.accent, iconTextures: this.iconTextures });

    this.qualitySetting = quality;
    this.adaptive = new AdaptiveQuality((next) => this.applyQuality(next));
    this.applyQuality(quality === 'auto' ? 'high' : quality);

    this.offBus = [
      world.bus.on('drama', (e) => this.onDrama(e)),
      world.bus.on('built', (e) => (this.justBuilt = e.locationId)),
    ];

    this.bindPointer();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  // ------------------------------------------------------------------ build

  /** A real town is far bigger than the island: see further, from higher up. */
  frameCity() {
    const { core } = this.terrain;
    this.maxDistance = 900;
    this.controls.maxDistance = this.maxDistance;
    this.camera.far = 3200;
    this.camera.updateProjectionMatrix();
    this.scene.fog.near = 700;
    this.scene.fog.far = 2300;
    this.sky.fit(4);
    this.controls.target.copy(core);
    this.camera.position.set(core.x + 130, core.y + 190, core.z + 360);
  }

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

  /** What a place looks like right now; a change means it must be redrawn. */
  signature(loc) {
    return [loc.type, loc.building, loc.future ?? '', loc.level ?? 1, loc.name, loc.tags?.includes('site') ? 'site' : ''].join('|');
  }

  /** Draw one place and remember what the town needs to know about it. */
  addPlace(loc) {
    const isHome = loc.type === 'home';
    const type = buildingTypeOf(this.world, loc);
    const builder = BUILDINGS[loc.model ?? type.model] ?? BUILDINGS.generic;
    const g = new THREE.Group();
    const pos = this.toScene(loc.x, loc.y);
    if (this.terrain.isVoxel) pos.y = loc.structure ? loc.structure.base : this.terrain.levelAt(pos.x, pos.z);
    g.position.copy(pos);
    if (loc.structure) return this.addStructure(loc, pos, g);
    // Face the centre of town, roughly, so fronts are visible.
    g.rotation.y = isHome || loc.type === 'site' ? ((hash(loc.id) % 3) - 1) * 0.25 : 0;
    const ctx = {
      key: loc.id,
      variant: hash(loc.id) % 97,
      local: pos,
      tree: (parent, kind, x, z, s) => buildTree(this.kit, parent, kind, x, z, s),
      name: loc.name,
      accent: this.world.era.theme?.accent,
    };
    // Buildings with an `exterior` are drawn from their floor plan, so the
    // outside matches the rooms inside; the rest keep a hand-built model.
    let result;
    let rising = null;
    if (loc.type === 'site') {
      // The house to come, growing out of the ground inside its scaffolding.
      rising = new THREE.Group();
      rising.userData.dynamic = true;
      result = buildExterior(this.kit, rising, this.world.era.buildings.types[loc.future], ctx);
      bakeStatic(rising);
      g.add(rising);
    } else if (!loc.model && type.exterior) result = buildExterior(this.kit, g, raised(type, loc.level), ctx);
    else result = builder(this.kit, g, ctx);
    if (typeof result === 'number') result = { radius: result };
    const stations = { ...result.stations };
    if (loc.tags?.includes('site')) stations.scaffold = buildScaffold(this.kit, g, result.footprint, result.height);
    bakeStatic(g);
    g.userData.locationId = loc.id;
    this.scene.add(g);

    const place = {
      loc, pos, group: g, rising, stations,
      signature: this.signature(loc),
      radius: result.radius,
      /** Trees and hills keep this far away. */
      clear: result.clear ?? result.radius + 1.5,
      crater: loc.type === 'crater',
      rotation: g.rotation.y,
      count: 0,
      height: result.height ?? (isHome ? 4 : 10),
      footprint: loc.type === 'site' ? null : result.footprint ?? null,
      door: loc.type === 'site' ? null : result.door ?? null,
      animate: result.animate ?? null,
      update: result.update ?? null,
      trees: result.trees ?? null,
    };
    this.places.set(loc.id, place);
    place.label = this.placeLabel(loc, 0);
    this.scene.add(place.label);
    return place;
  }

  /** A place inside a real building: the blocks are the building; add its doorway. */
  addStructure(loc, pos, g) {
    const { door, top, base } = loc.structure;
    const at = this.toScene(door[0], door[1]);
    at.y = this.terrain.groundY(at.x, at.z);
    const inward = pos.clone().sub(at).setY(0);
    const depth = inward.length();
    // Doors face straight along the blocks.
    const n = Math.abs(inward.x) > Math.abs(inward.z) ? new THREE.Vector3(Math.sign(inward.x), 0, 0) : new THREE.Vector3(0, 0, Math.sign(inward.z));
    const entrance = new THREE.Group();
    entrance.position.copy(at).sub(pos);
    entrance.rotation.y = Math.atan2(-n.x, -n.z);
    const { kit } = this;
    const accent = loc.type === 'home' ? pickBy(['#a5443a', '#3f6d8f', '#4f7a4a', '#8a6a3a'], loc.id) : this.world.era.theme?.accent ?? '#4fc3f7';
    kit.box(entrance, 1.5, 2.3, 0.16, accent, 0, 0, -0.75);
    kit.box(entrance, 2.4, 0.18, 1.3, accent, 0, 2.6, -0.3);
    kit.box(entrance, 1.7, 0.06, 0.9, '#5b5148', 0, 0, 0.1);
    for (const s of [-1, 1]) kit.box(entrance, 0.24, 0.34, 0.24, kit.windowMat, s * 1.05, 1.9, -0.6);
    bakeStatic(entrance);
    g.add(entrance);
    // Something to click: the whole building, unseen.
    const size = Math.max(6, Math.min(30, depth * 1.3));
    const hit = new THREE.Mesh(new THREE.BoxGeometry(size, top - base, size), new THREE.MeshBasicMaterial());
    hit.position.y = (top - base) / 2;
    hit.visible = false;
    g.add(hit);
    g.userData.locationId = loc.id;
    this.scene.add(g);
    const place = {
      loc, pos, group: g, rising: null, stations: {}, signature: this.signature(loc),
      radius: depth, clear: depth + 2, crater: false, rotation: 0, count: 0,
      height: top - base, footprint: null, door: null, trees: null,
      /** Where people come and go (scene coordinates) and which way is in. */
      entrance: { at, inward: n },
    };
    this.places.set(loc.id, place);
    place.label = this.placeLabel(loc, 0);
    this.scene.add(place.label);
    return place;
  }

  dropPlace(id) {
    const place = this.places.get(id);
    if (!place) return;
    this.scene.remove(place.group, place.label);
    place.group.traverse((o) => o.geometry?.dispose());
    this.places.delete(id);
  }

  get buildingGroups() {
    return [...this.places.values()].map((p) => p.group);
  }

  /** The town grew (or a crater appeared): redraw only what changed. */
  syncPlaces() {
    const { version } = settlementOf(this.world);
    if (version === this.placeVersion) return;
    this.placeVersion = version;
    let landChanged = false;
    for (const id of [...this.places.keys()]) {
      if (this.world.locations.has(id)) continue;
      this.dropPlace(id);
      landChanged = true;
    }
    for (const loc of this.world.locations.values()) {
      if (this.held.has(loc.id)) continue;
      const old = this.places.get(loc.id);
      if (old?.signature === this.signature(loc)) continue;
      if (!old) landChanged = true;
      this.dropPlace(loc.id);
      const place = this.addPlace(loc);
      if (this.justBuilt === loc.id) {
        this.justBuilt = null;
        place.pop = 0;
        this.effects.dust(above(place, 0.6), place.radius);
        this.effects.confetti(above(place, place.height + 1));
      }
    }
    if (landChanged) this.layLand();
  }

  /** Roads, hills, trees and grass, fitted around the places there are now. */
  layLand() {
    if (this.terrain.isVoxel) {
      // Streets, trees and grass are all part of the map.
      this.terrain.shape([...this.places.values()]);
      this.terrain.build();
      this.pathEdges ??= this.terrain.avenues();
      return;
    }
    this.layRoads();
    this.terrain.shape([...this.places.values()], this.roads);
    this.terrain.build();
    this.dressLand();
  }

  /**
   * Roads: a minimum spanning tree over the original places, so every place
   * connects; later buildings each add a branch to their nearest neighbour,
   * so existing roads never move. Roads cross the river at bridges.
   */
  layRoads() {
    const all = [...this.places.values()].filter((p) => !p.crater);
    const length = (path) => path.slice(1).reduce((n, p, i) => n + p.distanceTo(path[i]), 0);
    const isNew = (p) => p.loc.builtDay != null || p.loc.type === 'site';
    const first = all.filter((p) => !isNew(p) || p.loc.level > 1).map((p) => p.pos);
    const later = all.filter((p) => !first.includes(p.pos)).map((p) => p.pos);
    const nodes = first.slice(0, 1);
    const rest = first.slice(1);
    const edges = [];
    const nearest = (to, from) => from.map((a) => ({ a, path: this.terrain.route(a, to) })).map((e) => ({ ...e, d: length(e.path) })).sort((x, y) => x.d - y.d)[0];
    while (rest.length) {
      let best = null;
      rest.forEach((p, i) => {
        const e = nearest(p, nodes);
        if (!best || e.d < best.e.d) best = { e, i };
      });
      nodes.push(rest.splice(best.i, 1)[0]);
      edges.push(best.e.path);
    }
    for (const p of later) {
      edges.push(nearest(p, nodes).path);
      nodes.push(p);
    }
    // A path over a bridge has four points; the middle stretch is the deck.
    this.roads = edges.flatMap((path) => (path.length === 4 ? [[path[0], path[1]], [path[2], path[3]]] : [[path[0], path[1]]]));
    this.pathEdges = this.roads;

    this.roadMesh?.removeFromParent();
    this.roadMesh?.geometry.dispose();
    const w = this.style.pathWidth;
    this.roadMat ??= new THREE.MeshStandardMaterial({ map: (this.style.tunic ? TEXTURES.earth : TEXTURES.road)(this.style.path), roughness: 1 });
    const parts = this.roads.map(([a, b]) => {
      const len = Math.max(0.1, a.distanceTo(b));
      const geo = new THREE.BoxGeometry(w, 0.06, len);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 3), uv.getY(i) * (len / 3));
      geo.rotateY(Math.atan2(b.x - a.x, b.z - a.z));
      geo.translate((a.x + b.x) / 2, 0.02, (a.z + b.z) / 2);
      return geo;
    });
    this.roadMesh = new THREE.Mesh(mergeGeometries(parts), this.roadMat);
    parts.forEach((g) => g.dispose());
    this.roadMesh.receiveShadow = true;
    this.scene.add(this.roadMesh);
  }

  /** Decide once where trees and grass could grow; dressLand() skips what's in the way. */
  plantLand() {
    this.wind = { value: 0 };
    this.treeMeshes = {};
    if (this.terrain.isVoxel) return;
    const { terrain } = this;
    const rng = new Random(`${this.world.seed}-trees`);
    const spot = (r) => new THREE.Vector3(r.float(-84, 84), 0, r.float(-68, 68));
    const open = (p) => terrain.edge(p.x, p.z) < 0.93 && terrain.riverDistance(p.x, p.z) > 6;
    const want = Math.round((this.world.era.theme?.trees ?? 50) * 2.4);
    this.treeSpots = [];
    for (let i = 0; i < want * 4 && this.treeSpots.length < want; i++) {
      const p = spot(rng);
      const kind = rng.chance(this.style.tunic ? 0.6 : 0.35) ? 'pine' : 'round';
      const o = { p, kind, size: rng.float(0.8, 1.5), turn: rng.float(0, Math.PI * 2) };
      if (open(p)) this.treeSpots.push(o);
    }
    // One instanced mesh per kind of tree: a forest for two draw calls.
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.wind = this.wind;
      shader.vertexShader = `uniform float wind;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfloat sway = sin(wind * 1.1 + instanceMatrix[3].x * 0.7 + instanceMatrix[3].z) * 0.02;\ntransformed.x += sway * position.y; transformed.z += sway * 0.5 * position.y;',
      );
    };
    this.treeMeshes = {};
    for (const kind of ['pine', 'round']) {
      const n = this.treeSpots.filter((t) => t.kind === kind).length;
      const mesh = new THREE.InstancedMesh(treeGeometry(this.kit, kind), material, Math.max(1, n));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.treeMeshes[kind] = mesh;
    }

    // Grass tufts and wildflowers, in little clusters.
    const g = new Random(`${this.world.seed}-grass`);
    const base = new THREE.Color(this.world.era.theme?.grass ?? '#6a9c4f');
    const petals = ['#f6e05e', '#f4a7c0', '#ffffff', '#b9a4f5', '#f28c5b'];
    const grow = (count, colorOf, lo, hi) => {
      const out = [];
      for (let tries = 0; out.length < count && tries < count * 4; tries++) {
        const p = spot(g);
        const ok = open(p);
        for (let k = 1 + Math.floor(g.float(0, 4)); k > 0 && out.length < count; k--) {
          const s = g.float(lo, hi);
          const o = {
            x: p.x + g.float(-0.6, 0.6), z: p.z + g.float(-0.6, 0.6), color: colorOf(),
            q: new THREE.Quaternion().setFromEuler(new THREE.Euler(g.float(-0.25, 0.25), g.float(0, 6), g.float(-0.25, 0.25))),
            s: new THREE.Vector3(s, s * g.float(0.8, 1.4), s),
          };
          if (ok) out.push(o);
        }
      }
      return out;
    };
    const tuft = new THREE.ConeGeometry(0.16, 0.38, 4).translate(0, 0.17, 0);
    const flower = new THREE.IcosahedronGeometry(0.09, 0).translate(0, 0.32, 0);
    this.groundDetail = [
      [tuft, grow(3400, () => base.clone().offsetHSL(g.float(-0.03, 0.03), 0.05, g.float(-0.12, 0.04)), 0.7, 1.4)],
      [flower, grow(this.style.tunic ? 520 : 380, () => new THREE.Color(g.pick(petals)), 0.8, 1.3)],
    ].map(([geo, spots]) => {
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), Math.max(1, spots.length));
      mesh.userData.noAO = true;
      mesh.userData.spots = spots;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    });
  }

  /** Place trees and grass on the shaped ground, clear of buildings and roads. */
  dressLand() {
    const { terrain } = this;
    const places = [...this.places.values()];
    const free = (x, z, gap, road) =>
      !places.some((pl) => Math.hypot(pl.pos.x - x, pl.pos.z - z) < pl.clear + gap) && !this.roads.some(([a, b]) => segmentDistance(x, z, a, b) < road);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const at = new THREE.Vector3();
    for (const kind of ['pine', 'round']) {
      const mesh = this.treeMeshes[kind];
      let i = 0;
      for (const t of this.treeSpots) {
        if (t.kind !== kind || !free(t.p.x, t.p.z, 1.6, 2.2)) continue;
        m.compose(at.set(t.p.x, terrain.heightAt(t.p.x, t.p.z) - 0.05, t.p.z), q.setFromAxisAngle(up, t.turn), s.setScalar(t.size));
        mesh.setMatrixAt(i++, m);
      }
      mesh.count = i;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere(); // for line-of-sight checks
    }
    for (const mesh of this.groundDetail) {
      let i = 0;
      for (const o of mesh.userData.spots) {
        if (!free(o.x, o.z, 0.2, this.style.pathWidth)) continue;
        m.compose(at.set(o.x, terrain.heightAt(o.x, o.z), o.z), o.q, o.s);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i++, o.color);
      }
      mesh.userData.max = i;
      mesh.count = Math.floor(i * (this.preset?.details ?? 1));
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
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
    if (place.entrance) {
      const { at, inward } = place.entrance;
      return new THREE.Vector3(at.x - inward.x * 0.4 + inward.z * ((slot % 5) - 2) * 0.9 * (slot ? 1 : 0), 0, at.z - inward.z * 0.4 + inward.x * ((slot % 5) - 2) * 0.9 * (slot ? 1 : 0));
    }
    const ring = Math.floor(slot / SLOTS_PER_RING);
    const i = slot % SLOTS_PER_RING;
    const r = place.radius + 1 + ring * 1.1;
    const a = Math.PI / 2 + place.rotation * -1 + (i - (SLOTS_PER_RING - 1) / 2) * (1.15 / (1 + ring * 0.3));
    return place.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }

  /** The exact spot (tree, log seat, scaffold...) someone uses outdoors, if the place has one. */
  stationFor(c, slot) {
    const place = this.places.get(c.locationId);
    const spot = c.activity?.spot;
    const kind = c.activity?.actionId === 'build' ? 'scaffold' : spot?.furnitureId ? buildingTypeOf(this.world, place?.loc)?.furnitureById[spot.furnitureId]?.kind : null;
    const list = kind && place?.stations?.[kind];
    if (!list?.length) return null;
    const index = (spot?.furnitureId ? spot.seat : slot) % list.length;
    const st = list[index];
    const at = this.localToWorld(place, st.x, st.z);
    return { kind, index, place, pos: at.setY(this.terrain.groundY(at.x, at.z) + (st.y ?? 0)), face: this.localToWorld(place, st.fx, st.fz) };
  }

  /** A point part-way from one place to another, along the way people walk. */
  alongRoute(from, to, k) {
    const path = this.terrain.route(from, to);
    if (path.length === 2) return path[0].clone().lerp(path[1], k);
    const lens = path.slice(1).map((p, i) => p.distanceTo(path[i]));
    let left = k * lens.reduce((a, b) => a + b, 0);
    for (let i = 0; i < lens.length; i++) {
      if (left <= lens[i] || i === lens.length - 1) return path[i].clone().lerp(path[i + 1], Math.min(1, left / (lens[i] || 1)));
      left -= lens[i];
    }
    return to.clone();
  }

  // ------------------------------------------------------------------ events

  onDrama(e) {
    const { effects } = this;
    if (e.id === 'meteor') {
      const at = this.toScene(e.x, e.y);
      at.y = this.terrain.heightAt(at.x, at.z);
      // The crater shows up when the meteor lands, not before.
      if (!this.places.has(e.locationId)) this.held.add(e.locationId);
      this.placeVersion = -1;
      effects.meteor(at, () => {
        this.held.delete(e.locationId);
        this.placeVersion = -1;
      });
      if (this.cameraMode === 'director') this.director.spotlight(at, 9, { distance: 34, height: 15, label: 'Meteor strike!' });
    } else if (e.id === 'babyBoom') {
      const homes = [...new Set(e.babies.map((id) => this.world.getCharacter(id)?.locationId))].map((id) => this.places.get(id)).filter(Boolean);
      for (const h of homes) effects.hearts(above(h, h.height + 1));
      if (this.cameraMode === 'director' && homes[0]) this.director.spotlight(homes[0].pos, 7, { label: 'Baby boom' });
    } else if (e.id === 'festival' || e.id === 'festivalOpened') {
      const square = [...this.places.values()].find((p) => p.loc.tags?.includes('gathering'));
      if (!square) return;
      effects.confetti(above(square, 4));
      if (this.cameraMode === 'director') this.director.spotlight(square.pos, 10, { distance: 20, height: 9, label: 'Festival night' });
    } else if (e.id === 'storm' && this.cameraMode === 'director') {
      this.director.spotlight(this.terrain.core ?? ORIGIN, 9, { distance: this.terrain.isVoxel ? 260 : 62, height: this.terrain.isVoxel ? 110 : 24, label: 'Storm' });
    }
  }

  /** Living scenery: fires, stockpiles, half-built houses, felled trees. */
  updatePlaces(t, dt) {
    const s = settlementOf(this.world);
    const festival = festivalOn(this.world) || Boolean(s.festival);
    const state = { night: 1 - this.daylight, festival, stock: s.stock, t };
    for (const place of this.places.values()) {
      place.animate?.(t);
      place.update?.(state);
      if (place.rising) {
        const p = s.project?.locationId === place.loc.id ? projectProgress(s.project) : 1;
        const shown = (place.shown ??= p);
        place.shown = shown + (p - shown) * Math.min(1, dt * 2);
        place.rising.scale.y = Math.max(0.03, place.shown);
      }
      if (place.pop != null) {
        // Pop in with a little bounce.
        place.pop += dt;
        const k = Math.min(1, place.pop / 0.9);
        const bounce = 1 - Math.exp(-6 * k) * Math.cos(k * 11);
        place.group.scale.set(0.9 + 0.1 * bounce, bounce, 0.9 + 0.1 * bounce);
        if (k >= 1) {
          place.group.scale.set(1, 1, 1);
          place.pop = null;
        }
      }
      for (const tree of place.trees ?? []) {
        const f = tree.userData;
        if (f.fall == null) continue;
        f.fall += dt;
        // Topple, lie there a moment, then grow back from the stump.
        const down = Math.min(1, f.fall / 0.9) ** 2;
        tree.rotation.x = f.fall < 3 ? -down * 1.5 : 0;
        const size = f.fall < 2.4 ? 1 : f.fall < 3 ? Math.max(0.01, 1 - (f.fall - 2.4) / 0.6) : Math.min(1, 0.05 + ((f.fall - 3) / 28) * 0.95);
        tree.scale.setScalar(size);
        if (f.fall > 31) f.fall = null;
      }
    }
    if (festival && festivalOn(this.world)) {
      this.nextRocket = (this.nextRocket ?? 0.5) - dt;
      if (this.nextRocket <= 0) {
        this.nextRocket = 0.45 + Math.random() * 0.9;
        const square = [...this.places.values()].find((p) => p.loc.tags?.includes('gathering'));
        if (square && this.daylight < 0.6) this.effects.firework(square.pos);
        else if (square) this.effects.confetti(above(square, 5));
      }
    }
  }

  // ------------------------------------------------------------------ camera modes

  /** @param {'orbit'|'director'|'follow'} mode @param {string} [id] who to follow */
  setCameraMode(mode, id = null) {
    this.cameraMode = mode;
    this.controls.enabled = mode !== 'director';
    if (mode === 'director') {
      if (this.interior) this.exit({ auto: true });
      this.focusId = null;
      this.zoomGoal = null;
      this.director.start();
    } else if (mode === 'follow' && id) {
      const c = this.world.getCharacter(id);
      if (!c) return;
      this.focusId = id;
      this.zoomGoal = null;
      if (isIndoors(this.world, c)) this.enter(c.locationId, { auto: true });
      else {
        if (this.interior) this.exit({ auto: true });
        this.shoulder = 0; // glide in behind them
      }
    } else {
      this.focusId = null;
      if (this.interior && mode === 'orbit') this.exit({ auto: true });
    }
  }

  /** Names, rings and big bubbles are for playing; film gets a clean picture. */
  setLabels(visible) {
    this.showLabels = visible;
    this.townPeople.filming = !visible;
    if (this.interior) this.interior.people.filming = !visible;
    for (const place of this.places.values()) place.label.visible = visible;
  }

  /**
   * The angle nearest `prefer` from which a camera `distance` away and
   * `height` up can see `look` with no tree or building in between.
   * @returns {number|null}
   */
  clearAngle(look, prefer, distance, height, sweep = 0) {
    const open = (a) => {
      const cam = new THREE.Vector3(look.x + Math.sin(a) * distance, look.y + height, look.z + Math.cos(a) * distance);
      return this.terrain.heightAt(cam.x, cam.z) <= cam.y - 0.8 && this.canSee(cam, look);
    };
    for (let i = 0; i < 16; i++) {
      const a = prefer + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 8);
      if (open(a) && (!sweep || (open(a + sweep / 2) && open(a + sweep)))) return a;
    }
    return null;
  }

  /** Is the view from `cam` to a person standing at `look` free of trees and buildings? */
  canSee(cam, look) {
    const { terrain } = this;
    const from = look.clone().setY(look.y + 1.2);
    if (terrain.isVoxel && (terrain.inLeaves(cam) || !terrain.clear(cam, from))) return false;
    // Look from the camera, and a little beyond it, so nothing hugs the lens.
    const dir = from.clone().sub(cam);
    const length = dir.length();
    dir.normalize();
    const ray = new THREE.Raycaster(cam.clone().addScaledVector(dir, -1.2), dir, 0, length + 0.4);
    const near = [...this.places.values()].filter((p) => p.pos.distanceTo(look) < p.clear + length + 6).map((p) => p.group);
    return !ray.intersectObjects([...Object.values(this.treeMeshes), ...near], true).some((h) => h.object.visible);
  }

  /** Ease the follow-cam to just over someone's shoulder. */
  glideToShoulder(pos, heading, dt) {
    if (this.shoulder === 0) this.shoulderAngle = this.clearAngle(pos, heading + Math.PI - 0.25, 7.2, 4.4) ?? heading + Math.PI - 0.25;
    this.shoulder += dt;
    const k = Math.min(1, dt * 2.6);
    const goal = new THREE.Vector3(pos.x + Math.sin(this.shoulderAngle) * 7.2, pos.y + 4.4, pos.z + Math.cos(this.shoulderAngle) * 7.2);
    this.camera.position.lerp(goal, k);
    this.controls.target.lerp(pos.clone().setY(pos.y + 1.2), Math.min(1, dt * 4));
    if (this.shoulder > 2.2) this.shoulder = null;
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
    this.syncPlaces();
    this.terrain.update(t, { night: Math.max(1 - (this.daylight ?? 1), this.storm * 0.7), dt });
    this.wind.value = t;
    if (!this.interior) this.updatePlaces(t, dt);
    if (this.cameraMode === 'follow' && !world.getCharacter(this.focusId)?.alive) this.focusId = null;
    this.followInside(this.cameraMode === 'follow' ? this.focusId : this.cameraMode === 'director' ? null : followId);

    if (this.interior) this.renderInterior(frame);
    else this.renderTown(frame);

    if (this.cameraMode === 'director' && !this.interior) {
      this.director.update(dt);
      this.camera.lookAt(this.controls.target);
    } else {
      this.updateCamera(this.cameraMode === 'follow' ? this.focusId : followId, dt);
      this.controls.update();
      // Stay above the hills.
      if (!this.interior && this.terrain.isVoxel) this.peerOver(dt);
      else if (!this.interior) this.camera.position.y = Math.max(this.camera.position.y, this.terrain.heightAt(this.camera.position.x, this.camera.position.z) + 0.8);
    }
    if (!this.interior) {
      this.effects.update(dt, { focus: this.controls.target, groundY: (x, z) => this.terrain.groundY(x, z), day: this.daylight });
      if (this.effects.shake > 0) {
        const n = this.effects.shake ** 2 * 0.9;
        this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * n, (Math.random() - 0.5) * n, (Math.random() - 0.5) * n));
      }
    }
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
      let tool = null;
      let driving = false;
      const load = c.carrying?.prop ?? null;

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
        target = this.alongRoute(from, to, Math.max(0, Math.min(1, done)));
        pose = 'walk';
        // Across a real town, longer trips go by car.
        driving = this.terrain.isVoxel && activity.travelTotal > 15 && action?.id !== 'explore' && done > 0.03 && done < 0.97;
      } else if (isIndoors(world, c)) {
        // Indoors: hidden in town; parked at the door so leaving looks right.
        target = this.standPoint(c.locationId, 0);
        hidden = true;
      } else {
        const slot = atPlace.get(c.locationId).indexOf(c);
        const station = this.stationFor(c, slot);
        target = station?.pos ?? this.standPoint(c.locationId, slot);
        tool = activity?.phase === 'perform' ? action?.tool ?? null : null;
        // Sitting needs something to sit on.
        if (action?.pose && (action.pose !== 'sit' || station)) pose = action.pose;
        else if (action?.category === 'rest' && action.id !== 'wait') pose = 'lie';
        else if (action?.category === 'work' && activity) pose = 'work';
        else if (action?.target) pose = 'talk';
        const other = action?.target && activity?.phase === 'perform' ? this.townPeople.positionOf(activity.targetId) : null;
        const place = this.places.get(c.locationId);
        faceTowards = station?.face ?? other ?? (place ? view2(place.pos, target) : null);
        if (station) this.swing(c, station, action, t);
      }
      if (!(pose === 'sit' && !hidden)) target.y = this.terrain.groundY(target.x, target.z);
      if (driving) {
        pose = 'drive';
        target.y += 0.42;
      }
      const hero = c.controller === 'player';
      const vibe = activity?.progress?.vibe;
      this.townPeople.update(c, {
        tool, load, role: jobOf(world, c)?.role ?? null,
        target, pose, hidden, scale, faceTowards, t, dt, direct, stage: stageOf(world, c),
        selected: c.id === selectedId, hero,
        emoji: activity?.phase === 'perform' ? VIBES[vibe] ?? iconFor(action) : load ? LOAD_ICONS[load] : feelingIcon(c),
      });
      if (driving || this.cars.has(c.id)) this.park(c, driving);
      // A tree comes down as its woodcutter shoulders the logs.
      if (c.carrying && !this.wasCarrying.has(c.id) && this.lastTree.has(c.id)) {
        const { place, index } = this.lastTree.get(c.id);
        const tree = place.trees?.[index % place.trees.length];
        if (tree && tree.userData.fall == null) tree.userData.fall = 0;
        this.lastTree.delete(c.id);
      }
      if (c.carrying) this.wasCarrying.add(c.id);
      else this.wasCarrying.delete(c.id);
    }
    this.townPeople.prune(seen);
    for (const id of this.cars.keys()) if (!seen.has(id)) this.park({ id }, false);
  }

  /** Give a driver their car (or put it away). */
  park(c, driving) {
    let car = this.cars.get(c.id);
    if (!driving) {
      car?.removeFromParent();
      this.cars.delete(c.id);
      return;
    }
    if (!car) {
      car = buildCar(this.kit, pickBy(['#c8452f', '#3f6d8f', '#e0b040', '#4f7a4a', '#d9d5cc', '#4a4f57'], c.householdId ?? c.id), Boolean(c.carrying));
      this.scene.add(car);
      this.cars.set(c.id, car);
    }
    const view = this.townPeople.views.get(c.id);
    car.position.copy(view.pos);
    car.position.y -= 0.42;
    car.rotation.y = view.group.rotation.y;
  }

  /** Chips, dust or chaff each time a tool lands. */
  swing(c, station, action, t) {
    if (station.kind === 'treeStand') this.lastTree.set(c.id, station);
    const view = this.townPeople.views.get(c.id);
    if (!action?.tool || !view?.group.visible) return;
    const cycle = Math.floor(swingCycle(t, view.phase));
    if (view.cycle === cycle) return;
    view.cycle = cycle;
    if (view.pos.distanceTo(station.pos) > 0.6) return;
    const at = view.pos.clone().lerp(station.face, 0.55).setY(view.pos.y + (action.tool === 'hoe' ? 0.4 : 0.9));
    if (action.tool === 'pick') this.effects.stoneDust(at);
    else if (action.tool === 'hoe') this.effects.chaff(at);
    else this.effects.chips(at);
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
    label.position.set(place?.pos.x ?? 0, (place?.pos.y ?? 0) + (place?.height ?? (isHome ? 4 : 10)) + (isHome ? 1.6 : 2.4), place?.pos.z ?? 0);
    label.visible = this.showLabels !== false;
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
    people.filming = this.showLabels === false;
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
    this.controls.maxDistance = this.maxDistance ?? 210;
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
        role: jobOf(world, c)?.role ?? null,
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

    // Weather rolls in and out over a couple of seconds.
    this.storm += ((isStormy(this.world) ? 1 : 0) - this.storm) * Math.min(1, dt * 0.9);
    this.effects.storm = this.storm;
    const { storm } = this;
    const flash = this.effects.flash;

    const sunDir = new THREE.Vector3(Math.cos(angle) * 80, Math.sin(angle) * 90 + 8, 35).normalize();
    const moonDir = new THREE.Vector3(-Math.cos(angle) * 80, Math.max(12, -Math.sin(angle) * 62), -70).normalize();
    const horizon = this.sky.update({ day, dusk, sunDir, moonDir, storm, t, dt });
    this.scene.fog.color.copy(horizon);
    this.scene.environmentIntensity = 0.08 + 0.17 * day;
    this.post?.setNight(1 - day);
    this.interior?.post.setNight(1 - day);
    // Indoors, the world beyond the cut-away is a dimmed version of the sky.
    if (this.interior) this.interior.scene.background.copy(horizon).multiplyScalar(0.45);
    // By night the same light becomes a cool moon on the other side of the sky.
    const moon = day < 0.5;
    const skyAngle = moon ? angle + Math.PI : angle;
    // Shadows cover what the camera looks at: crisp up close, the whole
    // island from afar. Steps (not a smooth change) keep edges from crawling.
    const reach = this.camera.position.distanceTo(this.controls.target);
    const city = this.terrain.isVoxel;
    const size = reach < 22 ? 34 : reach < 55 ? 60 : !city ? 92 : reach < 160 ? 130 : 420;
    const centre = (size === 92 && !city) || this.interior ? ORIGIN : this.controls.target;
    const lift = city && !this.interior ? 6 : 1; // light from high above the rooftops
    this.sun.target.position.set(Math.round(centre.x / 4) * 4, city ? Math.round(centre.y / 4) * 4 : 0, Math.round(centre.z / 4) * 4);
    if (this.shadowSize !== size) {
      this.shadowSize = size;
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -size;
      c.right = c.top = size;
      c.far = 260 * (city ? 5 : 1);
      this.sun.shadow.normalBias = size > 100 ? 0.3 : 0.02;
      c.updateProjectionMatrix();
    }
    this.sun.position.set(Math.cos(skyAngle) * 80, Math.max(0.35, Math.abs(Math.sin(skyAngle))) * 90 + 8, 35).multiplyScalar(lift).add(this.sun.target.position);
    this.sun.intensity = (moon ? 0.55 * (1 - day * 2) + 0.1 : 0.15 + 2.1 * day) * (1 - storm * 0.75);
    this.sun.color.set(moon ? '#9db4ff' : dusk > 0.4 ? '#ffc08a' : '#fff4e0');
    this.hemi.intensity = (0.6 + 0.3 * day) * (1 - storm * 0.3) + flash * 2.2;
    this.hemi.color.copy(this.moonTint).lerp(this.dayTint, day);
    this.kit.setNight(Math.max(1 - day, storm * 0.7));
    this.daylight = day;
    // White bubbles would bloom into lamps after dark.
    this.townPeople.iconLight = 0.5 + 0.5 * day;
  }

  updateCamera(followId, dt) {
    const id = followId ?? this.focusId;
    const layer = this.interior?.people ?? this.townPeople;
    const pos = id && layer.positionOf(id);
    if (!pos) return;
    const hiddenInTown = !this.interior && !layer.views.get(id)?.group.visible;
    if (hiddenInTown && (followId || this.cameraMode === 'follow')) return;
    if (this.cameraMode === 'follow' && !this.interior && this.shoulder != null) return this.glideToShoulder(pos, layer.views.get(id).heading, dt);
    const goal = pos.clone().setY(this.interior ? 0.6 : pos.y + 0.9);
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

  /** Among tall buildings: swing the camera up until it can see its subject. */
  peerOver(dt) {
    const { terrain, camera, controls } = this;
    const look = controls.target.clone();
    look.y += 0.8;
    if (terrain.topAt(look.x, look.z) < look.y && !terrain.clear(look, camera.position)) {
      const offset = camera.position.clone().sub(controls.target);
      const s = new THREE.Spherical().setFromVector3(offset);
      s.phi = Math.max(0.12, s.phi - dt * 1.4);
      camera.position.copy(controls.target).add(offset.setFromSpherical(s));
    }
    camera.position.y = Math.max(camera.position.y, terrain.topAt(camera.position.x, camera.position.z) + 0.8);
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
    const y = this.terrain.groundY(here.x, here.z);
    const stop = (p) => this.blockedAt(p) || this.terrain.blocks?.(p.x, p.z, y) || !this.terrain.walkable(p.x, p.z);
    if (!stop(next.clone().setX(next.x + step.x))) next.x += step.x;
    if (!stop(next.clone().setZ(next.z + step.z))) next.z += step.z;
    if (!this.terrain.walkable(next.x, next.z)) return true; // the edge of the world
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
    if (place?.entrance) pos.sub(place.entrance.inward.clone().multiplyScalar(0.8));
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
    p = p.clone().setY(0);
    for (const place of this.places.values()) {
      if (!place.footprint || flatDistance(p, place.pos) > place.radius + 2) continue;
      const l = this.worldToLocal(place, p);
      if (place.footprint.some((f) => l.x > f.x0 - BODY_RADIUS && l.x < f.x1 + BODY_RADIUS && l.z > f.z0 - BODY_RADIUS && l.z < f.z1 + BODY_RADIUS)) return true;
    }
    return false;
  }

  /** The building whose front door this step walks into, if any. */
  doorAt(p, step) {
    for (const [id, place] of this.places) {
      if (place.entrance && this.canEnter(id) && flatDistance(p, place.entrance.at) < 1.3 && step.dot(place.entrance.inward) > Math.abs(step.x) * 0.1 + Math.abs(step.z) * 0.1) return id;
      if (!place.door || !this.canEnter(id) || flatDistance(p, place.pos) > place.radius + 2) continue;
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
    return flatDistance(p, place.pos) < place.radius + 3 ? { locationId: c.locationId } : null;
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
    this.offBus.forEach((off) => off());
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

const ORIGIN = new THREE.Vector3();
const flatDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** A point some way up from where a place stands. */
const above = (place, y) => place.pos.clone().setY(place.pos.y + y);

/** A little open-topped block car, so you can see who is driving. */
function buildCar(k, color, truck) {
  const g = new THREE.Group();
  k.box(g, 1.7, 0.5, 3.8, color, 0, 0.35, 0);
  k.box(g, 1.72, 0.32, 1.1, color, 0, 0.85, 1.25);
  k.box(g, 1.72, truck ? 0.5 : 0.36, truck ? 1.5 : 0.9, k.shade(color, -0.06), 0, 0.85, truck ? -1.15 : -1.45);
  k.box(g, 1.5, 0.5, 0.08, '#9fc4d6', 0, 1.15, 0.7);
  for (const x of [-0.8, 0.8]) for (const z of [-1.2, 1.2]) k.box(g, 0.28, 0.62, 0.62, '#23262a', x, 0, z);
  for (const x of [-0.6, 0.6]) {
    k.box(g, 0.32, 0.2, 0.06, k.windowMat, x, 0.6, 1.9);
    k.box(g, 0.32, 0.16, 0.06, '#d23b2f', x, 0.62, -1.9);
  }
  bakeStatic(g);
  return g;
}

/** What goes on around the fire, shown as little speech bubbles. */
const VIBES = { chat: '💬', music: '🎵', trade: '🪙', story: '📖', doze: '💤' };
const LOAD_ICONS = { logs: '🪵', stone: '🪨', crate: '🧺' };

/** A building type with storeys added by upgrades. */
function raised(type, level = 1) {
  if (level <= 1) return type;
  const up = (n) => (n ?? 1) + (level - 1);
  return { ...type, exterior: { ...type.exterior, storeys: up(type.exterior.storeys) }, rooms: type.rooms.map((r) => (r.storeys ? { ...r, storeys: up(r.storeys) } : r)) };
}

/** One tree as a single geometry, its colours baked into the vertices. */
function treeGeometry(kit, kind) {
  const g = new THREE.Group();
  buildTree(kit, g, kind, 0, 0, 1);
  g.updateMatrixWorld(true);
  const parts = [];
  g.traverse((o) => {
    if (!o.isMesh) return;
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    const n = geo.attributes.position.count;
    const { r, g: green, b } = o.material.color;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [r, green, b]).flat()), 3));
    parts.push(geo);
  });
  return mergeGeometries(parts);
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

/** A point `from` → beyond `to`, used to face away from a building. */
function view2(from, to) {
  return to.clone().multiplyScalar(2).sub(from);
}
