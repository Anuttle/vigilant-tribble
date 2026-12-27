import * as THREE from 'three';

/**
 * Everything that sparkles, falls or explodes in the town: wood chips and
 * stone dust, rain and lightning, meteors, confetti and fireworks. One pool
 * of tiny cubes serves every burst, so effects cost a single draw call.
 */
const POOL = 900;
const DROPS = 900;
const RAIN_BOX = 70;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), POOL);
    mesh.frustumCulled = false;
    mesh.userData.noAO = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    this.mesh = mesh;
    this.group.add(mesh);
    this.parts = [];
    this.shake = 0;
    this.flash = 0;
    this.storm = 0;
    this.meteors = [];
    this.rockets = [];
    this.light = new THREE.PointLight('#ffb070', 0, 90, 1.4);
    this.group.add(this.light);
    this.buildRain();
    this.bolt = null;
    this.nextBolt = 2;
    this.day = 1;
  }

  // ---- particles

  /**
   * @param {THREE.Vector3} at
   * @param {object} o colors, count, speed, up (extra lift), gravity, life, size, glow
   */
  burst(at, { colors, count = 10, speed = 2, up = 2, gravity = 9, life = 0.8, size = 0.1, glow = false, spread = 0.1, drag = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      if (this.parts.length >= POOL) this.parts.shift();
      const a = Math.random() * Math.PI * 2;
      const e = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.5 + Math.random() * 0.6);
      this.parts.push({
        p: new THREE.Vector3(at.x + (Math.random() - 0.5) * spread, at.y + (Math.random() - 0.5) * spread, at.z + (Math.random() - 0.5) * spread),
        v: new THREE.Vector3(Math.sin(e) * Math.cos(a) * s, Math.cos(e) * s + up, Math.sin(e) * Math.sin(a) * s),
        c: new THREE.Color(colors[Math.floor(Math.random() * colors.length)]),
        g: gravity, life, age: Math.random() * life * 0.2, size: size * (0.6 + Math.random() * 0.8), glow, drag,
      });
    }
  }

  chips(at) {
    this.burst(at, { colors: ['#d9a866', '#b98548', '#8a5f34'], count: 7, speed: 1.8, up: 1.6, size: 0.09 });
  }

  stoneDust(at) {
    this.burst(at, { colors: ['#c9c4ba', '#8f8b82', '#ffd98a'], count: 8, speed: 1.9, up: 1.5, size: 0.08 });
  }

  chaff(at) {
    this.burst(at, { colors: ['#e8c65a', '#9fbf5a', '#f3dd8f'], count: 6, speed: 1.1, up: 1.4, size: 0.08, gravity: 5 });
  }

  dust(at, radius = 3) {
    this.burst(at, { colors: ['#d8c9ab', '#bfae8c', '#efe5cf'], count: 60, speed: 3, up: 0.6, size: 0.24, gravity: 1.2, life: 1.3, spread: radius * 2, drag: 1.6 });
  }

  confetti(at, colors = ['#ff5d73', '#ffd166', '#4fc3f7', '#7ae582', '#c792ea']) {
    this.burst(at, { colors, count: 70, speed: 4, up: 5, size: 0.14, gravity: 4.5, life: 2.4, spread: 2, drag: 1 });
  }

  hearts(at) {
    this.confetti(at, ['#ff8fb1', '#ff5d8f', '#ffd1dc', '#ffffff']);
  }

  firework(near) {
    const from = near.clone().add(new THREE.Vector3((Math.random() - 0.5) * 34, 1, (Math.random() - 0.5) * 24 - 6));
    this.rockets.push({ p: from, top: 20 + Math.random() * 13, v: 24, color: ['#ff5d73', '#ffd166', '#4fc3f7', '#7ae582', '#c792ea', '#ffffff'][Math.floor(Math.random() * 6)] });
  }

  // ---- weather

  buildRain() {
    this.drops = Array.from({ length: DROPS }, () => ({ x: (Math.random() - 0.5) * RAIN_BOX, y: Math.random() * 36, z: (Math.random() - 0.5) * RAIN_BOX, v: 34 + Math.random() * 12 }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#b9d2e6', transparent: true, opacity: 0.5, fog: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.group.add(this.rain);
  }

  updateRain(dt, focus) {
    this.rain.visible = this.storm > 0.05;
    if (!this.rain.visible) return;
    this.rain.material.opacity = 0.5 * this.storm;
    const arr = this.rain.geometry.attributes.position.array;
    this.drops.forEach((d, i) => {
      d.y -= d.v * dt;
      if (d.y < -1) d.y += 37;
      const x = focus.x + d.x + d.y * 0.12;
      const base = Math.max(0, focus.y - 3);
      arr.set([x, base + d.y, focus.z + d.z, x + 0.1, base + d.y + 0.85, focus.z + d.z], i * 6);
    });
    this.rain.geometry.attributes.position.needsUpdate = true;
  }

  updateLightning(dt, focus, groundY) {
    if (this.storm > 0.6) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.nextBolt = 2.5 + Math.random() * 5;
        const x = focus.x + (Math.random() - 0.5) * 80;
        const z = focus.z - 10 + (Math.random() - 0.5) * 60;
        const pts = [];
        let px = x;
        let pz = z;
        const ground = groundY(x, z);
        for (let i = 0; i <= 12; i++) {
          pts.push(new THREE.Vector3(px, ground + 48 * (1 - i / 12), pz));
          px += (Math.random() - 0.5) * 4;
          pz += (Math.random() - 0.5) * 4;
        }
        this.clearBolt();
        this.bolt = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0), 24, 0.16, 4), new THREE.MeshBasicMaterial({ color: '#f2f6ff', toneMapped: false, transparent: true }));
        this.bolt.userData.noAO = true;
        this.group.add(this.bolt);
        this.flash = 1;
      }
    }
    if (this.bolt) {
      this.bolt.material.opacity -= dt * 3.2;
      if (this.bolt.material.opacity <= 0) this.clearBolt();
    }
  }

  clearBolt() {
    if (!this.bolt) return;
    this.group.remove(this.bolt);
    this.bolt.geometry.dispose();
    this.bolt.material.dispose();
    this.bolt = null;
  }

  // ---- meteor

  /** Send a meteor to `at`; `onImpact` runs when it lands. */
  meteor(at, onImpact) {
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 0), new THREE.MeshBasicMaterial({ color: '#ffb35a', toneMapped: false }));
    rock.userData.noAO = true;
    this.group.add(rock);
    this.meteors.push({ rock, from: at.clone().add(new THREE.Vector3(58, 78, -46)), to: at.clone(), age: 0, onImpact });
  }

  updateMeteors(dt) {
    for (const m of [...this.meteors]) {
      m.age += dt;
      const k = Math.min(1, m.age / 1.9);
      m.rock.position.lerpVectors(m.from, m.to, k ** 1.5);
      m.rock.rotation.set(m.age * 4, m.age * 3, 0);
      this.burst(m.rock.position, { colors: ['#ffd98a', '#ff8a3d', '#ff5a2a', '#6b5b52'], count: 5, speed: 1.5, up: 0, gravity: -0.5, life: 0.9, size: 0.45, glow: true, spread: 1.2 });
      this.light.position.copy(m.rock.position);
      this.light.intensity = 260;
      if (k < 1) continue;
      this.group.remove(m.rock);
      m.rock.geometry.dispose();
      m.rock.material.dispose();
      this.meteors.splice(this.meteors.indexOf(m), 1);
      this.flash = 1.2;
      this.shake = 1;
      this.burst(m.to, { colors: ['#ffdf9a', '#ff9a4a', '#ff5a2a'], count: 150, speed: 13, up: 8, gravity: 11, life: 1.7, size: 0.35, glow: true, drag: 0.8 });
      this.burst(m.to, { colors: ['#6b5134', '#8a6a48', '#4b3a2a'], count: 130, speed: 9, up: 9, gravity: 13, life: 2, size: 0.4, spread: 4 });
      m.onImpact?.();
    }
    if (!this.meteors.length) this.light.intensity = Math.max(0, this.light.intensity - dt * 220);
  }

  updateRockets(dt) {
    for (const r of [...this.rockets]) {
      r.p.y += r.v * dt;
      this.burst(r.p, { colors: ['#ffe9b0'], count: 1, speed: 0.4, up: -1, life: 0.5, size: 0.14, glow: true });
      if (r.p.y < r.top) continue;
      this.rockets.splice(this.rockets.indexOf(r), 1);
      const palette = [r.color, '#ffffff', r.color];
      this.burst(r.p, { colors: palette, count: 90, speed: 8.5, up: 0.6, gravity: 2.6, life: 1.9, size: 0.24, glow: true, drag: 1.1 });
      this.flash = Math.max(this.flash, 0.16);
    }
  }

  update(dt, { focus, groundY, day }) {
    this.day = day;
    this.updateRain(dt, focus);
    this.updateLightning(dt, focus, groundY);
    this.updateMeteors(dt);
    this.updateRockets(dt);
    this.flash = Math.max(0, this.flash - dt * 3.5);
    this.shake = Math.max(0, this.shake - dt * 0.9);

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    const e = new THREE.Euler();
    this.parts = this.parts.filter((p) => (p.age += dt) < p.life);
    this.parts.forEach((p, i) => {
      p.v.y -= p.g * dt;
      if (p.drag) p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.p.addScaledVector(p.v, dt);
      const fade = 1 - p.age / p.life;
      q.setFromEuler(e.set(p.age * 7 + i, p.age * 5, 0));
      m.compose(p.p, q, s.setScalar(p.size * Math.min(1, fade * 2)));
      this.mesh.setMatrixAt(i, m);
      // Chips and dust are lit by the day; sparks shine at any hour.
      this.mesh.setColorAt(i, c.copy(p.c).multiplyScalar(p.glow ? 1.7 : 0.25 + 0.75 * day));
    });
    this.mesh.count = this.parts.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
