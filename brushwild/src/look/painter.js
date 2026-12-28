// Holds every splat in one texture and tells Spark which ones to draw, as a single object.
// - A patch is a list of splats in memory: a piece of land, or one layer of a plant template.
// - A copy puts a patch somewhere, with its own turn, size and tint. Copies share the patch's splats.
// - A group is copies that are loaded and culled together.
// Level of detail is a fade by distance (shaders/paint.glsl), so nothing pops and nothing depends on where you look.
import * as THREE from 'three';
import { dyno, SplatGenerator } from '@sparkjsdev/spark';

const PAGE = 256, WIDTH = 2048, BLOCK = 64, COPY_FLOATS = 16, ROW = WIDTH / PAGE, EACH = PAGE / BLOCK; // most patches are small, so small pages waste little
const AGAIN = Math.cos(4 * Math.PI / 180); // choose again after turning this far, about half of what is chosen beyond the edges
const KIND = { still: 0, plant: 1, water: 2, foam: 3, solid: 4, inner: 5, flow: 6, shut: 7, skin: 8, mirror: 9, twin: 10, ripple: 11 };

export class Painter {
  constructor(renderer, { capacity, drawn, copies }) {
    this.renderer = renderer;
    this.pages = Math.ceil(capacity / PAGE);
    this.freePages = Array.from({ length: this.pages }, (_, i) => this.pages - 1 - i);
    this.maxBlocks = Math.ceil(drawn / BLOCK / 256) * 256;
    this.maxCopies = Math.ceil(copies / 256) * 256;
    this.freeCopies = Array.from({ length: this.maxCopies }, (_, i) => this.maxCopies - 1 - i);
    this.copyData = new Float32Array(this.maxCopies * COPY_FLOATS);
    this.copyRadius = new Float32Array(this.maxCopies);
    this.copyPatch = new Array(this.maxCopies).fill(null);
    this.copyFaces = new Array(this.maxCopies).fill(null); // for walls: the way they face, seen from the middle of the island
    this.blockData = new Uint32Array(this.maxBlocks * 2);
    this.groups = new Set();
    this.uploads = [];
    this.changed = true;
    this.dirtyRows = new Set(); // 256 copies to a row
    this.seen = { x: 1e9, y: 0, z: 0, fx: 0, fy: 0, fz: 0, detail: 0 };
    this.around = { x: 1e9, z: 0, detail: 0, groups: 0, wait: 0, most: 1, ways: new Float64Array(24).fill(1) };
    this.planes = new Float32Array(12);
    this.spares = new Float32Array(4);
    // The temple has an inside. rooms: those you can see from here. open: whether the land shows too. cut: whether you look
    // through the doorway, from outside or from inside: then only what lies within its frame is drawn.
    this.view = { inside: false, rooms: new Set(), open: true, cut: false, frame: new Float32Array(12), key: '' };
    this.blockCount = 0;
    this.splatsHeld = 0;
    this.full = 0; // how often something didn't fit

    const texture = (data, w, h, format, type, internal) => {
      const t = new THREE.DataTexture(data, w, h, format, type);
      t.internalFormat = internal;
      t.needsUpdate = true;
      return t;
    };
    const rows = Math.ceil(this.pages * PAGE / WIDTH);
    this.strokes = texture(null, WIDTH, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType, 'RGBA32UI');
    this.strokes.source.dataReady = false; // Reserve the memory only. Pages arrive one at a time.
    this.blocks = texture(this.blockData, 256, this.maxBlocks / 256, THREE.RGIntegerFormat, THREE.UnsignedIntType, 'RG32UI');
    this.copies = texture(this.copyData, 1024, this.maxCopies / 256, THREE.RGBAFormat, THREE.FloatType, 'RGBA32F');
    this.bytes = WIDTH * rows * 16 + this.blockData.byteLength * 2 + this.copyData.byteLength * 2;

    this.uniforms = {
      strokes: { value: this.strokes }, blocks: { value: this.blocks }, copies: { value: this.copies },
      skyWarm: { value: new THREE.Color() }, skyMiddle: { value: new THREE.Color() }, skyZenith: { value: new THREE.Color() },
      eye: { value: new THREE.Vector3() }, mistColour: { value: new THREE.Color() }, detail: { value: 1 }, clock: { value: 0 },
      wind: { value: 1 }, mistReach: { value: 260 }, painted: { value: 0 }, farPlants: { value: 1 },
      shades: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, shadeCount: { value: 0 }, lane: { value: new THREE.Vector4() }, shook: { value: new THREE.Vector4() },
      frame: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, through: { value: 0 }, hollow: { value: new THREE.Vector4() }, owl: { value: 0 }, trunks: { value: Array.from({ length: 3 }, () => new THREE.Vector4()) },
    };
    this.object = new SplatGenerator({ numSplats: 0 });
    this.object.frustumCulled = false;
  }

