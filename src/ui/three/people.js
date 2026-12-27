import * as THREE from 'three';
import { pickBy, hash } from './kit.js';
import { faceOf, buildFace } from './faces.js';

/** Body scale per life stage. */
export const STAGE_SCALE = { baby: 0.36, child: 0.6, teen: 0.86, adult: 1, elder: 0.96 };

const HAIR_STYLES = {
  modern: {
    female: ['long', 'long', 'bob', 'bun', 'ponytail', 'pixie', 'curly'],
    male: ['short', 'short', 'buzz', 'swept', 'sidePart', 'curly'],
  },
  medieval: {
    female: ['long', 'braid', 'bun', 'braid'],
    male: ['bowl', 'short', 'shaggy', 'bowl'],
  },
};

/**
 * Deterministic appearance: the same character always looks the same, and
 * the shirt uses the household colour so families read at a glance. Faces
 * come from faces.js; `stage` changes proportions and greys hair with age.
 */
export function appearanceOf(character, style, householdColor, stage = 'adult', role = null) {
  const sex = character.sex === 'female' ? 'female' : 'male';
  const id = character.id;
  const era = style.tunic ? 'medieval' : 'modern';
  const face = faceOf(character, stage, style);
  let hairStyle = pickBy(HAIR_STYLES[era][sex], id, 'style');
  if (stage === 'baby') hairStyle = 'baby';
  else if (stage === 'elder' && sex === 'male' && hash(`${id}bald`) % 3 === 0) hairStyle = 'bald';
  const hair = face.grey ?? pickBy(style.hair, id, 'hair');
  // What people wear: skirts and dresses for some women today, long
  // kirtles for women in 1350; men keep trousers/hose and short tunics.
  let lower = 'trousers';
  if (sex === 'female' && stage !== 'baby') lower = style.tunic ? 'gown' : pickBy(['trousers', 'skirt', 'trousers', 'dress'], id, 'lower');
  const hat = style.tunic && stage !== 'baby' ? pickBy(sex === 'female' ? ['coif', 'veil', null] : ['cap', null, null, 'hood'], id, 'hat') : null;
  // Working roles are recognisable at a glance by what's on their head.
  const roleHat = stage === 'baby' || stage === 'child' ? null : { farmer: 'straw', builder: style.tunic ? null : 'hardHat', quarryman: style.tunic ? null : 'hardHat', guard: style.tunic ? 'helmet' : 'peaked', explorer: 'brim', lumberjack: 'beanie' }[role] ?? null;
  // Under a coif or veil only a little hair shows at the front.
  if (!roleHat && (hat === 'coif' || hat === 'veil')) hairStyle = 'covered';
  return {
    sex,
    stage,
    face,
    skin: pickBy(style.skin, id, 'skin'),
    hair,
    pants: pickBy(style.pants, id, 'pants'),
    shoes: pickBy(style.tunic ? ['#3b2a1a', '#4a3423', '#2e241b'] : ['#2b2b2b', '#f1f1f1', '#5a3a28', '#3a4a6a'], id, 'shoes'),
    shirt: householdColor,
    hairStyle,
    lower,
    // Medieval headwear: coifs and veils for women, caps and hoods for men.
    hat: roleHat ?? hat,
    role: roleHat ? role : null,
    tunic: style.tunic,
  };
}

const shade = (hex, amount) => `#${new THREE.Color(hex).offsetHSL(0, 0, amount).getHexString()}`;

/** A key that changes when someone's look should be rebuilt (growing up). */
export function lookKey(look) {
  return `${look.stage}|${look.shirt}|${look.role}`;
}

