# Brushwild

A first-person island survival game, painted with Gaussian splats. `PLAN.md` holds the plan, its progress and what each step learned. This file holds the design decisions.

## Commands

- `node brushwild/dev.mjs` runs the game with live editing, on this computer only. It also has the prompt box, see below.
- `node brushwild/tools/run.mjs test|shots|film|bot|perf|live|prompt|serve` runs the checks. `prompt` tries the prompt box and the replay in a running page, in about half a minute. `prompt again,looks` runs some of its parts. Pictures go to `.out/`, which git ignores.
- `film eat,fight --size phone,side` makes sheets of small pictures of a movement, and `film play --minutes 8 --every 6` of a whole game. Use it for anything that moves: single pictures have hidden most faults.
- `?seed=` picks the island, `?debug` shows the numbers, `?quality=1` to `9` holds a quality level, `?test=perf` is the speed test for a real phone, `?test=zoo` shows every kind of animal, `?test=charge` sends one running at you, `?test=rhythm` plays any attack pattern at any tempo, and `?test=quest` jumps to any objective, on this computer only. `?debug` also shows how many milliseconds early or late each parry and dodge was.
- `shots --only island`, `--only animals`, `--only fight`, `--only survive` or `--only quest` takes a part of the pictures, and `--only twenty,eating` takes some by name.
- `bot --only quest` plays the whole game on five islands with random reloads, `--only sizes` measures every text and button during a game at three sizes, and `--only stay` 20 minutes of survival on four. `bot --only fight` or `--only walk`, and `--only touch`, `keys` or `pad`, use real presses. `perf --only load`, `walk`, `things`, `animals`, `fight`, `temple`, `across` or `memory`, or `speed` for the first seven. `across` runs over the whole island and back, and looks for missing land, pop-in and growing memory. Run the speed parts on their own: other work changes their result.

## Structure

- **No build step.** The page loads `src/` as it is, and the libraries from `vendor/`, so GitHub Pages can serve the folder. Nothing loads from outside it.
- **Everything is a module that `src/core.js` can swap while the game runs.** A module is `{ name, order, after, start(core) }`. `after` lists the modules it builds on, so they restart in the right order. If a new version fails, the last working one comes back and the error shows on screen.
- **What must survive a swap lives in `core.state`,** as plain data. Services for other modules, such as the scene, go in `core.shared`.
- **Numbers live in `tuning.json` and `data/`,** not in code, so they can be edited live.
- **The game runs in fixed steps of 1/120 s** and draws in between, so walking and fighting feel the same at 30 and 120 fps.
- **Game code asks for actions, never keys.** Touch, keyboard and controller each turn into the same actions in `src/input/`. For a second after a touch, a mouse press doesn't count: Safari sends one after every tap, and keyboard buttons appeared on phones. `tools/taps.mjs` tries every button that way.
- **The first land is painted before the libraries are there.** `src/early.js` runs first: it starts the workers and asks for the data files. `src/main.js` and `src/world/supply.js` then hand out work at once, and everything that needs three.js or Spark is imported by `src/modules.js` meanwhile. So `main.js` and what it imports may not import either. The page also takes a breath between two modules, so that the workers never wait for it. Together that saves more than 4 seconds of the start.
- **What belongs to one zone arrives late.** Its `<name>.js` holds only the shape of the land, which the whole island needs. Its plants and what else it paints are in `<name>-late.js`, fetched when you come near or once the first land is there. So a new zone hardly costs anything at the start.
- **Spark's WebAssembly lies beside its script,** compressed (`tools/spark.mjs`). Inside the script it was 2.4 MB of text, half of the whole download, and turning that back into bytes held up the page. `tests/tools.test.mjs` checks that both still are exactly the pinned package.
- **Live editing isn't in the page.** `dev.mjs` adds it when it serves the page, so the public site has no trace of it.

## How to use the prompt box

It changes the game while you play it, through the `claude` command-line tool. That has to be installed on your computer and signed in: run it once in a terminal first.

1. Start `node brushwild/dev.mjs` and open the address it prints. If it can't find the tool: `node brushwild/dev.mjs --tool /path/to/it`.
2. **T** pauses the game and opens the box. Look at the thing you mean first, since it goes along. Write what should change and press Enter. You can close the box and play on meanwhile: a line at the bottom says what happens.
3. **B** goes back 5 seconds, or to the last pause if that is less, and plays them again until you press something. So you can feel the same attack with the new numbers.
4. **U** undoes the last prompt, then the one before. It works after a restart too, and when a change broke the game so much that it doesn't start.

Look at what it changed with `git diff` before you run the checks: they run parts of `src/` outside the browser.

If the box says that the tool doesn't know an option, correct it at the top of `dev/prompt.mjs`. All of them stand there.

## The prompt box

`dev/prompt.mjs` is the half in the server, `dev/page.js` the half in the page. Only `dev.mjs` uses them. The public page never loads, links or mentions them, and a test checks that.

- **Who may use it.** It listens on 127.0.0.1. Every request that does something needs the token made at start, this server's own origin and host, POST and JSON. The host is checked on every request, since another site could give its own name this address. The token stands in the page, not in a script, because other sites can load scripts.
- **What the tool may do.** Read, and edit `src/`, `data/`, `tuning.json` and `index.html`: what the game loads in the browser. Everything else in the folder runs on your computer, so it is locked twice: by the tool's options, and by comparing the folder afterwards. What changed is put back, and the box says so. That comparison only sees `brushwild/`. Never add an option that skips permissions.
- **Restore points are copies in `.undo/`,** not git, so they never get in the way of your own commits. Undo only touches files that the prompt changed. If you edited one of them since, it asks first. What it overwrites is kept in `.undo/aside/`. The last 20 of each stay.
- **While the tool works, the game waits with new files,** so it never gets half of a change. Your own edits wait as well.
- **The replay copies the state of the rules** twice a second, and records what you press. `dev.mjs` opens up the variables inside the rule modules for it (`openUp`), so those must keep the project's way of writing them: `let`, or `const x = {`, four spaces in. A rule may only depend on the state, the steps, seeded dice and presses. If it needs a timer, use `state.clock`.
- **No check starts the real tool.** `startDev()` has none unless it is given one, and the checks give it `tests/made/standin.mjs`.

