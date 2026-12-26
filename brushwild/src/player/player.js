// You: moves the body in fixed steps, and places the camera at its eyes in between.
import { windows } from '../fight/timing.js';
import { clamp, mix, smooth, turnTo } from '../lib/math.js';
import { newMoves, slowed, stepMoves } from './moves.js';
import { makeWalker, newPlayer } from './walk.js';

const CALM = windows({ parry: { perfect: 130, normal: 300 }, dodge: { perfect: 150, normal: 360 }, perfectAfter: 0.3, normalAfter: 0.2, touch: 1, relaxed: 1 });

export default {
  name: 'player',
  order: 20,
  after: ['world'],
  start(core) {
    const { state, shared } = core, { scene } = shared, { island } = scene;
    const input = () => core.get('input'), walker = makeWalker(scene, () => core.tuning);
    const p = state.player = Object.assign(state.player ?? {}, { ...newPlayer(island), ...newMoves(), ...state.player });
    state.things.knife ??= { ...island.knife, taken: false };
    const old = { x: p.x, y: p.y, z: p.z }, turn = { x: 0, y: 0 }, idle = { x: 0, z: 0 }, wish = { x: 0, z: 0 };
    let turned = p.turned ?? 0, rise = 1, lastYaw = p.yaw, near = null, lockYaw = 0, lockPitch = 0, manual = 9, shake = 0, shook = 0, swift = 0;

    // The thing you could touch right now, if any.
    const reachable = () => {
      const { knife } = state.things, { far } = core.tuning.touch;
      if (!knife.taken && Math.hypot(knife.x - p.x, knife.z - p.z) < far) return knife;
      return null;
    };
    const touchThing = () => {
      const thing = reachable();
      if (thing !== state.things.knife || shared.taking) return;
      shared.taking = { t: 0, thing: 'knife' }; // The hands module shows it, and the knife changes hands at the deepest point.
      core.emit('take', 'knife');
    };
    const off = core.on('press', (action) => { if (action === 'touch' && state.mode === 'play') touchThing(); });
    // In a fight your view gently follows the animal, unless you are looking around yourself.
    const follow = (dt) => {
      const { foe } = shared, { view } = core.tuning.fight;
      lockYaw = lockPitch = 0; manual += dt; swift = Math.max(0, swift - dt);
      if (!foe?.rig || rise < 1) return;
      const dx = foe.at.x - p.x, dz = foe.at.z - p.z, far = Math.max(0.8, Math.hypot(dx, dz)), hold = clamp((manual - view.wait) / 0.3);
      const pitch = clamp(Math.atan2(foe.rig.y + 0.62 * foe.size - p.y - core.tuning.body.eyes, far) * 0.92, -0.75, 0.3);
      // After a perfect dodge the world is slow, so the view can keep up with an animal that rushes past.
      const quick = swift ? view.swift : 1;
      lockYaw = clamp(turnTo(p.yaw, Math.atan2(-dx, -dz)) * view.turn * quick, -view.most * quick, view.most * quick) * hold * dt; p.yaw += lockYaw;
      lockPitch = clamp((pitch - p.pitch) * view.turn * 1.2, -2.4, 2.4) * hold * dt; p.pitch += lockPitch;
    };
    // An attack takes you a step closer, if that helps.
    const on = {
      swing(attack) {
        const { foe } = shared, { knife } = core.tuning.fight;
        if (foe) {
          const dx = foe.at.x - p.x, dz = foe.at.z - p.z, far = Math.hypot(dx, dz), need = clamp(far - (knife.reach + knife.body * foe.size) * 0.78, 0, knife.step) * core.tuning.walk.grip;
          p.vx += dx / far * need; p.vz += dz / far * need;
        }
        core.emit('swing', attack);
      },
      strike: (attack) => core.emit('strike', attack),
      guard: () => core.emit('guard'),
    };
    // What shakes your view: a hit you take, or one you land. Never under reduced motion.
    const jolt = (much) => { if (!shared.stillness) shake = Math.max(shake, much * core.tuning.fight.feel.shake); };
    const offFight = core.on('fight', ({ name, detail }) => {
      if (name === 'judged' && detail.did === 'dodge' && detail.how === 'perfect') swift = core.tuning.fight.view.swiftFor;
      if (name === 'wound') jolt(detail.share === 1 ? 1 : 0.35); if (name === 'hit' && detail.how !== 'glance') jolt(detail.how === 'stun' ? 0.3 : 0.18);
    });
    const offWake = core.on('wake', () => { state.awake = true; rise = shared.stillness ? 1 : 0; });
    const offMode = core.on('mode', (mode) => { if (mode === 'play' && !state.awake) { state.awake = true; rise = shared.stillness ? 1 : 0; } });

    return {
      get near() { return near; },
      step(dt) {
        old.x = p.x; old.y = p.y; old.z = p.z;
        const give = input() ?? idle, down = p.health <= 0 || rise < 0.6, armed = state.hands.right === 'knife', { moves, walk } = core.tuning;
        const take = (action, use) => (down || (!armed && action !== 'dodge') ? null : give.take?.(action, !use));
        const dodge = stepMoves(p, dt, state.clock, take, { ...moves, dodgeTime: walk.dodgeTime }, core.get('fight')?.timing() ?? CALM, on), slow = slowed(p);
        wish.x = down ? 0 : give.x * slow; wish.z = down ? 0 : give.z * slow;
        walker.step(p, dt, wish, dodge ? { x: dodge.x ?? give.x, z: dodge.z ?? give.z } : null);
        follow(dt);
        if (dodge) core.emit('dodge');
        if ((p.turned ?? 0) !== turned) { turned = p.turned; old.x = p.x; old.y = p.y; old.z = p.z; }
        if (rise < 1) rise = Math.min(1, rise + dt / 2.1);
        near = reachable();
        if (shared.taking) {
          shared.taking.t += dt;
          if (shared.taking.t >= 0.42 && !state.things.knife.taken) { state.things.knife.taken = true; state.hands.right = 'knife'; core.emit('taken', 'knife'); }
          if (shared.taking.t > 1.1) shared.taking = null;
        }
      },
      frame(dt, blend) {
        const { camera } = shared, { eyes } = core.tuning.body, { settings } = state;
        const t = input()?.takeTurn(turn) ?? turn;
        p.yaw -= t.x; p.pitch = clamp(p.pitch - t.y, -1.35, 1.35);
        if (Math.abs(t.x) + Math.abs(t.y) > 0.004) manual = 0;
        shared.turning = mix(shared.turning ?? 0, Math.abs(turnTo(lastYaw, p.yaw)) / Math.max(dt, 1e-3), 0.3);
        lastYaw = p.yaw;
        const x = mix(old.x, p.x, blend), y = mix(old.y, p.y, blend), z = mix(old.z, p.z, blend);
        // Gentle head movement: one small dip per step. Off with the setting, and under reduced motion.
        const moving = settings.bob && !shared.stillness ? clamp(p.speed / 4) * (p.dodge ? 0 : 1) : 0;
        const bob = Math.sin(p.stride * 4.1) * 0.02 * moving, sway = Math.sin(p.stride * 2.05) * 0.012 * moving;
        const dip = p.dodge && !shared.stillness ? Math.sin(clamp(p.dodge.t / core.tuning.walk.dodgeTime) * Math.PI) * 0.1 : 0;
        // Waking up: from lying in the sand to standing.
        const up = smooth(0, 1, rise);
        camera.position.set(x + Math.cos(p.yaw) * sway, y + mix(0.42, eyes, up) + bob - dip, z - Math.sin(p.yaw) * sway);
        const back = state.mode === 'play' ? 1 - blend : 0, down = shared.stillness ? 0 : smooth(0, 0.8, clamp(p.veil) * (p.health <= 0 ? 1 : 0)), floored = shared.stillness ? 0 : smooth(0.45, 0.9, p.stagger) * 0.35;
        camera.position.y -= down * 0.9 + floored;
        shake *= Math.exp(-8 * dt); shook += dt;
        const jx = shake * Math.sin(shook * 71) * 0.028, jy = shake * Math.sin(shook * 57 + 1) * 0.022;
        camera.rotation.set(p.pitch - lockPitch * back + (1 - up) * 0.28 + jx, p.yaw - lockYaw * back + jy, (1 - up) * 0.12 + down * 0.5 + jy * 1.4 + floored * 0.12, 'YXZ');
        // The mist out at sea.
        const { mistReach } = core.tuning.sky, look = shared.painter?.uniforms;
        if (look) look.mistReach.value = mix(mistReach * (shared.quality?.now.far ? 1 : 0.8), 5, Math.sqrt(p.veil));
        shared.veil = p.veil;
      },
      stop() { off(); offMode(); offFight(); offWake(); },
    };
  },
};
