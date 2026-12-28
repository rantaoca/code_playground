// Every body plan and every way to spend the day. An animal's file names them: "plan" and "behaves". A new one is a module of its
// own and a line here. Workers load this file too, so nothing in it may import three.js.
import boar from './behave/boar.js';
import crane from './behave/crane.js';
import deer from './behave/deer.js';
import panther from './behave/panther.js';
import toad from './behave/toad.js';
import turtle from './behave/turtle.js';
import bird from './plans/bird.js';
import cat from './plans/cat.js';
import fourLegged from './plans/four-legged.js';
import shelled from './plans/shelled.js';
import squat from './plans/squat.js';

// A body plan is one module, plans/<name>.js. All but Rig, spine and low are optional:
//   Rig     how it moves: a class built on the one in rig.js
//   spine   the names of the bones along its back, from the hips to the head, and low(): the height where its legs begin.
//           The coat's patterns run along them
//   fit     (kind, traits, place) => how far to lift this animal so that it stands on the ground
//   limbs   ({ kind, shape, bone, bones, both }) => makes the bones of its limbs, and returns what the rig needs to know of them
//   flesh   ({ kind, shape, bones, legs }) => more flesh with a skin of its own, such as paws. The coat covers it too
//   lumps   ({ kind, flesh, shape, index, random }) => more flesh that does melt into the rest, such as warts
//   skin    ({ skin, tube, shape, ... }, level) => lays its own discs: hooves, feathers, a shell, webbed feet
//   painted true if only the skin wears the coat, not what has colours of its own, such as feathers
//   coats   ({ kind, coat, cells, bumps, ... }) => more patterns for the coat, like those in coat.js
//   show    (figure, rig) => with every new pose, if its figure needs more than bones and a face
export const PLANS = { 'four-legged': fourLegged, shelled, cat, squat, bird };

// (me, { you, mover, random, dt, provoke, scare }), in every step while it isn't fighting, fleeing or following bait. provoke()
// makes it attack you, scare() makes it run, and scare('notice') tells everyone that it has noticed you.
// While it flies (flight.js) it isn't asked.
export const BEHAVE = { boar, crane, deer, panther, toad, turtle };

export const rigFor = (animal, kind, size) => new PLANS[kind.plan].Rig(animal, kind, size);
