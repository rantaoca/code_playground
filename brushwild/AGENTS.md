# Brushwild

A first-person island survival game, painted with Gaussian splats. `PLAN.md` holds the plan, its progress and what each step learned. This file holds the design decisions.

## Commands

- `node brushwild/dev.mjs` runs the game with live editing, on this computer only.
- `node brushwild/tools/run.mjs test|shots|bot|perf|live|serve` runs the checks. Pictures go to `.out/`, which git ignores.
- `?seed=` picks the island, `?debug` shows the numbers, `?quality=1` to `9` holds a quality level, `?test=perf` is the speed test for a real phone, `?test=zoo` shows every kind of animal, and `?test=charge` sends one running at you.
- `shots --only island` or `--only animals` takes half of the pictures, and `--only twenty,moods` takes some by name.

## Structure

- **No build step.** The page loads `src/` as it is, and the libraries from `vendor/`, so GitHub Pages can serve the folder. Nothing loads from outside it.
- **Everything is a module that `src/core.js` can swap while the game runs.** A module is `{ name, order, after, start(core) }`. `after` lists the modules it builds on, so they restart in the right order. If a new version fails, the last working one comes back and the error shows on screen.
- **What must survive a swap lives in `core.state`,** as plain data. Services for other modules, such as the scene, go in `core.shared`.
- **Numbers live in `tuning.json` and `data/`,** not in code, so they can be edited live.
- **The game runs in fixed steps of 1/120 s** and draws in between, so walking and fighting feel the same at 30 and 120 fps.
- **Game code asks for actions, never keys.** Touch, keyboard and controller each turn into the same actions in `src/input/`.
- **Live editing isn't in the page.** `dev.mjs` adds it when it serves the page, so the public site has no trace of it.

## The world

- **Everything comes from the seed and a position,** never from the order things load in. That's why the same seed gives the same island, and why workers can paint any piece at any time.
- **One painter draws all splats** (`src/look/painter.js`): one texture holds them, and plants share their splats. One object with one sort keeps the main thread free.
- **Our own level of detail, not Spark's.** Each stroke fades in at a distance fixed by its place in the list, so it depends only on where you stand, and nothing pops. `PLAN.md` has the comparison. The distance shrinks or grows slowly to stay in the splat budget, counted for the busiest direction, so turning around changes nothing.
- **Strokes, not dots.** A stroke is 3 to 10 stretched splats. Big washes come first, so far away you see the same painting with fewer strokes.
- **Hands and animals are solid discs with ink outlines** (`src/look/figures.js`), drawn with depth so splats can pass in front of them. Light and depth come from the limb a disc belongs to, not from the disc, or neighbouring discs disagree and edges turn ragged. The ink line is found in the finished picture of all figures, so it is equally thick around everything. Far away it takes the animal's own colour, or a small animal would be all line.
- **The ground lies a little deeper than it looks.** A splat has one depth, that of its middle, so wide strokes of ground would cover feet. The shader pushes land away from you along the line of sight and enlarges it to match, which looks the same.
- **`.spz` models can be plants:** use a path such as `models/tree.spz` as the `kind` in `data/zones/`.

## Animals

- **A kind is a data file** in `data/animals/`: skeleton, flesh, what may vary, coats, moods, paces and moves. A small module in `src/animals/behave/` says what it does all day. A zone's file says which kinds live there.
- **The seed makes the animal** (`build.js`), in a worker: first the bones, then flesh as soft blobs, then discs laid on the skin of those blobs. Each disc is bent like the skin under it, so about 1,300 are enough for a smooth body.
- **The coat is a small 3D block of colour** that the skin cuts through (`coat.js`), measured along the body and each limb. That's why patterns run on across joints. Colours near the warning orange are refused.
- **Feet come first** (`rig.js`). A foot on the ground stays at its spot in the world, and the body and legs follow. So nothing slides, at any size, speed or slope.
- **Moves are poses in the data file, laid over the walk.** Whoever starts an attack sets when it lands, how long the strike and the recovery take. The rules' clock runs it, not the picture's, so it can land on a beat.
- **The face is painted in the shader,** not made of discs, so it stays sharp and can change shape.
- **The fastest pictures of a strike stretch the head** along its path, by bending the line of sight. Moving the discs apart tore it.
- **Far animals cost less:** three levels of detail, and a new pose only every 2, 4 or 8 pictures.
- **A beaten animal loses its colour** and stays as a line drawing.

## Look

- **The menus follow light and dark mode, the painting doesn't.** The time of day will decide how bright the island is.
- **The paper's bare edge is wide on the first screen and almost gone in play,** so it frames the title without costing view.
- **Orange stays out of the world.** It's kept for warnings and the main button.

## Phones

- **The canvas never changes size to change quality,** since that leaks memory in Safari. The game draws into part of a fixed buffer.
- **Quality gives up sharpness first, then splats, then far plants.** If the lowest level can't hold 60 fps, it settles at an even 30.
- **A page that closed without warning starts one level lower,** since that is how Safari reports too much memory: not at all.