  // Replaces the shader. Called again on a live edit.
  setShader(glsl) {
    this.object.generator = dyno.dynoBlock({ index: 'int' }, { gsplat: dyno.Gsplat }, ({ index }) => new dyno.Dyno({
      inTypes: { index: 'int' }, outTypes: { gsplat: dyno.Gsplat }, inputs: { index },
      generate: ({ inputs, outputs }) => ({
        globals: [dyno.defineGsplat, glsl], uniforms: this.uniforms, statements: [`paint(${inputs.index}, ${outputs.gsplat});`],
      }),
    }).outputs);
    this.object.updateVersion();
  }

  // Reserves memory for a patch. Its splats are sent to the graphics card a few pages per frame.
  addPatch({ words, count, perStroke, radius }) {
    const need = Math.ceil(count / PAGE);
    if (need > this.freePages.length) return null;
    const patch = { count, perStroke, radius, pages: this.freePages.splice(this.freePages.length - need, need).reverse(), waiting: need, users: 0 }; // counting up, so that neighbours can be sent together
    for (let i = 0; i < need; i++) this.uploads.push({ patch, page: patch.pages[i], words, from: i * PAGE * 4 });
    this.splatsHeld += need * PAGE;
    return patch;
  }

  removePatch(patch) {
    this.uploads = this.uploads.filter((u) => u.patch !== patch);
    this.freePages.push(...patch.pages.reverse());
    this.splatsHeld -= patch.pages.length * PAGE;
    patch.pages = [];
  }

  // room: the name of the room inside the temple that it belongs to.
  addGroup({ x, z, radius, reach = 1e4, margin = 0, room = null }) {
    const group = { x, z, radius, reach, margin, room, copies: [], patches: [], y: 0, wide: 0, sorted: 0, /** @type {number[] | null} */ full: null }; // wide: from (x, y, z) to the end of its furthest copy
    this.groups.add(group);
    return group;
  }

  addCopy(group, patch, { x, y, z, yaw = 0, size = 1, tint = [1, 1, 1], reach = 1e4, inner = 0, bias = 0, kind = 'still', sway = 0, faces = null }) {
    const id = this.freeCopies.pop();
    if (id === undefined) { this.full++; return; }
    this.copyData.set([x, y, z, size, Math.cos(yaw), Math.sin(yaw), reach, inner, tint[0], tint[1], tint[2] ?? 1, bias, patch.count, patch.perStroke, sway, KIND[kind]], id * COPY_FLOATS);
    this.copyRadius[id] = patch.radius * size;
    this.copyPatch[id] = patch;
    this.copyFaces[id] = faces;
    if (!group.copies.length) group.y = y;
    group.wide = Math.max(group.wide, Math.hypot(x - group.x, y - group.y, z - group.z) + patch.radius * size);
    group.copies.push(id);
    this.dirtyRows.add(id >> 8);
    this.changed = true;
  }

  // Lets the copies of a group fade away like something in the distance: 1 is as they were made, 0 is gone.
  // The shader reads it from the copies, so nothing has to be chosen again.
  fadeGroup(group, share) {
    group.full ??= group.copies.map((id) => this.copyData[id * COPY_FLOATS + 6]);
    group.copies.forEach((id, i) => {
      this.copyData[id * COPY_FLOATS + 6] = group.full[i] * share;
      this.dirtyRows.add(id >> 8);
    });
  }

