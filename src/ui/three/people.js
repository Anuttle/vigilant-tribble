import * as THREE from 'three';
import { pickBy } from './kit.js';

/** Body scale per life stage. */
export const STAGE_SCALE = { baby: 0.36, child: 0.6, teen: 0.86, adult: 1, elder: 0.96 };

/**
 * Deterministic appearance: the same character always looks the same, and
 * the shirt uses the household colour so families read at a glance.
 */
export function appearanceOf(character, style, householdColor) {
  return {
    skin: pickBy(style.skin, character.id, 'skin'),
    hair: pickBy(style.hair, character.id, 'hair'),
    pants: pickBy(style.pants, character.id, 'pants'),
    shirt: householdColor,
    long: character.sex === 'female',
    tunic: style.tunic,
  };
}

/** Build a low-poly person. Limbs are pivot groups so they can swing. */
export function buildPerson(k, look) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tilted when lying down
  root.add(body);
  const shirt = k.mat(look.shirt);

  const limb = (x, y, w, h, d, material) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.y = -h / 2;
    k.shadow(mesh);
    pivot.add(mesh);
    body.add(pivot);
    return pivot;
  };

  const legL = limb(-0.12, 0.82, 0.17, 0.82, 0.19, k.mat(look.pants));
  const legR = limb(0.12, 0.82, 0.17, 0.82, 0.19, k.mat(look.pants));
  k.box(body, 0.52, 0.66, 0.3, shirt, 0, 0.8);
  if (look.tunic) k.cylinder(body, 0.27, 0.34, 0.42, shirt, 0, 0.45, 0, 8);
  const armL = limb(-0.34, 1.42, 0.13, 0.6, 0.15, shirt);
  const armR = limb(0.34, 1.42, 0.13, 0.6, 0.15, shirt);
  for (const arm of [armL, armR]) k.box(arm, 0.12, 0.12, 0.12, look.skin, 0, -0.7);

  k.box(body, 0.14, 0.1, 0.14, look.skin, 0, 1.46);
  const head = new THREE.Group();
  head.position.y = 1.72;
  body.add(head);
  k.box(head, 0.4, 0.42, 0.38, look.skin, 0, -0.2);
  k.box(head, 0.43, 0.14, 0.41, look.hair, 0, 0.17);
  k.box(head, 0.43, 0.28, 0.1, look.hair, 0, -0.1, -0.17);
  if (look.long) k.box(head, 0.44, 0.42, 0.12, look.hair, 0, -0.42, -0.17);
  for (const x of [-0.09, 0.09]) k.box(head, 0.06, 0.06, 0.02, '#1b1b1b', x, -0.04, 0.2);

  root.userData.parts = { body, legL, legR, armL, armR, head };
  return root;
}

/**
 * Pose a person for this frame. The root sits where the person is anchored:
 * the floor for standing poses, the seat for 'sit', the mattress for 'lie'.
 * @param {'walk'|'idle'|'stand'|'lie'|'work'|'talk'|'sit'|'run'|'lift'|'stretch'|'dance'|'bathe'|'play'} pose
 */
export function animatePerson(person, pose, t, phase = 0) {
  const { body, legL, legR, armL, armR, head } = person.userData.parts;
  const s = t * 9 + phase;
  // Reset to standing.
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  head.rotation.set(0, 0, 0);
  legL.rotation.x = legR.rotation.x = 0;
  armL.rotation.set(0, 0, 0);
  armR.rotation.set(0, 0, 0);

  const seated = pose === 'sit' || pose === 'bathe' || pose === 'play';
  switch (pose) {
    case 'walk':
    case 'run': {
      const k = pose === 'run' ? 1.6 : 1;
      const w = pose === 'run' ? s * 1.5 : s;
      legL.rotation.x = Math.sin(w) * 0.6 * k;
      legR.rotation.x = -Math.sin(w) * 0.6 * k;
      armL.rotation.x = -Math.sin(w) * 0.5 * k;
      armR.rotation.x = Math.sin(w) * 0.5 * k;
      body.position.y = Math.abs(Math.sin(w)) * 0.05 * k;
      break;
    }
    case 'work':
      armR.rotation.x = -0.9 + Math.sin(s * 0.7) * 0.5;
      armL.rotation.x = -0.5;
      break;
    case 'talk':
      armR.rotation.x = -0.4 + Math.sin(s * 0.5) * 0.3;
      head.rotation.y = Math.sin(s * 0.2) * 0.15;
      break;
    case 'stretch':
      armL.rotation.x = armR.rotation.x = -Math.PI + Math.sin(s * 0.3) * 0.25;
      body.rotation.z = Math.sin(s * 0.3) * 0.15;
      break;
    case 'dance':
      body.position.y = Math.abs(Math.sin(s * 0.8)) * 0.12;
      body.rotation.y = Math.sin(s * 0.4) * 0.4;
      armL.rotation.x = -1.6 + Math.sin(s * 0.8) * 0.6;
      armR.rotation.x = -1.6 - Math.sin(s * 0.8) * 0.6;
      legL.rotation.x = Math.sin(s * 0.8) * 0.2;
      break;
    case 'lie':
    case 'lift':
      body.rotation.x = -Math.PI / 2;
      body.position.y = 0.17;
      body.position.z = 0.8;
      if (pose === 'lift') armL.rotation.x = armR.rotation.x = -Math.PI / 2 + Math.sin(s * 0.5) * 0.35;
      break;
    case 'idle':
    case 'stand':
    default:
      body.position.y = Math.sin(t * 2 + phase) * 0.015;
  }
  if (seated) {
    legL.rotation.x = legR.rotation.x = -Math.PI / 2;
    body.position.y = pose === 'bathe' ? -1.15 : -0.82;
    armL.rotation.x = armR.rotation.x = -0.45;
    if (pose === 'play') {
      armL.rotation.x = -1.2 + Math.sin(s * 0.6) * 0.5;
      armR.rotation.x = -1.2 - Math.sin(s * 0.6) * 0.5;
    }
    head.rotation.y = Math.sin(t * 0.7 + phase) * 0.1;
  }
}
