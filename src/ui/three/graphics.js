import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Graphics quality presets. 'auto' starts on high and steps down if the
 * frame rate can't keep up (see AdaptiveQuality).
 */
export const QUALITY = {
  high: { label: 'High', pixelRatio: 2, shadowMapSize: 4096, ao: true, bloom: true, msaa: 4, details: 1 },
  medium: { label: 'Medium', pixelRatio: 1.5, shadowMapSize: 2048, ao: false, bloom: true, msaa: 4, details: 0.6 },
  low: { label: 'Low', pixelRatio: 1, shadowMapSize: 1024, ao: false, bloom: false, msaa: 0, details: 0.3 },
};
export const QUALITY_ORDER = ['high', 'medium', 'low'];

/** GTAO that also ignores sprites, hit boxes and see-through helpers. */
class SceneAOPass extends GTAOPass {
  _overrideVisibility() {
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      if (!o.visible) return;
      const m = o.material;
      if (o.isPoints || o.isLine || o.isSprite || o.userData.noAO || (m && !Array.isArray(m) && m.transparent && m.opacity < 0.6)) {
        o.visible = false;
        cache.push(o);
      }
    });
  }
}

/**
 * Post-processing for one scene: multisampled render, optional ambient
 * occlusion (soft contact shadows in corners and under furniture) and bloom
 * (glowing windows, forges and lamps at night), then tone mapping.
 * With everything off it renders straight to the screen.
 */
export class PostFX {
  constructor(renderer, scene, camera, preset, { aoRadius = 1.2, indoor = false } = {}) {
    this.indoor = indoor;
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.preset = preset;
    this.enabled = preset.ao || preset.bloom;
    if (!this.enabled) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: preset.msaa });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    if (preset.ao) {
      this.ao = new SceneAOPass(scene, camera, size.x, size.y);
      this.ao.updateGtaoMaterial({ radius: aoRadius, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12 });
      this.ao.updatePdMaterial({ radius: 6, samples: 12 });
      this.ao.blendIntensity = 0.85;
      this.composer.addPass(this.ao);
    }
    if (preset.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.35, 0.5, 0.92);
      this.composer.addPass(this.bloom);
      this.setNight(0);
    }
    this.composer.addPass(new OutputPass());
  }

  /** More glow at night, when the lit windows matter. */
  setNight(amount) {
    if (!this.bloom) return;
    // Only things that emit light should bloom: by day nothing much, at
    // night windows and lamps. Lamp-lit walls indoors stay below the bar.
    if (this.indoor) {
      this.bloom.strength = 0.2 + amount * 0.15;
      this.bloom.threshold = 1.6;
    } else {
      this.bloom.strength = 0.1 + amount * 0.6;
      this.bloom.threshold = 1.15 - amount * 0.45;
    }
  }

  setSize(w, h) {
    this.composer?.setSize(w, h);
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (!this.composer) return;
    for (const pass of this.composer.passes) pass.dispose?.();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
  }
}

/**
 * Watches the frame rate and steps quality down when it stays low, so slow
 * machines (Chromebooks, older laptops) settle on something smooth.
 */
export class AdaptiveQuality {
  constructor(onChange) {
    this.onChange = onChange;
    this.samples = [];
    this.cooldown = 2;
  }

  /** Feed one frame's duration in seconds while in auto mode. */
  sample(dt, current) {
    if (this.cooldown > 0) {
      this.cooldown -= dt;
      return;
    }
    this.samples.push(dt);
    if (this.samples.length < 90) return;
    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.samples = [];
    const fps = 1 / avg;
    const i = QUALITY_ORDER.indexOf(current);
    if (fps < 30 && i < QUALITY_ORDER.length - 1) {
      this.cooldown = 2;
      this.onChange(QUALITY_ORDER[i + 1]);
    }
  }
}