  removeGroup(group) {
    if (!this.groups.delete(group)) return;
    for (const id of group.copies) { this.copyPatch[id] = null; this.freeCopies.push(id); }
    for (const patch of group.patches) this.removePatch(patch);
    this.changed = true;
  }

  // Writes part of a texture without creating anything. Three.js would send the whole texture.
  write(texture, x, y, w, h, format, type, data, offset) {
    const { renderer } = this, gl = /** @type {WebGL2RenderingContext} */ (renderer.getContext());
    if (!(/** @type {any} */ (renderer.properties.get(texture)).__webglTexture)) renderer.initTexture(texture);
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(gl.TEXTURE_2D, /** @type {any} */ (renderer.properties.get(texture)).__webglTexture);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, format, type, data, offset);
    renderer.state.unbindTexture();
  }

  // Sends what is waiting, at most so many splats. Pages next to each other go together, a whole row at most.
  upload(splats) {
    const gl = /** @type {WebGL2RenderingContext} */ (this.renderer.getContext()), { uploads } = this; let done = 0;
    for (let sent = 0; sent < splats && done < uploads.length;) {
      const { patch, page, words, from } = uploads[done]; let n = 1;
      for (let next = uploads[done + n]; next?.patch === patch && next.page === page + n && (page + n) % ROW; next = uploads[done + n]) n++;
      this.write(this.strokes, (page % ROW) * PAGE, Math.floor(page / ROW), Math.min(n * PAGE, (words.length - from) / 4), 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, words, from);
      done += n; sent += n * PAGE; patch.waiting -= n; if (patch.waiting === 0) this.changed = true;
    }
    uploads.splice(0, done);
    if (this.dirtyRows.size) {
      const rows = [...this.dirtyRows].sort((a, b) => a - b); this.dirtyRows.clear();
      for (let i = 0, n = 1; i < rows.length; i += n, n = 1) { while (rows[i + n] === rows[i] + n) n++; this.write(this.copies, 0, rows[i], 1024, n, gl.RGBA, gl.FLOAT, this.copyData, rows[i] * 1024 * 4); }
    }
  }

  // Says where you look from. frame: four planes through your eyes and the edges of the doorway, or null. On the threshold
  // itself there is no frame, but nothing from outside may lie behind you.
  look(inside, rooms, open, frame, threshold = false) {
    const { view, uniforms } = this, key = `${inside}/${open}/${Boolean(frame)}/${[...rooms].join()}`;
    if (key !== view.key) { Object.assign(view, { key, inside, rooms: new Set(rooms), open }); this.changed = true; }
    view.cut = Boolean(frame);
    uniforms.through.value = threshold ? 3 : frame ? (inside ? 2 : 1) : 0;
    if (frame) { view.frame.set(frame); for (let i = 0; i < 4; i++) uniforms.frame.value[i].fromArray(frame, i * 3); }
  }

  // Can this group be seen at all from where you are?
  shows(group) { return group.room ? this.view.rooms.has(group.room) : this.view.open; }

  // The copies that show from furthest away come first. So whoever goes through them can stop at the first that is too far.
  ordered(group) {
    if (group.sorted !== group.copies.length && !group.full) { const data = this.copyData; group.copies.sort((a, b) => data[b * COPY_FLOATS + 6] - data[a * COPY_FLOATS + 6]); group.sorted = group.copies.length; }
    return group.sorted === group.copies.length;
  }

  // A wall is out of sight from anywhere behind the middle of the temple.
  hidden(id, x, z) {
    const f = this.copyFaces[id];
    return f !== null && f.x * x + f.z * z < 0;
  }

  // How much more there is to draw in the busiest direction than straight ahead. The limit then holds
  // whichever way you turn, and strokes don't come and go as you look around.
  crowd(camera, detail) {
    const e = camera.matrixWorld.elements, x = e[12], y = e[13], z = e[14], c = this.around, WAYS = c.ways.length;
    if (--c.wait < 0 && ((x - c.x) ** 2 + (z - c.z) ** 2 > 12 || Math.abs(detail - c.detail) > 0.1 || this.groups.size !== c.groups)) {
      c.x = x; c.z = z; c.detail = detail; c.groups = this.groups.size; c.wait = 30; // at most twice a second
      const ways = c.ways.fill(0), data = this.copyData;
      const half = Math.atan(camera.aspect / camera.projectionMatrix.elements[5]) * WAYS / (Math.PI * 2);
      let every = 0;
      for (const group of this.groups) {
        if (group.room || this.view.inside || Math.hypot(group.x - x, group.z - z) - group.radius > group.reach * detail) continue;
        const ordered = this.ordered(group), nearest = Math.hypot(group.x - x, group.y - y, group.z - z) - group.wide;
        for (const id of group.copies) {
          if (data[id * COPY_FLOATS + 6] * detail < nearest) { if (ordered) break; continue; }
          if (this.hidden(id, x, z)) continue;
          const o = id * COPY_FLOATS, cx = data[o] - x, cz = data[o + 2] - z, r = this.copyRadius[id], reach = data[o + 6] * detail;
          const far = Math.sqrt(cx * cx + (data[o + 1] - y) ** 2 + cz * cz);
          if (far - r > reach) continue;
          const splats = data[o + 12] * Math.min(1, (reach - far) / (0.32 * reach) * 1.3);
          if (splats <= 0) continue;
          if (far < r) { every += splats; continue; }
          const middle = (Math.atan2(cx, cz) / (Math.PI * 2) + 1) * WAYS;
          for (let i = Math.ceil(middle - half); i <= middle + half; i++) ways[i % WAYS] += splats;
        }
      }
      for (let i = 0; i < WAYS; i++) ways[i] += every + 1;
      c.most = Math.max(...ways);
    }
    const now = (Math.atan2(-e[8], -e[10]) / (Math.PI * 2) + 1) * WAYS, i = Math.floor(now), t = now - i;
    // The guess exaggerates, since wide pieces show from many sides. The power was matched to real counts.
    return Math.min(1.6, (c.most / (c.ways[i % WAYS] * (1 - t) + c.ways[(i + 1) % WAYS] * t)) ** 0.33);
  }

  // world.js says which thick trunks stand here: { x, z, radius, top }. The shader leaves out what they hide.
  /** @param {number} x @param {number} z @returns {{ x: number, z: number, radius: number, top: number }[]} */
  trunksNear = (x, z) => [];
  trunksAt = { x: 1e9, z: 0, inside: false }; // where you were when they were last looked for

  // Chooses what to draw. Only does the work after the camera moved or turned a little, or something loaded.
  choose(camera, detail, turning) {
    const e = camera.matrixWorld.elements, s = this.seen, x = e[12], y = e[13], z = e[14], fx = -e[8], fy = -e[9], fz = -e[10];
    const moved = (x - s.x) ** 2 + (y - s.y) ** 2 + (z - s.z) ** 2;
    if (!this.changed && moved < 0.09 && fx * s.fx + fy * s.fy + fz * s.fz > AGAIN && detail < s.detail + 0.01 && detail > s.detail - 0.06) return false; // with a little less detail, what was chosen still covers all
    // Which way you turn: above 0 to the right.
    const way = s.fx * fz - s.fz * fx, { view } = this;
    s.x = x; s.y = y; s.z = z; s.fx = fx; s.fy = fy; s.fz = fz; s.detail = detail;
    this.changed = false;
    if (view.inside !== this.trunksAt.inside || (x - this.trunksAt.x) ** 2 + (z - this.trunksAt.z) ** 2 > 0.1) { // the same ones as you turn
      this.trunksAt = { x, z, inside: view.inside };
      const trunks = view.inside ? [] : this.trunksNear(x, z); this.uniforms.trunks.value.forEach((one, i) => { const { x: tx = 0, z: tz = 0, radius = 0, top = 0 } = trunks[i] ?? {}; one.set(tx, tz, radius, top); });
    }

    // The four sides of the view, each pointing inwards.
    const p = camera.projectionMatrix.elements, tx = 1 / p[0], ty = 1 / p[5], P = this.planes;
    for (let i = 0; i < 4; i++) {
      const horizontal = i < 2, sign = i % 2 ? -1 : 1, t = horizontal ? tx : ty, l = 1 / Math.hypot(1, t), a = horizontal ? 0 : 4;
      P[i * 3] = (e[a] * sign + fx * t) * l; P[i * 3 + 1] = (e[a + 1] * sign + fy * t) * l; P[i * 3 + 2] = (e[a + 2] * sign + fz * t) * l;
    }
    // How far beyond each edge to choose, in radians: left, right, and up and down. The faster you turn, the more, or strokes
    // would come late. Most of it on the side you turn towards, and some on the others, in case you turn back.
    const REST = 0.13, more = Math.min(0.26, turning * 0.1), S = this.spares, side = Math.abs(way) < 0.01 ? 0 : way;
    S[0] = REST + (side > 0 ? 0.45 : 1) * more; S[1] = REST + (side < 0 ? 0.45 : 1) * more; S[2] = S[3] = REST + 0.45 * more;
    const data = this.copyData, radii = this.copyRadius, chosen = this.blockData, F = view.frame;
    let n = 0;
    for (const group of this.groups) {
      if (!this.shows(group)) continue;
      const cut = view.cut && Boolean(group.room) !== view.inside; // seen through the doorway
      const gx = group.x - x, gz = group.z - z, flat = Math.sqrt(gx * gx + gz * gz);
      if (flat - group.radius > group.reach * detail) continue;
      // A whole group beyond the edges of the view: none of its copies could pass the test below.
      const gy = group.y - y, far3 = Math.sqrt(flat * flat + gy * gy) + group.wide;
      let out = false;
      for (let i = 0; i < 4 && !out; i++) out = gx * P[i * 3] + gy * P[i * 3 + 1] + gz * P[i * 3 + 2] < -group.wide - far3 * (S[i] + group.margin);
      if (out) continue;
      const ordered = this.ordered(group), nearest = far3 - 2 * group.wide;
      for (const id of group.copies) {
        if (data[id * COPY_FLOATS + 6] * detail < nearest) { if (ordered) break; continue; }
        const patch = this.copyPatch[id];
        if (patch.waiting > 0 || (!view.inside && this.hidden(id, x, z))) continue;
        const o = id * COPY_FLOATS, cx = data[o] - x, cy = data[o + 1] - y, cz = data[o + 2] - z, r = radii[id];
        const far = Math.sqrt(cx * cx + cy * cy + cz * cz), reach = data[o + 6] * detail;
        if (far - r > reach) continue;
        if (cut) { const w = -r - 0.6 - far * 0.06; if (cx * F[0] + cy * F[1] + cz * F[2] < w || cx * F[3] + cy * F[4] + cz * F[5] < w || cx * F[6] + cy * F[7] + cz * F[8] < w || cx * F[9] + cy * F[10] + cz * F[11] < w) continue; }
        if (cx * P[0] + cy * P[1] + cz * P[2] < -r - far * (S[0] + group.margin) || cx * P[3] + cy * P[4] + cz * P[5] < -r - far * (S[1] + group.margin)
          || cx * P[6] + cy * P[7] + cz * P[8] < -r - far * (S[2] + group.margin) || cx * P[9] + cy * P[10] + cz * P[11] < -r - far * (S[3] + group.margin)) continue;
        // The strokes of this copy that could show at its nearest point. The shader does the exact fade.
        const share = Math.min(1, (reach - Math.max(0, far - r)) / (0.32 * reach) * 1.3);
        const blocks = Math.ceil(patch.count * share / BLOCK);
        if (n + blocks > this.maxBlocks) { this.full++; break; }
        for (let b = 0; b < blocks; b++, n++) {
          chosen[n * 2] = patch.pages[Math.floor(b / EACH)] * PAGE + (b % EACH) * BLOCK;
          chosen[n * 2 + 1] = id | (b << 16);
        }
      }
    }
    this.blockCount = n;
    const gl = /** @type {WebGL2RenderingContext} */ (this.renderer.getContext());
    if (n) this.write(this.blocks, 0, 0, 256, Math.ceil(n / 256), gl.RG_INTEGER, gl.UNSIGNED_INT, chosen, 0);
    this.object.numSplats = n * BLOCK;
    this.object.updateMappingVersion();
    return true;
  }

  dispose() {
    this.strokes.dispose(); this.blocks.dispose(); this.copies.dispose();
  }
}
