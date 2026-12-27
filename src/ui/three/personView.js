import * as THREE from 'three';
import { textSprite, hash } from './kit.js';
import { buildPerson, animatePerson, appearanceOf, lookKey, buildTool, buildLoad } from './people.js';
import { householdHue } from '../format.js';
import { fullName } from '../../sim/character.js';

/** Emoji bubble shown above a character, chosen from the action's tags. */
const ICONS = [
  ['romance', '❤️'], ['chores', '🧽'], ['gambling', '🎲'], ['hygiene', '🛁'], ['food', '🍽️'], ['faith', '🙏'], ['fitness', '💪'],
  ['art', '🎨'], ['screens', '📱'], ['learning', '📖'], ['conflict', '💢'], ['play', '🎲'], ['humor', '😂'], ['social', '💬'],
  ['work', '💼'], ['rest', '💤'], ['leisure', '🎈'],
];

export function iconFor(action) {
  if (!action) return null;
  if (action.icon) return action.icon;
  for (const [tag, emoji] of ICONS) if (action.tags.includes(tag)) return emoji;
  return null;
}

/**
 * The people drawn in one scene (the town, or a building's interior). The
 * caller decides where each person should be and in what pose; this layer
 * owns the meshes, smooth movement, facing, selection rings, emoji bubbles,
 * name labels and picking. Both views share it, so people look and behave
 * the same indoors and out.
 */
