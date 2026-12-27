// Leather and maps, in your hand and on the ground: the sheet of src/quest/hide.js, and the lines on it.
// src/player/hands.js says where the one in your hand is (shared.sheet, or null) and how low it hangs (shared.sheetLow).
// src/survive/show.js puts down those that lie around, with lay().
import * as THREE from 'three';
import { rng } from '../lib/random.js';
import { pictureOf } from '../look/shell.js';
import { makeChart } from './chart.js';
import { FULL, makeHides } from './hide.js';

const SHADER = 'src/look/shaders/sheet.glsl', WIDE = 700, TALL = Math.round(WIDE * FULL.tall / FULL.wide), MOST = 9; // sheets that lie around at once

export default {
  name: 'map',
  order: 31, // after your hands
  after: ['hands', 'quest'],
  start(core) {
    const { state, shared, files } = core, { scene } = shared, chart = shared.chart = makeChart(scene), canvas = document.createElement('canvas'), { leather } = files['data/things.json'];
    canvas.width = WIDE; canvas.height = TALL;
    const pen = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true })), px = (x) => (x / FULL.wide + 0.5) * WIDE, py = (y) => (0.5 - y / FULL.tall) * TALL;
    const texture = pictureOf(canvas), sun = new THREE.Vector3(scene.island.sun.x, scene.island.sun.y + 0.4, scene.island.sun.z);
    const hides = makeHides({ shader: files[SHADER], colours: leather.colours, picture: texture, sun, texel: new THREE.Vector2(2 / WIDE, 2 / TALL) });
    // The one in your hand, and those that lie around: the same sheet, blank or with everything on it.
    const material = hides.material(), mesh = hides.mesh(material), blank = hides.material({ blank: { value: 1 } }), scored = hides.material(), lying = Array.from({ length: MOST }, () => hides.mesh(blank));
    shared.figures.add(mesh, ...lying);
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
        pen.lineWidth = wide / FULL.wide * WIDE;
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
      // Puts sheet number n where matrix says. Without a kind, all from n on are gone.
      lay(n, kind, matrix) {
        if (!kind) { for (; lying[n]?.visible; n++) lying[n].visible = false; return; }
        const one = lying[n]; if (!one) return;
        one.visible = true; one.material = kind === 'map' ? scored : blank; one.matrix.copy(matrix); one.matrixWorld.copy(matrix);
      },
      file(path) { if (path === SHADER) core.use(core.modules.get('map').module); },
      frame() {
        const { doing, sheet } = shared, { letters } = state.quest, making = state.hands.left?.kind === 'leather';
        // Drawn anew before a line is cut, and after it. That is out of sight or hardly to be seen.
        if (doing?.what === 'engrave') { if (!doing.made) draw(letters, doing.notch); } else if (making) draw(letters, 'land'); else if (state.hands.left?.kind === 'map') draw(letters, null);
        mesh.visible = Boolean(sheet);
        if (!sheet) return;
        mesh.matrix.copy(sheet); mesh.matrixWorld.copy(sheet);
        const { uniforms } = material;
        uniforms.low.value = shared.sheetLow;
        uniforms.done.value = doing?.made ? 1 : doing?.what === 'engrave' ? doing.share ?? 0 : making ? doing?.share ?? shared.quest?.share ?? 0 : 1;
        uniforms.blank.value = making && !uniforms.done.value ? 1 : 0;
        chart.you(state.player, spot); uniforms.you.value.set(spot.x, spot.y, spot.turn);
      },
      stop() { for (const one of [mesh, ...lying]) one.removeFromParent(); hides.dispose(); texture.dispose(); shared.chart = shared.chartLines = null; },
    };
  },
};
