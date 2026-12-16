import { chooseAction } from './ai/utility.js';
import { canPerform, cancelActivity } from './actions/engine.js';
import { fullName } from './character.js';

/**
 * Controllers decide what a character does next. Every character has a
 * `controller` id; the decision system looks it up here. Taking over a
 * character ("possession") just swaps 'ai' for 'player' — the character
 * keeps living by the exact same rules, only the decision-maker changes.
 *
 * Add new controller types (scripted story beats, a network player, an LLM
 * agent...) by registering another { decide(world, character) } object.
 */

export const aiController = {
  id: 'ai',
  decide: (world, character) => chooseAction(world, character),
};

export const playerController = {
  id: 'player',
  decide(world, character) {
    while (character.queue.length) {
      const order = character.queue.shift();
      const action = world.era.actionsById[order.actionId];
      const target = world.getCharacter(order.targetId) ?? null;
      const object = order.object ?? null;
      const check = canPerform(world, character, action, target, { object });
      if (check.ok) return { action, target, object };
      world.record(`${character.firstName} couldn't "${action?.label ?? order.actionId}": ${check.reason}.`, {
        characters: [character.id],
        kind: 'rejected',
      });
      world.bus.emit('playerActionRejected', { characterId: character.id, actionId: order.actionId, reason: check.reason });
    }
    // While you walk them around by hand, nothing else moves them.
    if (character.position) return null;
    return world.settings.autonomyWhenIdle ? aiController.decide(world, character) : null;
  },
};

export const DEFAULT_CONTROLLERS = { ai: aiController, player: playerController };

/** Take control of a character. By default releases anyone else you control. */
export function possess(world, characterId, { exclusive = true } = {}) {
  const character = world.getCharacter(characterId);
  if (!character?.alive) return false;
  if (exclusive) for (const other of world.possessedCharacters()) if (other.id !== characterId) release(world, other.id);
  character.controller = 'player';
  character.queue = [];
  world.record(`🎮 You took control of ${fullName(character)}.`, { characters: [character.id], kind: 'control' });
  world.bus.emit('possessionChanged', { characterId, controller: 'player' });
  return true;
}

/** Hand a character back to the AI. */
export function release(world, characterId) {
  const character = world.getCharacter(characterId);
  if (!character || character.controller !== 'player') return false;
  character.controller = 'ai';
  character.queue = [];
  character.position = null;
  world.record(`${fullName(character)} is living on autopilot again.`, { characters: [character.id], kind: 'control' });
  world.bus.emit('possessionChanged', { characterId, controller: 'ai' });
  return true;
}

/**
 * Queue an action for a possessed character.
 * @param {{now?: boolean, object?: {locationId, furnitureId}}} [opts]
 *   now: interrupt the current activity; object: do it with this world object
 * @returns {{ok: boolean, reason?: string}} whether it is possible right now
 */
export function enqueue(world, characterId, actionId, targetId = null, { now = false, object = null } = {}) {
  const character = world.getCharacter(characterId);
  const action = world.era.actionsById[actionId];
  if (!character || !action) return { ok: false, reason: 'unknown character or action' };
  const order = { actionId, targetId, object };
  if (now) {
    character.queue.unshift(order);
    cancelActivity(world, character);
  } else {
    character.queue.push(order);
  }
  return canPerform(world, character, action, world.getCharacter(targetId) ?? null, { object });
}

export function removeFromQueue(world, characterId, index) {
  world.getCharacter(characterId)?.queue.splice(index, 1);
}

export function stopCurrent(world, characterId) {
  const character = world.getCharacter(characterId);
  if (character) cancelActivity(world, character, 'you changed your mind');
}
