// Makes one animal from the data file of its kind and a seed: its own proportions, bones, discs and coat.
// Pure maths, so a worker makes the animals and the tests can check them. The same seed always gives the same animal.
import { hash, hashText, rng } from '../lib/random.js';
import { mix } from '../lib/math.js';
import { growAntlers } from './antlers.js';
import { makeCoat, pickCoat } from './coat.js';
import { PLANS } from './kinds.js';
import { DISC, Flesh, KIND, MAX_BONES, Skin } from './skin.js';

// Stands in for the coat of a body that isn't drawn.
const BARE = { size: [1, 1, 1], step: 1, from: [0, 0, 0], soft: [1, 1, 1], data: new Uint8Array(4), form: new Uint8Array(4) };

// How coarse each version is: up close, a little away, far away.
const DETAIL = [{ fine: 0.6, most: 0.085, stretch: 0.9 }, { fine: 0.95, most: 0.13, stretch: 2 }, { fine: 1.35, most: 0.2, stretch: 5 }];

// What makes this one different: how long and thick each part is, its size and its coat. Cheap, so anything can ask.
export function describe(kind, seed) {
  const random = rng(hash(hashText(kind.name), seed)), parts = {};
  for (const [name, part] of Object.entries(kind.parts)) {
    const pick = (range) => { const t = 0.5 + random.bell() * 0.62; return mix(range[0], range[1], Math.min(1, Math.max(0, t))); };
    parts[name] = { long: Array.isArray(part.long) ? pick(part.long) : null, thick: Array.isArray(part.thick) ? pick(part.thick) : null };
  }
  for (const [name, part] of Object.entries(kind.parts)) for (const way of ['long', 'thick']) if (parts[name][way] === null) parts[name][way] = parts[part[way]][way];
  const size = mix(kind.size[0], kind.size[1], random()), mane = kind.mane && { count: Math.round(mix(...kind.mane.count, random())), lean: mix(...kind.mane.lean, random()), ragged: random() };
  return { seed, size, parts, mane, coat: pickCoat(kind, hash(hashText(kind.name), seed, 7)) };
}

// Only the skin that wears the coat.
const worn = (discs) => { const out = []; for (let i = 0; i < discs.length; i += DISC) if (discs[i + 16] !== KIND.plain) out.push(...discs.subarray(i, i + DISC)); return out; };

// Turns the kind's positions [side, up, ahead] into this animal's [x, y, z].
function shaper(kind, traits, plan) {
  const { parts } = kind, moved = new Map();
  let lift = 0;
  const scale = (name, v) => v.map((c, i) => c * (i === parts[name].along ? traits.parts[name].long : traits.parts[name].thick));
  const place = (name, p, root = null) => {
    const part = parts[name], own = part.pivot === 'root', pivot = own ? root : part.pivot, sided = own ? root : [Math.sign(p[0] || 1) * pivot[0], pivot[1], pivot[2]], by = scale(name, p.map((c, i) => c - sided[i]));
    const id = `${name}${sided}`, base = part.in ? (own ? place(part.in, pivot) : moved.get(id) ?? moved.set(id, place(part.in, sided)).get(id)) : pivot;
    return by.map((c, i) => c + base[i]);
  };
  if (plan.fit) { lift = plan.fit(kind, traits, place); moved.clear(); }
  return { at: (name, p, root) => { const [x, y, z] = place(name, p, root); return [x, y + lift, -z]; }, thick: (name) => traits.parts[name].thick, long: (name) => traits.parts[name].long,
    // How much a part has grown each way, along with everything it is part of.
    grown: (name) => { let by = [1, 1, 1]; for (let n = name; n; n = parts[n].in) by = scale(n, by); return by; } };
}

// Both sides of the body, and the middle alone.
/** @typedef {[string, (p: number[]) => number[]][]} Sides */
const both = /** @type {Sides} */ ([['R', (p) => p], ['L', ([x, y, z]) => [-x, y, z]]]), one = /** @type {Sides} */ ([['', (p) => p]]);

