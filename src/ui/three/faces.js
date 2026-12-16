import { hash } from './kit.js';

/**
 * Faces: every character gets their own combination of head shape, eyes,
 * brows, nose, mouth, cheeks and (for some men) facial hair, read from a
 * stable hash of their id. Sex shapes the odds (softer jaws, lashes and
 * fuller lips; broader brows, beards and stubble), life stage shapes the
 * proportions (big eyes on babies, wrinkles and grey on elders), and the
 * era's style chooses what is in fashion (glasses and earrings today, full
 * beards and plain faces in 1350).
 *
 * `faceOf` is plain data so tests, other renderers and future art can use
 * it; `buildFace` turns it into meshes on a head.
 */

const EYE_COLORS = ['#3b2414', '#4a2e1a', '#2c1c12', '#3f6fa8', '#4f7f4a', '#7a6a3a', '#5f6f7f', '#2a2a2a'];
const LIP_TONES = { female: ['#b55a5a', '#a8524f', '#c06a6a', '#9c4b4b'], male: ['#9a5a50', '#8a4f47', '#a0645a'] };
const LIPSTICK = ['#b0303f', '#c2455a', '#9a2840', '#c4606a'];
const GREYS = ['#bdbab4', '#d8d6d0', '#9c9a95', '#e8e6e1'];

/** 0..1 from a character id and a salt. */
function unit(id, salt) {
  return (hash(`${id}:${salt}`) % 10000) / 10000;
}
const range = (id, salt, lo, hi) => lo + unit(id, salt) * (hi - lo);
const pick = (id, salt, list) => list[hash(`${id}:${salt}`) % list.length];
const chance = (id, salt, p) => unit(id, salt) < p;

/**
 * @param {object} c       character (id, sex)
 * @param {string} stage   'baby' | 'child' | 'teen' | 'adult' | 'elder'
 * @param {object} style   era visual style (kit.js STYLES)
 */
export function faceOf(c, stage, style) {
  const id = c.id;
  const female = c.sex === 'female';
  const young = stage === 'baby' || stage === 'child';
  const grown = stage === 'adult' || stage === 'elder';
  const modern = !style.tunic;

  const face = {
    female,
    stage,
    // Head proportions: young heads are rounder, men's jaws squarer.
    width: range(id, 'hw', 0.37, 0.43) + (young ? 0.03 : 0),
    height: range(id, 'hh', 0.39, 0.46) - (young ? 0.02 : 0),
    depth: range(id, 'hd', 0.36, 0.4),
    jaw: female ? range(id, 'jaw', 0.78, 0.9) : range(id, 'jaw', 0.86, 1),
    chin: chance(id, 'chin', female ? 0.25 : 0.45),
    eyeColor: pick(id, 'eye', EYE_COLORS),
    eyeSize: range(id, 'es', 0.055, 0.075) * (young ? 1.25 : 1),
    eyeSpacing: range(id, 'ex', 0.075, 0.1),
    eyeHeight: range(id, 'ey', 0.52, 0.6),
    lashes: female && stage !== 'baby',
    browThickness: female ? range(id, 'bt', 0.014, 0.022) : range(id, 'bt', 0.024, 0.036),
    browTilt: range(id, 'ba', -0.18, 0.2),
    browGap: range(id, 'bg', 0.065, 0.085),
    noseWidth: range(id, 'nw', 0.05, 0.085) * (female ? 0.88 : 1) * (young ? 0.8 : 1),
    noseLength: range(id, 'nl', 0.07, 0.12) * (young ? 0.7 : 1),
    noseDepth: range(id, 'nd', 0.04, 0.08) * (young ? 0.7 : 1),
    mouthWidth: range(id, 'mw', 0.09, 0.14) * (young ? 0.8 : 1),
    lips: female ? range(id, 'lp', 0.026, 0.038) : range(id, 'lp', 0.016, 0.024),
    lipColor: pick(id, 'lc', LIP_TONES[female ? 'female' : 'male']),
    smile: range(id, 'sm', -0.15, 0.35),
    blush: (female || young) && chance(id, 'bl', female ? 0.7 : 0.5),
    freckles: chance(id, 'fr', 0.18),
    earSize: range(id, 'ear', 0.8, 1.2),
    facialHair: null,
    glasses: null,
    earrings: null,
    wrinkles: stage === 'elder',
    grey: stage === 'elder' ? pick(id, 'grey', GREYS) : null,
  };

  if (female && grown && modern && chance(id, 'lipstick', 0.35)) face.lipColor = pick(id, 'lsc', LIPSTICK);
  if (!female && grown) {
    const beardy = modern ? 0.45 : 0.75;
    if (chance(id, 'fh', beardy)) {
      face.facialHair = pick(id, 'fht', modern ? ['stubble', 'stubble', 'beard', 'goatee', 'moustache'] : ['beard', 'beard', 'stubble', 'moustache', 'longBeard']);
    }
  } else if (!female && stage === 'teen' && chance(id, 'fz', 0.3)) face.facialHair = 'stubble';
  if (modern && grown && chance(id, 'gl', stage === 'elder' ? 0.6 : 0.22)) face.glasses = pick(id, 'glc', ['#1d1d1d', '#5a3a28', '#8a8f96', '#2b3f6b']);
  if (modern && female && stage !== 'baby' && chance(id, 'er', 0.45)) face.earrings = pick(id, 'erc', ['#e0c060', '#d8d8d8', '#c0504d']);
  return face;
}

