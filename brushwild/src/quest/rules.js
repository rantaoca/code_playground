// The rules of the quest, as plain functions on the game's state, so the tests can try them in any order.
// Nothing here can get stuck: what you should do next is never stored, it always follows from what is there. There is one
// map, and nothing in the game can destroy it. If a damaged save has lost it, animals leave leather again.
//   state.quest   what lasts: letters found, what the altar has, walls read, parts (see newQuest)
//   book          the data it is played by, from questBook(). Everything counts from there: totems, floors and parts
import { hash, hashText, rng } from '../lib/random.js';
import { hold, letGo } from '../survive/rules.js';

export const newQuest = () => ({
  looked: false, // you have looked at the door of the temple, so you know that there is a map to copy
  letters: [], // the totems whose letter is cut into the map, by their notches: 1 is the first
  word: [], // the letters that are cut into the door, the same way
  open: false, // the door is open, for good
  laid: false, // the map lies on the altar
  given: [], // meat on the altar for each floor, the first one first
  seen: [], // floors whose bait carving you have looked at
  read: [], // floors whose wall you have read
  misses: {}, // for each kind of animal: how many left no part so far
  left: [], // parts that an animal has left. Each comes only once
  niche: [], // parts that lie in their niche, and so on the workbench too
  sockets: [], // parts that are in the machine
  wrong: {}, // for each part: how often it was tried in a wrong socket
  ended: false,
});

const books = new WeakMap();
// Puts the data files together. The zones that exist decide how many totems there are.
export function questBook(files) {
  const quest = files['data/quest.json'], known = books.get(quest);
  if (known?.tuning === files['tuning.json'].quest) return known;
  const animals = Object.fromEntries(quest.floors.map(({ animal }) => [animal, files[`data/animals/${animal}.json`]]));
  const zones = files['data/zones.json'].map((name) => files[`data/zones/${name}.json`]).filter((zone) => zone.totem);
  const book = { ...quest, tuning: files['tuning.json'].quest, totems: zones.length, animals, foods: files['data/foods.json'], need: files['tuning.json'].quest.offering, odds: files['tuning.json'].quest.odds };
  books.set(quest, book);
  return book;
}