/** Build a low-poly person. Limbs are pivot groups so they can swing. */
export function buildPerson(k, look) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tilted when lying down
  root.add(body);
  const female = look.sex === 'female';
  const shirt = k.mat(look.shirt, { roughness: 0.9 });
  const skin = k.mat(look.skin, { roughness: 0.7 });
  const hair = k.mat(look.hair, { roughness: 0.75 });
  const young = look.stage === 'baby' || look.stage === 'child';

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

  // Legs with shoes. Women's legs sit a touch closer together.
  const legX = female ? 0.105 : 0.12;
  const legMat = look.lower === 'skirt' || look.lower === 'dress' ? skin : k.mat(look.pants);
  const legL = limb(-legX, 0.82, 0.16, 0.82, 0.18, legMat);
  const legR = limb(legX, 0.82, 0.16, 0.82, 0.18, legMat);
  for (const leg of [legL, legR]) k.box(leg, 0.18, 0.11, 0.27, look.shoes, 0, -0.85, 0.04);

  // Torso: men broader at the shoulder, women narrower with a defined waist.
  const shoulders = female ? 0.48 : 0.58;
  const waist = female ? 0.4 : 0.5;
  const hips = female ? 0.5 : 0.5;
  k.box(body, hips, 0.2, 0.28, look.lower === 'trousers' ? k.mat(look.pants) : shirt, 0, 0.72);
  k.box(body, waist, 0.24, 0.27, shirt, 0, 0.9);
  k.box(body, shoulders, 0.34, 0.3, shirt, 0, 1.12);
  if (female && !young) k.box(body, waist * 0.92, 0.13, 0.06, shirt, 0, 1.13, 0.16);
  if (look.lower === 'skirt') k.cylinder(body, 0.22, 0.34, 0.42, k.mat(look.pants), 0, 0.4, 0, 10);
  if (look.lower === 'dress') k.cylinder(body, 0.22, 0.36, 0.5, shirt, 0, 0.32, 0, 10);
  if (look.tunic) {
    if (look.lower === 'gown') k.cylinder(body, 0.25, 0.4, 0.82, shirt, 0, 0.08, 0, 10);
    else k.cylinder(body, 0.27, 0.35, 0.44, shirt, 0, 0.44, 0, 8);
    k.box(body, waist + 0.03, 0.06, 0.3, '#4a3423', 0, 0.86);
  } else if (look.lower === 'trousers') {
    k.box(body, waist + 0.02, 0.06, 0.29, shade(look.pants, -0.12), 0, 0.8);
    k.box(body, 0.06, 0.05, 0.02, '#c9a24a', 0, 0.805, 0.15);
  }
  k.box(body, 0.22, 0.05, 0.2, shade(look.shirt, -0.1), 0, 1.44);

  const armX = shoulders / 2 + 0.065;
  const armW = female ? 0.11 : 0.13;
  const armL = limb(-armX, 1.42, armW, 0.6, 0.14, shirt);
  const armR = limb(armX, 1.42, armW, 0.6, 0.14, shirt);
  for (const arm of [armL, armR]) k.box(arm, armW - 0.01, 0.13, 0.12, skin, 0, -0.72);

  // Neck and head; children's heads are bigger for their size.
  k.box(body, 0.13, 0.1, 0.13, skin, 0, 1.46);
  const head = new THREE.Group();
  head.position.y = 1.72;
  if (young) head.scale.setScalar(look.stage === 'baby' ? 1.3 : 1.15);
  body.add(head);
  const { eyes } = buildFace(k, head, look.face, look, THREE);
  buildHair(k, head, look.hairStyle, hair, look.face);
  if (look.hat) buildHat(k, head, look.hat, look.face);

  root.userData.parts = { body, legL, legR, armL, armR, head, eyes };
  return root;
}

function buildHair(k, head, style, hair, face) {
  // The head box spans x ±W/2, y from -0.2 to top, z ±D/2.
  const W = face.width + 0.03;
  const D = face.depth + 0.03;
  const top = -0.2 + face.height;
  const cap = (h = 0.15) => k.box(head, W, h, D, hair, 0, top - h + 0.03);
  const back = (h, extra = 0) => k.box(head, W + extra, h, 0.1, hair, 0, top - h, -D / 2 + 0.03);
  const sides = (h, depth = 0.2, y = top - h) => {
    for (const s of [-1, 1]) k.box(head, 0.04, h, depth, hair, s * (W / 2 - 0.01), y, -D / 2 + depth / 2);
  };
  const fringe = (w = W * 0.8, h = 0.07, x = 0) => k.box(head, w, h, 0.05, hair, x, top - h, D / 2 - 0.02);
  switch (style) {
    case 'baby':
      k.box(head, W * 0.7, 0.04, D * 0.7, hair, 0, top);
      break;
    case 'covered':
      fringe(W * 0.85, 0.06);
      break;
    case 'bald':
      back(0.18);
      sides(0.14, 0.3, top - 0.28);
      break;
    case 'buzz':
      k.box(head, W - 0.01, 0.06, D - 0.01, hair, 0, top - 0.02);
      break;
    case 'swept':
      cap();
      k.box(head, W * 0.7, 0.08, 0.15, hair, -0.05, top + 0.02, D / 2 - 0.1);
      back(0.26);
      break;
    case 'sidePart':
      cap(0.16);
      k.box(head, W * 0.6, 0.06, D * 0.8, hair, W * 0.15, top + 0.02);
      back(0.24);
      sides(0.12);
      break;
    case 'curly':
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        k.sphere(head, 0.1, hair, Math.cos(a) * W * 0.36, top + 0.02, Math.sin(a) * D * 0.3 - 0.02);
      }
      k.sphere(head, 0.13, hair, 0, top + 0.05, 0);
      back(face.female ? 0.34 : 0.22, 0.04);
      break;
    case 'shaggy':
      cap(0.16);
      back(0.34, 0.04);
      sides(0.26, 0.3);
      fringe(W * 0.9, 0.09);
      break;
    case 'bowl':
      k.box(head, W + 0.02, 0.2, D + 0.02, hair, 0, top - 0.15);
      fringe(W, 0.1);
      break;
    case 'long':
      cap();
      k.box(head, W + 0.01, 0.6, 0.12, hair, 0, top - 0.75, -D / 2 + 0.03);
      sides(0.48, 0.3);
      fringe(W * 0.45, 0.07, -W * 0.18);
      break;
    case 'braid':
      cap();
      back(0.3);
      for (let i = 0; i < 4; i++) k.sphere(head, 0.06 - i * 0.006, hair, 0, top - 0.35 - i * 0.11, -D / 2 - 0.04);
      break;
    case 'bob':
      cap(0.16);
      k.box(head, W + 0.02, 0.32, 0.14, hair, 0, top - 0.37, -D / 2 + 0.04);
      sides(0.3, 0.32);
      fringe(W * 0.8, 0.06);
      break;
    case 'pixie':
      cap(0.14);
      k.box(head, W * 0.55, 0.08, 0.08, hair, W * 0.12, top - 0.06, D / 2 - 0.02).rotation.z = 0.2;
      back(0.2);
      break;
    case 'bun':
      cap();
      back(0.3);
      k.sphere(head, 0.12, hair, 0, top + 0.08, -D / 2 + 0.03);
      break;
    case 'ponytail':
      cap();
      back(0.28);
      k.box(head, 0.1, 0.42, 0.1, hair, 0, top - 0.52, -D / 2 - 0.06);
      break;
    case 'short':
    default:
      cap(0.14);
      back(0.28);
      sides(0.12);
  }
}

