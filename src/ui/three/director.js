import * as THREE from 'three';

/**
 * The cinematic auto-director. It cuts the film for you: wide establishing
 * shots that circle the island, low flythroughs down the village roads, and
 * close-ups of whoever is busy, gliding from one to the next. Dramatic
 * events jump the queue.
 *
 * Each shot is { seconds, at(age) -> { pos, look }, alive?() }; the director
 * only blends between them, so new kinds of shot are easy to add.
 */
const GLIDE = 3;
const ease = (k) => k * k * k * (k * (k * 6 - 15) + 10);

export class Director {
  /** @param {import('./worldView3d.js').WorldView3D} view */
  constructor(view) {
    this.view = view;
    this.count = 0;
    this.shot = null;
    this.label = '';
    this.recent = [];
  }

  start() {
    this.shot = null;
  }

  /** Cut to something happening right now. */
  spotlight(point, seconds = 8, { distance = 26, height = 13, label = 'Event' } = {}) {
    const a0 = Math.atan2(this.view.camera.position.z - point.z, this.view.camera.position.x - point.x);
    this.begin({
      label,
      seconds,
      at: (age) => {
        const a = a0 + age * 0.07;
        return { pos: new THREE.Vector3(point.x + Math.cos(a) * distance, point.y + height, point.z + Math.sin(a) * distance), look: point.clone().setY(point.y + 1.5) };
      },
    }, 1.6);
  }

  begin(shot, glide = GLIDE) {
    const { camera, controls } = this.view;
    // Long moves take longer, so the camera never lurches.
    glide = Math.max(glide, Math.min(6, camera.position.distanceTo(shot.at(0, 0).pos) / 22));
    this.from = { pos: camera.position.clone(), look: controls.target.clone() };
    this.shot = shot;
    this.age = 0;
    this.arc = this.climb(camera.position, shot.at(0, 0).pos);
    this.glide = glide;
    this.label = shot.label;
  }

  /** Extra height needed to pass over the rooftops between two points. */
  climb(from, to) {
    const { terrain } = this.view;
    if (!terrain.isVoxel) return 0;
    let extra = 0;
    for (let i = 1; i < 40; i++) {
      const k = i / 40;
      const p = from.clone().lerp(to, k);
      extra = Math.max(extra, (terrain.topAt(p.x, p.z) + 5 - p.y) / Math.max(0.25, Math.sin(k * Math.PI)));
    }
    return Math.min(130, extra);
  }

  next() {
    // Wide, close, fly, close, scene, close... so people stay the stars.
    const order = ['wide', 'close', 'fly', 'close', 'scene', 'close'];
    for (let i = 0; i < order.length; i++) {
      const shot = this[order[this.count++ % order.length]]();
      if (shot) return shot;
    }
    return this.wide();
  }

  wide() {
    const a0 = Math.random() * Math.PI * 2;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const height = 34 + Math.random() * 22;
    const { core } = this.view.terrain;
    if (core) {
      const r = 230 + Math.random() * 170;
      const up = 90 + Math.random() * 90;
      return {
        label: 'Establishing shot',
        seconds: 12,
        at: (age) => {
          const a = a0 + dir * age * 0.035;
          return { pos: new THREE.Vector3(core.x + Math.cos(a) * r, core.y + up - age, core.z + Math.sin(a) * r), look: core.clone() };
        },
      };
    }
    return {
      label: 'Establishing shot',
      seconds: 11,
      at: (age) => {
        const a = a0 + dir * age * 0.045;
        return { pos: new THREE.Vector3(Math.cos(a) * 104, height - age * 0.7, Math.sin(a) * 90), look: new THREE.Vector3(0, 0, 2) };
      },
    };
  }

  /** Skim along a road at head height, looking where we're going. */
  fly() {
    const { view } = this;
    const roads = view.pathEdges.filter(([a, b]) => a.distanceTo(b) > 13);
    if (!roads.length) return null;
    let [a, b] = roads[Math.floor(Math.random() * roads.length)];
    if (Math.random() < 0.5) [a, b] = [b, a];
    const along = b.clone().sub(a).normalize();
    // Beside the road, starting before it and flying past the end.
    const side = new THREE.Vector3(-along.z, 0, along.x).multiplyScalar(3.4);
    const start = a.clone().addScaledVector(along, -11).add(side);
    const end = b.clone().addScaledVector(along, -7).add(side);
    const seconds = Math.min(12, Math.max(8, start.distanceTo(end) / 3.6));
    return {
      label: 'Village flythrough',
      seconds,
      at: (age) => {
        const k = Math.min(1, age / (seconds + GLIDE));
        const pos = start.clone().lerp(end, k);
        // Follow the lie of the land, smoothly, on hilly streets.
        const level = (p, q, n) => (view.terrain.isVoxel ? view.terrain.levelAt(p.x, p.z) * (1 - n) + view.terrain.levelAt(q.x, q.z) * n : 0);
        pos.y = level(a, b, k) + 5.4 - 1.4 * Math.sin(k * Math.PI);
        const look = b.clone().addScaledVector(along, 4);
        return { pos, look: look.setY(level(b, b, 0) + 2.2) };
      },
    };
  }

