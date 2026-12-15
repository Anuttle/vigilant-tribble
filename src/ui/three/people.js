import * as THREE from 'three';
import { pickBy } from './kit.js';

/** Body scale per life stage. */
export const STAGE_SCALE = { baby: 0.36, child: 0.6, teen: 0.86, adult: 1, elder: 0.96 };

const HAIR_STYLES = {
  female: ['long', 'long', 'bob', 'bun', 'ponytail'],
  male: ['short', 'short', 'buzz', 'swept', 'short'],
};

/**
 * Deterministic appearance: the same character always looks the same, and
 * the shirt uses the household colour so families read at a glance.
 */
export function appearanceOf(character, style, householdColor) {
  const sex = character.sex === 'female' ? 'female' : 'male';
  return {
    skin: pickBy(style.skin, character.id, 'skin'),
    hair: pickBy(style.hair, character.id, 'hair'),
    pants: pickBy(style.pants, character.id, 'pants'),
    shoes: pickBy(style.tunic ? ['#3b2a1a', '#4a3423', '#2e241b'] : ['#2b2b2b', '#f1f1f1', '#5a3a28', '#3a4a6a'], character.id, 'shoes'),
    shirt: householdColor,
    hairStyle: pickBy(HAIR_STYLES[sex], character.id, 'style'),
    // Medieval headwear: coifs and caps for some villagers.
    hat: style.tunic ? pickBy(sex === 'female' ? ['coif', 'coif', null] : ['cap', null, null, 'hood'], character.id, 'hat') : null,
    tunic: style.tunic,
  };
}

const shade = (hex, amount) => `#${new THREE.Color(hex).offsetHSL(0, 0, amount).getHexString()}`;

/** Build a low-poly person. Limbs are pivot groups so they can swing. */
export function buildPerson(k, look) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tilted when lying down
  root.add(body);
  const shirt = k.mat(look.shirt, { roughness: 0.9 });
  const skin = k.mat(look.skin, { roughness: 0.7 });
  const hair = k.mat(look.hair, { roughness: 0.75 });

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

  // Legs with shoes.
  const legL = limb(-0.12, 0.82, 0.17, 0.82, 0.19, k.mat(look.pants));
  const legR = limb(0.12, 0.82, 0.17, 0.82, 0.19, k.mat(look.pants));
  for (const leg of [legL, legR]) k.box(leg, 0.19, 0.11, 0.27, look.shoes, 0, -0.85, 0.04);

  // Torso: shoulders slightly wider than the waist, a belt and a collar.
  k.box(body, 0.5, 0.36, 0.29, shirt, 0, 0.8);
  k.box(body, 0.56, 0.32, 0.31, shirt, 0, 1.14);
  if (look.tunic) {
    k.cylinder(body, 0.27, 0.35, 0.44, shirt, 0, 0.44, 0, 8);
    k.box(body, 0.53, 0.06, 0.32, '#4a3423', 0, 0.86);
  } else {
    k.box(body, 0.52, 0.06, 0.31, shade(look.pants, -0.12), 0, 0.8);
    k.box(body, 0.06, 0.05, 0.02, '#c9a24a', 0, 0.805, 0.16);
  }
  k.box(body, 0.22, 0.05, 0.2, shade(look.shirt, -0.1), 0, 1.44);

  const armL = limb(-0.35, 1.42, 0.13, 0.6, 0.15, shirt);
  const armR = limb(0.35, 1.42, 0.13, 0.6, 0.15, shirt);
  for (const arm of [armL, armR]) k.box(arm, 0.12, 0.13, 0.13, skin, 0, -0.72);

  // Head and face.
  k.box(body, 0.14, 0.1, 0.14, skin, 0, 1.46);
  const head = new THREE.Group();
  head.position.y = 1.72;
  body.add(head);
  k.box(head, 0.4, 0.42, 0.38, skin, 0, -0.2);
  k.box(head, 0.07, 0.09, 0.06, shade(look.skin, -0.06), 0, -0.1, 0.2); // nose
  k.box(head, 0.12, 0.025, 0.02, '#8a4b45', 0, -0.17, 0.195); // mouth
  const eyes = new THREE.Group();
  eyes.position.set(0, -0.02, 0.19);
  head.add(eyes);
  for (const x of [-0.09, 0.09]) {
    const white = k.box(eyes, 0.085, 0.07, 0.015, '#f7f7f2', x, -0.035, 0);
    white.castShadow = false;
    k.box(eyes, 0.045, 0.055, 0.015, '#1d1b1a', x + (x > 0 ? -0.01 : 0.01), -0.03, 0.008).castShadow = false;
    k.box(head, 0.1, 0.022, 0.02, shade(look.hair, -0.05), x, 0.055, 0.195).castShadow = false; // brow
  }
  for (const x of [-0.205, 0.205]) k.box(head, 0.03, 0.09, 0.07, skin, x, -0.1, 0); // ears
  buildHair(k, head, look.hairStyle, hair);
  if (look.hat) buildHat(k, head, look.hat);

  root.userData.parts = { body, legL, legR, armL, armR, head, eyes };
  return root;
}

