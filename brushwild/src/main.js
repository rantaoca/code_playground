// Starts the game: loads the data files and shaders, sets up the core and plugs in the modules.
import { Core, newState } from './core.js';
import look from './look/look.js';
import world from './world/world.js';

const FILES = ['tuning.json', 'data/zones.json', 'src/look/shaders/paint.glsl', 'src/look/shaders/splat.frag.glsl', 'src/look/shaders/screen.vert.glsl', 'src/look/shaders/sky.glsl', 'src/look/shaders/paper.glsl'];
const load = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return path.endsWith('.json') ? r.json() : r.text(); };
const files = Object.fromEntries(await Promise.all(FILES.map(async (path) => [path, await load(path)])));
await Promise.all(files['data/zones.json'].map(async (name) => { files[`data/zones/${name}.json`] = await load(`data/zones/${name}.json`); }));
const q = new URLSearchParams(location.search);
const phone = matchMedia('(pointer: coarse)').matches;
const core = new Core({ files, state: newState(q.get('seed') ?? 'brushwild') });
core.shared.device = { phone, maxRatio: 1.5, memory: { capacity: phone ? 1.3e6 : 3e6, drawn: phone ? 7e5 : 2.2e6, copies: 16384 } };
core.shared.quality = { scale: Number(q.get('scale') ?? 1) };
core.shared.detail = Number(q.get('detail') ?? 1);
globalThis.core = core;
core.use(look);
core.use(world);
const cam = core.shared.camera, { island } = core.shared.scene;
globalThis.goto = (x, z, yaw, pitch = 0, up = 1.62) => { core.state.player = { x, z }; cam.position.set(x, island.floor(x, z) + up, z); cam.rotation.set(pitch, yaw, 0, 'YXZ'); };
goto(island.start.x, island.start.z, island.yaw);
core.run();
