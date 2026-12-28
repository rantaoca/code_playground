// Draws the picture: the sky, the solid figures, the splats, and last the paper it is all painted on.
// One canvas and one graphics context for the whole game. The canvas never changes size for quality:
// the picture is drawn into part of a fixed buffer and stretched over the canvas.
import * as THREE from 'three';
import { SparkRenderer } from '@sparkjsdev/spark';
import { countGraphics } from '../memory.js';
import { ease } from '../lib/math.js';
import { noise } from '../lib/random.js';
import { makeAir } from './air.js';
import { Ink } from './figures.js';
import { Painter } from './painter.js';

const SHADERS = 'src/look/shaders/';

export default {
  name: 'look',
  order: 90, // last, once everything has moved
  start(core) {
    const { files, shared } = core, device = shared.device;
    const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector('canvas'));
    // Ask for the context first, so that everything it reserves is counted from the start.
    const context = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    countGraphics(context);
    const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    THREE.ColorManagement.enabled = false;
    renderer.resetState();
    renderer.setPixelRatio(1);
    renderer.autoClear = false;
    renderer.info.autoReset = false;
    const camera = new THREE.PerspectiveCamera(65, 1, 0.05, 1200);
    const scene = new THREE.Scene();
    shared.renderer = renderer; shared.camera = camera; shared.world = scene;

    const painter = new Painter(renderer, device.memory);
    painter.setShader(files[`${SHADERS}paint.glsl`]);
    painter.uniforms.painted.value = shared.painter ? 1 : 0; // Paint the island in only the first time.
    shared.painter = painter;
    const quick = device.phone ? 30 : 0; // at least this many milliseconds between two sorts
    const spark = new SparkRenderer({
      renderer, fragmentShader: files[`${SHADERS}splat.frag.glsl`],
      maxStdDev: device.phone ? Math.sqrt(5) : Math.sqrt(6.5), minAlpha: 2.5 / 255, maxPixelRadius: 420, minSortIntervalMs: quick, clipXY: 1.25,
      accumExtSplats: !device.phone, enableLod: false, lodRaycast: 0,
    });
    shared.spark = spark;
    // Is the order of the splats still being worked out? For checks that take pictures.
    shared.sorting = () => spark.sorting || (spark.sortTimeoutId !== undefined && spark.minSortIntervalMs === quick);
    scene.add(spark, painter.object);

    // The picture is drawn here first. Its size only changes with the window.
    const target = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true, stencilBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    target.scissorTest = true;
    const grain = makeGrain();
    const full = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const pass = (name, uniforms) => {
      const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: files[`${SHADERS}screen.vert.glsl`], fragmentShader: files[`${SHADERS}${name}.glsl`], uniforms, depthTest: false, depthWrite: false });
      const mesh = new THREE.Mesh(full, material);
      mesh.frustumCulled = false;
      return mesh;
    };
    const mist = new THREE.Color();
    const sky = pass('sky', { grain: { value: grain }, turn: { value: new THREE.Matrix4() }, lens: { value: new THREE.Vector2() }, mistColour: { value: mist }, warm: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, zenith: { value: new THREE.Color() }, middle: { value: new THREE.Color() }, clock: { value: 0 } });
    sky.renderOrder = -10;
    scene.add(sky);
    const ink = new Ink(pass, new THREE.Color(0.13, 0.11, 0.17), painter.uniforms);
    shared.dot = ink.mesh.material.uniforms.pixel; // the size of a pixel one metre away, as a uniform
    shared.figures = ink.scene; // hands, animals and other solid things go here, not in the world
    scene.add(ink.mesh);
    // Gets the shaders of something new ready before it is shown, without holding up the game. The library's own way of
    // waiting trips over things that are thrown away in the meantime, so this one looks after itself.
    shared.prepare = (object) => {
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(ink.target);
      const left = renderer.compile(object, camera);
      renderer.setRenderTarget(before);
      return new Promise((done) => {
        const look = () => {
          for (const material of left) { const { currentProgram } = /** @type {any} */ (renderer.properties.get(material)); if (!currentProgram || currentProgram.isReady()) left.delete(material); }
          if (left.size) setTimeout(look, 10); else upload();
        };
        // What the graphics card would otherwise do in the picture that shows it first: ask for the shader's settings, and
        // take its textures, one at a time.
        const todo = []; object.traverse((/** @type {any} */ { material }) => { if (material?.uniforms) todo.push(() => { /** @type {any} */ (renderer.properties.get(material)).currentProgram?.getUniforms(); }, ...Object.values(material.uniforms).filter(({ value }) => value?.isData3DTexture).map(({ value }) => () => renderer.initTexture(value))); });
        const upload = () => { const next = todo.shift(); if (!next) { done(object); return; } if (object.parent || !object.isMesh) next(); setTimeout(upload, 10); };
        setTimeout(look, 10);
      });
    };
    const paper = pass('paper', { picture: { value: target.texture }, grain: { value: grain }, part: { value: new THREE.Vector2(1, 1) }, size: { value: new THREE.Vector2(1, 1) }, pixel: { value: 1 }, frame: { value: core.state.mode === 'play' ? 0.1 : 1 }, veil: { value: 0 }, dry: { value: 0 } });
    const paperScene = new THREE.Scene();
    paperScene.add(paper);
    shared.page = paperScene; // what lies on the paper is drawn with it, in one go

    const readColours = () => {
      const { mist: m, warm, zenith, middle } = air.air, { uniforms } = sky.material;
      mist.fromArray(m); painter.uniforms.mistColour.value.fromArray(m);
      uniforms.warm.value.fromArray(warm); uniforms.zenith.value.fromArray(zenith); uniforms.middle.value.fromArray(middle);
      painter.uniforms.skyWarm.value.fromArray(warm); painter.uniforms.skyMiddle.value.fromArray(middle); painter.uniforms.skyZenith.value.fromArray(zenith);
    };
    const air = makeAir(core); shared.air = air.air; // player.js sets how far you see, since it also makes the mist at sea
    readColours();

    // If an edited shader doesn't compile, go back to the one that did.
    const good = new Map();
    let broken = null;
    renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const text = [vs, fs].map((s) => gl.getShaderInfoLog(s)).filter(Boolean).join('\n') || gl.getProgramInfoLog(program);
      broken = text.trim().split('\n').slice(0, 4).join('\n');
    };
    const setShader = (path, text) => {
      if (path.endsWith('paint.glsl')) painter.setShader(text);
      const material = path.endsWith('sky.glsl') ? sky.material : path.endsWith('paper.glsl') ? paper.material : path.endsWith('ink.glsl') ? ink.mesh.material : path.endsWith('splat.frag.glsl') ? spark.material : null;
      if (material) { material.fragmentShader = text; material.needsUpdate = true; }
    };
    let trying = null;

    let width = 1, height = 1;
    const size = new THREE.Vector2();
    const resize = () => {
      const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
      // The canvas and the buffer have the sharpest size this device uses. Quality only changes how much of the buffer is filled.
      const ratio = device.maxRatio;
      width = Math.round(w * ratio); height = Math.round(h * ratio);
      renderer.setSize(width, height, false);
      target.setSize(width, height);
      ink.resize(width, height);
      camera.aspect = w / h;
      size.set(w, h);
      shared.pixels = { width, height, ratio };
    };
    resize();

    let rush = 0;
    const count = { splats: 0, detail: 1, crowd: 1, asked: 0, askedCrowd: 1 };
    return {
      resize,
      file(path, value) {
        if (path === 'tuning.json') air.read();
        else if (path.startsWith(SHADERS)) { trying = path; setShader(path, value); }
      },
      stop() {
        spark.removeFromParent(); spark.dispose(); painter.dispose(); target.dispose(); ink.dispose(); grain.dispose(); full.dispose();
        sky.material.dispose(); paper.material.dispose();
        renderer.renderLists.dispose(); renderer.properties.dispose();
      },
      frame(dt) {
        const { state } = core, { quality } = shared, u = painter.uniforms;
        if (air.frame(dt, shared.scene, state.player, state.clock)) readColours();
        u.owl.value = ease(u.owl.value, state.player.effect?.sees ? 1 : 0, 1.5, dt);
        const wide = camera.aspect;
        // Upright phones see more up and down, wide screens more to the sides.
        // With the effect that makes you run faster, you also see a little more to the sides, and marks.js paints the wind.
        rush = ease(rush, !shared.stillness && state.player.effect?.quick && state.player.pace > core.tuning.walk.run * 0.8 ? 1 : 0, 3.5, dt); shared.rush = rush < 0.004 ? 0 : rush;
        const view = (wide < 1 ? 70 : 60 - Math.max(0, wide - 1.6) * 4) * state.settings.view * (1 + 0.07 * Math.round(shared.rush * 50) / 50);
        if (camera.fov !== view || camera.userData.aspect !== wide) { camera.fov = view; camera.userData.aspect = wide; camera.updateProjectionMatrix(); }
        camera.updateMatrixWorld();

        // Counting the drawn splats takes a few frames, so keep the detail each count was made with.
        if (spark.activeSplats !== count.splats) { count.splats = spark.activeSplats; count.detail = count.asked || shared.detail || 1; count.crowd = count.askedCrowd; count.asked = 0; }
        const crowd = painter.crowd(camera, shared.detail || 1), level = Math.abs(camera.matrixWorld.elements[9]) < 0.3;
        if (spark.sorting && !count.asked) { count.asked = shared.detail; count.askedCrowd = crowd; }
        shared.detail = quality.fit(count.splats * count.crowd, quality.held ? 10 : dt, count.detail, level && !painter.view.inside);
        painter.upload(device.phone ? 24000 : 64000);
        const { turning = 0 } = shared;
        const chose = painter.choose(camera, shared.detail, turning);
        u.eye.value.setFromMatrixPosition(camera.matrixWorld);
        // Splats are ordered by how far they are from your eyes. Turning around doesn't change that, and the wind hardly
        // does. So unless you move, or other splats are chosen, four sorts a second are enough. Each one is costly.
        const settled = !chose && u.painted.value >= 1 && spark.current?.mappingVersion === spark.display?.mappingVersion && u.eye.value.distanceToSquared(spark.sortedCenter) < 0.0036;
        spark.minSortIntervalMs = settled ? 250 : quick;
        u.clock.value = state.clock;
        u.wind.value = shared.stillness ? 0 : 1;
        u.detail.value = shared.detail;
        u.farPlants.value = quality.now.far ? 1 : 0.62;
        u.painted.value = Math.min(1, u.painted.value + (core.ready || u.painted.value > 0 ? dt / 1.8 : 0));
        painter.object.updateVersion();
        const p = paper.material.uniforms;
        const { torn = 0 } = shared, frame = state.mode === 'title' ? 1 : 0.1 + torn;
        p.frame.value += (frame - p.frame.value) * (1 - Math.exp(-(torn && frame > p.frame.value ? 26 : 4) * dt));
        p.dry.value += ((shared.dry ?? 0) - p.dry.value) * (1 - Math.exp(-2 * dt));
        if (!core.drawing) return;

        const share = Math.min(1, quality.now.scale / shared.pixels.ratio), w = Math.round(width * share), h = Math.round(height * share);
        target.viewport.set(0, 0, w, h);
        target.scissor.set(0, 0, w, h);
        const sun = shared.scene.island.sun;
        sky.material.uniforms.sun.value.set(sun.x, sun.y, sun.z);
        sky.material.uniforms.turn.value.copy(camera.matrixWorld);
        sky.material.uniforms.lens.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]);
        sky.material.uniforms.clock.value = state.clock;
        renderer.info.reset();
        ink.follow(painter.view.inside);
        if (shared.dim) ink.mesh.material.uniforms.dim.value.copy(shared.dim);
        ink.draw(renderer, camera, w, h);
        // The zoo can show animals on a plain background, without the island.
        spark.visible = painter.object.visible = sky.visible = !shared.plain;
        if (shared.plain) renderer.setClearColor(shared.plain, 1); else renderer.setClearColor(0x000000, 0);
        renderer.setRenderTarget(target);
        renderer.clear(true, true, false);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        p.part.value.set(w / width, h / height);
        p.size.value.set(width, height);
        p.pixel.value = shared.pixels.ratio;
        p.veil.value = shared.veil ?? 0;
        renderer.render(paperScene, camera);

        if (broken) {
          core.onError(new Error(broken), trying ?? 'shader');
          if (trying && good.has(trying)) { files[trying] = good.get(trying); setShader(trying, good.get(trying)); }
          broken = null; trying = null;
        } else if (trying) { good.set(trying, files[trying]); trying = null; } else if (!good.size) {
          for (const path in files) if (path.startsWith(SHADERS)) good.set(path, files[path]);
        }
      },
    };
  },
};

// A small repeating texture: soft clouds of pigment, paper tooth and fibres, two sizes of each.
function makeGrain() {
  const n = 256, data = new Uint8Array(n * n * 4);
  const layers = [[3, 11], [23, 12], [61, 13], [7, 14]].map(([cells, seed]) => {
    const at = noise(seed, cells), k = cells / n, list = new Float32Array(n * n);
    for (let i = 0, y = 0; y < n; y++) for (let x = 0; x < n; x++) list[i++] = at(x * k, y * k);
    return list;
  });
  for (let i = 0; i < n * n; i++) {
    const speck = ((Math.imul(i, 2654435761) >>> 24) / 255 - 0.5) * 0.5;
    data[i * 4] = 128 + 127 * Math.max(-1, Math.min(1, layers[0][i] * 0.8 + layers[3][i] * 0.2));
    data[i * 4 + 1] = 128 + 127 * Math.max(-1, Math.min(1, layers[1][i] * 0.7 + speck));
    data[i * 4 + 2] = 128 + 127 * Math.max(-1, Math.min(1, layers[2][i] * 0.8 + speck * 0.6));
    data[i * 4 + 3] = 128 + 127 * Math.max(-1, Math.min(1, layers[3][i]));
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
