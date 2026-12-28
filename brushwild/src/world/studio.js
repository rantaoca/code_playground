// Where strokes are made: gives any piece of land or any plant template for an island.
// Workers use it to fill the world, and the tests use it to check that a seed always gives the same island.
import { hash, hashText, rng } from '../lib/random.js';
import { Brush } from './brush.js';
import { chamberSource } from './chamber.js';
import { cliffSource, mistSource } from './coast.js';
import { foamSource, landSource, pondSource, seaSource, woodsSource } from './land.js';
import { PLANTS } from './plants.js';
import { makeScene } from './scene.js';
import { shelfSource, tideSource } from './shelf.js';
import { stonesOf } from './stones.js';
import { strokesPicture } from './strokes.js';
import { templeSource } from './temple.js';
import { totemSource } from './totem.js';

// What a zone paints itself.
export const ownSources = (scene, zone) => Object.fromEntries((zone.code.paint?.(scene, zone) ?? []).map((source) => [source.name, source]));

export function makeSources(scene, layers, quest) {
  const list = [landSource(scene, layers.land), woodsSource(scene, layers.woods), seaSource(scene, layers.sea), foamSource(scene, layers.foam), pondSource(scene, layers.pond), cliffSource(scene, layers.cliff), shelfSource(scene, layers.shelf), tideSource(scene, layers.tide), mistSource(scene, layers.mist), templeSource(scene, layers.temple), totemSource(scene, layers.totem), ...(quest ? [chamberSource(scene, layers.chamber, quest)] : [])];
  return Object.assign(Object.fromEntries(list.map((source) => [source.name, source])), ...scene.island.zones.list.map((zone) => ownSources(scene, zone)));
}

export function makeStudio(seed, spec, zones, layers, quest) {
  const scene = makeScene(seed, spec, zones, quest), sources = makeSources(scene, layers, quest), plants = Object.assign({}, PLANTS, ...scene.island.zones.list.map((zone) => zone.code.plants));
  return {
    scene, sources,
    // The code of zone k has arrived in full.
    add(k) { const zone = scene.island.zones.list[k]; Object.assign(plants, zone.code.plants); Object.assign(sources, ownSources(scene, zone)); },
    patch(name, tier, key) {
      const source = sources[name];
      const brush = new Brush(rng(hash(seed, hashText(name), tier, Math.imul(key.i + 4096, 8209) + key.j)), source.tiers[tier].perStroke);
      const at = source.paint(brush, tier, key);
      return { ...brush.finish(), at };
    },
    template(kind, variant) {
      const random = rng(hash(hashText(kind), variant)), made = [];
      const layer = (perStroke, options) => {
        const brush = new Brush(options.skin ? rng(hash(hashText(kind), variant, made.length)) : random, perStroke); // dice of its own, so bark never changes the leaves painted after it
        made.push({ brush, options });
        return brush;
      };
      if (!plants[kind]) throw new Error(`No plant is called ${kind}`);
      plants[kind](random, layer, variant);
      return made.map(({ brush, options }) => ({ ...options, patch: brush.finish() }));
    },
    // The solid, painted stone of a room or of the porch, and the brush marks for it.
    stones: (name) => stonesOf(scene, quest, name),
    strokes: strokesPicture,
    // Plants of the given 16 m cells, as plain data without the rules they came from. size: "tall", "low", "small", or "plants" for all.
    plants: (cells, size = 'plants') => cells.flatMap(([i, j]) => scene[`${size}In`](i, j).map(({ rule, posts, ...plant }) => ({ ...plant, near: rule.near ?? 0 }))),
  };
}
