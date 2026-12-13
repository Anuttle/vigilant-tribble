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
 * Pose a person for this frame.
 * @param {'walk'|'idle'|'lie'|'work'|'talk'} pose
 */
export function animatePerson(person, pose, t, phase = 0) {
  const { body, legL, legR, armL, armR, head } = person.userData.parts;
  const s = t * 9 + phase;
  let leg = 0;
  let arm = 0;
  let bob = 0;
  if (pose === 'walk') {
    leg = Math.sin(s) * 0.6;
    arm = -Math.sin(s) * 0.5;
    bob = Math.abs(Math.sin(s)) * 0.05;
  } else if (pose === 'work') {
    armR.rotation.x = -0.9 + Math.sin(s * 0.7) * 0.5;
  } else if (pose === 'talk') {
    armR.rotation.x = -0.4 + Math.sin(s * 0.5) * 0.3;
    head.rotation.y = Math.sin(s * 0.2) * 0.15;
  }
  legL.rotation.x = leg;
  legR.rotation.x = -leg;
  armL.rotation.x = arm;
  if (pose !== 'work' && pose !== 'talk') armR.rotation.x = -arm;
  body.position.y = bob + (pose === 'idle' ? Math.sin(t * 2 + phase) * 0.015 : 0);
  if (pose === 'lie') {
    body.rotation.x = -Math.PI / 2;
    body.position.y = 0.2;
    body.position.z = 0.8;
  } else {
    body.rotation.x = 0;
    body.position.z = 0;
  }
}