// drawn: false leaves out the skin and the coat, which nearly all of the time goes into. The rules never look at them.
export function buildAnimal(kind, seed, { drawn = true } = {}) {
  const plan = PLANS[kind.plan];
  if (!plan) throw new Error(`${kind.name}: no body plan is called ${kind.plan}`);
  const traits = describe(kind, seed), shape = shaper(kind, traits, plan), random = rng(hash(hashText(kind.name), seed, 3));
  const bones = [], index = new Map();
  const bone = (name, parent, at) => { if (parent && !index.has(parent)) throw new Error(`${kind.name}: ${name} hangs on ${parent}, which comes later or not at all`); index.set(name, bones.length); bones.push({ name, parent: parent ? index.get(parent) : -1, at }); };

  // The skeleton.
  for (const { name, in: parent, at, part, pair } of kind.bones) {
    if (!pair) bone(name, parent, shape.at(part, at));
    else for (const [side, turn] of both) bone(name + side, index.has(parent + side) ? parent + side : parent, shape.at(part, turn(at)));
  }
  const legs = plan.limbs?.({ kind, shape, bone, bones, both }) ?? [];

  // Bristles along the back. Neighbours share a bone, so the whole crest can rise and shake.
  const { mane } = kind, spikes = [], path = mane?.path.map((p) => shape.at('hump', p));
  if (mane) {
    const { count, lean, ragged } = traits.mane, along = (list, t) => { const i = Math.min(list.length - 2, Math.floor(t * (list.length - 1))), f = t * (list.length - 1) - i; return Array.isArray(list[0]) ? list[i].map((c, k) => mix(c, list[i + 1][k], f)) : mix(list[i], list[i + 1], f); };
    const owner = (t) => ['head', 'neck', 'chest', 'chest', 'body'][Math.min(4, Math.floor(t * 5))];
    for (let i = 0; i < mane.bones; i++) { const t = (i + 0.5) / mane.bones; bone(`mane${i}`, owner(t), along(path, t)); }
    const tall = shape.long('mane'), wide = shape.thick('mane');
    for (let i = 0; i < count; i++) {
      const t = (i + 0.35 + random() * 0.3) / count, name = `mane${Math.min(mane.bones - 1, Math.floor(t * mane.bones))}`, at = along(path, t);
      const long = along(mane.tall, t) * tall * (1 + (random() - 0.5) * (0.25 + ragged * 0.6)), r = along(mane.wide, t) * wide * Math.sqrt(10 / count), back = lean + random.bell() * 0.2;
      // One tall bristle in the middle, and a shorter one on each side that leans outwards.
      for (const side of [0, 1, -1]) {
        const tip = long * (side ? 0.62 + 0.2 * random() : 1), out = side * r * (0.45 + random() * 0.9) + (side ? 0 : random.bell() * r * 0.35), off = side ? random() * 0.05 : 0;
        spikes.push({ bone: name, r: r * (side ? 0.85 : 1), side, points: [[at[0] + out * 0.35, at[1] - 0.06 - (side ? 0.02 : 0), at[2] - 0.02 + off], [at[0] + out * 0.95, at[1] + tip * 0.42 - (side ? 0.02 : 0), at[2] + off + tip * back * 0.22], [at[0] + out * 1.5, at[1] + tip * 0.95, at[2] + off + tip * back]] });
      }
    }
  }
  if (bones.length > MAX_BONES) throw new Error(`${kind.name} has ${bones.length} bones, more than ${MAX_BONES}`);

  // The flesh.
  const blobs = (list) => list.flatMap(({ bone: name, part, from, to, r, squash, soft, detail, pair }) => (pair ? both : one).map(([side, turn]) => {
    const thick = shape.thick(part);
    return { a: shape.at(part, turn(from)), b: shape.at(part, turn(to)), ra: r[0] * thick, rb: r[1] * thick, squash, soft, detail, limb: part in (kind.legs ?? {}), bone: index.get(index.has(name + side) ? name + side : name) };
  }));
  // A hard shell is a skin of its own that doesn't melt into the rest, so a head can slide into it. It grows with its part each way.
  const hard = (kind.shell ?? []).flatMap((one) => blobs([{ ...one, r: one.r.map((r) => r / shape.thick(one.part)) }]).map((b) => ({ ...b, drawn: one.drawn !== false, squash: (b.squash ?? [1, 1, 1]).map((s, i) => s * shape.grown(one.part)[i]) }))), shell = hard.length ? new Flesh(hard) : null;
  // Flesh marked "drawn": false only guides light and paint, for thin parts that are drawn as tubes.
  const all = blobs(hard.length ? [...kind.flesh, ...(kind.jaw ?? [])] : kind.flesh), soft = blobs(kind.flesh.filter((one) => one.drawn !== false)), lumps = plan.lumps?.({ kind, flesh: new Flesh(soft), shape, index, random: rng(hash(hashText(kind.name), seed, 5)) }) ?? [], body = new Flesh([...soft, ...lumps]), jaw = kind.jaw ? new Flesh(blobs(kind.jaw)) : null, calm = new Flesh([...all, ...hard].map((b) => ({ ...b, soft: b.soft * 1.5 }))), head = index.get('head'), jawBone = index.get('jaw');
  const roots = body.blobs.filter((b) => b.limb), inner = [new Flesh(body.blobs.filter((b) => !b.limb)), ...roots.map((b) => new Flesh([{ ...b, soft: 1e-4 }])),
    ...blobs(kind.flesh.filter((b) => b.whole)).map((b) => new Flesh([{ ...b, soft: 1e-4 }]))]; // a spine that bends far needs whole parts under its skin too
  // Flesh that the body plan adds, such as paws. It is stiff and doesn't melt into the rest.
  const own = plan.flesh?.({ kind, shape, bones, legs }) ?? [];
  for (const one of own) calm.blobs.push(...one.blobs);
  const smears = (b) => (b === head || b === jawBone || bones[b].parent === head ? 1 : b === index.get('neck') ? 0.35 : 0);

  // Bristles are rooted under the skin, deep enough that no root shows when they stand up.
  for (const { r, points: [root] } of spikes) for (let i = 0; i < 30 && body.distance(root[0], root[1], root[2]) > -Math.max(0.05, r); i++) { root[0] *= 0.92; root[1] -= 0.01; }

  // The flat nose sits just in front of the flesh of the snout, however short that is.
  const nose = kind.nose && (() => {
    const { part, at, back } = kind.nose, a = shape.at(part, back), b = shape.at(part, at);
    while (body.distance(b[0], b[1], b[2]) < 0.012) { a[2] -= 0.004; b[2] -= 0.004; }
    return { a, b, r: kind.nose.r.map((r) => r * shape.thick(part)) };
  })();

  const tubes = [...(kind.tubes ?? []), ...(kind.antlers ? growAntlers(kind.antlers, traits, rng(hash(hashText(kind.name), seed, 13))) : [])];
  const discs = DETAIL.map(({ fine, most, stretch }, level) => {
    if (!drawn) return new Float32Array(DISC);
    const skin = new Skin(hash(seed, 11, level)), { caps, gapes } = kind;
    // In the fold between leg and body, skin that lies on neither would stick out as a flap when the leg moves.
    const fits = (x, y, z, n, size) => level === 2 || !n || !roots.some((b) => body.one(b, x, y, z) < 0.06) || inner.some((part) => part.holds(body, x, y, z, n, size));
    // gapes: a mouth as wide as the head, whose inside shows where the two jaws lie on each other.
    skin.cover(body, { caps, fine, most, least: 0.02, keep: fits, look: (q, b, n) => (gapes && b === head && n[1] < -0.4 && jaw.distance(q.x, q.y, q.z) < -0.035 ? { kind: KIND.plain, colour: 7 } : { kind: b === head || bones[b].name.startsWith('eye') ? KIND.face : KIND.coat, colour: 0 }), smears });
    // Under the skin, legs and trunk are whole on their own, so no hole shows where a leg swings out.
    if (level < 2) inner.forEach((part, i) => skin.cover(part, { fine: fine * 1.25, most: most * 1.2, least: 0.025, look: () => ({ kind: KIND.coat, colour: 0 }), keep: (x, y, z, n, size) => { const d = body.distance(x, y, z); return (d < -0.001 || !n || !fits(x, y, z, n, size)) && d > -0.09 && (i > 0 || roots.some((b) => body.one(b, x, y, z) < 0.03)); } }));
    if (shell) skin.cover(new Flesh(hard.filter((b) => b.drawn)), { fine, most, least: 0.02, look: () => ({ kind: KIND.coat, colour: 0 }) });
    if (jaw) skin.cover(jaw, { caps, fine, most, least: 0.02, look: (q, b, n) => (n[1] > 0.55 && !(gapes && body.distance(q.x, q.y, q.z) > -0.035) ? { kind: KIND.plain, colour: 7 } : { kind: KIND.tuft, colour: 0 }), smears });
    for (const one of own) skin.cover(one, { fine: fine * 1.1, most, least: level ? 0.02 : 0.013, look: () => ({ kind: KIND.coat, colour: 0 }) });
    const tube = (points, options) => skin.tube(points, { stretch, ...options });
    for (const { bone: name, bones: names, part, pair, points, r, up = [0, 1, 0], flat, colour = 0, coat, inside, fine: slim = 1 } of tubes) for (const [side, turn] of pair ? both : one) {
      const root = turn(points[0]), own = (i) => index.get(names ? (index.has(names[i]) ? names[i] : names[i] + side) : name + (index.has(name + side) ? side : ''));
      const facing = turn([up[0], up[1], -up[2]]);
      tube(points.map((p, i) => ({ p: shape.at(part, turn(p), root), r: r[i] * shape.thick(part), bone: own(i) })), {
        up: facing, flat, smear: smears(own(0)), kind: coat ? KIND.tuft : KIND.plain, colour, inside, stretch: stretch * (level < 2 ? slim : 1),
      });
    }
    for (const { bone: name, r, points, side } of spikes) if (level < 2 || !side) tube(points.map((p, i) => ({ p, r: [r * 0.95, r * 0.75, 0][i], bone: index.get(name) })), { up: [1, side * 0.5, 0], flat: 0.42, colour: mane.colour, smear: smears(bones[index.get(name)].parent) });
    plan.skin?.({ skin, tube, kind, traits, shape, bones, index, legs, body, own, both, one, blobs, fine, most }, level);
    if (nose) {
      const { a, b, r } = nose, { colour } = kind.nose, facing = a.map((x, i) => b[i] - x), own = index.get(kind.nose.bone);
      // A thick pad with a rounded rim, so it doesn't look like a board from the side.
      const between = (t) => a.map((x, i) => mix(x, b[i], t)), rim = [[-0.1, 0.8], [0.35, 1], [0.8, 1], [1.12, 0.82]].map(([t, k]) => ({ p: between(t), r: r[0] * k, bone: own }));
      for (let i = 0; i < 3; i++) skin.tube([rim[i], rim[i + 1]], { up: [0, 1, 0], flat: r[1] / r[0], colour, smear: 1 });
      skin.plate(rim[3].p, facing, [0, 1, 0], r[0] * 0.86, r[1] * 0.86, { bone: own, colour, kind: KIND.nose, bend: 1.4, smear: 1 });
    }
    return skin.finish();
  });

  // Where the face is drawn, in the rest pose. The shader paints eyes and mouth onto the discs there.
  const face = kind.eyes && (() => {
    const { at, faces, r } = kind.eyes, p = shape.at(kind.eyes.part ?? 'head', at), n = [faces[0], faces[1], -faces[2]], out = new Float64Array(7), l = Math.hypot(...n);
    // Look for the skin along the way the eye faces.
    for (let i = 0; i < 12; i++) { const d = body.distance(p[0], p[1], p[2]) / l; p[0] -= n[0] * d; p[1] -= n[1] * d; p[2] -= n[2] * d; }
    body.slope(p, out);
    const { from, to, part = 'snout' } = kind.mouth, a = shape.at(part, [0, from[0], from[1]]), b = shape.at(part, [0, to[0], to[1]]);
    return { eye: p, faces: [out[3], out[4], out[5]], r: r * shape.thick(kind.eyes.part ?? 'head'), mouth: [a[2], a[1], b[2], b[1]], nose: nose ? [...nose.b, nose.r[0]] : [0, 0, 0, 1], tilt: kind.eyes.tilt ?? 0, flat: kind.eyes.flat ?? 0 };
  })();

  return { name: kind.name, seed, traits, bones, legs, discs, face, beak: kind.beak ? shape.at('snout', kind.beak) : null, coat: !drawn ? BARE : makeCoat(plan, traits, { kind, discs: plan.painted ? worn(discs[0]) : discs[0], bones, index, legs, face, body: calm, skin: all.length > body.blobs.length ? new Flesh(all) : body, shell, shape, lumps }), tall: Math.max(...bones.map((b) => b.at[1])) };
}