  /** A close-up of someone outdoors, preferring people doing something. */
  close() {
    const { view } = this;
    const { world, townPeople } = view;
    const cast = world.livingCharacters().filter((c) => townPeople.views.get(c.id)?.group.visible && !this.recent.includes(c.id));
    if (!cast.length) {
      this.recent = [];
      return null;
    }
    const interest = (c) => {
      const action = world.era.actionsById[c.activity?.actionId];
      let n = Math.random() * 3;
      if (c.activity?.phase === 'perform') n += action?.tool ? 6 : action?.id === 'campfire' || action?.id === 'festival' ? 5 : action?.target ? 4 : 1;
      if (c.carrying) n += 3;
      return n;
    };
    // The most interesting person we can get a clear view of.
    const ranked = cast.map((c) => ({ c, n: interest(c) })).sort((a, b) => b.n - a.n).slice(0, 5);
    let star = null;
    let a0 = null;
    for (const { c } of ranked) {
      const side = (townPeople.views.get(c.id)?.heading ?? 0) + (Math.random() < 0.5 ? 0.7 : -0.7);
      a0 = view.clearAngle(townPeople.positionOf(c.id), side, 6.2, 2.7, 0.7);
      if (a0 === null) continue;
      star = c;
      break;
    }
    if (!star) return null;
    this.recent = [...this.recent, star.id].slice(-5);
    const look = townPeople.positionOf(star.id).clone();
    let checked = 0;
    return {
      label: `Close-up: ${star.firstName} ${star.lastName}`,
      starId: star.id,
      seconds: 8,
      // They went indoors: time for another shot.
      alive: () => {
        if (!star.alive || !townPeople.views.get(star.id)?.group.visible) return false;
        // Or walked behind something: checked about once a second.
        if (this.age < this.glide + 1 || this.age < checked + 1) return true;
        checked = this.age;
        return view.canSee(view.camera.position, townPeople.positionOf(star.id));
      },
      at: (age, dt) => {
        const p = townPeople.positionOf(star.id);
        if (p) look.lerp(p, Math.min(1, dt * 4));
        const a = a0 + age * 0.09;
        return { pos: new THREE.Vector3(look.x + Math.sin(a) * 6.2, look.y + 2.7, look.z + Math.cos(a) * 6.2), look: look.clone().setY(look.y + 1.15) };
      },
    };
  }

  /** Where the story is: the building site, the fire at night, a workplace. */
  scene() {
    const { view } = this;
    const { world } = view;
    const hour = world.clock.hour;
    const night = hour >= 18.5 || hour < 1;
    const all = [...world.locations.values()];
    const site = all.find((l) => l.tags.includes('site'));
    const pick = (tag) => all.find((l) => l.tags.includes(tag));
    const loc = night ? pick('gathering') : this.count % 2 && site ? site : pick(['timber', 'quarry', 'farm', 'storage'][Math.floor(Math.random() * 4)]);
    const place = loc && view.places.get(loc.id);
    if (!place) return null;
    const a0 = Math.PI / 2 + (Math.random() - 0.5) * 1.2;
    return {
      label: loc.name,
      seconds: 9,
      at: (age) => {
        const a = a0 + age * 0.06;
        const r = 17 - age * 0.35;
        return { pos: new THREE.Vector3(place.pos.x + Math.cos(a) * r, place.pos.y + 7.5, place.pos.z + Math.sin(a) * r), look: place.pos.clone().setY(place.pos.y + 1.4) };
      },
    };
  }

  update(dt) {
    const { camera, controls, terrain } = this.view;
    if (!this.shot || this.age > this.shot.seconds + this.glide || this.shot.alive?.() === false) this.begin(this.next());
    this.age += dt;
    const { pos, look } = this.shot.at(this.age, dt);
    const k = ease(Math.min(1, this.age / this.glide));
    camera.position.lerpVectors(this.from.pos, pos, k);
    // Rise over rooftops while crossing town.
    const travel = this.from.pos.distanceTo(pos);
    camera.position.y += Math.sin(k * Math.PI) * Math.max(this.arc, Math.min(14, travel * 0.16));
    camera.position.y = Math.max(camera.position.y, terrain.heightAt(camera.position.x, camera.position.z) + 1.6);
    controls.target.lerpVectors(this.from.look, look, k);
  }
}
