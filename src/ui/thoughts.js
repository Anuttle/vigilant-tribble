import { hashString } from '../core/random.js';
import { dominantEmotion } from '../sim/mood.js';
import { isStormy } from '../sim/drama.js';

/** What's on someone's mind, in a line, for the bio card. */
const NEED_THOUGHTS = {
  hunger: ['I could eat a whole pie.', 'My stomach is growling.', 'Food. Now, please.'],
  energy: ['I can barely keep my eyes open.', 'Just five more minutes…', 'My bed is calling.'],
  hygiene: ['I really need a wash.', 'Is that smell me?'],
  social: ['It’s been too quiet lately.', 'I should catch up with someone.'],
  fun: ['All work and no play…', 'I need a bit of fun.'],
};

const ACTION_THOUGHTS = {
  chopWood: ['Timber!', 'One more swing should do it.', 'This one will make a fine beam.'],
  fetchTimber: ['No planks, no houses.'],
  mineStone: ['There’s good stone behind this.', 'Mind your toes!'],
  farmCrops: ['A good year for the crops.', 'This row is nearly done.'],
  deliver: ['Where shall I put this?'],
  build: ['Measure twice, cut once.', 'Someone will grow old in this house.', 'Pass me that hammer.'],
  sawPlanks: ['I love the smell of sawdust.'],
  patrol: ['All quiet here.', 'Nothing gets past me.'],
  explore: ['I wonder what’s over that ridge.', 'Nobody has walked here before.'],
  campfire: ['The fire feels wonderful.', 'Tell that one again!', 'Look at all those stars.'],
  festival: ['Best night of the year!', 'Dance with me!'],
  visitCrater: ['It fell right out of the sky…'],
  sleep: ['Zzz…'],
};

const EMOTION_THOUGHTS = {
  happy: 'Life is good.', energized: 'I could run up a mountain!', inspired: 'I’ve just had the best idea.', focused: 'Nothing can distract me now.',
  confident: 'I’ve got this.', flirty: 'I wonder if they noticed me…', playful: 'I feel like causing a little mischief.', calm: 'What a peaceful day.',
  sad: 'I’m not feeling myself today.', angry: 'Don’t talk to me right now.', tense: 'I can’t seem to relax.', embarrassed: 'I hope nobody saw that.',
  uncomfortable: 'I’ve had better days.', bored: 'Is this all there is to do?',
};

export function thoughtOf(world, c) {
  const pick = (list) => list[hashString(`${c.id}:${Math.floor(world.clock.minutes / 120)}`) % list.length];
  const [low, value] = Object.entries(c.needs).sort((a, b) => a[1] - b[1])[0];
  if (value < 20 && NEED_THOUGHTS[low]) return pick(NEED_THOUGHTS[low]);
  if (isStormy(world) && c.activity?.phase === 'travel') return 'I’m soaked to the bone!';
  if (c.activity?.phase === 'travel' && c.carrying) return { wood: 'These logs won’t carry themselves.', stone: 'Lift with the legs…', food: 'Don’t drop the crate, don’t drop the crate.' }[c.carrying.kind];
  const about = c.activity?.phase === 'perform' && ACTION_THOUGHTS[c.activity.actionId];
  if (about) return pick(about);
  if (value < 35 && NEED_THOUGHTS[low]) return pick(NEED_THOUGHTS[low]);
  return EMOTION_THOUGHTS[dominantEmotion(c).id] ?? 'Just another day.';
}