// Which notches each totem has, 1 for the first. The seed decides.
export function notches(seed, count) {
  const random = rng(hash(seed, 91)), list = Array.from({ length: count }, (_, i) => i + 1);
  for (let i = count - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

const holds = (state, kind) => state.hands.left?.kind === kind;
export const hasMap = (state) => holds(state, 'map') || (state.things.lying ?? []).some((one) => one.kind === 'map');
// Whether there is a map, on the altar too. Then leather has no use, and animals leave none.
export const mapExists = (state) => state.quest.laid || hasMap(state);
export const givenFor = (state, floor) => state.quest.given[floor - 1] ?? 0;
export const isOpen = (state, book, floor) => state.quest.laid && book.floors.slice(0, floor).every((_, i) => givenFor(state, i + 1) >= book.need);
// The bait of a floor's animal is carved from the moment the altar asks for its meat: beside the altar for the first, and
// beside the wall of the floor above for the others.
export const isCarved = (state, book, floor) => (floor === 1 ? state.quest.laid : isOpen(state, book, floor - 1));
export const lastRead = (state, book) => state.quest.read.includes(book.floors.length);
export const mended = (state, book) => Object.keys(book.parts).every((name) => state.quest.sockets.includes(name));

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

// What to do now: { id, text }. The first thing in the plan's order that isn't done.
export function objective(state, book) {
  const { quest: q } = state, { says } = book;
  if (state.hands.right !== 'knife') return { id: 'knife', text: says.knife };
  if (!q.laid) {
    const { totems: all } = book, n = q.letters.length, many = (one) => (all === 1 ? one.one : fill(one.more, { all: COUNT[all] ?? all }));
    if (!hasMap(state)) return !q.looked ? { id: 'door', text: says.door } : holds(state, 'leather') ? { id: 'copy', text: says.copy } : { id: 'leather', text: says.leather };
    if (n < all) return { id: 'totems', text: `${many(says.totems)} ${fill(says.totems.found, { n, all })}` };
    return q.open ? { id: 'altar', text: says.altar } : { id: 'carve', text: many(says.carve) };
  }
  for (let floor = 1; floor <= book.floors.length; floor++) {
    const { animal } = book.floors[floor - 1], n = givenFor(state, floor);
    if (n < book.need) {
      const bait = q.seen.includes(floor) ? ` ${fill(says.bait, { food: book.foods[book.animals[animal].bait].name })}` : '';
      return { id: `offer ${floor}`, text: fill(says.offer, { animal, n, all: book.need }) + bait };
    }
    if (!q.read.includes(floor)) return { id: `read ${floor}`, text: fill(says.read, { floor }) };
  }
  if (!q.ended) return { id: 'mend', text: fill(says.mend, { n: Object.keys(book.parts).filter((name) => q.sockets.includes(name)).length, all: Object.keys(book.parts).length }) };
  return { id: 'end', text: says.end };
}

// You look at the door. True the first time.
export function lookAtDoor(state) {
  const first = !state.quest.looked;
  state.quest.looked = true;
  return first;
}

// Copies the map on the door onto the leather you hold, unless there is a map. What you have found before is on it.
export function makeMap(state) {
  if (mapExists(state) || !holds(state, 'leather') || state.hands.right !== 'knife') return false;
  state.quest.looked = true;
  letGo(state);
  return hold(state, { kind: 'map', of: '' });
}

// Cuts the letter of a totem into the map in your hand. 'bare' without one, 'known' if it is there already.
export function engrave(state, notch) {
  if (!holds(state, 'map') || state.hands.right !== 'knife') return 'bare';
  if (state.quest.letters.includes(notch)) return 'known';
  state.quest.letters.push(notch); state.quest.letters.sort((a, b) => a - b);
  return 'cut';
}

// The letters you have found that aren't in the door yet, in the order of the word.
export const missing = ({ quest: q }) => (q.open ? [] : q.letters.filter((n) => !q.word.includes(n)).sort((a, b) => a - b));

// Cuts one of them into its slot in the door: 'bare' without the map in your hand, 'known' if there is nothing to cut,
// 'cut', or 'opens' if it was the last one.
export function carve(state, book, notch) {
  const { quest: q } = state;
  if (!holds(state, 'map') || state.hands.right !== 'knife') return 'bare';
  if (!missing(state).includes(notch)) return 'known';
  q.word.push(notch);
  if (q.word.length < book.totems) return 'cut';
  q.open = true;
  return 'opens';
}

// What the altar would take from your hand now: 'map', 'meat' or null. The door opens only with all letters, so a map that
// gets this far has them.
export function altarTakes(state, book) {
  const { quest: q } = state;
  if (!q.open) return null;
  if (holds(state, 'map') && !q.laid) return 'map';
  const floor = nextFloor(state, book);
  return floor && holds(state, 'meat') && state.hands.left.of === book.floors[floor - 1].animal ? 'meat' : null;
}

// The first floor whose offering isn't complete, or 0. Meat may come before the map.
export function nextFloor(state, book) { return book.floors.findIndex((_, i) => givenFor(state, i + 1) < book.need) + 1; }

// Gives what you hold to the altar. Returns what happened: { took, floor, opens }, or null.
export function offer(state, book) {
  const took = altarTakes(state, book), { quest: q } = state, before = book.floors.map((_, i) => isOpen(state, book, i + 1));
  if (took !== 'map' && took !== 'meat') return null;
  const floor = nextFloor(state, book);
  letGo(state);
  if (took === 'map') q.laid = true; else { while (q.given.length < floor) q.given.push(0); q.given[floor - 1]++; }
  const opens = book.floors.findIndex((_, i) => !before[i] && isOpen(state, book, i + 1)) + 1;
  return { took, floor, opens };
}

export function readWall(state, book, floor) {
  if (!isOpen(state, book, floor) || state.quest.read.includes(floor)) return false;
  state.quest.read.push(floor);
  return true;
}

export function lookAtBait(state, book, floor) {
  if (!isCarved(state, book, floor) || state.quest.seen.includes(floor)) return false;
  state.quest.seen.push(floor);
  return true;
}

// The chance that the next animal of a kind leaves its part.
export function partChance(misses, { chance, patience, grows, most }) {
  if (misses >= most - 1) return 1;
  return Math.min(1, chance + Math.max(0, misses - patience + 1) * grows);
}

// An animal was beaten. Returns the part it leaves, or null, and counts the miss. The seed and the count decide, so loading
// the game again changes nothing.
export function leavePart(state, book, kind) {
  const { quest: q } = state, part = Object.keys(book.parts).find((name) => book.parts[name].from === kind);
  if (!part || q.left.includes(part)) return null;
  const misses = q.misses[kind] ?? 0, roll = hash(hashText(String(state.seed)), hashText(kind), misses, 17) / 4294967296;
  if (roll >= partChance(misses, book.odds)) { q.misses[kind] = misses + 1; return null; }
  q.left.push(part);
  return part;
}

export const heldPart = (state, book) => (state.hands.left && Object.hasOwn(book.parts, state.hands.left.kind) ? state.hands.left.kind : null);

// Puts the part you hold in its niche, where it is safe. It then lies on the workbench too.
export function putInNiche(state, book) {
  const part = heldPart(state, book);
  if (!part) return null;
  letGo(state); state.quest.niche.push(part);
  return part;
}

// Takes a part from its niche or the workbench, which is the same.
export function takeFromNiche(state, part) {
  const { niche } = state.quest, i = niche.indexOf(part);
  if (i < 0 || !hold(state, { kind: part, of: '' })) return false;
  niche.splice(i, 1);
  return true;
}

// The part that belongs last stays out until all others are in.
export const isCovered = (state, book, socket) => Boolean(book.parts[socket].last) && Object.keys(book.parts).some((name) => name !== socket && !state.quest.sockets.includes(name));

// Pushes the part you hold into the socket that belongs to the part named `socket`. 'fits', 'wrong' or null.
export function pushIn(state, book, socket) {
  const part = heldPart(state, book), { quest: q } = state;
  if (!part || q.sockets.includes(socket) || isCovered(state, book, socket)) return null;
  if (part !== socket) { q.wrong[part] = (q.wrong[part] ?? 0) + 1; return 'wrong'; }
  letGo(state); q.sockets.push(part);
  return 'fits';
}

// After two wrong tries with a part, its socket shows the floor whose wall has the answer. 0 before that.
export const hintAt = (state, book, socket) => ((state.quest.wrong[socket] ?? 0) >= 2 && !state.quest.sockets.includes(socket) ? book.parts[socket].floor : 0);

// Makes sure that every part exists exactly once, and at most one map. After loading a save that was damaged, or that a
// later version of the game has read, a part could be missing or there twice. A missing one waits in its niche.
// Saves from before the door existed: a map means that you saw the door, and one on the altar means that it is open.
export function settle(state, book) {
  const { quest: q } = state, lying = state.things.lying ?? [];
  for (const list of /** @type {const} */ (['left', 'niche', 'sockets'])) q[list] = [...new Set(q[list])].filter((name) => Object.hasOwn(book.parts, name));
  for (const part of Object.keys(book.parts)) {
    let found = q.sockets.includes(part);
    const keep = (here) => { const good = here && !found; found ||= here; return good; };
    if (holds(state, part) && !keep(true)) letGo(state);
    state.things.lying = (state.things.lying ?? lying).filter((one) => one.kind !== part || keep(true));
    q.niche = q.niche.filter((name) => name !== part || keep(true));
    if (found && !q.left.includes(part)) q.left.push(part);
    if (!found && q.left.includes(part)) q.niche.push(part);
  }
  let one = !q.laid; // the map in your hand counts first
  if (holds(state, 'map')) { if (one) one = false; else letGo(state); }
  state.things.lying = (state.things.lying ?? lying).filter(({ kind }) => { if (kind !== 'map') return true; const keep = one; one = false; return keep; });
  const all = Array.from({ length: book.totems }, (_, i) => i + 1);
  q.open ||= q.laid; q.looked ||= q.open || hasMap(state);
  q.letters = q.open ? [...all] : [...new Set(q.letters)].filter((n) => all.includes(n));
  q.word = q.open ? [...all] : [...new Set(q.word)].filter((n) => q.letters.includes(n));
  if (q.word.length >= all.length) q.open = true;
  q.ended &&= mended(state, book); // a newer version has more floors and more parts, so the end is still to come
}
