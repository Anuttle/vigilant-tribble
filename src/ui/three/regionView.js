import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { region, towns } from '../../maps/region.js';
import { esc } from '../format.js';
import { hash, textSprite } from './kit.js';
import { Sky } from './sky.js';
import { Quads, greedy } from './voxelTerrain.js';

/**
 * The region from above: twelve states and five lakes in two-kilometre
 * blocks. Every town that can be visited has a pin; pick one and the camera
 * dives down to it. Only heights make geometry here: land, water, roads and
 * borders are a picture laid over the blocks, one pixel each, so the whole
 * Midwest costs less to draw than a single town.
 */
const CHUNK = 128;
const FLOOR = -6;
const [WATER, FOREST, CROPS, GRASS, WETLAND, BARE, TOWN, ROAD, RAIL] = Array.from({ length: 9 }, (_, i) => i);
const COLORS = ['#2f6f9f', '#3f7a45', '#d2b65c', '#a9bd6c', '#6f9f7c', '#b3a594', '#a59c94', '#4d5056', '#7f6552'];
const BORDER = '#4b3f35';

export class RegionView {
  /**
   * @param {HTMLElement} root
   * @param {object} layers  from loadRegion()
   * @param {{from?: string, onEnter: (id: string, opts: {film: boolean}) => void, onMenu: () => void}} opts
   *   `from`: the town just left, to pull back out of
   */
  constructor(root, layers, { from = null, onEnter, onMenu }) {
    this.root = root;
    this.layers = layers;
    this.onEnter = onEnter;
    this.towns = towns();
    this.night = 0;
    this.nightGoal = 0;
    root.innerHTML = `
      <div class="region">
        <div class="region-host"></div>
        <div class="region-pins"></div>
        <header class="region-bar glass">
          <strong>${esc(region.name)}</strong>
          <span>${region.states.length} states · ${this.towns.length} towns to visit</span>
        </header>
        <div class="region-buttons">
          <button class="glass" data-region="night">🌙 Night</button>
          <button class="glass" data-region="menu">🏠 Menu</button>
        </div>
        <div class="region-card glass" hidden></div>
        <span class="region-hint">Drag to move · right-drag to turn · scroll to zoom · pick a town</span>
        <span class="map-credit">${region.credits.map(esc).join(' · ')}</span>
        <div class="region-fade"></div>
      </div>`;
    this.host = root.querySelector('.region-host');
    this.card = root.querySelector('.region-card');
    this.fade = root.querySelector('.region-fade');

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // nothing here moves
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.domElement.className = 'region-canvas';
    this.host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#bcd3e4', 1300, 3200);
    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 5000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, maxPolarAngle: 1.25, minDistance: 40, maxDistance: 1500, screenSpacePanning: false });
    // It's a map: the main button slides it, the other turns it.
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.addEventListener('start', () => {
      if (!this.leaving) this.glide = null;
    });

    this.sky = new Sky(this.scene, {});
    this.sky.fit(8);
    this.sky.clouds.visible = false;
    this.hemi = new THREE.HemisphereLight('#dfefff', '#8b8468', 1.1);
    this.sun = new THREE.DirectionalLight('#fff3dc', 2.6);
    this.sunDir = new THREE.Vector3(-0.55, 0.62, -0.42).normalize();
    this.sun.position.copy(this.sunDir).multiplyScalar(1200);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(this.sun.shadow.camera, { left: -640, right: 640, top: 520, bottom: -520, near: 200, far: 2400 });
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.hemi, this.sun);

    this.buildLand();
    this.buildCities();
    this.buildLabels();
    this.buildPins();

    const home = { target: new THREE.Vector3(-60, 0, 30), pos: new THREE.Vector3(-60, 720, 700) };
    this.home = home;
    const start = this.towns.find((t) => t.id === from);
    if (start) {
      const at = this.spot(start.x, start.y);
      this.controls.target.copy(at);
      this.camera.position.copy(at).add(new THREE.Vector3(0, 40, 34));
      this.fade.classList.add('on');
      requestAnimationFrame(() => requestAnimationFrame(() => this.fade.classList.remove('on')));
    } else {
      this.controls.target.copy(home.target);
      this.camera.position.set(-60, 1150, 900);
    }
    this.fly(home.target, home.pos, start ? 3.2 : 2.2);

    this.onClick = (e) => {
      const t = e.target.closest('[data-region], [data-town], [data-enter]');
      if (!t) return;
      if (t.dataset.region === 'menu') onMenu();
      else if (t.dataset.region === 'night') {
        this.nightGoal = this.nightGoal ? 0 : 1;
        t.textContent = this.nightGoal ? '☀️ Day' : '🌙 Night';
      } else if (t.dataset.region === 'close') this.pick(null);
      else if (t.dataset.town) this.pick(t.dataset.town);
      else if (t.dataset.enter) this.dive(t.dataset.enter, t.dataset.film === '1');
    };
    root.addEventListener('click', this.onClick);
    this.onKey = (e) => e.key === 'Escape' && this.pick(null);
    window.addEventListener('keydown', this.onKey);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.host);
    this.resize();
    this.last = performance.now();
    const loop = (now) => {
      this.frame = requestAnimationFrame(loop);
      this.render(now);
    };
    this.frame = requestAnimationFrame(loop);
  }

  /** Scene position of a block on the map. */
  spot(x, y) {
    const i = Math.max(0, Math.min(region.width - 1, Math.floor(x)));
    const j = Math.max(0, Math.min(region.depth - 1, Math.floor(y)));
    return new THREE.Vector3(x - region.width / 2, this.layers.height[j * region.width + i], y - region.depth / 2);
  }

  // ---- building

  buildLand() {
    const { width: w, depth: d } = region;
    const { height, surface, state, lights } = this.layers;
    const colors = COLORS.map((c) => new THREE.Color(c).convertLinearToSRGB());
    const border = new THREE.Color(BORDER).convertLinearToSRGB();
    const paint = new Uint8Array(w * d * 4);
    const extra = new Uint8Array(w * d * 4);
    const c = new THREE.Color();
    const pale = new THREE.Color('#c9cdc4').convertLinearToSRGB();
    for (let k = 0; k < w * d; k++) {
      const s = surface[k];
      const ours = state[k] > 0 && state[k] < 13;
      c.copy(colors[s]);
      const x = k % w;
      const edge = s !== WATER && ((x < w - 1 && state[k + 1] !== state[k] && surface[k + 1] !== WATER) || (k + w < w * d && state[k + w] !== state[k] && surface[k + w] !== WATER));
      if (edge && (ours || state[k + 1] < 13 || state[k + w] < 13)) c.copy(border);
      else if (s !== WATER) {
        c.multiplyScalar(0.93 + ((k * 2654435761) >>> 24) / 1800);
        if (!ours) c.lerp(pale, 0.55);
      }
      paint.set([Math.min(255, c.r * 255), Math.min(255, c.g * 255), Math.min(255, c.b * 255), 255], k * 4);
      extra.set([Math.round((lights[k] / 7) * (ours ? 255 : 110)), s === WATER ? 255 : 0, 0, 255], k * 4);
    }
    const picture = (data, srgb) => {
      const t = new THREE.DataTexture(data, w, d);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    };
    this.uniforms = { paint: { value: picture(paint, true) }, extra: { value: picture(extra, false) }, night: { value: 0 }, size: { value: new THREE.Vector2(w, d) } };
    const material = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = `varying vec3 vAt; varying vec3 vFace;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz; vFace = normal;');
      shader.fragmentShader = `uniform sampler2D paint; uniform sampler2D extra; uniform float night; uniform vec2 size; varying vec3 vAt; varying vec3 vFace; vec4 more;\n${shader.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `vec2 st = (vAt.xz - vFace.xz * 0.5) / size + 0.5;
          more = texture2D(extra, st);
          diffuseColor.rgb = texture2D(paint, st).rgb * (abs(vFace.y) > 0.5 ? 1.0 : 0.8);
          float far = fwidth(vAt.x) + fwidth(vAt.z);
          vec2 e = abs(fract(vAt.xz) - 0.5);
          if (vFace.y > 0.5) diffuseColor.rgb *= 1.0 - 0.13 * clamp(1.0 - far * 2.5, 0.0, 1.0) * smoothstep(0.44, 0.5, max(e.x, e.y));`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.35, more.g);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.72, 0.38) * more.r * more.r * night * 1.6;');
    };
    this.land = new THREE.Group();
    this.scene.add(this.land);
    this.triangles = 0;
    const white = [255, 255, 255];
    const none = [0, 0, 0, 0];
    for (let cj = 0; cj < d; cj += CHUNK) {
      for (let ci = 0; ci < w; ci += CHUNK) {
        const [W, D] = [Math.min(CHUNK, w - ci), Math.min(CHUNK, d - cj)];
        const geo = new Quads();
        const mask = new Float64Array(W * D);
        for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) mask[j * W + i] = height[(cj + j) * w + ci + i] + 1;
        greedy(mask, W, D, (i, j, a, b) => geo.top(i, j, a, b, height[(cj + j) * w + ci + i], white, 0));
        for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [lines, length] = nz ? [D, W] : [W, D];
          for (let line = 0; line < lines; line++) {
            let run = null;
            const flush = () => run && geo.side(run.from, run.to, line, nx, nz, run.lo, run.hi, white, 0, none);
            for (let m = 0; m < length; m++) {
              const [x, y] = nz ? [ci + m, cj + line] : [ci + line, cj + m];
              const [ox, oy] = [x + nx, y + nz];
              const hi = height[y * w + x];
              const lo = ox < 0 || oy < 0 || ox >= w || oy >= d ? FLOOR : height[oy * w + ox];
              if (run && lo < hi && run.lo === lo && run.hi === hi) run.to = m + 1;
              else {
                flush();
                run = lo < hi ? { from: m, to: m + 1, lo, hi } : null;
              }
            }
            flush();
          }
        }
        this.triangles += geo.count * 2;
        const mesh = new THREE.Mesh(geo.build(), material);
        mesh.position.set(ci - w / 2, 0, cj - d / 2);
        mesh.castShadow = mesh.receiveShadow = true;
        this.land.add(mesh);
      }
    }
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 3, d), new THREE.MeshStandardMaterial({ color: '#4c463f', roughness: 1 }));
    base.position.y = FLOOR - 1.5;
    this.scene.add(base);
  }

  /** Cities as little clusters of towers: more people, more and taller ones. */
  buildCities() {
    const boxes = [];
    for (const [name, x, y, people, inside] of region.cities) {
      const size = Math.log2(people / 30000);
      const count = Math.round(1 + size * size * 0.75);
      const at = this.spot(x, y);
      for (let n = 0; n < count; n++) {
        const r = Math.sqrt(n) * 1.15;
        const a = n * 2.4 + (hash(name) % 6);
        const p = this.spot(at.x + region.width / 2 + Math.round(Math.cos(a) * r) + 0.0, at.z + region.depth / 2 + Math.round(Math.sin(a) * r));
        const k = Math.floor(p.z + region.depth / 2) * region.width + Math.floor(p.x + region.width / 2);
        if (n && this.layers.surface[k] === WATER) continue;
        boxes.push({ x: p.x, y: p.y, z: p.z, h: Math.max(0.8, (size * 1.5 - r * 0.9) * (0.7 + (hash(name + n) % 60) / 100)), inside });
      }
    }
    this.cityMat = new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: '#ffbf70', emissiveIntensity: 0 });
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.82, 1, 0.82).translate(0, 0.5, 0), this.cityMat, boxes.length);
    const m = new THREE.Matrix4();
    const shades = ['#e8e3d8', '#cfd6da', '#c9a78f', '#b9c4cc'].map((c) => new THREE.Color(c));
    boxes.forEach((b, i) => {
      mesh.setMatrixAt(i, m.makeScale(1, b.h, 1).setPosition(b.x, b.y, b.z));
      mesh.setColorAt(i, shades[i % shades.length]);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    this.scene.add(mesh);
  }

  buildLabels() {
    this.labels = [];
    const add = (text, x, y, up, height, near, opts = {}) => {
      const label = textSprite(text, { size: 44, height, screen: true, background: 'rgba(0,0,0,0)', ...opts });
      label.position.copy(this.spot(x, y)).setY(this.spot(x, y).y + up);
      label.material.depthTest = false;
      label.renderOrder = 5;
      this.scene.add(label);
      this.labels.push({ label, near });
    };
    for (const s of region.states) add(s.name.toUpperCase(), ...s.at, 6, 0.026, Infinity, { color: '#fffdf2', background: 'rgba(30,34,24,0.42)' });
    for (const l of region.lakes) add(l.name, ...l.at, 2, 0.024, Infinity, { color: '#e4f4ff', background: 'rgba(10,44,72,0.4)' });
    // Bigger cities are named from higher up. Towns with a pin name themselves.
    const pinned = this.towns.map((t) => [t.x, t.y]);
    for (const [name, x, y, people, inside] of region.cities) {
      if (pinned.some(([a, b]) => Math.hypot(a - x, b - y) < 12)) continue;
      add(name, x, y, 9, 0.02, inside ? (people > 900000 ? 900 : people > 300000 ? 560 : 300) : 420, { background: 'rgba(12,16,20,0.5)' });
    }
  }

  buildPins() {
    const host = this.root.querySelector('.region-pins');
    host.innerHTML = this.towns.map((t) => `<button class="pin" data-town="${t.id}" title="${esc(t.name)}, ${esc(t.region)}"><span>${esc(t.name)}</span></button>`).join('');
    this.pins = this.towns.map((t) => ({ el: host.querySelector(`[data-town="${t.id}"]`), at: this.spot(t.x, t.y).add(new THREE.Vector3(0, 6, 0)) }));
  }

  // ---- moving about

  /** Glide the camera; resolves nothing, just runs `done` at the end. */
  fly(target, pos, seconds, done = null) {
    this.glide = { t: 0, seconds, from: { target: this.controls.target.clone(), pos: this.camera.position.clone() }, target: target.clone(), pos: pos.clone(), done };
  }

  pick(id) {
    if (this.leaving) return;
    const town = this.towns.find((t) => t.id === id);
    this.root.querySelectorAll('.pin').forEach((p) => p.classList.toggle('active', p.dataset.town === id));
    this.card.hidden = !town;
    if (!town) return;
    this.card.innerHTML = `
      <button class="close" data-region="close" aria-label="Close">✕</button>
      <strong>${esc(town.name)}</strong><span class="where">${esc(town.region)}</span>
      <p>${esc(town.blurb)}</p>
      <div><button class="go" data-enter="${town.id}">▶ Live here</button><button data-enter="${town.id}" data-film="1">🎬 Film here</button></div>`;
    const at = this.spot(town.x, town.y);
    this.fly(at, at.clone().add(new THREE.Vector3(10, 130, 125)), 1.6);
  }

  /** Down through the clouds and into town. */
  dive(id, film) {
    if (this.leaving) return;
    this.leaving = true;
    const town = this.towns.find((t) => t.id === id);
    const at = this.spot(town.x, town.y);
    this.controls.enabled = false;
    this.controls.minDistance = 1;
    this.card.hidden = true;
    this.fade.classList.add('on');
    this.fly(at, at.clone().add(new THREE.Vector3(0, 14, 10)), 1.5, () => this.onEnter(id, { film }));
  }

  render(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const { glide } = this;
    if (glide) {
      glide.t = Math.min(1, glide.t + dt / glide.seconds);
      const k = glide.t ** 2 * (3 - 2 * glide.t);
      this.controls.target.lerpVectors(glide.from.target, glide.target, k);
      this.camera.position.lerpVectors(glide.from.pos, glide.pos, k);
      if (glide.t === 1) {
        this.glide = null;
        if (glide.done) {
          glide.done();
          return;
        }
      }
    }
    const { target } = this.controls;
    // Stay over the map.
    const [x, z] = [Math.max(-region.width / 2, Math.min(region.width / 2, target.x)), Math.max(-region.depth / 2, Math.min(region.depth / 2, target.z))];
    this.camera.position.x += x - target.x;
    this.camera.position.z += z - target.z;
    target.set(x, target.y, z);
    this.controls.update();

    if (this.night !== this.nightGoal) this.night = Math.abs(this.nightGoal - this.night) < 0.01 ? this.nightGoal : this.night + (this.nightGoal - this.night) * Math.min(1, dt * 3);
    const day = 1 - this.night;
    this.uniforms.night.value = this.night;
    this.cityMat.emissiveIntensity = this.night * 0.9;
    this.sun.intensity = 0.5 + 2.1 * day;
    this.sun.color.set(day > 0.5 ? '#fff3dc' : '#9db4ff');
    this.hemi.intensity = 0.4 + 0.7 * day;
    this.scene.fog.color.set('#0d1730').lerp(new THREE.Color('#bcd3e4'), day);
    this.sky.update({ day, dusk: 0, sunDir: this.sunDir, moonDir: new THREE.Vector3(0.5, 0.4, -0.7), t: now / 1000, dt });
    this.sky.follow(this.camera);

    const distance = this.camera.position.distanceTo(target);
    for (const { label, near } of this.labels) label.visible = distance < near;
    this.renderer.shadowMap.needsUpdate = !this.shaded;
    this.shaded = true;
    this.renderer.render(this.scene, this.camera);
    const { clientWidth: w, clientHeight: h } = this.host;
    const p = new THREE.Vector3();
    for (const { el, at } of this.pins) {
      p.copy(at).project(this.camera);
      el.hidden = p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1;
      el.style.transform = `translate(${((p.x + 1) / 2) * w}px, ${((1 - p.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // Narrow screens stand further back to fit all twelve states.
    this.camera.fov = w / h < 1.2 ? 60 : 40;
    this.camera.updateProjectionMatrix();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.root.removeEventListener('click', this.onClick);
    window.removeEventListener('keydown', this.onKey);
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [o.material].flat()) {
        m?.map?.dispose();
        m?.dispose();
      }
    });
    this.uniforms.paint.value.dispose();
    this.uniforms.extra.value.dispose();
    this.renderer.dispose();
    this.root.innerHTML = '';
  }
}
