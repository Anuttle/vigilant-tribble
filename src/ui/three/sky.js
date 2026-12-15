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
    this.clouds = this.buildClouds(scene);
  }

  buildClouds(scene) {
    const group = new THREE.Group();
    this.cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true, transparent: true, opacity: 0.92 });
    const geo = new THREE.IcosahedronGeometry(1, 1);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 14; i++) {
      const cloud = new THREE.Group();
      const puffs = 3 + Math.floor(rand() * 4);
      for (let p = 0; p < puffs; p++) {
        const m = new THREE.Mesh(geo, this.cloudMat);
        const s = 2.2 + rand() * 2.5;
        m.scale.set(s * 1.4, s * 0.7, s);
        m.position.set((p - puffs / 2) * 2.6, rand() * 1.2, (rand() - 0.5) * 2.5);
        cloud.add(m);
      }
      cloud.position.set((rand() - 0.5) * 260, 38 + rand() * 18, (rand() - 0.5) * 260);
      cloud.userData.speed = 0.6 + rand() * 0.8;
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
  update({ day, dusk, sunDir, t, dt }) {
    const u = this.uniforms;
    u.top.value.copy(this.nightTop).lerp(this.dayTop, day).lerp(this.duskTop, dusk * 0.35);
    u.horizon.value.copy(this.nightHorizon).lerp(this.dayHorizon, day).lerp(this.duskHorizon, dusk * 0.6);
    u.sunDir.value.copy(sunDir);
    u.sunColor.value.set(dusk > 0.3 ? '#ffb070' : '#fff3d6').multiplyScalar(Math.max(0, day * 1.2 - 0.1));
    u.stars.value = Math.max(0, 1 - day * 2.5);
    u.time.value = t;
    this.cloudMat.color.setRGB(1, 1, 1).lerp(new THREE.Color('#ffc2a0'), dusk * 0.5).multiplyScalar(0.35 + 0.65 * day);
    this.cloudMat.opacity = 0.55 + 0.37 * day;
    for (const c of this.clouds.children) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 150) c.position.x = -150;
    }
    return u.horizon.value;
  }

  /** Follow the camera so the dome never clips. */
  follow(camera) {
    this.dome.position.copy(camera.position);
  }

  dispose() {
    this.dome.geometry.dispose();
    this.dome.material.dispose();
  }
}
