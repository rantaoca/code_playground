// ?test=quest, on this computer only: a list that puts you right before any step of the quest. Everything else is the real
// game, only nothing is saved. brushwild.get('jump').to(id) does the same for the checks.
import { newQuest, notches } from '../quest/rules.js';

const list = /** @type {HTMLSelectElement} */ (document.querySelector('#jump select'));

export default {
  name: 'jump',
  order: 97,
  start(core) {
    const { state, shared } = core, { scene } = shared, { island, inside, totems } = scene, p = state.player, quest = () => core.get('quest'), { book } = quest(), { spots } = inside, floors = book.floors.length, parts = Object.keys(book.parts);
    const all = Array.from({ length: floors }, (_, i) => i + 1), { temple } = island, look = (x, z) => Math.atan2(-(x - p.x), -(z - p.z));
    const stand = (x, z, to, room = null, pitch = 0) => { Object.assign(p, { x, z, room, pitch, vx: 0, vz: 0, dodge: null }); p.y = room ? inside.floorAt(room, x, z) : island.floor(x, z); p.yaw = look(to.x, to.z); };
    const inRoom = (room, u, v, to, pitch) => { const at = inside.world(u, v), goal = inside.world(...to); stand(at.x, at.z, goal, room, pitch); };
    const atDoor = (far, pitch = 0) => { const at = temple.world(0, spots.door.v + far); stand(at.x, at.z, temple.world(0, 0), null, pitch); };
    const hold = (kind, of = '') => { state.hands.left = kind ? { kind, of } : null; };
    // What was done before each step, one after the other. Each builds on those before it.
    /** @type {[string, () => void][]} */ const steps = [
      ['knife', () => { Object.assign(state.things.knife, { taken: false }); state.hands.right = null; const at = island.place(0, 0); stand(at.x, at.z, island.knife); }],
      ['door', () => { state.things.knife.taken = true; state.hands.right = 'knife'; atDoor(9); }],
      ['leather', () => { state.quest.looked = true; const at = island.place(20, 0); stand(at.x, at.z, { x: 0, z: 0 }); const [me] = [...core.get('animals').list].filter((one) => one.at && one.state.kind === book.floors[0].animal).sort((a, b) => Math.hypot(a.at.x - p.x, a.at.z - p.z) - Math.hypot(b.at.x - p.x, b.at.z - p.z)); if (me) { const n = Math.hypot(me.at.x, me.at.z) || 1; stand(me.at.x - me.at.x / n * 9, me.at.z - me.at.z / n * 9, me.at); } }],
      ['copy', () => { hold('leather'); atDoor(3.4); }],
      ['totems', () => { hold('map'); const [totem] = totems; stand(totem.x + totem.face.x * 7, totem.z + totem.face.z * 7, totem, null, 0.12); }],
      ['carve', () => { state.quest.letters = notches(0, book.totems).sort(); atDoor(4); }],
      ['altar', () => { state.quest.word = [...state.quest.letters]; state.quest.open = true; atDoor(13, 0.06); }],
      ...all.flatMap((floor) => /** @type {[string, () => void][]} */ ([
        [`offer ${floor}`, () => { state.quest.laid = true; if (floor > 1) state.quest.read = all.slice(0, floor - 1); hold('meat', book.floors[floor - 1].animal); inRoom('hall', 0.3, spots.altar.v1 + 0.9, [0.3, spots.altar.v], -0.3); }],
        [`read ${floor}`, () => { state.quest.given = all.slice(0, floor).map(() => book.need); state.quest.seen = all.slice(0, floor); hold(null); const stairs = inside.spaces.find((one) => one.name === `stairs ${floor}`), down = stairs.y0 < stairs.y1; inRoom(inside.names[floor - 1], stairs.lane, down ? stairs.v1 + 2.4 : stairs.v0 - 2.4, [stairs.lane, down ? stairs.v0 : stairs.v1], -0.12); }],
      ])),
      ['mend', () => { state.quest.read = [...all]; state.quest.left = [...parts]; state.quest.niche = parts.slice(1); hold(parts[0]); const { sockets } = spots; inRoom(sockets.room, sockets.u, sockets.v + sockets.face * 1.7, [sockets.u, sockets.v], -0.1); }],
      ['end', () => { hold(null); state.quest.niche = []; state.quest.sockets = [...parts]; }],
    ];
    const to = (id) => {
      const last = steps.findIndex(([name]) => name === id); if (last < 0) return false;
      shared.doing = null; core.get('fight')?.now?.end?.('away');
      Object.assign(state.quest, newQuest()); state.things.lying = []; hold(null); state.tally.drunk = 0; p.health = 100; p.water = 90; p.room = null; state.awake = true;
      for (const [, run] of steps.slice(0, last + 1)) run();
      core.use(core.modules.get('quest').module); core.emit('changed'); return true;
    };
    // Places to look at. The quest stays as it is.
    const places = {
      'tide pools': () => { const [shelf] = island.shelves; stand(shelf.x, shelf.z, core.get('things').plants.filter((one) => one.of === 'starkelp').sort((a, b) => Math.hypot(a.x - shelf.x, a.z - shelf.z) - Math.hypot(b.x - shelf.x, b.z - shelf.z))[0], null, -0.2); },
      'a boar that knows it all': () => { state.won.boar = 9; const [me] = core.get('animals').list.filter((one) => one.state.kind === 'boar' && one.state.lies === undefined).sort((a, b) => Math.hypot(a.state.x - p.x, a.state.z - p.z) - Math.hypot(b.state.x - p.x, b.state.z - p.z)); if (me) stand(me.state.x + 5, me.state.z + 5, me.state); },
      'a sea turtle': () => { const me = core.get('animals').list.find((one) => one.state.kind === 'turtle'); if (me) stand(me.state.x + 6, me.state.z + 6, me.state, null, -0.15); },
    };
    list.parentElement.hidden = false; list.replaceChildren(...[['', 'Jump to …'], ...[...steps, ...Object.entries(places)].map(([id]) => [String(id), String(id)])].map(([value, text]) => { const one = document.createElement('option'); one.value = value; one.textContent = text; return one; }));
    const pick = () => { if (places[list.value]) places[list.value](); else if (list.value) to(list.value); list.value = ''; list.blur(); if (state.mode !== 'play') core.setMode('play'); };
    list.addEventListener('change', pick);
    return { to, ids: steps.map(([id]) => id), stop() { list.removeEventListener('change', pick); list.parentElement.hidden = true; } };
  },
};
