// Every animal in the world: brings it to life, lets it behave, poses it and hands it to the graphics card.
// What an animal is and does lasts in core.state.animals, as plain data. Its bones, discs and coat are made again from
// its seed whenever they are needed, by a worker.
// Others can use core.get('animals'): add(), remove(), list, and each animal's go(), stop(), face(), watch(), play(), mood().
import * as THREE from 'three';
import { STEP } from '../core.js';
import { fullHealth } from '../fight/fight.js';
import { clamp, ease, mix, span, turnTo } from '../lib/math.js';
import { hash, hashText, rng } from '../lib/random.js';
import { AnimalFigure } from './figure.js';
import { calmDown, flee, startFlee } from './flee.js';
import { fly } from './flight.js';
import { BEHAVE, PLANS, rigFor } from './kinds.js';
import { makeLure } from './lure.js';
import { makeMover } from './mover.js';
import { busy } from '../player/busy.js';

const SKIN = ['src/look/shaders/skin.vert.glsl', 'src/look/shaders/skin.frag.glsl'];
const NEAR = [9, 26], GONE = 150, SHADES = 8; // metres where an animal gets coarser, and where it isn't drawn
const AWAY = 60; // metres from where one gets less of our time
const SLEEPS = [180, 230]; // metres where one far away wakes up as you come, and where it falls asleep: then it has no bones, skin or coat in memory. "sleeps" in a kind's file sets others