## The world

- **Everything comes from the seed and a position,** never from the order things load in. That's why the same seed gives the same island, and why workers can paint any piece at any time.
- **One painter draws all splats** (`src/look/painter.js`): one texture holds them, and plants share their splats. One object with one sort keeps the main thread free.
- **Our own level of detail, not Spark's.** Each stroke fades in at a distance fixed by its place in the list, so it depends only on where you stand, and nothing pops. `PLAN.md` has the comparison. The distance shrinks or grows slowly to stay in the splat budget, counted for the busiest direction, so turning around changes nothing.
- **Strokes, not dots.** A stroke is 3 to 10 stretched splats. Big washes come first, so far away you see the same painting with fewer strokes. Up close wide ones look blurry, so they give way to fine ones there (`inner`).
- **Hands and animals are solid discs with ink outlines** (`src/look/figures.js`), drawn with depth so splats can pass in front of them. Light and depth come from the limb a disc belongs to, not from the disc, or neighbouring discs disagree and edges turn ragged. The ink line is found in the finished picture of all figures, so it is equally thick around everything. Far away it takes the animal's own colour, or a small animal would be all line.
- **Splats are sorted only when their order can change:** when you move or others are chosen. Turning around doesn't change how far away they are, so then four times a second is enough. Sorting is the costliest part of a picture.
- **Figures are sent to the graphics card before you see them,** all in the very first picture, without drawing a disc of them. Otherwise the first coconut you see makes the game stutter.
- **Thin strands such as hair are a few long discs** (`FigureShape.strand()`), not limbs. As limbs, the hair of one coconut took 20,000 discs. `tests/hands.test.mjs` limits how many a thing may have.
- **The ground lies a little deeper than it looks.** A splat has one depth, that of its middle, so wide strokes of ground would cover feet. The shader pushes land away from you along the line of sight and enlarges it to match, which looks the same.
- **The temple's rooms and its porch are solid** (`src/world/stones.js`, made by the workers): splats have no sharp edge and one depth each, so wide strokes faded at corners, flickered on carvings and stuck out of the door. The painting is in `stone.glsl`: blocks, brush marks, joints and moss, in the light of each corner, with ink along the edges (`line.glsl`). The cloth is solid too, for the same reason. `src/world/chamber.js` still paints moss, roots, rubble, dust and light with splats. No two surfaces may lie in the same place, which `tests/inside.test.mjs` checks.
- **On the threshold nothing from outside is drawn behind you.** `shots --only doorway` walks through the door in small steps and compares neighbouring pictures.
- **Zones lie over each other with soft, winding borders** (`src/world/zones.js`). Each stroke and plant picks one zone by its place, so both mix at a border. The ground's height, the air, mud and thirst are blended. With one zone all of it is skipped, and nothing about that zone's island changes when another is added elsewhere.
- **The island is 900 m across, but you wake at the end of a long bay,** about 140 m from the temple in its middle. So the island is large and the quest's ways stay short: the beach, the temple and the shore's totem are 15 to 30 seconds apart. `island.bay` in `tuning.json` shapes it.
- **Cliffs are painted by their face, not from above** (`src/world/coast.js`), because ground is spread evenly as seen from the sky, and a wall has no room there. Sliding along a cliff never takes you up it.
- **Tide pools lie in rocky shelves of their own** along the coast (`island.shelves`). The sea behind them ends in a low bank of white mist, and whoever swims into it faces the shore again.
- **Shelves and pools have a painter of their own** (`src/world/shelf.js`), since players stand in front of them for two foods. Rock is slabs with one side in the light and one in the shade, and thin cracks between them. Water is calm: deeper towards the middle, a dark wet rim, a line of light, a few glints and bits of sky. No stroke of water may lie over the rock, nor one of rock over the water, soft end included, or the edge blurs. `land.js` only paints what lies underneath.
- **Only near land is loaded, far land is a few wide strokes.** Each tier in `tuning.json` says how far it reaches, and only the coarsest (`reach` 10000) is painted as far as `sight`. Grass, bushes and trees load in three rings (`layers.plants`). Beyond them `woodsSource` in `land.js` paints a tree as six to nine splats and a bush as three. A new kind of tall plant needs a line in `FAR` there.
- **The fine layers of a plant are put there only while you are near** (`CLOSE` in `src/world/world.js`). Each layer of each plant takes one of 24,576 places in the painter, and half of them went to layers too far away to show. A patch of strokes takes whole pages of 256 splats. With pages of 1,024, two fifths of the painter were empty space at the end of small patches.
- **What is asked for every stroke comes from a table or a grid:** the coast's distance for 4,096 directions, and ponds and paths by square (`island.js`). `pondEdge()` and `pathGap()` only say "far" when nothing is near.
- **`inland()` is the way to the nearest water,** also where the coast runs slantwise. To put something so many metres inland, use `island.ashore()`, not `coast()`.
- **Ponds go where the most dry land has none near,** and trails (`island.trails`) join every pond and totem to the path. A trail always leads somewhere. It keeps off walls of rock, and goes around the round `blocks` that the `ground` of a zone names. Plants with a fixed place in a zone's file are left out if a trail runs through them.
- **The meadow (`data/zones/meadow.json`) stands in for the zones that don't exist yet.** It covers the inside of the island, and new zones go after it in `data/zones.json`, on top of it.
- **Animals far away are asleep:** beyond 230 m they have no bones, skin or coat, only their saved state.
- **When the shape of the island changes, raise `VERSION` in `src/save.js`.** `src/world/rescue.js` then moves whatever no longer stands at a sensible place in older saves. `tests/made/` has saves of every version so far, made by the game as it was then.
- **The jungle is shade with holes in it** (`src/world/zones/jungle.js`). Everything hangs on two winding nets: tracks, where a slow noise is zero, and clearings on them. Plants grow between those, so you can always walk on, and what is thick hides you. Patches of sunlight on the ground, on leaves and as shafts in the air come from one function (`lit`), so they agree.
- **Nobody gets lost under the trees:** from places along every path, and from half the clearings, a gap in the crowns shows the top of the temple (`lookout` in its file). Its mist lies low for the same reason: it thins out above 18 m. Banks of thick mist wander about (`gloom`), for the food that lets you see through them.
- **Streams are laid like water:** from the sea inland over the lowest land, so every square knows its way down. The height, the plants, the animals and the painting ask the same `toStream()`. Ponds count streams as water and keep away from them. `island.fresh()` is the distance to any water you can drink.
- **The marsh is one flat basin with one water level** (`src/world/zones/marsh.js`). Its height, pools, mud and reeds are each a slow noise, so nothing has to be stored. Colour says what the ground does: gold is firm, violet is mud and slows you, and water shows the sky. Trails stay firm and cross water on low banks, and winding ridges give a dry way almost everywhere. A pool that has no other close by is left out, because what dives in one must come up in another.
- **Still water is painted once and mirrors twice** (`mirror` and `twin` in `paint.glsl`). Its strokes take the colours of the sky by the angle you look at them, which costs nothing. Only what stands tall by the water is drawn again upside down, from its coarsest layer.
- **Rings, bubbles and clouds of mud belong to the shader** (`src/look/ripples.js`, `ripple` in `paint.glsl`): JavaScript says where and when one begins, and it grows and fades by the clock. Anyone can ask for one with `shared.ripple()`.
- **A step says what it lands on** (`footfall`, from `src/player/player.js`): how deep the water or the mud is. The sound, the drops and the rings all listen to that.
- **Strokes are drawn in blocks of 64,** and a block costs the same however few of its strokes are used. So the layer of a plant that shows from far away should fit into one: the thin jungle trees took three for 91, and hundreds of them stand in sight. A group's copies are sorted by how far they show, so choosing stops at the first that is too far away.
- **All animals share one shader program,** made for `MAX_BONES`. One made for the bones of each kind had to be linked the first time a new kind came into view. `shared.prepare()` also hands over coats before an animal is shown.
- **Animals further away than 60 m** think less often, and out of sight their bones move about twice a second. A low kind such as the toad falls asleep nearer to you than 230 m (`"sleeps"` in its file: where it wakes and where it falls asleep). Three toads behind the temple cost half a millisecond in every picture on the shore. Such a kind is drawn only up to that distance, and dissolves over the last metres, so nobody sees it appear.
- **A slow screen isn't a slow game** (`src/quality.js`). Low power mode shows 30 pictures a second whatever there is to draw, and measured from here a slow game looks the same. So before the game gives up quality it leaves up to six turns of the screen undrawn. If the screen then turns faster, it was the game. Otherwise the quality stays and it never shows fewer than those 30. It asks at most every two minutes, and never in a fight.
- **What isn't needed to start is made on the title screen,** one piece per picture once the land is there: the food, bait and things of this island, on the ground and in your hand (`soon` in `src/survive/show.js` and `src/player/hands.js`).
- **Overdraw is measured, not guessed.** Leaves are many large see-through strokes on top of each other. That costs the graphics chip, and the time of the processor doesn't show it. `tools/layers.mjs` counts how many strokes lie on each pixel, and `perf --only layers` holds every zone at 92 on a pixel and 495 in the worst part of a picture. The user set that: no more layers than now. It counts once the detail has come to rest, since the same view gives up to 8% less before. What helped: strokes on a closed body such as a trunk aren't drawn on its far side (`shut` on a plant's layer), few wide leaves inside a crown instead of many, and short strokes. What lies wholly behind a thick trunk close to you is left out by the shader: `"hides"` in a plant's rule gives the radius nothing shows through and how high up. That took a sixth off the heaviest view.
- **Bark, rock and stone have a layer for when you stand right in front of them** (`reach` 5 to 9 m), or the wide strokes of a giant tree fill the picture as blurred lumps. It replaces the wide strokes (`inner` on their layer), and never lies on top of them. Trunks have `skinOf()` and `around()` in `src/world/bark.js` for it, in every zone. Palms use them with `rings`. Each of its strokes is a single splat: that has a sharp edge from close by, while a stroke of several is soft at its sides. A layer with `skin: true` stays until it would cover your hands (0.8 to 0.4 m), and draws only what faces you.
- **A stroke on leaning wood needs a way out that is square to the wood** (`square()` in `src/world/bark.js`). `Brush.stroke` takes away whatever part of a stroke's way points out of the surface, so with a level way out it stands upright, and leaning palms and branches had splinters.
- **What stands against the sky needs an edge too:** single splats for the far shape of a rock, and `underEdge()` in `src/world/land.js` for strokes on a steep place, which otherwise stand over the top of a cliff.
- **What only grows in one zone is painted late:** plants of zones with a place of their own wait until the first land is there, unless you wake up near them. Their code is named in `index.html`, so it loads along with everything else.
- **`.spz` models can be plants:** use a path such as `models/tree.spz` as the `kind` in `data/zones/`.

## How to add a zone

A zone is one data file, plus one module if data can't say it. `tests/made/marsh.json` and `marsh.js` are a small complete example that uses everything below. The tests build an island with it, the game doesn't.

1. **Name it** in `data/zones.json`. The first zone runs all round the island and shows wherever no other one lies. Later ones lie on top of earlier ones.
2. **Write `data/zones/<id>.json`:**
   - `name`, and `place`: `{ "around": radians along the coast from where you wake, away from the pond, "wide": radians, "inland": metres from the water where it begins, "soft": metres, half the width of its border }`. It ends 16 m before the temple.
   - `palette`: only the colours that differ from the shore's. Where no grass grows, `sand` shows inland too, so give it the colour of your ground.
   - `cover`: `{ "grass": 0 to 1, "rock": 0 to 1 }`, how much of the grass grows and how much ground is bare rock.
   - `air`: any of `mist`, `warm`, `middle`, `zenith` (colours), `mistReach` (metres) and `light` (three factors for hands, things and animals). It changes slowly at the border. `gloom` in there has the same for banks of thick mist or ash. The zone's module says where they lie.
   - `slow` and `thirst`: factors for walking and for the water bar, 1 is as usual.
   - `pools`: `[{ ahead, across, radius }]`, round water to drink from. `level` is optional.
   - `plants`: rules like the shore's. A kind may be one of the shore's, one of your own (step 3) or a `.spz` file. `placed` puts single plants at fixed spots. `shelf` keeps them on tidal rock, `tide` in its pools. `food` names what a plant bears. Whatever is `solid` also says how `wide` it is painted at size 1, up to the height of your eyes, roots and all (`tests/clear.test.mjs` measures it).
   - `totem`: `{ around, inland, gate }`, or `out`, metres from the middle of the island, instead of `inland`, with `gate` `"arch"`, `"own"` (step 3) or nothing. Each totem gets the next letter of the word in `data/quest.json`, so there can be four. The zone's floor, part and room go in that file too.
   - `animals`: `[{ kind, ahead, across, roam }]`.
   - `ahead` and `across` are metres from the middle of the zone, towards the temple and away from the pond. Only the first zone counts from where you wake.
3. **For its own shapes, add `"code": true` and `src/world/zones/<id>.js`.** Add its files to the `modulepreload` lines in `index.html`. The top of `src/world/zones.js` lists its parts: `ground` (height, streams, mud, soil, where plants grow, what hides you), `plants`, `far`, `paint` (anything else that is painted, and strokes that travel, as in a waterfall or steam) and `gate` (what stands around the totem). It runs in the workers too, so it may not import three.js. `plants` and `paint` belong in a second file, named by `late` (`jungle-late.js`): the page fetches that only near the zone or after the first land. Everything random comes from the seed and the place: use `land.fine()`, `land.patchNoise()` and `brush.random`.
4. **Reload the page once.** After that, all of it can be edited live.
5. **Check it:** `run.mjs test`, then `shots --only island`, `bot --only quest` and `perf`. A zone that isn't finished can be tried with `?also=<id>`, on this computer only, and with `ALSO=<id>` in front of a check. Splats count for the busiest view, so look at the row "most splats". A plant that is seen from everywhere (`reach` 1e4) costs the most: give it a coarse layer of 5 to 40 strokes and put the rest in layers with a short `reach`.
6. **Let it join.** Only a finished zone goes into `data/zones.json`, together with all of this:
   - its `<id>.js` in the `modulepreload` lines of `index.html`. Its late files arrive by themselves;
   - its floor and its part in `data/quest.json`. The carving of a floor's bait shows one floor earlier by itself, so it may only come together with the zone where that food grows;
   - a new `VERSION` in `src/save.js`, and a line in `HAD` in `src/world/rescue.js`: how many zones and totems the island had until then. The seed deals the letters anew when there is one more totem, and `rescue.js` gives an old map the letters that the same totems have now;
   - saves of the version before, in `tests/made/`: one before each step of the quest, and some with you and your things where the new zone lies. Then the tests that count floors, letters and parts;
   - more time for the knife (`quest.score` in `tuning.json`), if `tests/hands.test.mjs` says that it falls behind the lines of the longer map;
   - a stop on the route of `?test=perf`, which has to stay within 60 s.

A new sound of nature, or weather, is not part of a zone yet.

## Animals

- **A kind is a data file** in `data/animals/`: skeleton, flesh, what may vary, coats, moods, paces and moves. Its body plan and what it does all day are small modules that kinds can share (`src/animals/kinds.js`). A zone's file says which kinds live there.
- **What all bodies share is apart from what legs do:** moods, moves, looking around and drawing are in `rig.js`, and gaits and legs in `plans/four-legged.js`, so a bird doesn't carry a boar's code along.
- **The seed makes the animal** (`build.js`), in a worker: first the bones, then flesh as soft blobs, then discs laid on the skin of those blobs. Each disc is bent like the skin under it, so about 1,300 are enough for a smooth body.
- **The coat is a small 3D block of colour** that the skin cuts through (`coat.js`), measured along the body and each limb. That's why patterns run on across joints. Colours near the warning orange are refused.
- **Feet come first** (`plans/four-legged.js`). A foot on the ground stays at its spot in the world, and the body and legs follow. So nothing slides, at any size, speed or slope.
- **Moves are poses in the data file, laid over the walk.** Whoever starts an attack sets when it lands, how long the strike and the recovery take. The rules' clock runs it, not the picture's, so it can land on a beat.
- **The face is painted in the shader,** not made of discs, so it stays sharp and can change shape.
- **The fastest pictures of a strike stretch the head** along its path, by bending the line of sight. Moving the discs apart tore it.
- **Far animals cost less:** three levels of detail, and a new pose only every 2, 4 or 8 pictures.
- **Another one comes after a minute, out of your sight** (`lie()` in `animals.js`). On some islands you waited for a boar during half of the hunt.
- **No animal leaves its zone.** `me.mover` knows which one it lives in, and every way an animal moves asks it: wandering, flight, fights and bait. Bait in a zone where nothing eats it says so.
- **A gentle animal has no `fight` in its file.** The knife glances off, with a sound and one line of text, and nothing else happens. So hitting it is pointless without being cruel.
- **The sea turtle is found by its track** (`src/animals/behave/turtle.js`): a wide, slow line that begins near where you wake and ends where food grows. Its track is kept with it, in a few pieces. A save leaves its day out: after a reload it is back at its food.
- **The deer is about reading, not chasing** (`src/animals/behave/deer.js`). It always does the same: it lifts its head, turns its ears to you, listens for about a second, then bounds off. Running and coming from the front alarm it from further away, standing still and leaves from less far. Stand still at a distance, and it calms down. One line tells you once that it's faster and leaves a trail.
- **A deer has legs that leap:** `long` in a gait makes strides longer than legs reach, and only then feet let go of the ground (`plans/four-legged.js`). Antlers grow from numbers in its file (`antlers.js`), different for each one.
- **The panther is tense but fair** (`src/animals/behave/panther.js`, numbers under `stalk` in `tuning.json`). It creeps from cover to cover, a little closer each time. Each move makes leaves rustle on its side and fly up where it is, or drift in from the edge of the picture, so you notice it with the sound off too. Birds and insects fall silent. Look at it for about a second, and it slinks away for some minutes. Otherwise it growls, and 3 s later the pounce lands: the only fight that begins with a strike, `"ambush"` in its file. The view turns to it by itself.
- **Nothing hunts you while something else holds your attention** (`src/player/busy.js`, `settle()` in `animals.js`): fighting, reading, carving, eating, drinking, the map, the menu, indoors. Nor while your bait lies near, before you know how to fight, when you are nearly dead, for 25 s after waking or loading, or for 150 s after the last hunt.
- **An animal that hunts another** lists its kind under `"hunts"`. Shy ones listen for it as they listen for you, and run from it by the same rules. It never catches one, so nobody sees an animal torn apart, and no deer of yours is missing. You see it only from afar, since it doesn't hunt within 24 m of you.
- **Paws, shoulder blades and a long tail** make a body plan of their own, `plans/cat.js`, built on the four-legged one.
- **The giant toad is found by watching the water** (`src/animals/behave/toad.js`): rings, bubbles, and two eyes above it. Without its bait it dives before you are close and comes up in another pool. It is mostly mouth, warts and eyes, so its body plan (`plans/squat.js`) has folded legs that hop, a throat that swells and a tongue.
- **The crane shows what it will do** (`behave/crane.js`). It watches you from 12 m, opens its wings and calls at 6.6 m, and only fights if you stay. Step back, and it goes on fishing. Nobody needs it for the quest, so it is there for its own sake: to be watched, and as the first animal that flies. It takes fish from under a toad's nose (`src/animals/fish.js`), which is the one way the two meet. Neither ever hurts the other.
- **A flight is one curve, worked out before it starts** (`flight.js`): crouch, leap, climb, glide, brake, and the feet touch the ground in the very step in which it stops. `me.flight` holds it, `takeOff()` begins it, and a save only knows where it lands.
- **A bird's wing is four fans of feathers** (`plans/bird.js`), each feather laid flat once and then only turned between two bones. So folding a wing needs no new shape.
- **A beaten animal loses its colour,** is a line drawing for a moment and dissolves. All of that takes 2 s, so nobody waits for what it leaves.

## How to add an animal

An animal is one data file, plus one module if its body or its day is new. `tests/made/skipper.js` is a small complete example with another body plan. The tests let it live, the game doesn't.

1. **Copy `data/animals/boar.json`** to `data/animals/<kind>.json`, and list the kind under `animals` in its zone's file. Everything about it is in there: size, proportions, bones, flesh, coats, moods, moves, paces, bait and fights. `tests/beasts.test.mjs` says which moves and moods it needs.
2. **`"behaves"`** names how it spends its day: a function in `src/animals/behave/`. `boar` suits any animal that wanders, notices you and trots off. `you` is null while you are in the temple, and every state must cope with that: one error stops all animals.
3. **`"plan"`** names its body. `four-legged` does for most: leave out `hooves`, `mane`, `nose`, `jaw` or `tubes` if it has none, and give paws as flesh on the bones `frontHoof` and `backHoof`. Another body is one module in `src/animals/plans/`. The top of `src/animals/kinds.js` lists its parts: `Rig` (gaits and poses), `limbs`, `flesh` (paws), `skin` (feathers, a shell, webbed feet), `coats` (patterns) and `show`.
4. **A new plan or behaviour needs one line** in `src/animals/kinds.js`. Workers load it too, so it may not import three.js.
5. **`"leaves"`** is what a beaten one leaves, if not both `["leather", "meat"]`.
6. **`"over"`** says what it moves over: `"land"`, `"water"` if it swims as well, or `"air"`. A behaviour can change `me.at.over`, and `me.at.up`, its height above the ground in metres. Below 0 it dives or burrows. `"prints"` names the plant template of its trail, with two variants, if hoof prints don't fit.
   `"voice"` is how many semitones higher than a boar it sounds, and `"sheds"` which two colours of its coat hang in the air on its trail.
7. **For a body that isn't soft:** `shell` in the file says which flesh is hard, `gaits` replaces the four-legged ones, `coat.step` paints finer and `coat.ways` wears a palette in several ways. `turtle.json` uses all of them.
8. **Where it lives** stands in the zone's file: `den`, the number of a place the zone itself picks (`den(n)` in its code; keep three near the temple if its meat goes there), or `ahead` and `across`, or `around` and `inland` for one further along the coast, or `shelf`, the number of a rocky shelf. A behaviour with a `settle(state, …)` prepares a new one, for example with a first track. Animals keep off walls of rock: cliffs at the sea everywhere, and steep ground inside a zone's `blocks`.
   - `dives` in the animal's file lets it float, lurk with only its eyes out, or hide: three heights in metres. The zone's `ground.dives()` says where the pools for it are.
   - `says` names the sound that belongs to a move. `caps` closes the ends of short, thick limbs with skin, and `gapes` is a mouth as wide as the head.
   - What flies has `"plan": "bird"`, and its behaviour calls `takeOff()`. Its moves in the air pose the wings (`wings`, `beat`, `sweep`), the tail (`fan`) and the `legs`. They must not lift the body, because the flight does that.
9. **Check it:** `run.mjs test`, then `shots --only animals`, `perf --only animals`, and `?test=zoo&kind=<kind>` to look at it by hand.

**An attack pattern** is an entry under `fight.patterns` in the animal's file, counted in beats. `src/fight/score.js` explains each number, and `?test=rhythm` plays it. Each `move` must have `"attack": true`.

- `from`: how many of its kind you must have won against before it is used. Leave it out for the pattern of the first fight. A new one shows up second in the next fight.
- `ambush`, beside `patterns`, is how a fight begins if the animal jumps at you: `provoke('pounce')` in its behaviour.
- Give each pattern an opening `pose` of its own, so players can tell which one is coming.
- `past`: after a dodge the animal runs on past you for so many beats and comes back. The next beat needs about 3 beats of room.
- `half` in a fight changes it once, below that share of its health: a deep breath in which nothing can hit it, then another tempo and other patterns. Mark each pattern with `"half": 1` or `2`. The lizard can use the same.
- `reach` on a beat is a strike with a tongue: the body stays where it is. `"dive": true` on a pattern sends the animal into a pool first, and `out` is the leap back onto land.
- `soar` in a fight says how high and fast it flies up and how near it lands, and `"soar": true` on a pattern begins it from the air. With `first`, every fight begins like that.
- `tests/fight.test.mjs` fights every pattern by itself, at every size, on a phone at 30 fps. `shots --only tricks` shows the poses.

**A food** is an entry in `data/foods.json`, and `"food": "<name>"` on a plant rule in its zone's file. `grows.at` says where it hangs, in metres from the plant's foot. Only `palm` can bear it out of reach, with `"bears"`. A plant with food keeps clear of everything solid, as `wide` as that is painted. If its place is taken, it stands elsewhere in its own square of the grid, so there is as much food as the odds say, and its id stays.

- `shape`, `open` and `bait` are lists of parts, explained at the top of `src/survive/shapes.js`: limbs, plates, hair, beads, ribbons, stars. A part with `"bite": 2` is gone after the second bite. `grows.shape` is for what looks different while it grows, and `grows.flat` for what floats. `grows.turn` turns what lies in your hand so that it hangs right, and `grows.cut` needs the knife. `"level"` on the plant's rule keeps it off steep ground, or its fruit hangs out of reach.
- `hold.way` is `cup`, `grip` or `hang` (from thumb and finger). `hold.open` is another grip for the `open` shape. `tests/hands.test.mjs` tells you by how many millimetres it misses your fingers.
- `eat.moves` are the moments of eating. Known ones: `knock`, `split`, `scoop`, `sip`, `bite`, `pop`, `roll`, `chew`, `tear` (both hands pull it in two). A new one needs a movement in `doing.js` and an instrument of the same name. `bare`: no knife needed. `all`: nothing is left to throw away. `torn`: chopped into bait in your palm.
- `effect`: `{ "word": "Wader", "wades": true }`, and `lasts` if it isn't 90 seconds. The word shows below the water bar. What it does is read from `state.player.effect` where it matters: `wades` and `quick` (how much faster you run) in `walk.js`, `sharp` (how much wider every window is) in `src/fight/fights.js`, `sees` in `src/look/air.js`, `tough` (the share of a blow you still feel) in `src/fight/fight.js`, `drowsy` (how fast you still walk) in `walk.js` and `quenched` (how fast you get thirsty) in `src/survive/rules.js`. `says` is the one line about it.
- `grows.sound` is what you hear when it comes off its plant: `pull`, `puff`, `snaps`. `above` on a flat part keeps its underside clear of what lies below it.

## Fights

- **The rules know no browser** (`src/fight/fight.js`), so the tests can fight whole fights. Drawing, sound and the page only listen to `core.on('fight')`.
- **Attack patterns are data in the animal's file, counted in beats** (`src/fight/score.js` explains them). That gives every kind its own rhythm, and strikes off the beat or a new tempo halfway need no new code.
- **A press counts from the moment the finger touched,** worked out with `core.when()`. Freezes and slow motion are taken off the time that has passed, not off a picture. So an answer is judged the same at 30, 60 and 120 fps. A hit is undone if a press that was made in time arrives up to 0.12 s late.
- **The animal arrives on the beat,** not when it happens to reach you. It speeds up or slows down so that its snout touches you exactly then.
- **A hit at the wrong time bounces off.** It does half damage, and for 1.2 s hits hurt you three times as much. A right answer clears that. Nothing else holds you back: every tap swings, because a knife that refuses felt broken on a phone.
- **A swing takes 0.6 s, and no parry counts during it.** Only a dodge breaks it off. So attacking at the wrong time costs you the next parry, and hammering on the screen never wins. The tests try 96 rhythms.
- **On touch a tap attacks and a drag looks,** decided when the finger lifts. Telling swipes from drags by speed got in the way of turning the view.
- **What the left hand can do is a menu, opened with a double tap on the hand.** Buttons beside it covered the place where the left thumb walks. While it is open the other button goes, or the two lie over each other on a phone on its side.
- **Boars learn from each other.** The first has one pattern, and a new one comes after your first, second and fourth win. So the fight you must win for the quest stays easy, and later ones don't repeat it. Each animal counts once, and the number is saved for each kind (`state.won`).
- **Health and balance belong to the animal, not to the fight,** so a fight can break off and be picked up again.
- **Ring means parry, burst means dodge,** so shape says it as well as colour and sound. Both keep clear of the animal's eyes. When its head fills the screen, the burst moves up to the brow.
- **After a perfect dodge the view turns faster for a moment.** The animal rushes past, and without this the slow motion showed only grass.
- **The grass between you and the animal lies down,** and strokes close to your eyes fade, because on a phone they hid its face.
- **Marks and bars are drawn after the paper, all in one call** (`src/look/marks.js`), so they stay sharp at every quality level.
- **The practice is the first real fight.** Time stands still at each warning until you press the right thing. It can be skipped, and the pause menu lists the controls.

## Survival

- **The left hand is `state.hands.left`: null or one thing,** `{ kind, of }`. Every rule about it is a plain function in `src/survive/rules.js`, so the tests can try any order of actions.
- **Foods are data** (`data/foods.json`): shape, colours, how it is held, what it heals, and the moments of eating it. Leather, meat and bait are in `data/things.json`. A new food needs a line there and a plant that carries it, no code. The same list of simple limbs draws a thing in your hand, on the ground and on its plant.
- **Leather and map are one sheet** (`src/quest/hide.js`), held, bent and torn the same. So leather already looks like the map it will be, and scoring it changes nothing but the lines. Before, both were rolls, which looked like a tube.
- **The thumb is short:** laid along the hand, its tip reaches the middle of the index finger's first bone. A longer one looked awkward in every pose.
- **Each movement of the hands is a list of moments in time** (`src/player/doing.js`), and the rules, sounds and splashes follow the same clock. `core.on('did')` tells all of them, by the names in the data.
- **Hands and head sway together** (`gait()` in `src/player/walk.js`), from one smooth pace that doesn't depend on the frame rate, and the camera's place is worked out before the hands follow it. Otherwise the map jumped up and down while you walked. `tests/steady.test.mjs` limits how fast anything you hold may change its speed on the screen.
- **Hands follow the elbow.** While the knife works, code gives only the blade's direction. The hand turns around the blade until it goes on straight from the forearm, so the wrist looks natural on any screen, and the sleeve leaves the picture by the shortest way.
- **Two cupped hands are one bowl** (`CUPPED` in `doing.js`), moved and tilted as a whole. Moved one by one, their fingers crossed and left holes. They turn over out of sight.
- **A dropped thing gets its resting place at once** (`src/survive/ground.js`), from the shape of the land. Nothing rolls, sinks or is simulated, so it lies in the same place after a reload.
- **Only one effect at a time, and a food without one leaves it alone.** Star kelp heals most and dries you out, so it goes well before a fight at a pond, with Wader still running. An effect never adds up, ends when you die, and is saved.
- **You feel an effect with every sense:** two notes and spray when it starts, spray at both sides while you run through water, one soft note when it ends.
- **Quick is wind at the edges of the picture and a slightly wider view,** only while you run. **Sharp** draws a thin ring with a glint and rings like a glass, but only on an answer that wouldn't have counted, or not as perfect, without it. So you see it help, and a plain parry looks as always.
- **The jungle's foods are opened in three ways:** flame fruit is split, a cacao pod is cut off its trunk with the knife and cracked, a night fig is torn in two with both hands while the knife is at your belt. Each half is eaten from the hand that holds it.
- **The night fig tree is pale and blue-black** in a green forest, because the quest needs its fruit. One always stands near the jungle's totem. Its plants are in `src/world/zones/jungle-foods.js`.
- **Two of the marsh's foods are bargains, not gifts.** A mooncap heals most of all and leaves you slow and heavy for half a minute, and it is what the toad wants. So you decide whether to eat it or to use it. A lotus root heals little and takes a quarter off every blow, and a reed heart halves your thirst for three minutes. Each is felt in the hands, the steps, the sound and the edges of the picture.
- **Shore foods grow where the tide leaves pools** (`"shelf"` and `"tide"` on a plant rule), about as many plants of each on every island, so a walk along the coast has a reason. They are pulled off by hand, so they work before you have the knife.
- **A fruit on its plant is offered only if it is roughly in the picture,** up to 20 degrees past its edge. Before, a button could name a fig you had your back to. Water and what lies on the ground are offered as before.
- **A small star of light marks ripe food and dropped things,** never orange. Coconuts hang low, on young palms, so there is food before you have the knife.
- **Tall palms give their coconuts to the knife,** with two blows against the trunk. The nut only leaves the palm when it lands in your hand, so breaking off never costs one. The trunk you stand at stays solid, while other plants close to your eyes fade.
- **Water is offered all around the pond,** not only where you look at it. From the shore you walk to the water first (`src/survive/shore.js`), or you would drink out of the dirt. In the water you drink where you stand.
- **Hints teach once** (`src/ui/teach.js`). Each is shown once per player, goes when you have done it, and waits for a quiet moment. What was taught is kept in the settings, not in the island's save.
- **There is one map.** `mapExists()` in `src/quest/rules.js` decides it, and `src/quest/where.js` says where it lies. A second map confused people, and leather has no other use, so animals stop leaving it.
- **Low health and thirst show at the edges of the picture:** torn paper for hits, cracked earth when you are dry.

## The quest

- **The quest is plain rules** (`src/quest/rules.js`) over one small object in the save. The sentence of the `?` is worked out from it each time and never stored, so no order of doing things can lead it astray. `tests/quest.test.mjs` plays thousands of random games and always finds a way to the end.
- **All of it is data:** `data/quest.json` holds every sentence, floor, part and look of a room, and the zones say which totems there are. The door's slots, the map, the altar and the `?` read the same lists.
- **The temple's door gives the map its reason.** It asks for a word and shows where its letters are, so you copy its map onto leather. That works only in front of it.
- **The door is drawn from the same lines as the map** (`src/quest/chart.js`, `door.js`), so what you copy is what you see. The knife follows those lines, in the leather and in the stone.
- **Behind the closed door there is nothing.** The rooms are made when the last letter is on the map. Until then nobody can see or reach them (`tests/play.test.mjs` tries).
- **Whatever can be read in the world can be read as text too,** with a button. The `?`, bars and hands may lie over a stone, but not over that text. While you look at writing, your hands and the button sink out of the way, and other lines wait.
- **Nothing the quest needs can be lost.** The map stays where it fell and the game says where. Lost machine parts turn up in their niche.
- **A floor's look is data too** (`"looks"` in `data/quest.json`): colours, shafts of light, moss, roots, channels, and for a ruined room `breaks` (holes in the walls with cables behind, `side` 0 is the wall with the writing), `broken` pillars, `cracks` and `wires`. What the room is about should be seen at once from the foot of the stairs, so put it beside the writing.
- **Floor 3 is poured concrete with one tube that still burns** (`"screens"` in `"looks"`, built by `src/world/fittings.js`): banks of dead screens (`screens`, with `gone` and `cracked` ones), clocks that stopped at the same minute (`clocks`, `clock`), and tubes of light (`tubes`). `poured` makes the walls concrete, with the marks of the boards. The light of a tube reaches every corner through a fourth number in `lit`, so it falls on walls, writing and hands alike (`lamp` is its colour). What something is made of is a number too: `KIND` in `src/world/surfaces.js`.
- **The tube flickers, but never more than three times in a second,** since flashing light can harm. `burning()` says how bright it is, `tests/inside.test.mjs` watches it for an hour, and it burns steadily if the device asks for less motion.
- **Whoever comes down the stairs sees the writing first.** On floors 3 and 4 the pillars stand two metres further in, or one of them covers it.
- **A bait's carving is drawn from the animal's own bones** (`src/quest/carvings.js`). An animal that eats in its own way shows that: the toad reaches for the mushroom with its tongue. Food that isn't cut open is drawn whole.
- **A thing can be listened to:** `listen` in `data/things.json` says how long you hold it to your ear, and when it speaks. Its line is shown as text too.
- **Owl brightens rooms too,** by one number (`owl`) that every shader of the temple knows. A dark floor stays readable without it.
- **A machine part** is a thing in `data/things.json` and a line in `"parts"`. A flat one needs `"out"`, or it lies inside the wall of its niche.

## Bait and flight

- **Which food lures an animal is one line in its file** (`"bait"`), and `"flees"` in its fight says below which share of its health it breaks off. `src/animals/lure.js` and `flee.js` do the rest for every kind.
- **The bait leads, not the animal:** one bait calls one animal, and whoever is called keeps it until it has eaten, is attacked or can't get there. So two never crowd around one bait.
- **Animals find their way before they set off** (`way.js`), a few cells in each step, so they never get stuck and the picture never waits.
- **A shy kind (`"shy"` in its fight) always gets away without its bait,** 46 to 70 m far and never more than 105 m from where it was born, so it is never gone for good. It settles, and its trail stays for five minutes or until you find it. Cornered, it plays one pattern and is off again. With its bait it stays to the end. The toad and the lizard use the same. If you walk away from its fight, it only trots after you (`"after"`) and lets go: it is much faster than you, so a run would never end.
- **Every kind is a bit harder by tempo and staying power, not by harder hits.** `"steady"` in a fight says how much more it takes to stun it. A bot that is right 7 times of 10 loses 14% health to a boar, 19% to a deer, 22% to a panther and 33% to a giant toad. A crane, which nobody has to fight, takes 17%.
- **An animal on the run can't be hit** until it stops. It is a little faster than you, so there is a reason to follow the trail.
- **Trails are kept with the animal,** as points, and painted from them (`trail.js`). They fade once you have found it.

## Saving

- **A save is the seed and what has changed** (`src/save.js`), under 9,000 letters, for the last three islands. No drawing or shape is saved. Numbers are rounded, those of a trail to 10 cm.
- **When a version moves what stands on the island, raise `VERSION`** and say in `src/world/rescue.js` what has to follow. Let the version before write saves at every step of the quest into `tests/made/` first, so the tests load real ones.
- **Nothing in a save is trusted.** Each value is checked by itself, so a damaged one costs only itself. A save that can't be used is set aside under another name, and the game starts anew.
- **A reload always leads to the first screen, never into a fight.** Dying is saved too, so reloading saves nobody.

## Sound

- **Code makes every sound** (`src/sound/instruments.js`), in a worker, so nothing is downloaded.
- **Sounds are planned on the sound card's clock,** 0.16 s ahead, and planned again at each freeze or change of pace. That way drums land with the strikes even when a picture is late.
- It starts with the first touch or key, as browsers demand, and sleeps in the menus. Every fight can be won without it.

## Look

- **No text under 14 px and no button under 44 px to press,** though buttons on phones look smaller than that: what you can press reaches a little further than what you see. `bot --only sizes` measures it.
- **The menus follow light and dark mode, the painting doesn't.** The time of day will decide how bright the island is.
- **The paper's bare edge is wide on the first screen and almost gone in play,** so it frames the title without costing view.
- **Orange stays out of the world.** It's kept for warnings and the main button.

## Phones

- **The canvas never changes size to change quality,** since that leaks memory in Safari. The game draws into part of a fixed buffer.
- **Quality gives up sharpness first, then splats, then far plants.** If the lowest level can't hold 60 fps, it settles at an even 30.
- **A page that closed without warning starts one level lower,** since that is how Safari reports too much memory: not at all.
