import * as THREE from 'three';

/**
 * Stylised sky: a gradient dome with a soft sun, twinkling stars at night
 * and a few drifting low-poly clouds. update() takes the hour of day and
 * returns the horizon colour so fog can match it.
 */
export class Sky {
  constructor(scene, { day = '#8ec5ff', radius = 320 } = {}) {
    this.dayTop = new THREE.Color(day).offsetHSL(0, 0.05, -0.12);
    this.dayHorizon = new THREE.Color(day).lerp(new THREE.Color('#ffffff'), 0.25);
    this.nightTop = new THREE.Color('#050a1f');
    this.nightHorizon = new THREE.Color('#1a2550');
    this.duskTop = new THREE.Color('#3b4a8a');
    this.duskHorizon = new THREE.Color('#ff9a62');
    this.uniforms = {
      top: { value: this.dayTop.clone() },
      horizon: { value: this.dayHorizon.clone() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunColor: { value: new THREE.Color('#fff3d6') },
      stars: { value: 0 },
      time: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor;
        uniform float stars; uniform float time;
        varying vec3 vDir;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.2, 1.0);
          vec3 col = mix(horizon, top, pow(max(h, 0.0), 0.55));
          col = mix(col, horizon * 0.8, smoothstep(0.0, -0.2, h));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * (pow(s, 900.0) * 3.0 + pow(s, 12.0) * 0.25);
          if (stars > 0.01 && d.y > 0.02) {
            vec3 cell = floor(d * 160.0);
            float r = hash(cell);
            float tw = 0.6 + 0.4 * sin(time * 2.0 + r * 40.0);
            col += vec3(step(0.996, r) * stars * tw * smoothstep(0.02, 0.25, d.y));
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), material);
    this.dome.renderOrder = -1;
    this.dome.frustumCulled = false;
    scene.add(this.dome);
    // A real moon, opposite the sun.
    this.moon = new THREE.Mesh(new THREE.IcosahedronGeometry(9, 2), new THREE.MeshBasicMaterial({ map: moonTexture(), color: '#ffffff', fog: false, transparent: true, depthWrite: false, toneMapped: false }));
    this.moon.userData.noAO = true;
    this.moon.renderOrder = -1;
    scene.add(this.moon);
    this.clouds = this.buildClouds(scene);
  }

  /** Scale the sky up for bigger worlds. */
  fit(scale) {
    this.scale = scale;
    this.dome.scale.setScalar(scale);
    this.moon.scale.setScalar(scale);
    this.clouds.scale.set(scale, scale * 0.8, scale);
    this.clouds.position.y = 120; // above any tower or arch
    // No clouds below: a city map sits on its own block of ground.
    for (const c of this.clouds.children) {
      c.visible = !c.userData.low;
      c.scale.multiplyScalar(0.55);
    }
  }

  buildClouds(scene) {
    const group = new THREE.Group();
    this.cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true, transparent: true, opacity: 0.92 });
    const geo = new THREE.IcosahedronGeometry(1, 1);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26; i++) {
      const cloud = new THREE.Group();
      const puffs = 3 + Math.floor(rand() * 4);
      for (let p = 0; p < puffs; p++) {
        const m = new THREE.Mesh(geo, this.cloudMat);
        const s = 2.2 + rand() * 2.5;
        m.scale.set(s * 1.4, s * 0.7, s);
        m.position.set((p - puffs / 2) * 2.6, rand() * 1.2, (rand() - 0.5) * 2.5);
        cloud.add(m);
      }
      // Some drift overhead, the rest around and below the floating island.
      if (i < 11) cloud.position.set((rand() - 0.5) * 260, 92 + rand() * 22, (rand() - 0.5) * 260);
      else {
        const a = rand() * Math.PI * 2;
        cloud.position.set(Math.cos(a) * (105 + rand() * 40), -34 + rand() * 24, Math.sin(a) * (95 + rand() * 50));
        cloud.scale.setScalar(1.5 + rand());
      }
      cloud.userData.speed = 0.6 + rand() * 0.8;
      cloud.userData.low = i >= 11;
      group.add(cloud);
    }
    scene.add(group);
    return group;
  }

  /**
   * @param {number} day 0..1 daylight, @param {number} dusk 0..1
   * @param {THREE.Vector3} sunDir direction to the sun
   * @returns {THREE.Color} horizon colour (for fog)
   */
  update({ day, dusk, sunDir, moonDir, storm = 0, t, dt }) {
    const u = this.uniforms;
    u.top.value.copy(this.nightTop).lerp(this.dayTop, day).lerp(this.duskTop, dusk * 0.35);
    u.horizon.value.copy(this.nightHorizon).lerp(this.dayHorizon, day).lerp(this.duskHorizon, dusk * 0.6);
    if (storm) {
      const grey = new THREE.Color('#4a5564').multiplyScalar(0.25 + 0.75 * day);
      u.top.value.lerp(grey, storm * 0.85);
      u.horizon.value.lerp(grey.clone().multiplyScalar(1.25), storm * 0.8);
    }
    u.sunDir.value.copy(sunDir);
    u.sunColor.value.set(dusk > 0.3 ? '#ffb070' : '#fff3d6').multiplyScalar(Math.max(0, day * 1.2 - 0.1) * (1 - storm));
    if (moonDir) this.moonDir = moonDir.clone();
    this.moon.material.opacity = Math.max(0, 1 - day * 1.6) * (1 - storm * 0.9);
    this.moon.visible = this.moon.material.opacity > 0.01;
    u.stars.value = Math.max(0, 1 - day * 2.5) * (1 - storm);
    u.time.value = t;
    this.cloudMat.color.setRGB(1, 1, 1).lerp(new THREE.Color('#ffc2a0'), dusk * 0.5).multiplyScalar((0.35 + 0.65 * day) * (1 - storm * 0.5));
    this.cloudMat.opacity = 0.55 + 0.37 * day;
    for (const c of this.clouds.children) {
      // The low ones bob in place, or they would drift through the island.
      if (c.userData.low) {
        c.position.y += Math.sin(t * 0.25 + c.userData.speed * 20) * 0.35 * dt;
        continue;
      }
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 150) c.position.x = -150;
    }
    return u.horizon.value;
  }

  /** Follow the camera so the dome never clips. */
  follow(camera) {
    this.dome.position.copy(camera.position);
    if (this.moonDir) this.moon.position.copy(camera.position).addScaledVector(this.moonDir, 250 * (this.scale ?? 1));
  }

  dispose() {
    this.dome.geometry.dispose();
    this.dome.material.dispose();
  }
}

function moonTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f3f1e6';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(170,168,160,0.55)';
  for (const [x, y, r] of [[14, 20, 6], [34, 12, 4], [44, 34, 8], [22, 44, 5], [54, 54, 4], [8, 52, 3]]) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