export default {
  name: 'animals',
  order: 35, // after you have moved, before the picture is drawn
  after: ['world'],
  start(core) {
    const { files, shared, state } = core, { scene, painter } = shared, { island } = scene, mover = makeMover(scene);
    const list = [], random = rng(hash(island.seed, 88)), models = shared.animalModels ??= new Map(), ground = (x, z) => island.floor(x, z);
    const sphere = new THREE.Sphere(), frustum = new THREE.Frustum(), view = new THREE.Matrix4(), eye = new THREE.Vector3(), shades = [];
    let stopped = false, clock = state.clock, beat = 0, calm = -core.tuning.stalk.wakes;
    const kindOf = (name) => files[`data/animals/${name}.json`];

    // The seed's animal, made once and kept, since making one takes a worker about a fifth of a second.
    const model = (name, seed) => {
      const key = `${name}/${seed}`, kind = kindOf(name), known = models.get(key);
      if (known?.kind === kind) return known;
      const entry = { kind, animal: null };
      if (!core.get('world').ask({ type: 'animal', kind, seed }, (animal) => { entry.animal = animal; })) return null;
      models.delete(key); models.set(key, entry);
      if (models.size > 24) models.delete(models.keys().next().value);
      return entry;
    };

    class Animal {
      constructor(saved, behave, zone = -1) {
        this.state = saved; this.behave = behave;
        const { over = 'land' } = kindOf(saved.kind);
        // up is how high it is above the ground, or below it. Its behaviour may change it, to fly, dive or burrow.
        this.at = { x: saved.x, z: saved.z, yaw: saved.yaw, speed: 0, turn: 0, up: 0, over, zone };
        this.mover = mover.of(this);
        this.old = { x: saved.x, z: saved.z, yaw: saved.yaw, up: 0 };
        this.want = null; this.facing = null; this.left = 0; this.waited = this.due = 0; this.level = 0; this.seen = this.asleep = false; this.far = 1e9;
        /** @type {import('./rig.js').Rig | null} */ this.rig = null;
        /** @type {AnimalFigure | null} */ this.figure = null;
        this.entry = null; this.dressed = null; this.ground = over === 'land' ? ground : (x, z) => Math.max(island.floor(x, z), island.waterAt(x, z) - 0.25 * this.size); // the others swim
        /** @type {any} */ this.flight = null; // see flight.js, for whatever has wings
        /** @type {any} */ this.prey = null; // the fish a crane is after
        this.still = false; // the zoo has put it in a pose
        /** @type {any} */ this.sounded = {}; // where it last measured how deep the water is
        this.fighting = this.led = false; // a fight says what it does, or even where it stands
        // For a kind that "dives": 'under' water or mud, out of sight, or it 'lurks' with only its eyes above the water. Otherwise it
        // swims where it is deep and walks where it isn't. tongue is how far a strike reaches, bold how bright its marks are.
        /** @type {'under' | 'lurk' | null} */ this.low = null; this.tongue = 0; this.bold = 0; /** @type {boolean | undefined} */ this.wet = undefined;
      }

      get size() { return this.state.size ?? this.entry?.animal?.traits.size ?? 1; }
      get ready() { return Boolean(this.figure?.object.visible || this.dressed === 'done'); }
      get paces() { return this.entry.kind.paces; }

      // Walks, trots or runs there. blind goes straight on without looking.
      go(x, z, pace = 'walk', { blind = false, speed = 0, tight = false } = {}) { this.want = { x, z, pace, blind, speed, tight }; this.facing = null; this.left = span(x - this.at.x, z - this.at.z); }
      stop() { this.want = null; }
      face(yaw) { this.facing = yaw; }
      watch(point) { if (this.rig) this.rig.watch = point || null; }
      play(name, how) { this.rig?.play(name, how); const voice = this.entry?.kind.says?.[name]; if (voice) core.emit('voice', { me: this, voice }); }
      mood(name) { if (this.rig) this.rig.mood = name; }
      // Puts it somewhere at once.
      place(x, z, yaw) { this.flight = null; if (this.at.over === 'air') Object.assign(this.at, { over: this.entry?.kind.over ?? 'land', up: 0 }); Object.assign(this.at, { x, z, yaw, speed: 0, turn: 0 }); Object.assign(this.old, { x, z, yaw, up: this.at.up }); this.want = null; this.rig?.place(x, z, yaw, this.ground); }

      step(dt) {
        const { at, old, rig } = this;
        old.x = at.x; old.z = at.z; old.yaw = at.yaw; old.up = at.up;
        if (!rig) { if (this.asleep && this.state.lies !== undefined && (this.state.lies += dt) > core.tuning.animals.back) renew(this, this.state.born ?? this.state.home); return; }
        const flies = this.flight && (fly(this, dt, (what) => core.emit('air', { what, me: this })), true);
        if (this.state.lies !== undefined) this.lie(dt); else if (flies) this.due = 0; else if (!this.fighting && this.behave && !this.flees(dt) && !lure.step(this, dt)) this.act(dt);
        if (!this.rig) return; // another one has just taken its place
        this.sink(dt);
        if (!this.led && !flies) { this.left = mover.step(at, dt, { want: this.want, face: this.facing }, this.paces, this.size); mover.push(at, this.size, list); }
        this.said = rig.step(dt); // 'hit' in the step an attack lands, 'done' in the one a move ends, otherwise null
        const { x, z, yaw } = this.flight?.to ?? at; Object.assign(this.state, { x, z, yaw }); // one in the air is saved where it will land
      }

      // How deep the water is where it is, in its own size.
      get deep() {
        const { x, z } = this.at, known = this.sounded; // it mostly lies still, and this is asked in every step
        if (known.x !== x || known.z !== z) Object.assign(known, { x, z, deep: island.waterAt(x, z) - island.floor(x, z) });
        return known.deep / this.size;
      }
      sink(dt) {
        const { dives } = this.entry.kind, { at, rig, low } = this; if (!dives) return;
        const { deep } = this, wet = deep > 0.45 && at.up < 0.3 * this.size;
        if (wet !== this.wet) { if (this.wet !== undefined && (at.speed > 2.2 || low === 'under')) core.emit('splash', { x: at.x, z: at.z, size: this.size, me: this, out: !wet }); this.wet = wet; }
        const goal = low === 'under' ? dives.under : deep > 0.45 ? (low === 'lurk' && !this.fighting ? dives.lurk : dives.swim) : 0;
        at.up = ease(at.up, goal * this.size, low === 'under' ? 8 : 5, dt); if (!goal && Math.abs(at.up) < 0.003) at.up = 0;
        rig.reach = this.tongue || this.entry.kind.reach; rig.bold = ease(rig.bold, this.bold, 1.6, dt);
      }

      // A step of its day. What a shy one listens for is you, or an animal that hunts its kind and is nearer.
      act(dt) {
        // Far from you it thinks less often, about as often as the pictures come.
        const me = state.player; this.due += dt;
        if (me && span(me.x - this.at.x, me.z - this.at.z) > AWAY && this.due < 3.5 * dt) return;
        dt = this.due; this.due = 0;
        const you = state.player?.room ? null : state.player, hunter = this.entry.kind.fight?.shy ? hunterOf(this, you) : null, from = hunter ? { x: hunter.at.x, y: hunter.rig.y - 0.8, z: hunter.at.z, speed: hunter.at.speed, yaw: hunter.at.yaw } : you;
        this.behave(this, {
          you: from, mover: this.mover, random, dt, calm, herd: list, tuning: core.tuning, provoke: (how = 'provoke') => core.emit(how, this), say: (what) => core.emit('hunt', { what, me: this }), tell: (name, detail) => core.emit(name, detail),
          scare: (why) => { if (why) { core.emit(why, this); return; } this.flee(); if (hunter) this.state.flee.by = hunter.state.id; core.emit('fled', this); },
        });
      }

      // How much of its health is left, from 0 to 1.
      get health() { return this.entry.kind.fight ? (this.state.health ?? 1e9) / fullHealth(this.entry.kind, this.size) : 1; }
      // Breaks off a fight and runs, see flee.js. baited: it won't run from a fight, for now.
      flee() { startFlee(this); }
      flees(dt) { const by = this.state.flee?.by, from = by && list.find((one) => one.state.id === by); return flee(this, { you: from ? { x: from.at.x, z: from.at.z, animal: true } : state.player, mover: this.mover, random, dt, tuning: core.tuning, health: this.health, shy: Boolean(this.entry.kind.fight?.shy), dives: Boolean(this.entry.kind.dives), say: (name) => core.emit(name, this) }); }
      get baited() { return (this.state.baited ?? 0) > state.clock; }
      // A fight begins: it isn't hiding any more. A fight is over: the bait it came for is free again.
      stand() { calmDown(this); delete this.state.stalk; }
      done() { lure.release(this); }

      // Beaten: it lies there as a drawing for a moment. As soon as it begins to fade, its leather and meat are there. Much later
      // another one wanders in.
      lie(dt) {
        const { state: me, rig } = this, { lies, fades, back } = core.tuning.animals;
        me.lies += dt; this.want = null;
        rig.watch = null;
        if (!rig.act && me.lies < lies + fades) { rig.play('beaten', { fade: 0.001 }); rig.act.t = 10; } // found lying after a reload
        rig.gone = clamp((me.lies - lies) / fades);
        if (!me.gave && me.lies > lies) { me.gave = true; core.emit('leaves', this); }
        if (me.lies < back) return;
        // Not where you could see it appear.
        const home = me.born ?? me.home, dx = home.x - state.player.x, dz = home.z - state.player.z, far = Math.hypot(dx, dz), { yaw } = state.player;
        if (far < 18 || (far < 40 && -dx * Math.sin(yaw) - dz * Math.cos(yaw) > far * 0.2)) return;
        renew(this, home);
      }

      // Builds what is missing, a piece at a time. False while it isn't there yet.
      wake() {
        if (this.entry?.kind !== kindOf(this.state.kind)) { this.entry = model(this.state.kind, this.state.seed); this.rig = null; this.undress(); }
        const animal = this.entry?.animal;
        if (!animal) return false;
        if (!this.rig) { if (live.wakes?.(this) === false) return false; this.rig = rigFor(animal, this.entry.kind, this.size); this.rig.place(this.at.x, this.at.z, this.at.yaw, this.ground); }
        if (!this.figure) {
          const figure = this.figure = new AnimalFigure(animal, { vertex: files[SKIN[0]], fragment: files[SKIN[1]] });
          figure.object.visible = false; this.dressed = 'soon';
          figure.uniforms.sun.value.set(island.sun.x, island.sun.y, island.sun.z);
          shared.prepare(figure.object).catch(() => {}).then(() => { if (this.figure === figure) this.dressed = 'done'; });
          shared.figures.add(figure.object);
        }
        return this.dressed === 'done';
      }

      undress() { this.figure?.dispose(); this.figure = null; this.dressed = null; }

      // dt since the last picture, blend between the last two steps, which picture this is, and how wide the view is.
      draw(dt, blend, turn, lens) {
        this.waited += dt; this.far = span(this.at.x - eye.x, this.at.z - eye.z);
        if (this.asleep = !this.fighting && this.far > (kindOf(this.state.kind).sleeps ?? SLEEPS)[this.rig ? 1 : 0]) { if (this.rig) { this.undress(); this.rig = null; this.entry = null; } return; }
        if (!this.wake()) return;
        const { figure, rig, at, old, size } = this, x = mix(old.x, at.x, blend), z = mix(old.z, at.z, blend), far = this.far = span(x - eye.x, z - eye.z);
        sphere.center.set(x, rig.y + rig.lifted + 0.6 * size, z); sphere.radius = 1.3 * size;
        // One that wakes nearer than others are drawn comes into sight little by little, so nobody sees it appear.
        const near = this.entry.kind.sleeps?.[0], faint = near ? clamp((far / near - 0.8) / 0.16, 0, 1) : 0;
        this.seen = far < GONE && !(rig.gone >= 1) && faint < 1 && frustum.intersectsSphere(sphere);
        figure.object.visible = this.seen;
        // Fewer updates for the ones further away or out of sight.
        const every = !this.seen ? 8 : far < 16 * size ? 1 : far < 40 || (this.flight && far < 90) ? 2 : 4;
        if (turn % every && this.waited < (this.seen || far < AWAY ? 0.12 : 0.6)) return;
        if (!this.still) rig.update(Math.min(this.waited, 0.15), { x, z, yaw: old.yaw + turnTo(old.yaw, at.yaw) * blend, speed: at.speed, turn: at.turn, up: mix(old.up, at.up, blend) }, this.ground);
        this.waited = 0;
        if (!this.seen) return;
        const detail = far * lens / size / Math.max(0.6, shared.detail ?? 1), u = figure.uniforms, { mistColour: { value: mist }, mistReach: { value: reach } } = painter.uniforms;
        // A little slack, so it never flickers between two.
        if (detail > (NEAR[this.level] ?? 1e9) * 1.08) this.level++; else if (this.level && detail < NEAR[this.level - 1] * 0.94) this.level--;
        figure.setLevel(this.level);
        figure.show(rig); PLANS[this.entry.kind.plan].show?.(figure, rig);
        if (faint > rig.gone) u.gone.value = faint;
        u.eye.value.copy(eye);
        u.mist.value.set(mist.r, mist.g, mist.b, shared.plain ? 0 : 1 - Math.exp(-far * far / (reach * reach)));
      }
    }

    // Another animal takes the place of a beaten one.
    const renew = (me, home) => {
      const { state: it } = me;
      for (const key of ['lies', 'health', 'balance', 'spared', 'temper', 'gave', 'fled', 'baited', 'snubs', 'flee', 'trail', 'lure', 'heed', 'wary', 'kicked', 'stalk', 'hunger', 'chased']) delete it[key];
      Object.assign(it, { seed: hash(it.seed, 7), doing: 'stand', left: 2, home: { x: home.x, z: home.z } });
      me.low = me.prey = null; me.tongue = me.bold = 0;
      me.entry = null; me.place(home.x, home.z, random() * 6.28); me.rig = null; me.undress();
    };
    // The nearest animal that hunts this kind and isn't busy, if it is nearer than you and near enough to matter.
    const hunterOf = (me, you) => {
      let best = null, near = Math.min(16, you ? span(you.x - me.at.x, you.z - me.at.z) : 1e9);
      for (const one of list) if (one.rig && one.state.lies === undefined && !one.fighting && kindOf(one.state.kind).hunts?.includes(me.state.kind)) { const far = span(one.at.x - me.at.x, one.at.z - me.at.z); if (far < near) { near = far; best = one; } }
      return best;
    };
    // For how many seconds nothing has held your attention. Below 0 you are safe: after waking or loading, and after one hunt has
    // ended. Nothing hunts you before you know how to fight, nor while bait of yours lies near.
    const settle = (dt) => {
      const p = state.player, open = state.hands?.right === 'knife' && state.settings.practised && !busy(core) && !(state.things?.lying ?? []).some((one) => one.kind === 'bait' && span(one.x - p.x, one.z - p.z) < core.tuning.stalk.bait) && !list.some((me) => me.baited && me.far < core.tuning.stalk.bait);
      calm = open || calm < 0 ? calm + dt : 0;
    };
    const undo = [core.on('wake', () => { calm = Math.min(calm, -core.tuning.stalk.wakes); }), core.on('mode', () => { calm = Math.min(calm, 0); }), core.on('hunt', ({ what }) => { if (what === 'hunted') calm = -core.tuning.stalk.apart; })];
    const lure = makeLure({ core, list, mover, random, renew });

    const add = ({ id = `guest-${list.length}`, kind = 'boar', seed = 1, x, z, yaw = 0, size, behave = false, ...more }) => {
      const me = new Animal({ id, kind, seed, x, z, yaw, size, ...more }, behave ? BEHAVE[kindOf(kind).behaves] : null);
      list.push(me);
      return me;
    };
    const remove = (me) => { me.undress(); list.splice(list.indexOf(me), 1); delete state.animals?.[me.state.id]; };

    // The animals that live here, from the zone's file. Their seeds and homes follow from the seed of the island.
    if (!shared.test || shared.test === 'perf') {
      state.animals ??= {};
      for (const zone of island.zones.list) { const { id: name, data, k } = zone; (data.animals ?? []).forEach((one, n) => {
        const { kind, roam } = one, id = `${name}-${kind}-${n}`, home = mover.home(one, zone), behave = BEHAVE[kindOf(kind).behaves];
        if (state.animals[id]?.kind !== kind) delete state.animals[id]; // a save from before this one lived here
        const saved = state.animals[id] ??= { id, kind, seed: hash(island.seed, hashText(id)), ...home, yaw: random() * 6.28, home, born: { ...home }, roam, doing: 'stand', left: 1 + random() * 4 };
        if (!saved.food) behave.settle?.(saved, { scene, mover, shelf: island.shelves[(one.shelf ?? 0) % island.shelves.length] });
        list.push(new Animal(saved, behave, k));
      }); }
      for (const id of Object.keys(state.animals)) if (!list.some((me) => me.state === state.animals[id])) delete state.animals[id];
    }

    /** @type {any} */ const live = {
      list, add, remove, mover, ground,
      // The prompt box sets this, so that in a replay an animal wakes in the same picture as before, however long its body took.
      wakes: null,
      // The zoo moves its animals itself, and can hold them still for a picture.
      hold: false, /** @type {number | null} */ blend: null,
      // Whether something is after you. Then the birds and insects around you fall silent.
      get hunted() { return list.some((me) => me.state.stalk?.prey === 'you'); },
      // How many are still being made.
      get pending() { return list.filter((me) => !me.asleep && (!me.dressed || me.dressed === 'soon')).length; },
      step(dt) {
        if (state.animals) lure.tick(dt);
        if (state.player) settle(dt);
        for (const me of list) me.step(dt);
        // You can't walk through them.
        const p = state.player;
        if (p && state.mode === 'play') for (const me of list) {
          // Its body is a line from rump to snout.
          if (!me.rig || me.at.up > 1 || Math.abs(me.at.x - p.x) > 9 || Math.abs(me.at.z - p.z) > 9 || me.state.lies !== undefined) continue;
          const r = 0.3 * me.size + 0.3, sin = Math.sin(me.at.yaw), cos = Math.cos(me.at.yaw), along = clamp((me.at.x - p.x) * sin + (me.at.z - p.z) * cos, -0.42 * me.size, 0.62 * me.size), dx = p.x - me.at.x + sin * along, dz = p.z - me.at.z + cos * along, d = span(dx, dz);
          if (d < r && d > 1e-4) { p.x += dx / d * (r - d) * 0.3; p.z += dz / d * (r - d) * 0.3; }
        }
      },
      frame(_, blend) {
        if (!core.ready || stopped) return;
        const { camera } = shared, now = state.clock + (state.mode === 'play' ? blend * STEP : 0), dt = this.hold ? 0 : Math.max(0, now - clock);
        blend = this.blend ?? blend;
        clock = now; beat++;
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        eye.setFromMatrixPosition(camera.matrixWorld);
        const lens = Math.tan(camera.fov * Math.PI / 360) / 0.7; // how large things look, next to an upright phone
        list.forEach((me, i) => me.draw(dt, blend, beat + i, lens));
        // The nearest ones darken the ground and part the grass.
        shades.length = 0;
        for (const me of list) if (me.rig && me.far < 60) shades.push(me);
        shades.sort((a, b) => a.far - b.far);
        const { shades: list8, shadeCount } = painter.uniforms;
        shadeCount.value = Math.min(SHADES, shades.length);
        for (let i = 0; i < shadeCount.value; i++) { const { rig, size } = shades[i], l = 1 / (0.72 * size) * (1 + 0.3 * Math.max(0, shades[i].at.up)); list8.value[i].set(rig.x, rig.z, -Math.sin(rig.yaw) * l, -Math.cos(rig.yaw) * l); }
      },
      file(path) {
        if (SKIN.includes(path)) for (const me of list) me.figure?.setShaders(files[SKIN[0]], files[SKIN[1]]);
      },
      stop() { stopped = true; for (const run of undo) run(); painter.uniforms.shadeCount.value = 0; for (const me of list) me.undress(); },
    };
    return live;
  },
};