function buildHair(k, head, style, hair) {
  // Head box spans y -0.2..0.22, z -0.19..0.19.
  switch (style) {
    case 'buzz':
      k.box(head, 0.41, 0.06, 0.39, hair, 0, 0.2);
      break;
    case 'swept':
      k.box(head, 0.43, 0.15, 0.41, hair, 0, 0.17);
      k.box(head, 0.3, 0.08, 0.15, hair, -0.05, 0.27, 0.12);
      k.box(head, 0.43, 0.26, 0.1, hair, 0, -0.08, -0.17);
      break;
    case 'long':
      k.box(head, 0.43, 0.15, 0.41, hair, 0, 0.17);
      k.box(head, 0.44, 0.6, 0.12, hair, 0, -0.42, -0.17);
      for (const x of [-0.2, 0.2]) k.box(head, 0.06, 0.45, 0.3, hair, x, -0.25, -0.04);
      break;
    case 'bob':
      k.box(head, 0.44, 0.16, 0.42, hair, 0, 0.17);
      k.box(head, 0.46, 0.32, 0.14, hair, 0, -0.15, -0.16);
      for (const x of [-0.21, 0.21]) k.box(head, 0.06, 0.3, 0.32, hair, x, -0.12, -0.03);
      k.box(head, 0.34, 0.06, 0.06, hair, 0, 0.12, 0.19);
      break;
    case 'bun':
      k.box(head, 0.43, 0.15, 0.41, hair, 0, 0.17);
      k.box(head, 0.43, 0.3, 0.1, hair, 0, -0.12, -0.17);
      k.sphere(head, 0.12, hair, 0, 0.3, -0.16);
      break;
    case 'ponytail':
      k.box(head, 0.43, 0.15, 0.41, hair, 0, 0.17);
      k.box(head, 0.43, 0.28, 0.1, hair, 0, -0.1, -0.17);
      k.box(head, 0.1, 0.42, 0.1, hair, 0, -0.3, -0.26);
      break;
    case 'short':
    default:
      k.box(head, 0.43, 0.14, 0.41, hair, 0, 0.17);
      k.box(head, 0.43, 0.28, 0.1, hair, 0, -0.1, -0.17);
      for (const x of [-0.205, 0.205]) k.box(head, 0.03, 0.12, 0.2, hair, x, 0.02, -0.06);
  }
}

function buildHat(k, head, hat) {
  if (hat === 'coif') {
    k.box(head, 0.46, 0.2, 0.44, '#efe8d8', 0, 0.13, -0.01);
    k.box(head, 0.46, 0.4, 0.1, '#efe8d8', 0, -0.25, -0.18);
  } else if (hat === 'cap') {
    k.box(head, 0.45, 0.13, 0.43, '#6b4a2b', 0, 0.2);
  } else if (hat === 'hood') {
    k.box(head, 0.5, 0.22, 0.48, '#5a6b3a', 0, 0.13, -0.02);
    k.box(head, 0.5, 0.5, 0.12, '#5a6b3a', 0, -0.32, -0.21);
    k.box(head, 0.62, 0.1, 0.48, '#5a6b3a', 0, -0.32, -0.02);
  }
}

/**
 * Pose a person for this frame. The root sits where the person is anchored:
 * the floor for standing poses, the seat for 'sit', the mattress for 'lie'.
 * @param {'walk'|'idle'|'stand'|'lie'|'work'|'talk'|'sit'|'run'|'lift'|'stretch'|'dance'|'bathe'|'play'} pose
 */
export function animatePerson(person, pose, t, phase = 0) {
  const { body, legL, legR, armL, armR, head, eyes } = person.userData.parts;
  const s = t * 9 + phase;
  // Blink every few seconds (and keep eyes shut while lying down).
  const blink = (t + phase * 3) % 4.2 < 0.12;
  if (eyes) eyes.scale.y = blink || pose === 'lie' ? 0.15 : 1;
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