const SKIN_SHADE = (k, hex, amount) => k.shade(hex, amount);

/**
 * Add facial features to a head group. The head box spans x ±width/2,
 * y from -0.2 to -0.2 + height and z ±depth/2 (front is +z).
 * @returns {{eyes: THREE.Group, top: number}}
 */
export function buildFace(k, head, face, look, THREE) {
  const W = face.width;
  const H = face.height;
  const D = face.depth;
  const bottom = -0.2;
  const front = D / 2;
  const skin = k.mat(look.skin, { roughness: 0.7 });
  const noShadow = (m) => {
    m.castShadow = false;
    return m;
  };

  // Cranium and a lower face that can taper into the jaw.
  k.box(head, W, H * 0.62, D, skin, 0, bottom + H * 0.38);
  k.box(head, W * face.jaw, H * 0.4, D * 0.96, skin, 0, bottom, -D * 0.02);
  if (face.chin) noShadow(k.box(head, W * face.jaw * 0.5, 0.06, 0.04, skin, 0, bottom - 0.015, front * 0.9));
  // Cheeks catch the light a little differently.
  if (face.blush) {
    for (const s of [-1, 1]) noShadow(k.box(head, 0.07, 0.04, 0.012, k.shade(look.skin, -0.04, 0.12), s * (face.eyeSpacing + 0.035), bottom + H * 0.33, front + 0.002));
  }

  // Eyes: whites, coloured iris, a glint; lashes or a heavier lid line.
  const eyes = new THREE.Group();
  const eyeY = bottom + H * face.eyeHeight;
  eyes.position.set(0, eyeY, front);
  head.add(eyes);
  const es = face.eyeSize;
  for (const s of [-1, 1]) {
    const x = s * face.eyeSpacing;
    noShadow(k.box(eyes, es * 1.35, es, 0.012, '#f7f5ef', x, -es / 2, 0));
    noShadow(k.box(eyes, es * 0.72, es * 0.92, 0.012, face.eyeColor, x - s * es * 0.08, -es * 0.46, 0.006));
    noShadow(k.box(eyes, es * 0.36, es * 0.5, 0.012, '#111111', x - s * es * 0.08, -es * 0.3, 0.011));
    noShadow(k.box(eyes, es * 0.18, es * 0.18, 0.01, '#ffffff', x - s * es * 0.2, es * 0.12, 0.016));
    if (face.lashes) {
      const lash = noShadow(k.box(eyes, es * 1.55, 0.014, 0.016, '#1a1412', x + s * es * 0.08, es * 0.42, 0.008));
      lash.rotation.z = s * -0.18;
    } else noShadow(k.box(eyes, es * 1.4, 0.01, 0.014, k.shade(look.skin, -0.2), x, es * 0.45, 0.006));
  }

  // Brows: thicker for men, tilted per person, grey with age.
  const browColor = face.grey ?? k.shade(look.hair, -0.04);
  for (const s of [-1, 1]) {
    const brow = noShadow(k.box(head, 0.1, face.browThickness, 0.02, browColor, s * face.eyeSpacing, eyeY + face.browGap - face.browThickness / 2, front + 0.004));
    brow.rotation.z = s * face.browTilt * 0.5;
  }

  // Nose: bridge plus a tip; wider nostrils on broad noses.
  const noseY = bottom + H * 0.3;
  k.box(head, face.noseWidth * 0.6, face.noseLength, face.noseDepth * 0.7, SKIN_SHADE(k, look.skin, -0.03), 0, noseY, front + face.noseDepth * 0.3);
  noShadow(k.box(head, face.noseWidth, face.noseLength * 0.35, face.noseDepth, SKIN_SHADE(k, look.skin, -0.05), 0, noseY - 0.005, front + face.noseDepth * 0.4));

  // Mouth: two lips that can curve into a small smile.
  const mouthY = bottom + H * 0.15;
  const upper = noShadow(k.box(head, face.mouthWidth, face.lips * 0.55, 0.018, k.shade(face.lipColor, -0.06), 0, mouthY + face.lips * 0.45, front + 0.004));
  const lower = noShadow(k.box(head, face.mouthWidth * 0.85, face.lips * 0.7, 0.02, face.lipColor, 0, mouthY - face.lips * 0.3, front + 0.004));
  for (const s of [-1, 1]) {
    const corner = noShadow(k.box(head, 0.02, 0.012, 0.016, k.shade(face.lipColor, -0.12), s * (face.mouthWidth / 2 + 0.006), mouthY + face.lips * 0.35 + face.smile * 0.02, front + 0.003));
    corner.rotation.z = s * face.smile;
  }
  upper.userData.mouth = lower.userData.mouth = true;

  // Ears.
  for (const s of [-1, 1]) k.box(head, 0.035, 0.1 * face.earSize, 0.08 * face.earSize, skin, s * (W / 2 + 0.012), bottom + H * 0.36, -0.01);
  if (face.earrings) for (const s of [-1, 1]) noShadow(k.sphere(head, 0.018, face.earrings, s * (W / 2 + 0.02), bottom + H * 0.33, 0));

  if (face.freckles) {
    const spot = k.shade(look.skin, -0.14);
    for (let i = 0; i < 6; i++) {
      const s = i % 2 ? 1 : -1;
      noShadow(k.box(head, 0.012, 0.012, 0.006, spot, s * (0.05 + (i % 3) * 0.025), bottom + H * (0.33 + (i % 3) * 0.04), front + 0.004));
    }
  }
  if (face.wrinkles) {
    const line = k.shade(look.skin, -0.12);
    for (const dy of [0.04, 0.075]) noShadow(k.box(head, W * 0.5, 0.008, 0.006, line, 0, eyeY + face.browGap + dy, front + 0.003));
    for (const s of [-1, 1]) noShadow(k.box(head, 0.008, 0.05, 0.006, line, s * (face.mouthWidth / 2 + 0.03), mouthY, front + 0.003));
  }

  // Facial hair.
  const fh = face.facialHair;
  if (fh) {
    const color = face.grey ?? look.hair;
    if (fh === 'stubble') {
      const stubble = k.mat(k.shade(look.skin, -0.1, -0.15), { roughness: 1 });
      noShadow(k.box(head, W * face.jaw + 0.01, H * 0.28, 0.02, stubble, 0, bottom - 0.005, front - 0.004));
    } else {
      const lip = k.box(head, face.mouthWidth + 0.04, 0.035, 0.03, color, 0, mouthY + face.lips * 0.7, front + 0.01);
      lip.castShadow = false;
      if (fh === 'goatee') k.box(head, face.mouthWidth * 0.6, 0.09, 0.04, color, 0, bottom - 0.04, front - 0.005);
      if (fh === 'beard' || fh === 'longBeard') {
        const long = fh === 'longBeard' ? 0.14 : 0;
        k.box(head, W * face.jaw + 0.02, 0.13 + long, 0.08, color, 0, bottom - 0.06 - long, front - 0.04);
        for (const s of [-1, 1]) k.box(head, 0.05, H * 0.35, D * 0.6, color, s * (W * face.jaw * 0.5 - 0.01), bottom, -0.02);
      }
    }
  }

  if (face.glasses) {
    // On the head, not the eyes group, so blinking doesn't squash them.
    const g = new THREE.Group();
    g.position.copy(eyes.position);
    head.add(g);
    const frame = k.mat(face.glasses, { roughness: 0.4, metalness: 0.3 });
    const glass = k.mat('#cfe3ef', { roughness: 0.1, transparent: true, opacity: 0.35 });
    for (const s of [-1, 1]) {
      const x = s * face.eyeSpacing;
      noShadow(k.box(g, es * 1.9, es * 1.5, 0.01, glass, x, -es * 0.75, 0.03));
      noShadow(k.box(g, es * 1.95, 0.014, 0.014, frame, x, es * 0.72, 0.03));
      noShadow(k.box(g, es * 1.95, 0.014, 0.014, frame, x, -es * 0.78, 0.03));
      noShadow(k.box(g, 0.014, es * 1.5, 0.014, frame, x + s * es * 0.97, -es * 0.75, 0.03));
      noShadow(k.box(g, 0.014, 0.014, D * 0.55, frame, s * (W / 2 + 0.005), es * 0.3, -D * 0.27));
    }
    noShadow(k.box(g, 0.05, 0.014, 0.014, frame, 0, es * 0.2, 0.03));
  }
  return { eyes, top: bottom + H };
}
