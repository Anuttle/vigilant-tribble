/** Small presentation helpers shared by the UI. */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

export function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Hue (0-360) identifying a household; shared by the 2D map and 3D shirts. */
export function householdHue(householdId = '') {
  let hash = 0;
  for (const ch of householdId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (hash * 47) % 360;
}

export function householdColor(householdId = '') {
  return `hsl(${householdHue(householdId)} 70% 62%)`;
}

export function moodEmoji(score) {
  if (score < 20) return '😫';
  if (score < 40) return '😟';
  if (score < 60) return '😐';
  if (score < 80) return '🙂';
  return '😄';
}

/** Header icons for object menus, by furniture kind (falls back to 🧩). */
export const OBJECT_ICONS = {
  bed: '🛏️', singleBed: '🛏️', crib: '🧸', pallet: '🛏️', hayPile: '🌾', stove: '🍳', fridge: '🧊', counter: '🥪',
  hearth: '🔥', diningTable: '🍽️', cafeTable: '☕', tavernTable: '🍺', longTable: '🍽️', booth: '🍸', sofa: '🛋️',
  armchair: '💺', tv: '📺', desk: '💻', easel: '🎨', playmat: '🧸', bench: '🪑', shrine: '🕯️', spinningWheel: '🧶',
  wardrobe: '👔', chest: '🧰', trough: '🐄', shower: '🚿', bathtub: '🛁', toilet: '🚽', basin: '🫧',
  serviceCounter: '🛎️', barCounter: '🍹', checkout: '🛒', stall: '🧺', shelf: '🛒', bookshelf: '📚',
  readingTable: '📖', waitingChairs: '🪑', conferenceTable: '🗂️', pew: '⛪', treadmill: '🏃', weightBench: '🏋️',
  exerciseMat: '🧘', danceFloor: '💃', clearing: '🍄', shallows: '🎣', lawn: '🌳', playground: '🛝',
};

export function needColor(value) {
  if (value < 20) return '#ef5350';
  if (value < 45) return '#ffb74d';
  return '#81c784';
}

export const CATEGORY_LABELS = {
  needs: 'Needs',
  rest: 'Rest',
  social: 'Social & Romance',
  leisure: 'Fun & Hobbies',
  work: 'Work & Career',
};

/** Set innerHTML only when it actually changed (keeps hover/scroll/clicks stable). */
export function setHTML(el, html) {
  if (el && el.__html !== html) {
    el.innerHTML = html;
    el.__html = html;
  }
}