function buildHat(k, head, hat, face) {
  const W = face.width + 0.06;
  const D = face.depth + 0.06;
  const top = -0.2 + face.height;
  if (hat === 'coif') {
    k.box(head, W, 0.2, D, '#efe8d8', 0, top - 0.17, -0.01);
    k.box(head, W, 0.4, 0.1, '#efe8d8', 0, top - 0.6, -D / 2 + 0.03);
  } else if (hat === 'veil') {
    k.box(head, W + 0.02, 0.12, D + 0.02, '#f3eee2', 0, top - 0.06);
    k.box(head, W + 0.06, 0.62, 0.08, '#f3eee2', 0, top - 0.66, -D / 2);
    for (const s of [-1, 1]) k.box(head, 0.04, 0.5, D * 0.7, '#f3eee2', s * (W / 2 + 0.02), top - 0.5, -0.06);
  } else if (hat === 'cap') {
    k.box(head, W - 0.01, 0.13, D - 0.01, '#6b4a2b', 0, top - 0.02);
  } else if (hat === 'hood') {
    k.box(head, W + 0.04, 0.22, D + 0.04, '#5a6b3a', 0, top - 0.09, -0.02);
    k.box(head, W + 0.04, 0.5, 0.12, '#5a6b3a', 0, top - 0.54, -D / 2 - 0.02);
    k.box(head, W + 0.16, 0.1, D + 0.04, '#5a6b3a', 0, top - 0.54, -0.02);
  } else if (hat === 'straw' || hat === 'brim') {
    const color = hat === 'straw' ? '#e3c26a' : '#7a5a38';
    k.cylinder(head, 0.42, 0.44, 0.05, color, 0, top - 0.06, 0, 12);
    k.cylinder(head, 0.2, 0.27, 0.2, color, 0, top - 0.03, 0, 10);
    k.cylinder(head, 0.272, 0.28, 0.05, hat === 'straw' ? '#a5543c' : '#3b2a1a', 0, top - 0.02, 0, 10);
  } else if (hat === 'hardHat') {
    k.box(head, W + 0.04, 0.16, D + 0.04, '#f2b632', 0, top - 0.05);
    k.box(head, W * 0.5, 0.06, D + 0.06, '#f2b632', 0, top + 0.1);
    k.box(head, W, 0.04, 0.16, '#f2b632', 0, top - 0.05, D / 2 + 0.06);
  } else if (hat === 'helmet') {
    k.cylinder(head, 0.14, W * 0.62, 0.24, '#aeb6bb', 0, top - 0.09, 0, 10);
    k.cylinder(head, W * 0.72, W * 0.76, 0.05, '#8f989d', 0, top - 0.11, 0, 12);
  } else if (hat === 'peaked') {
    k.box(head, W + 0.05, 0.16, D + 0.05, '#24344f', 0, top - 0.03);
    k.box(head, W * 0.8, 0.03, 0.18, '#141c2a', 0, top - 0.04, D / 2 + 0.08);
    k.box(head, 0.08, 0.08, 0.02, '#ffd166', 0, top + 0.02, D / 2 + 0.04);
  } else if (hat === 'beanie') {
    k.box(head, W + 0.03, 0.18, D + 0.03, '#a83a32', 0, top - 0.07);
    k.box(head, W + 0.05, 0.07, D + 0.05, '#7f2a24', 0, top - 0.1);
  }
}

