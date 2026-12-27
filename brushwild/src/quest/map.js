// The map in your hand when it is open. Rolled up it is a thing like any other (data/things.json).
// src/player/hands.js says where the sheet is: shared.sheet, or null.
import * as THREE from 'three';
import { hex } from '../lib/math.js';
import { rng } from '../lib/random.js';
import { pictureOf } from '../look/shell.js';
import { makeChart, SHEET } from './chart.js';

const SHADER = 'src/look/shaders/sheet.glsl', WIDE = 640, TALL = Math.round(WIDE * SHEET.tall / SHEET.wide);

// The sheet: a little uneven at the edges, and curled at the corners that nobody holds.
function hideOf() {
  const nx = 16, ny = 18, position = [], uv = [], index = [], random = rng(12), wave = Array.from({ length: 8 }, () => random() * 6.3);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const s = i / nx, t = j / ny, x = (s - 0.5) * 2, y = (t - 0.5) * 2, rim = Math.max(Math.abs(x), Math.abs(y)) ** 10, wob = rim * 0.0035 * (Math.sin(x * 5 + wave[0]) + Math.sin(y * 6 + wave[1]) + 0.7 * Math.sin((x - y) * 9 + wave[2]));
    const corner = Math.max(0, Math.abs(x) ** 3 * Math.abs(y) ** 3), held = Math.max(0, -x) * Math.max(0, -y);
    const curl = 0.013 * corner * (1 - Math.min(1, held * 2)) + 0.006 * Math.max(0, x) ** 2 * (0.4 + 0.6 * t) + 0.003 * Math.sin(t * 5 + x * 2) * Math.max(0, t - 0.35);
    position.push(x * (SHEET.wide / 2 - 0.004 * corner) + wob * Math.sign(x), y * (SHEET.tall / 2 - 0.004 * corner) + wob * Math.sign(y), curl); uv.push(s, t);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; index.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

export default {
  name: 'map',
  order: 31, // after your hands
  after: ['hands', 'quest'],
  start(core) {
    const { state, shared, files } = core, { scene } = shared, chart = shared.chart = makeChart(scene), canvas = document.createElement('canvas'), { leather } = files['data/things.json'];
    canvas.width = WIDE; canvas.height = TALL;
    const pen = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true })), px = (x) => (x / SHEET.wide + 0.5) * WIDE, py = (y) => (0.5 - y / SHEET.tall) * TALL;
    const [vertexShader, fragmentShader] = files[SHADER].split('//--'), texture = pictureOf(canvas), V = (name) => new THREE.Vector3(...hex(leather.colours[name]));
    const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, side: THREE.DoubleSide, uniforms: { picture: { value: texture }, suede: { value: V('suede') }, hide: { value: V('hide') }, ink: { value: new THREE.Vector3(...hex('#5a3d44')) }, sun: { value: new THREE.Vector3() }, texel: { value: new THREE.Vector2(2 / WIDE, 2 / TALL) }, size: { value: new THREE.Vector2(SHEET.wide, SHEET.tall) }, you: { value: new THREE.Vector3() }, done: { value: 1 } } });
    const mesh = new THREE.Mesh(hideOf(), material); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.userData.fresh = true;
    material.uniforms.sun.value.set(scene.island.sun.x, scene.island.sun.y + 0.4, scene.island.sun.z);
    shared.figures.add(mesh);
    // The grain of the leather is painted once and kept.
    const grain = document.createElement('canvas'); grain.width = WIDE; grain.height = TALL;
    { const g = /** @type {CanvasRenderingContext2D} */ (grain.getContext('2d')), random = rng(8);
      g.fillStyle = 'rgb(128 0 255)'; g.fillRect(0, 0, WIDE, TALL);
      for (let i = 0; i < 900; i++) { const big = random() < 0.12, k = Math.round(128 + random.bell() * (big ? 26 : 44)); g.globalAlpha = big ? 0.16 : 0.3; g.fillStyle = `rgb(${k} 0 255)`; g.beginPath(); g.ellipse(random() * WIDE, random() * TALL, (big ? 60 : 9) * (0.4 + random()), (big ? 40 : 4) * (0.4 + random()), random() * 6, 0, 7); g.fill(); } }
    let drawn = '', lines = [];
    const draw = (letters, fresh) => {
      const key = `${letters}/${fresh}`; if (key === drawn) return;
      drawn = key; lines = shared.chartLines = chart.lines(letters, fresh);
      pen.globalAlpha = 1; pen.drawImage(grain, 0, 0); pen.lineCap = 'round'; pen.lineJoin = 'round';
      for (const { points, wide, from, to } of lines) { // green is depth, blue the time of the cut
        pen.lineWidth = wide / SHEET.wide * WIDE;
        const parts = to > from ? points.length - 1 : 1;
        for (let k = 0; k < parts; k++) {
          pen.strokeStyle = `rgb(110 255 ${Math.round((from + (to - from) * (k + 0.5) / parts) * 250)})`; pen.beginPath();
          const part = parts > 1 ? points.slice(k, k + 2) : points;
          part.forEach(([x, y], i) => (i ? pen.lineTo(px(x), py(y)) : pen.moveTo(px(x), py(y)))); pen.stroke();
        }
      }
      texture.needsUpdate = true;
    };
    draw(state.quest.letters, state.hands.left?.kind === 'leather' ? 'land' : null);
    const spot = { x: 0, y: 0, turn: 0 };
    return {
      get lines() { return lines; },
      file(path) { if (path === SHADER) core.use(core.modules.get('map').module); },
      frame() {
        const { doing, sheet } = shared, { letters } = state.quest, making = state.hands.left?.kind === 'leather';
        // Drawn anew before a line is cut, and after it. That is out of sight or hardly to be seen.
        if (doing?.what === 'engrave') { if (!doing.made) draw(letters, doing.notch); } else if (making) draw(letters, 'land'); else if (state.hands.left?.kind === 'map') draw(letters, null);
        mesh.visible = Boolean(sheet);
        if (!sheet) return;
        mesh.matrix.copy(sheet); mesh.matrixWorld.copy(sheet);
        const { uniforms } = material;
        uniforms.done.value = doing?.made ? 1 : doing?.what === 'engrave' ? doing.share ?? 0 : making ? doing?.share ?? shared.quest?.share ?? 0 : 1;
        chart.you(state.player, spot); uniforms.you.value.set(spot.x, spot.y, spot.turn);
      },
      stop() { mesh.removeFromParent(); mesh.geometry.dispose(); material.dispose(); texture.dispose(); shared.chart = shared.chartLines = null; },
    };
  },
};
