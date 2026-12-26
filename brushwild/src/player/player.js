// You: moves the body in fixed steps, and places the camera at its eyes in between.
import { clamp, mix, smooth, turnTo } from '../lib/math.js';
import { makeWalker, newPlayer } from './walk.js';

export default {
  name: 'player',
  order: 20,
  after: ['world'],
  start(core) {
    const { state, shared } = core, { scene } = shared, { island } = scene;
    const input = () => core.get('input'), walker = makeWalker(scene, () => core.tuning);
    const p = state.player ??= newPlayer(island);
    state.things.knife ??= { ...island.knife, taken: false };
    const old = { x: p.x, y: p.y, z: p.z }, turn = { x: 0, y: 0 }, idle = { x: 0, z: 0 };
    let turned = p.turned ?? 0, rise = 1, lastYaw = p.yaw, near = null;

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
    const offMode = core.on('mode', (mode) => { if (mode === 'play' && !state.awake) { state.awake = true; rise = shared.stillness ? 1 : 0; } });

    return {
      get near() { return near; },
      step(dt) {
        old.x = p.x; old.y = p.y; old.z = p.z;
        const give = input() ?? idle, dodge = !p.dodge && give.take?.('dodge');
        walker.step(p, dt, rise < 0.6 ? idle : give, dodge ? { x: dodge.x ?? give.x, z: dodge.z ?? give.z } : null);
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
        camera.rotation.set(p.pitch + (1 - up) * 0.28, p.yaw, (1 - up) * 0.12, 'YXZ');
        // The mist out at sea.
        const { mistReach } = core.tuning.sky, look = shared.painter?.uniforms;
        if (look) look.mistReach.value = mix(mistReach * (shared.quality?.now.far ? 1 : 0.8), 5, Math.sqrt(p.veil));
        shared.veil = p.veil;
      },
      stop() { off(); offMode(); },
    };
  },
};