export class PeopleLayer {
  constructor(scene, kit, style, { accent = '#4fc3f7', iconTextures = new Map(), iconScale = 1 } = {}) {
    this.scene = scene;
    this.iconScale = iconScale;
    this.kit = kit;
    this.style = style;
    this.views = new Map();
    this.group = new THREE.Group();
    scene.add(this.group);
    this.iconTextures = iconTextures;
    this.ringMats = {
      selected: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }),
      possessed: new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.9, depthWrite: false }),
    };
    this.hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  }

  view(c, stage = 'adult', role = null) {
    // Household colour, steered away from skin-like oranges so clothes read as clothes.
    const hue = (50 + (householdHue(c.householdId) / 360) * 325) % 360;
    const shirt = `#${new THREE.Color().setHSL(hue / 360, 0.6, 0.48).getHexString()}`;
    const look = appearanceOf(c, this.style, shirt, stage, role);
    let view = this.views.get(c.id);
    // Growing up (or moving household) rebuilds the body, keeping its place.
    if (view && view.key !== lookKey(look)) {
      const { pos, heading } = view;
      this.remove(c.id);
      view = this.view(c, stage, role);
      Object.assign(view, { pos, heading });
      return view;
    }
    if (view) return view;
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
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, depthTest: false, transparent: true }));
    icon.renderOrder = 10;
    icon.visible = false;
    this.scene.add(icon);
    this.group.add(group);
    view = { group, ring, hit, icon, key: lookKey(look), label: null, labelText: '', iconKey: '', pos: null, heading: 0, phase: (hash(c.id) % 100) / 10 };
    this.views.set(c.id, view);
    return view;
  }

  remove(id) {
    const v = this.views.get(id);
    if (!v) return;
    this.group.remove(v.group);
    this.scene.remove(v.icon);
    if (v.label) this.scene.remove(v.label);
    this.views.delete(id);
  }

  /** Remove everyone not in `seen`. */
  prune(seen) {
    for (const id of [...this.views.keys()]) if (!seen.has(id)) this.remove(id);
  }

  positionOf(id) {
    return this.views.get(id)?.pos ?? null;
  }

  /**
   * Place one person for this frame.
   * @param {object} o
   * @param {THREE.Vector3} o.target   where they should be
   * @param {string} o.pose            see animatePerson
   * @param {number|null} [o.heading] facing once settled
   * @param {THREE.Vector3|null} [o.faceTowards]
   * @param {THREE.Vector3|null} [o.appearAt] start here when first shown
   */
  update(c, { target, pose, heading = null, faceTowards = null, appearAt = null, hidden = false, scale = 1, stage = 'adult', selected = false, hero = false, emoji = null, role = null, tool = null, load = null, t, dt, speed = 5, snapDistance = 25, direct = false }) {
    const view = this.view(c, stage, role);
    this.hold(view, 'tool', tool);
    this.hold(view, 'load', load);
    if (!view.pos) view.pos = (appearAt ?? target).clone();
    else if (view.pos.distanceTo(target) > snapDistance) view.pos = target.clone();
    const before = view.pos.clone();
    const walking = pose === 'walk';
    if (direct) view.pos.copy(target);
    else view.pos.lerp(target, Math.min(1, dt * (walking || pose === 'drive' ? 14 : speed)));
    const moved = view.pos.clone().sub(before).setY(0);
    const isMoving = moved.lengthSq() > 1e-5;
    if (isMoving) view.heading = Math.atan2(moved.x, moved.z);
    else if (faceTowards) view.heading = Math.atan2(faceTowards.x - view.pos.x, faceTowards.z - view.pos.z);
    else if (heading != null) view.heading = heading;

    const g = view.group;
    g.visible = !hidden;
    g.position.copy(view.pos);
    const settled = view.pos.distanceTo(target) < 0.15;
    const livePose = isMoving && !settled && pose !== 'drive' ? 'walk' : pose;
    // Seated/lying poses snap facing so people line up with furniture.
    g.rotation.y = settled && heading != null && !faceTowards ? view.heading : lerpAngle(g.rotation.y, view.heading, Math.min(1, dt * 8));
    g.scale.setScalar(scale);
    animatePerson(g, livePose, t, view.phase, load);

    view.ring.visible = (selected || hero) && !this.filming;
    view.ring.material = hero ? this.ringMats.possessed : this.ringMats.selected;
    if (hero) view.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.12);

    const top = view.pos.y + (livePose === 'lie' || livePose === 'lift' ? 0.6 : livePose === 'sit' || livePose === 'bathe' || livePose === 'play' ? 1.3 * scale : 1.95 * scale);
    view.icon.visible = Boolean(emoji) && !hidden;
    view.icon.material.color.setScalar(this.iconLight ?? 1);
    if (emoji) {
      if (view.iconKey !== emoji) {
        view.icon.material.map = this.iconTexture(emoji);
        view.icon.material.needsUpdate = true;
        view.iconKey = emoji;
      }
      const big = (selected || hero) && !this.filming;
      const s = (this.filming ? 0.42 : big ? 1 : 0.7) * this.iconScale;
      view.icon.scale.set(s, s, 1);
      view.icon.position.set(view.pos.x, top + (big ? 1.1 : this.filming ? 0.3 : 0.45) * this.iconScale, view.pos.z);
    }

    const text = (selected || hero) && !hidden && !this.filming ? `${hero ? '🎮 ' : ''}${fullName(c)}` : '';
    if (view.labelText !== text) {
      if (view.label) this.scene.remove(view.label);
      view.label = text ? textSprite(text, { size: 40, height: 0.028, screen: true, background: hero ? 'rgba(6,36,51,0.85)' : undefined }) : null;
      if (view.label) {
        view.label.material.depthTest = false;
        view.label.renderOrder = 11;
        this.scene.add(view.label);
      }
      view.labelText = text;
    }
    if (view.label) view.label.position.set(view.pos.x, top + 0.3, view.pos.z);
  }

  /** Swap what someone has in their hands or on their shoulder. */
  hold(view, slot, kind) {
    if ((view[`${slot}Kind`] ?? null) === kind) return;
    const { armR, body } = view.group.userData.parts;
    view[slot]?.removeFromParent();
    view[slot] = kind ? (slot === 'tool' ? buildTool : buildLoad)(this.kit, kind) : null;
    if (view[slot]) (slot === 'tool' ? armR : body).add(view[slot]);
    view[`${slot}Kind`] = kind;
  }

  iconTexture(emoji) {
    if (!this.iconTextures.has(emoji)) {
      const sprite = textSprite(emoji, { size: 64, background: 'rgba(255,255,255,0.85)', padding: 10 });
      this.iconTextures.set(emoji, sprite.material.map);
    }
    return this.iconTextures.get(emoji);
  }

  /** The person under the ray (in a crowd, the body nearest the ray). */
  pick(ray) {
    const visible = [...this.views.values()].filter((v) => v.group.visible);
    const hits = ray.intersectObjects(visible.map((v) => v.hit), false);
    let best = null;
    for (const h of hits) {
      const view = this.views.get(h.object.userData.characterId);
      const centre = view.pos.clone().setY(view.pos.y + view.group.scale.y * 0.8);
      const d = ray.ray.distanceToPoint(centre);
      if (!best || d < best.d) best = { d, id: h.object.userData.characterId };
    }
    return best?.id ?? null;
  }

  dispose() {
    this.scene.remove(this.group);
    for (const id of [...this.views.keys()]) this.remove(id);
  }
}

export function lerpAngle(a, b, t) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}