/** Something held in the right hand while working. Returned group hangs from the arm. */
export function buildTool(k, kind) {
  const g = new THREE.Group();
  const handle = (len) => k.box(g, 0.05, 0.05, len, '#8a6238', 0, 0, len / 2 - 0.12);
  if (kind === 'axe') {
    handle(0.85);
    k.box(g, 0.05, 0.28, 0.2, '#c3cbd0', 0, -0.2, 0.6);
  } else if (kind === 'pick') {
    handle(0.85);
    k.box(g, 0.06, 0.62, 0.08, '#9aa3a8', 0, -0.29, 0.66);
  } else if (kind === 'hammer') {
    handle(0.5);
    k.box(g, 0.1, 0.24, 0.12, '#7d868b', 0, -0.1, 0.34);
  } else if (kind === 'hoe') {
    handle(1.05);
    k.box(g, 0.26, 0.2, 0.04, '#9aa3a8', 0, -0.18, 0.88);
  }
  g.position.set(0, -0.72, 0.03);
  return g;
}

/** What someone is hauling: logs on the shoulder, a stone or a crate in the arms. */
export function buildLoad(k, kind) {
  const g = new THREE.Group();
  if (kind === 'logs') {
    for (const [x, y] of [[0.3, 1.52], [0.45, 1.5], [0.37, 1.65]]) {
      const log = k.cylinder(g, 0.09, 0.09, 1.5, '#8a6238', x, 0, 0, 6);
      log.rotation.x = Math.PI / 2;
      log.position.y = y;
    }
  } else if (kind === 'stone') {
    k.sphere(g, 0.27, '#a19c92', 0, 1.12, 0.42);
  } else {
    k.box(g, 0.56, 0.34, 0.42, '#b98c55', 0, 0.92, 0.44);
    for (const [x, c] of [[-0.14, '#d9584a'], [0.03, '#e6b84f'], [0.17, '#7fae4d']]) k.sphere(g, 0.1, c, x, 1.28, 0.44);
  }
  return g;
}

/** Swing timing shared with the particle effects: the tool lands once a cycle. */
export const swingCycle = (t, phase) => (t * 5.2 + phase) / (Math.PI * 2);

/**
 * Pose a person for this frame. The root sits where the person is anchored:
 * the floor for standing poses, the seat for 'sit', the mattress for 'lie'.
 * @param {'walk'|'idle'|'stand'|'lie'|'work'|'talk'|'sit'|'run'|'lift'|'stretch'|'dance'|'bathe'|'play'} pose
 */
export function animatePerson(person, pose, t, phase = 0, load = null) {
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
    case 'drive':
      body.position.y = -0.75;
      legL.rotation.x = legR.rotation.x = -1.4;
      armL.rotation.x = armR.rotation.x = -1.15;
      break;
    case 'chop': {
      // Slow lift, fast strike.
      const f = swingCycle(t, phase) % 1;
      const a = f < 0.7 ? -0.7 - 1.9 * Math.sin((f / 0.7) * Math.PI * 0.5) : -2.6 + 1.9 * ((f - 0.7) / 0.3) ** 2;
      armR.rotation.x = a;
      armL.rotation.x = a + 0.12;
      armL.rotation.z = 0.35;
      body.rotation.x = f < 0.7 ? 0 : 0.18 * ((f - 0.7) / 0.3);
      break;
    }
    case 'harvest': {
      const f = Math.sin(s * 0.55);
      body.rotation.x = 0.42 + f * 0.1;
      armR.rotation.x = -1.1 + f * 0.45;
      armL.rotation.x = -0.9 - f * 0.3;
      break;
    }
    case 'guard':
      armR.rotation.x = -0.15;
      head.rotation.y = Math.sin(t * 0.8 + phase) * 0.7;
      body.position.y = Math.sin(t * 2 + phase) * 0.015;
      break;
    case 'look':
      armR.rotation.set(-2.2, 0, 0.35);
      head.rotation.y = Math.sin(t * 0.6 + phase) * 0.6;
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
  // Hands full: arms hold the load whatever the legs are doing.
  if (load === 'logs') armR.rotation.set(-2.5, 0, -0.1);
  else if (load) armL.rotation.x = armR.rotation.x = -1.05;
}
