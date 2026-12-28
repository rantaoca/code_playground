// The rules of staying alive, as plain functions on the game's state, so the tests can try them in any order.
// Your left hand is the whole inventory: state.hands.left is null or one thing { kind, of }, and nothing else can hold any.
//   kind 'food' and 'bait': of is the food's name in data/foods.json. Others, such as 'leather' and 'meat', are in
//   data/things.json, and of is the animal it came from.
import { clamp, smooth } from '../lib/math.js';
import { FULL } from '../player/moves.js';

export const WATER = 100;

const baits = new WeakMap(); // a food's data -> its bait, put together once, since this is asked for every picture

// Everything there is to know about a thing: its name, shape, and how it is held and lies.
export function about(thing, { foods, things }) {
  if (!thing) return null;
  if (thing.kind === 'food') return foods[thing.of] ?? null;
  if (thing.kind === 'bait') {
    const food = foods[thing.of];
    if (!food) return null;
    if (baits.get(food)?.from !== things.bait) baits.set(food, { ...things.bait, name: food.baitName ?? `${food.name} bait`, colours: food.colours, shape: food.bait, from: things.bait });
    return baits.get(food);
  }
  return things[thing.kind] ?? null;
}

// Takes something into the left hand. False if it is full.
export function hold(state, { kind, of }) {
  if (state.hands.left) return false;
  state.hands.left = { kind, of };
  return true;
}

// Empties the left hand, and says what was in it.
export function letGo(state) { const thing = state.hands.left; state.hands.left = null; return thing; }

// The only thing that makes you healthier. Returns the food, or null if you hold none. Some foods change you for a while:
// what an effect does is in the food's file, and only the last one works. p.effect is { of, word, left, ... } or null.
export function eat(state, foods, lasts = 90) {
  const { left } = state.hands, food = left?.kind === 'food' ? foods[left.of] : null, p = state.player;
  if (!food) return null;
  letGo(state);
  p.health = clamp(p.health + food.heals, 0, FULL); p.water = clamp(p.water + food.water, 0, WATER);
  if (food.effect) p.effect = effectOf(left.of, foods, lasts);
  return food;
}

export const effectOf = (of, foods, lasts, left) => { const { effect } = foods[of] ?? {}; return effect ? { of, ...effect, lasts: effect.lasts ?? lasts, left: left ?? effect.lasts ?? lasts } : null; };
// Time passes. True in the step in which the effect ends.
export function wear(p, dt) { if (!p.effect || (p.effect.left -= dt) > 0) return false; p.effect = null; return true; }

// Cuts the food you hold into bait.
export function cut(state) {
  const { left } = state.hands;
  if (left?.kind !== 'food') return false;
  state.hands.left = { kind: 'bait', of: left.of };
  return true;
}

// Thirst never stops. Without any water left you get weaker, slowly.
export function thirst(p, dt, fighting, { lasts, still, run, fight, hurts }) {
  const rate = fighting ? fight : p.speed < 0.3 ? still : 1 + (run - 1) * smooth(3, 4.6, p.speed);
  p.water = Math.max(0, p.water - WATER / lasts * rate * (p.effect?.quenched ?? 1) * dt);
  if (!p.water) p.health = Math.max(0, p.health - hurts * dt);
}

// Food that was picked grows back: 0 is bare, 1 is ripe.
export const ripe = (picked, clock, { after, ripens }) => (picked === undefined ? 1 : clamp((clock - picked - after + ripens) / ripens));
