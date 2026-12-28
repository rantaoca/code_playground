# Brushwild: the plan

Spoilers: “The story”, near the end, gives away the whole ending.

## What works here

Checked on December 26, 2026 in a cloud session in Auto mode. Run every command from the repo root, exactly as written.

| Action | Command | Result |
| --- | --- | --- |
| Commit and push | `git add brushwild && git commit -qF - <<'E'` … `E`, then `git push -u origin brushwild` | works |
| Pull request (the lead only) | `gh api -X PATCH repos/rantaoca/code_playground/pulls/11 -F body=@FILE`. Comments: `gh api repos/rantaoca/code_playground/issues/11/comments` | works |
| Libraries | Vendored in `brushwild/vendor/`: Spark 2.5.0, three.js 0.180.0. More three.js add-ons can be copied from `node_modules/three/examples/jsm/`. If `node_modules` is gone: `cd brushwild && npm ci` | works |
| Files | Create, edit, rename and delete in `brushwild/`. Edit the root `index.html` (its card only). Temporary folders with `mktemp -d` | works |
| Tests | `node brushwild/tools/run.mjs test` | works |
| Type check | Part of the test command once `brushwild/src/` exists: put game code there. It reads plain JavaScript with the three.js and Spark types | works |
| Compare two screenshots | `difference(a, b)` in `brushwild/tools/pictures.mjs`, for shimmer and unwanted changes | works |
| Spark's guides, examples and source | `/home/user/sparkjsdev/spark/` (`docs/docs/`, `examples/`, `src/`), version 2.5.0, for reading only. If it is gone, don't fetch it again: read `brushwild/node_modules/@sparkjsdev/spark/dist/` | works |
| Screenshots | `node brushwild/tools/run.mjs shots`, then look at the PNGs in `brushwild/.out/` | works |
| Bot | `node brushwild/tools/run.mjs bot` | works |
| Speed, memory, download | `node brushwild/tools/run.mjs perf` | works |
| Strips of pictures of a movement | `node brushwild/tools/run.mjs film fight` | works |
| Local server | `node brushwild/tools/run.mjs serve` in the background. Stop it with `kill $(cat brushwild/.out/serve.pid)` | works |
| A program started by the server | `child_process.spawn` inside the server | works |
| Long jobs | Any command in the background, 3 minutes tried | works |
| Browser | `/usr/bin/google-chrome` through `playwright-core`, with the flags in `brushwild/tools/browser.mjs`. Splats, WebAssembly, workers, storage, sound, touch, mouse and keys | works |
| Controller | Headless Chrome has none, so `openPage(…, { pad: true })` puts a stand-in behind `navigator.getGamepads()` | fallback |
| Subagent | One at a time, with a follow-up message | works |

## Progress

### Stage 1

- [x] Step 1: Walk around
- [x] Step 2: One animal
- [x] Step 3: One fight
- [x] Step 4: One way to survive
- [x] Step 5: One quest, start to finish
- [x] Step 6: Make the small game good
- [x] Step 7: Prompt Claude inside the game

### Stage 2

- [x] Step 8: Shore, completed
- [x] Step 9: Jungle
- [x] Step 10: Marsh
- [ ] Step 11: Volcano

### Stage 3

- [ ] Step 12: The story’s ending
- [ ] Step 13: Play it start to finish

## Learned

Kept short: what a later step needs and can't see at once in the code. How to add a zone, an animal, an attack pattern or a food is in `AGENTS.md`, with a guide for each.

**Checking**

- Never wait for a fixed time. Run a check in the foreground if it takes under 2 minutes. Otherwise start it in the background, or look for its last line every 2 to 3 seconds and stop at once. About 80 minutes of step 9 went into pauses.
- Every wait ends after about 1.5 times what the check usually takes. Then find out why, instead of waiting again.
- Do something useful meanwhile, such as writing code or the plan's text. Only a speed measurement needs the computer to itself.
- Old against new: measure two pairs, and a third only if they disagree. Measure only the rows a change can affect, and never the same code twice.
- Between changes, run only the test files the change can break, and independent checks at the same time. Run everything once at the end. If something fails there, repeat that check and those the fix can affect.
- `film` makes sheets of small pictures of anything that moves: `film eat,fight --size phone,side --every 0.15`, or `film play --minutes 8 --every 6` for a whole game with all its hints. The top of `tools/film.mjs` has the scenes and options. Look at whole movements this way: most faults with hands, maps and doors never showed in a single picture.
- `bot --only quest` takes about 15 minutes since step 10. Run it alone: next to `shots` its taps ran out of time, and the five games counted minutes in which the computer only waited for land and animals.
- `bot --only sizes` plays the whole game at three sizes in 20 seconds and measures every text and button: too small, cut off, under the notch, or lying over another one.
- `shots` takes 11 minutes and no part of it more than 6. Take a part while you work, `--only card` after a change to the first screen, and `--only holes` after a change to how skin is made. Reduce `screenshot.png` to 256 colours with Pillow.
- `test` takes under 2 minutes with 4 processors. It once took 8, most of it for nothing: animals in tests had a skin nobody saw, far animals were asked for their size at every step, and the land was looked at before the dice. `node --cpu-prof --cpu-prof-dir=<folder> tests/x.test.mjs` shows where a test spends its time.
- `live` checks live editing, falling and rising quality and a lost graphics context, in about 20 seconds. Run `live` and `prompt` with nothing beside them. Next to other work each of them fails about every third time, before the last changes of step 9 as well: Chrome then hands out the mouse late or not at all, and a wait of 30 seconds runs out.
- Drawn pictures are the only slow part, 0.3 to 1.5 seconds each. Checks open the game with `openGame()`, move with `place()` and `settle()`, which loads and moves without drawing. Take pictures of animals on a plain background where you can. `core.get('zoo').pose([…])` holds any pose.
- A check that waits for a change starts watching before it causes the change, and has a time limit. On a busy computer the change is there first, and one check then waited for ever.
- Animals far away sleep and have no body (`rig`). To wait until all that count are there, use `core.get('animals').pending`.
- A tool with its own clock must also set `core.now = () => core.lastTime`, and wait for `core.get('scenery').ready` after a jump, because workers build in real time.
- `tests/life.mjs` gives you a real island with animals and without a browser, about 200 times faster than real time. `tools/stay.mjs` holds the tester that plays, with a person's limits. Chrome's touch simulation can't lift one finger while another stays down.
- The computer that runs the checks changes its speed from hour to hour, by more than twice. Run `perf` with nothing else going on, and compare its first line, the time for a fixed sum, before you compare two runs: 3.9 to 4.4 ms on an ordinary hour. If a row is over, measure old and new in turns (`git archive` puts an old version in another folder) before you change anything.

**Drawing**

- 60,000 to 130,000 splats are always drawn, whatever the quality: the temple, the horizon, the sea and distant trees. Every zone adds to that. Near 150,000 the lowest quality level stops working.
- When the painter runs out of room, land goes missing without an error. `?debug` then shows FULL, and `perf` fails.
- The number of drawn splats is known a few frames late. Whatever reacts to it must know the settings it was counted with.
- Wide strokes look blurry up close. Give a coarse layer `inner`, so that it gives way to a fine one as you come near. No stroke is drawn larger than `maxPixelRadius` in `look.js`, so paint what you stand right in front of in short pieces.
- Strokes on steep rock must not stick out over its edge, or they stand in the air when you look from behind.
- Code is slowest in its first second. Work that begins in play should be spread over several pictures.
- `main.js` starts the workers before the libraries are there. It may not import three.js or Spark, and neither may anything it imports, or the start takes 3 seconds longer.

**Hands, things and places**

- To hold something new: build it from `FigureShape.limb()`, add its `object` to `core.shared.figures`, and give the hand a pose (`POSES` in `src/player/hands.js`). `tests/hands.test.mjs` measures fingers against things, holes, wrists and sleeves at every moment, on three shapes of screen.
- To let people do something at a place: `core.get('things').add({ targets(offer) { … } })`. `offer(what, x, z, reach, { label, act, holds, gain })` puts a button on the screen. `holds: true` makes it one you hold, and `gain` lets something large win against a thing at your feet.
- `core.get('things')` also gives `lay()`, `plants`, `grown(id)`, `near` and `nameOf()`. `core.on('did', …)` hears every small moment. Eating moments (`moves` in the food's file) are heard by name, so `"bite"` needs an instrument called `bite`. A food's `effect` ends up in `state.player.effect`, and `did` says `effect` and `faded`.
- Things are built once and copied for as many as can be seen at a time (`Copies`). Working out every copy by itself cost 0.5 s at the start.
- To save something new: add it to `pack()` and `unpack()` in `src/save.js`, and call `core.emit('changed')` when it changes.
- To add a sound: write it in `src/sound/instruments.js` and call `core.get('sound').play(name, { side, pitch, loud })`. Animals share the boar's voice, higher or lower (`voice`), and `says` in an animal's file gives a move a sound of its own, such as a croak or a crane's call.
- All three sheets (leather, map in the hand, map on the altar) share one shape. Never change its `drawRange`: once, that made the map vanish from the hand.

**Animals and fights**

- `core.get('animals')` gives `list`, `add()` and `remove()`. Each animal has `go()`, `stop()`, `face()`, `watch()`, `mood()`, `play()` and `flee()`. `rig.point(bone, [x, y, z])` tells where a spot on its body is.
- `core.get('fight').begin(animal, { only: 'a pattern', gentle: true, practice: false })` starts a fight, and `now.end('away')` breaks it off. `core.on('fight', ({ name, detail, foe }) => …)` hears all of it.
- `fight.setTempo()` changes the tempo from the next beat. Which patterns an animal knows depends on how many of its kind you have won against (`state.won`, and `from` in the pattern). `half` in a fight changes tempo and patterns once, below that share of its health.
- In tall grass a small boar 5 m away is mostly hidden. In a fight the grass between you lies down, outside of fights it doesn't.

**The temple**

- To add a zone to the quest: its `totem`, and its floor, part and room in `data/quest.json`. Door, map, altar, niches, sockets and the `?` follow. `tests/quest.test.mjs` plays a made-up quest with four of everything, and `tests/inside.test.mjs` walks through four floors.
- `src/world/inside.js` says where everything is, in the temple's own directions: `u` to the side, `v` towards the entrance. A new room is only numbers there. Two surfaces in the same place flicker.

**Hunting for the part** takes most of the game: about 112 seconds of play for each beaten boar, nearly three quarters of them in fights and healing. That follows from the odds and from boars that flee at half health, and both stay. What was wasted was the wait for a new boar: 29 seconds each, now 4.

## Decisions

- Asked for by the user: push to the pull request after every step, and keep the home page card linking to the game.
- Asked for by the user in step 3: the knife's blade cut through the thumb, 8 mm deep. Of the two fixes they suggested, both are used. The tip leans 10° further away from you, and the thumb turns wider at its base. Opening the thumb alone made it stick out in the air, so it now also wraps around the handle below the guard. The blade stays 5.6 mm away from it in every pose, which `tests/hands.test.mjs` measures.
- Step 1: our own level of detail instead of Spark's, which this plan asks for. Strokes fade in by distance in the shader that places them (`src/look/shaders/paint.glsl`). Reasons: land arrives in pieces, plants share their splats and sway, and Spark needs a prepared tree for each model, which took about 1 second for 230,000 to 510,000 splats here. A small test with the same strokes did not show Spark's to be worse: both were steady (0.00% of the picture changed per 2 cm step with Spark's, 0.06% with ours). That test lost some strokes in the conversion, so it can't settle which looks better. Try Spark's again if ours is too slow on the real phone.
- Step 1: the island is the same in light and dark mode. Only the menus follow the setting.
- Step 1: the knife lies about 5 m ahead of where you wake, on the way inland, with a small glint so it can be found.
- Step 1: the main thread is measured without drawing calls, on a walk, and again with them while turning. The budget of 8 ms applied to both averages, until the user set 12 ms for the second one. Single frames go over it while land loads.
- Step 1: the splat limit is held for the busiest direction around you, not only for what you see. So strokes don't come and go as you turn. A very fast half turn can still go over the starting level's 300,000 for a moment.
- Step 2: three boars live on the shore. They stay near their home, watch you from 10 m, and walk away when you come closer than about 4 m.
- Step 2: animals don't use the hands' way of drawing. Limbs with straight sides looked like a toy, so animals got a skin that is bent like the body under it.
- Step 2: sizes come out between 0.7 and 1.5, most of them near 1.
- Step 3: a boar fights if you hit it, or if you keep following it after it has warned you. Before you hold the knife, none of them does. Only one fights at a time. One you have let go is never angry by itself again.
- Step 3: a parry counts within 300 ms and is perfect within 130 ms, a dodge within 360 and 150 ms. Touch gets 1.2 times as much, relaxed timing 1.6 times. Most of each window lies before the strike.
- Step 5: nothing blocks the knife after a hit at the wrong time any more. So that attacking without looking still never wins, hits hurt three times as much while you are exposed (1.2 s, before: twice, 2 s), and a boar has 9 health instead of 6. 48 rhythms of attacking, with and without a parry in between, all lose with at least 22% of the boar left. Answering well still wins after two patterns.
- Step 5: being hit still makes you reel for 0.45 s, or 1.2 s after a charge, and you can't attack during that.
- Step 3: if you answer none of a pattern's strikes, the opening after it is shorter and allows one hit.
- Step 3: the practice is the first real fight, so it needs no place of its own. Nothing hurts until it is over.
- Step 3: M mutes on a keyboard. A controller mutes with Y in the pause menu, and Y skips the practice.
- Asked for by the user: food can be made into bait. The design is in “Bait”, under “Survival and hands”. Calls made by the lead: only the four temple animals have a bait, since the temple never asks for the others. Dropping bait is how you lay it, so there is one new button and not two. Each bait’s food grows in its animal’s own zone, so a half-finished island always works.
- Drafts of the seven other animals and of the jungle, marsh and volcano were started early at the user’s request, then paused by the user. They are unfinished, unchecked and outside this repo. The lead hands each one over at its step, if it is good enough. Until then, build in the planned order and don’t look for them.
- Step 4: eating starts with a press, not by holding the button for a moment. The 2 to 3 seconds of eating are already a risk. The same button or a dodge breaks it off, and nothing is lost.
- Step 4: attack and parry don't work while both hands are busy. Dodging does, so you are never helpless.
- Step 5: coconuts hang on low, young palms, because you need food before you have the knife. A bit less than half of the tall palms carry a cluster under the crown too.
- Step 4: a boar breaks off in the instant a blow takes it below half health, not at the end of the opening. It runs a little faster than you, and can't be hit until it stops.
- Step 4: after eating, a boar stays unafraid for about a minute. Hit it in that time and it won't run at all.
- Step 4: bait on water or a cliff calls nobody, and the game says “No animal can get to it there.” It doesn't say anything about which animal.
- Step 4: the last three islands are saved. “A different island” asks a second time if you have begun one.
- Step 4: after a reload you come back to the first screen, not to the pause menu. It says “Keep going” and that your island is as you left it.
- Step 4: dying while the page closes counts too. You wake on the beach, as you would have.
- Asked for by the user in step 5: a closed door that asks for a word, so that the map has a reason. An X for each totem, no other marks, and the map lies upright on the altar.
- Step 5, the door: it sinks into the ground behind the frame, so nothing swings into your way. It is darker than the porch, or it looked like one more wall from the beach. Copying the map takes as long as you hold the button, and what is cut stays if you let go. To cut a letter you are walked to its slot first.
- Step 5, the door: the rooms are made ready only when all letters are on the map, so the inside costs nothing before. That the door is open is saved by itself: another zone with a new letter never closes it again.
- Step 5: while only one floor exists, the machine stands in a room right below it. Its slab opens once the last wall has been read.
- Step 5: the altar takes meat before the map, one piece at a time. The `?` still names the map first.
- Step 5: after you have seen a bait carving, the `?` adds the food: “Bring boar meat to the altar: 1 of 3. Bait: coconut.”
- Step 5: the placeholder ending comes when the machine has run for about 4 seconds: “The end, for now.” and “Keep playing”. Nothing changes after that.
- Step 5: a part that you put in its niche also lies on the workbench below, and can be taken from both. A part left lying or lost by dying turns up in its niche.
- Asked for by the user in step 5: one map, hints that come once, drinking and healing taught when they are needed, walking to the water before you drink, sharp edges inside the temple, and a map that hangs still while you walk.
- Step 5: the walls, floors, steps, frames and the altar are solid shapes with painted stone on them, not splats. Splats have no edge and only one depth each, so wide strokes faded out at corners, flickered against carvings and reached out of the door. The brush marks, joints, chips and moss are painted in the shader, and ink runs along the edges. Splats still paint what is loose: moss, roots, rubble, dust, and light. The plan's rule about modelled meshes is about drawing things by hand elsewhere: code makes all of these shapes.
- Step 6: a beaten boar is replaced after 60 s instead of 150 s, once you are more than 18 m from its home and can't see it appear. On one of four test islands nearly half of the hunt was waiting for a boar. The odds for the part haven't changed.
- Step 6: on a phone, the button on the right goes while the left hand's menu is open. On its side, the two lay over each other. Tapping elsewhere closes the menu, as before.
- Step 6: the word after a missed parry stands a little higher, since the button for something near you can show in a fight too.
- Step 6: the pause menu lists walking and looking too, since the hint for them shows only once.
- Step 6: the game starts to paint the first land before its libraries have arrived.
- Step 6: palms, trees, rocks and bushes got sharper strokes close up. Only the nearest ones show them, so they cost hardly any drawing.
- Step 6: the made-up zone and bird that prove the guides stay in `tests/made/`, as examples to copy from. The game never loads them.
- Step 6: a later zone is a soft-edged sector between beach and temple, laid over the first one. The beach runs all round. A zone may also reach the water, with `"inland": 0`.
- Step 7: the real `claude` tool was never run, not even for its help. Everything was checked with a stand-in (`tests/made/standin.mjs`). These options were written from memory and are **unchecked**: `-p`, `--output-format stream-json`, `--verbose`, `--tools`, `--allowedTools` and `--disallowedTools` with rules such as `Edit(./src/**)`, `--permission-mode default`, `--strict-mcp-config` and `--resume`. So are the lines it prints and its error messages. All of it stands at the top of `dev/prompt.mjs`.
- Step 7: the tool may edit only `src/`, `data/`, `tuning.json` and `index.html`, not the whole folder. The rest contains code or settings that run on the computer itself.
- Step 7: the keys are T (tell), U (undo) and B (back). They were free, and `dev.mjs` prints them when it starts.
- Step 7: the replay goes back to the last pause at most. A pause is a cut, since nothing is recorded in it.
- Step 7: the check is a command of its own, `run.mjs prompt`, and takes about half a minute.
- Step 7: changed timing numbers now count at once, also in a fight that has already begun. Before, they needed a reload.
- Step 8: you wake at the end of a deep bay, about 140 m from the middle, instead of on the outer coast 400 m away. The user liked the pace of the small island, and with a straight coast every way of the quest would have been three to four times as long. You run at the same speed.
- Step 8: a dropped map is described by what there is only one of. With 20 ponds, "near a pond" alone would not help, so it adds how many steps it is from the temple, the totem or where you woke up.
- Step 8: how long the ways of the quest take, on five islands: from where you wake to the door 19 s (100 m, before 12 to 17 s), to the totem 15 to 19 s (before about 14), from the totem to the door 27 to 30 s (before 15 to 18). Something new (an animal, a plant with food, a pond, a tide pool) comes within 16 m at least every 12 s on all of them.
- Step 8: the boar's later patterns are two tusks (parry, parry), stamp and tusk (dodge, parry) and there and back (dodge, dodge, parry). They come after the first, second and fourth boar you win against. The quest needs three pieces of meat and a part, so you meet them within one game, and never in the first fight. Each opens with a pose of its own. None has a fake or a held beat: those belong to later animals.
- Step 8: the map shows the island as large as the leather allows, wherever the temple lies on it, and the arrow, the X and the temple are drawn smaller. On an island this large they covered each other near the bay. It still shows no other marks.
- Step 8: hands and things keep their strokes in 16-bit numbers. Two foods had cost 13 MB, and now cost 3.
- Step 8: the carvings of the bait follow the list of floors in `data/quest.json`, and a test allows only floors whose animal lives in a finished zone. So nothing hints at an animal that doesn't exist yet.
- Step 8: tide pools and the rocks with sea grapes were painted again, because they are looked at from standing height. The strokes for it came from what nobody sees: fine layers of far plants, and half-empty pages of far woods, foam and mist.
- Step 8: `perf` also counts at a tide pool and at the busiest place in the meadow. The old three places had hidden that the version before ran out of room at that meadow view on a computer, and on a walk round the island on a phone.
- Step 9, the panther: it rustles each time it creeps closer, growls, and the pounce lands about 3 s later, on five seeds 15 to 28 s after the first rustle. Whoever turns to the sound sees it in time, in all 10 tries, 8 to 15 m away. The pounce takes 20 health at most, like a boar's charge.
- Step 9, the panther: a hunt that you saw coming ends with it slinking away, not with a fight. Looking is the answer, so a player who watches out never has to fight it.
- Step 9: the panther hunts deer and never catches one. The deer hear it by the same rules as you. So no deer that you need is missing, and there is nothing cruel to see.
- Step 9: a panther leaves leather but no meat, because the plan lists only leather for it and the temple never asks for its meat.
- Step 9: with two totems the seed decides which one has the W and which the A. So on an old island the letter you already have becomes the one the totem by the shore has now. An open door counts as having them all.
- Step 9, floor 2: the wall beside the writing has fallen out, with cables behind it, so the room says what it is about from the foot of the stairs. It is dark, but the light falls on the writing. Owl makes it as bright as floor 1. No screens or lights yet: those begin on floor 3.
- Step 9: walking away from a deer's fight ends it. It only trots after you (3.1 m/s), because it runs at 8.8 m/s, you at 5.2, and it is no hunter. Before, a weak tester who backed off fell twice in one game.
- Step 9: trails keep off walls of rock and go around the falls. On island 3 one had led over the rock, on others some went through the pool. 64 islands have been checked since.
- Step 9: an animal at the border of its zone slides along it. Before, a push could carry a boar a step into the jungle.
- Step 9: the jungle made walking on the shore slower, with drawing by 1.2 ms on a processor slowed 4 times, over the 1 ms a step may add, found by measuring step 8 and step 9 in turns. Now it is 0.4 to 0.8 ms: animals share one shader program, choosing strokes takes half as long, and the far crowns of thin trees fit into one block of 64 strokes. The rest is the richer view.
- Step 9: ready to walk took 0.7 s longer than in step 8, now 0.6 s and well under 7.5. The costs of trails and the distances to streams are worked out once instead of in every round, with the same islands as before (checked on 16). Food and things are made on the title screen. What is left is 0.3 MB more to load, for two animals, their shapes and three foods.
- Step 9: the test of the panther's pounce now uses a walker who really never looks at it, and expects 8 of 10 pounces instead of 6. Before, the walker often looked at it by chance, so the test passed by luck in about half of all cases. On 24 islands, 43 of 48 such walkers get pounced on.
- Step 9: a replay of the prompt box didn't always end the same, more often now that 20 animals live on the island. An animal that woke up far away in the middle got its body at another moment, and one in the middle of a move got the movement of what it did now. The tape notes when an animal wakes, and a move is found by its name again.
- Step 9: `?test=perf` first measures how often the screen shows a picture with nothing to draw, for a second. If that is less than 57 times, it says “Can’t tell” instead of “Fail”, unless something else is over its budget. Its numbers are rounded against the game.
- Step 9: the row for layers of paint now waits until the detail has come to rest. Before, the same view gave between 472 and 512, and the 495 set as the limit was one of those. The heaviest view was over it at rest. The layers lie in a thin band under the horizon, where all the distant land is seen from its edge. So the two middle rings of land got about 10% fewer strokes, and the finer one ends at 115 m instead of 135. In pictures side by side I see no difference, and the limit stays as the user set it.
- Step 9: whoever stood pressed against a wall in the temple when the game was saved woke up in the hall instead, since step 6. A save rounds to a centimetre, and that was enough to be inside the wall. Now the game first looks for room a step of 2 cm aside.
- Step 9: animals no longer walk up the wall of rock at the falls. They could, because only cliffs at the sea counted as steep.
- Step 9: a deer that has lifted its head calms down when you go into the temple. Before, that was an error which stopped every animal on the island.
- Step 9: the tester that plays whole games lures deer as the carving shows, and waits until an animal has a body. Without that, minutes of its fast clock went by in a tenth of a second. The limit of 30 minutes for each objective is the old one.
- Step 9: trunks get a skin of small strokes within 5 m, for giants with their roots, thin trees, tree ferns, cacao and flame fruit. The wide strokes go where it comes, so there is no more paint on a pixel: 91 in the jungle, as before. A first version had 93, because both lay on top of each other between 3 and 6 m, and because the bark used the same dice as the leaves, which made every crown a little fuller. Now it has dice of its own.
- Step 9: food keeps clear of everything solid, as wide as that is painted. Before, about a third of the jungle's food plants, a fifth of the sea grapes and 9% of the palms with coconuts touched something, up to a cacao tree inside a giant's roots. They now stand a few metres further on, with the same ids, so older saves still fit. Four foods got slightly better odds, so there are as many plants as before.
- Step 9: `test` had grown from 3 minutes to 8 and takes under 2 again, with every check, seed and number it had. Animals in tests have no skin (`drawn: false` in `src/animals/build.js`), and a test compares their bones with those of real ones.
- Step 9: the lead gave the shore's trees and palms the same skin afterwards, since they were blurred in the same way, and palms are the first thing you stand next to. A palm's trunk now gets thinner up to where its far strokes begin, instead of ending in a step. Strokes on leaning wood follow it now. Before, leaning palms had ragged sides and the branches of trees had spikes hanging from them. It adds no paint: shore 85 and 367, meadow 90 and 475, jungle 91 and 362.
- Step 9: once a whole game of the tester stopped at the first offering. A boar's meat had fallen into a pond, where it floats, and the tester never went into water. A player just wades in. Now the tester does so too, for things that float.
- Step 9: what lies wholly behind a thick trunk close to you isn't drawn. Standing in front of a giant was the heaviest picture of the zone, and most of it was never seen.
- Step 10, the land: one flat basin at one water level, wide open, so it can't be taken for the jungle. Gold is firm, violet is mud, and water mirrors the sky. Every trail stays firm, and there is a dry way to everything the quest needs.
- Step 10, the totem stands on a small island in a round pool, under the roots of a giant tree. The trail leads there through a gap between the roots.
- Step 10, the start: Spark's WebAssembly lies beside its script as a compressed file. It is the same, byte for byte, and a test holds it to that. The start asks for the workers and data first, and what belongs to one zone arrives late. That saves about 1.7 s and 1.8 MB, more than the marsh costs.
- Step 10, the giant toad: its fight changes at half its health. It takes a breath, blows itself up, and goes on at 110 beats instead of 80, from another pool. Its marks get bolder with it. If no pool is near, it does the same on land.
- Step 10: the toad can't be reached without its bait: it dives before you are there. Rings, bubbles and two eyes show where it is. It only settles where firm ground is within a few metres.
- Step 10, the crane isn't needed for the quest and leaves nothing. It warns you, with its call and its wings open, and only fights if you stay. The plan puts it between floors 2 and 3, but it is a little easier than the deer for the steady tester, since nobody chose this fight.
- Step 10, the crane and the toad: a fish jumps, the toad waits for it, and the crane lands and takes it. The toad looks after it. Neither hurts the other.
- Step 10, the foods: mooncap heals 35, the most of any food, for half a minute of slow, heavy steps. Lotus root takes a quarter off each blow, and reed heart halves your thirst for three minutes.
- Step 10, floor 3: bare concrete, three walls of dead screens, eight clocks that stopped at 2:47, and one cold blue tube of three that still burns. Its light reaches your hands and shows in the glass of the screens. The time means nothing more than that everything stopped at once.
- Step 10, the tube goes out now and then and stutters back. It never flashes more than three times in a second, in an hour of the game's clock, and it burns steadily if the device asks for less motion.
- Step 10: two pillars on floor 3 stand two metres further in than on floor 1, because from the foot of the stairs one of them covered the writing.
- Step 10, the toad's carving: it sits upright and reaches for a mushroom with its tongue. Lying flat, as it does in the marsh, it looked like a bear. Both mushrooms are whole, since nobody would know a mooncap cut in two.
- Step 10, the voice coil: hold it to your ear and it murmurs its line twice, the second time a little slower. The line is shown as text too, for whoever plays without sound.
- Step 10: with three crosses the map takes 4.8 s to copy instead of 4.4. In the old time the knife fell 14 mm behind its line.
- Step 10: a log with mooncaps could be walked through, because small plants that only show near you are never solid. A test found it.
- Step 10: animals on land look for ditches half a step ahead too. A crane had walked into 0.8 m of water.
- Step 10: three of the six toads live in the pools nearest to the temple's door. Before, five of them lay 130 to 400 m away, since homes were only chosen to be far apart, and most of the marsh's part was walking. A toad at its bait also creeps the last metres faster than it walks, so nobody stands and waits.
- Step 10: an animal that ran against a thin log could stay there until its flight timed out, because it only looked further ahead than the log is wide. Once held up it now looks closer and cuts no corners. A toad called by its bait also stops hiding at once. Tests found both when the toads moved closer to the temple.
- Step 10, the tester: it lowers the map before it drinks, hunts the animal the `?` names, and eats what grows in the marsh too. Before, it ran back to the jungle for figs, or after cranes for their leather.
- Step 10, live editing: since the quicker start, a change to the animals' bones or to anything the workers use loaded the page anew instead of being swapped in. `prompt` found it. `supply.js` names the worker's file itself again, and a quick test in `test` watches over it. A zone's own code still loads the page anew, as in step 9.
- Step 10: toads fall asleep 130 m away from you instead of 230. Three of them behind the temple cost half a millisecond in every picture on the shore. They come into sight little by little between 80 and 96 m.
- Step 10: a hint that is too long for the screen wraps. The mooncap's ran off the left edge of a phone.
- Step 10, the walking tester answers when it meets its first fight, where time waits for you. Before, one run stood still for good without saying so. Now a standstill is an error after 30 s.
- Step 10, the log with the mooncaps was the only wood of the marsh without a layer for when you stand right in front of it. It was a grey blur just where you bend down for the toad's bait. It has the same fine bark as the others now.
- Step 10: `test` takes 1.6 minutes instead of 1.9, with all its checks, seeds and numbers. A test about one kind of animal lets the others sleep, as the game does with those far away.

## The marsh in numbers (step 10)

Measured on December 28, 2026, in the headless browser. Before is step 9 (c4f9c21).

| What | Limit | Before | Now |
| --- | --- | --- | --- |
| Ready to walk, 4G and processor slowed 4x | 10 s, goal 7.5 | 7.8 and 8.0 s | 6.6 to 7.0 s |
| Walking without drawing, processor slowed 4x | 8 ms | 3.2 and 4.0 ms, in turns | 4.0 and 3.7 ms, in turns. Alone 2.7 and 2.8 |
| Turning on the shore, with drawing | 12 ms, and 1 ms more than before | 7.4 and 7.1 ms, in turns | 7.7 and 8.1 ms, so 0.6 more |
| Six boars in tall grass, with drawing | 12 ms | 7.3 to 9.6 ms | 7.8 ms |
| Splats on a phone, starting level | 300,000 | 259,000 | 255,000 |
| Splats on a phone, upright and on its side | 500,000 | 336,000 and 410,000 | 328,000 and 433,000 |
| Memory on a phone, upright and on its side | 400 MB, goal 300 | 236 and 248 MB | 260 and 274 MB |
| Room for strokes, phone and computer | 100%, goal 90 | 88% and 69% | 71% and 65% |
| Layers of paint, at the busiest places and in the worst part | 92 and 495 | meadow 90 and 475, shore 85 and 367, jungle 91 and 362 | meadow 90 and 466, shore 81 and 386, jungle 83 and 316, marsh 74 and 342 |
| Memory growth, minute 5 to 30 | 5% | 3.6% | 4.3 to 4.8%, close to the limit. At the same place after three rounds within 1% of the first |
| First download | 10 MB | 4.9 MB in 228 files | 3.4 MB in 260 files |
| The whole game, five islands, played by the tester | | 16 to 41 minutes, 25 in the middle | 31, 38, 44, 49 and 51 minutes, no deaths |

- **How long each way takes**, on those five islands, in minutes of game time: waking up to the first offering 5 to 7, reading floor 1 by 8 to 10, the jungle's part 7 to 10, the marsh's part 10, 11, 12, 12 and 13, and from floor 3 to the end 5 to 23. The marsh's part should have been 6 to 10. It was 13 to 17 before three toads moved closer to the temple. The tester also reloads the page 20 to 40 times in each game, often in the middle of a fight. The last stretch is long where parts drop late: these five islands are unlucky and need 6.2 extra animals on average. Over 20,000 islands the average is 2.6 and the middle 1.
- **Checked again by the lead,** after the last change: all 275 tests, live editing and the prompt box without failures. Memory on a phone 264 and 275 MB, at the starting level 257. Layers of paint 90 and 468 in the meadow, 74 and 348 in the marsh. Walking takes 0.2 ms less per frame than in step 9, with drawing, and the start 6.5 and 6.6 s instead of 7.2, both in turns with step 9.
- **The five whole games once more:** 37, 42, 48, 52 and 59 minutes, with 2 deaths on the last island. The marsh's part, from reading floor 2 to floor 3, took 8, 8, 10, 12 and 14 minutes, so the middle is at the upper end of the plan's 6 to 10. The longest wait is still the last stretch, 6 to 26 minutes, where parts drop late.
- **The real phone** was only measured before this step: 59.4 pictures a second on average, 48.3 in the slowest 5%, 233 MB.

## The jungle in numbers (step 9)

Measured on December 28, 2026, in the headless browser. Before is step 8.

| What | Limit | Before | Now |
| --- | --- | --- | --- |
| Ready to walk, 4G and processor slowed 4x | 10 s, goal 7.5 | 6.7 and 7.0 s | 7.2 and 7.5 s, in turns. Alone 7.1 to 7.3, in a calm hour 7.0, in a slow one 7.4 to 8.0 |
| Walking without drawing, processor slowed 4x | 8 ms | 3.6 to 4.1 ms | 3.7 to 4.8 ms |
| Turning on the shore, with drawing | 12 ms, and 1 ms more than before | 6.2 to 7.2 ms | 7.3 to 8.0 ms |
| Six boars in tall grass, with drawing | 12 ms | 7.3 ms, in a slow hour 8.1 to 9.0 | 9.6 ms, in a slow hour 9.3 to 10.5 |
| Splats on a phone, starting level | 300,000 | 263,000 | 259,000 |
| Splats on a phone, upright and on its side | 500,000 | 287,000 and 418,000 | 336,000 and 410,000 |
| Memory on a phone, upright and on its side | 400 MB, goal 300 | 218 and 234 MB | 236 and 249 MB |
| Room for strokes, phone and computer | 100%, goal 90 | 85% and 60% | 88% and 69% |
| Layers of paint, at the busiest places and in the worst part | 92 and 495 | meadow 95 and 446 on the island of then | meadow 90 and 475, shore 85 and 367, jungle 91 and 362 |
| Memory growth, minute 5 to 30 | 5% | 0.4% | 3.6%. At the same place after each of three walks through the jungle and back 173, 174 and 175 MB |
| First download | 10 MB | 4.6 MB | 4.9 MB in 228 files |
| The whole game, five islands, played by the tester | | 8 to 26 minutes | 19 to 44 minutes in 14 games, 27 in the middle, 3 deaths in all. At the end of the step 16 to 41 with 1 death, and once more by the lead 20 to 37 without one |

- **How long each way takes**, in 14 games on five islands played by the tester, in minutes of game time: waking up to the first offering 3 to 10, from there to the second 2 to 6, the jungle's part up to reading floor 2 6 to 10 (7.6 on average, less than the 9.8 for everything before it), and from there to the end 3 to 26. The long ones are islands where parts drop late. The longest of the five needs 14 boars for its part, which happens on about 1 in 230 islands, and spends 25 minutes on that last way.
- **Turning on the shore with drawing calls** takes 0.9 ms more (7.2 to 8.0 and 6.2 to 7.3, in turns) than in step 8. That is spread over a dozen places: 0.4 ms for the richer view, 0.2 for the poses all four-legged animals got, the rest in small pieces.

## The large island in numbers (step 8)

Measured on December 27 and 28, 2026, in the headless browser. Before is the version with the small island. Splats, memory and room are counted at two more places now, a tide pool and the busiest meadow view, so those rows don't compare exactly with before.

| What | Limit | Before | Now |
| --- | --- | --- | --- |
| Ready to walk, slowed line and processor | 10 s, our goal 7.5 | 6.0 to 6.3 s | 6.3 to 6.8 s |
| Main thread while walking, processor slowed 4x | 8 ms | 3.1 ms, with drawing 8.8 | 2.1 to 2.6 ms, with drawing 6.5 to 7.4. In a slow hour 3.3 and 8.5 |
| Six boars in tall grass, with drawing | 8 ms | 7.6 ms | 6.0 to 7.9 ms |
| Splats, starting level | 300,000 | 263,000 | 263,000 |
| Splats on a phone, upright and on its side | 500,000 | 297,000 and 429,000 | 287,000 and 418,000 |
| Memory on a phone, upright and on its side | 400 MB, goal 300 | 193 and 206 MB | 220 and 234 MB, of which 2 to 5 MB are new and the rest comes from the two added places |
| Room for strokes, phone and computer | 100% | 68% and 46% | 85% and 60% |
| Memory growth, minute 5 to 30 | 5% | 0.2% | 0.4%, 160 MB throughout |
| First download | 10 MB | 4.4 MB | 4.6 MB |
| Straight across the island and back | no holes, no freeze | | 1.5 to 1.7 ms on average, worst picture 20 to 40 ms, no land missing within 45 m, 181 MB before and 186 after |
| The whole game, five islands, played by the tester | about a quarter longer at most | 8 to 29 minutes | 8 to 25 minutes, 0 deaths |

`perf --only across` is that walk, and part of every `perf`.

## The quality bar after step 6

Measured on December 27, 2026, in a headless browser without a graphics card. Before means before step 6. Nothing here says how fast or how warm a real phone gets: that takes `?test=perf` on one.

| Goal | Measured | Still open |
| --- | --- | --- |
| 1. Never crashes | 30 minutes of game time: 166 MB, 0.2% more than after minute 5. The island is painted again after losing the graphics card | Safari on a real phone |
| 2. Smooth | See the budgets below, all kept. On an iPhone after step 7: 59.5 fps, 48.5 in the slowest 5%, longest freeze 35 ms. On the large island with the jungle: 59.2, 45.2 and 35 ms | A slower phone |
| 3. Fair and quick to respond | Every press answered within 32 ms. The same touches give the same result at 30, 60 and 120 pictures a second (`tests/fight.test.mjs`) | How the timing feels |
| 4. Never stuck | Five islands played through twice in a row, with random reloads all the way, all finished in 8 to 24 minutes. The two earlier rounds each stopped once because of a mistake in the tester, not in the game. Four testers alive for 20 minutes each with 42 reloads and 0 deaths | |
| 5. Clear | Three whole games at three sizes, everything measured: smallest text 14 px, smallest button 46 px, nothing cut off, covered or under the notch, and that is a check now. Before: 12.5 px, and the hand's menu lay over other buttons on a phone on its side | Someone who has never seen the game |
| 6. Quick to start | Walking after 6.0 to 6.5 s, before 9.7 to 10.0, on a slowed line and processor. 4.4 MB | |
| 7. Polished | Standing still changes 0.00% of the picture, a 2 cm step 0.17%. At most 7 holes in 1,500,000 pixels of a boar. Movements looked at as films, on three screens | Plants fade over to finer strokes as you walk up to them. All animals share one voice |
| 8. Comfortable for everyone | A whole game each with sound off, relaxed timing and reduced motion. In grey, the ring and the jagged burst stay easy to tell apart | |

| Budget | Limit | Now |
| --- | --- | --- |
| Main thread without drawing, processor slowed 4x | 8 ms on average | 2.3 to 3.2 ms while walking, before 2.7 to 3.5 |
| Splats drawn, starting level | 300,000 | 262,000 |
| Splats drawn, at most on a phone | 500,000 | 297,000 upright, 429,000 on its side |
| Animals fully animated | 6 | Six cost 1.1 ms together |
| Memory | 300 MB as the goal | 193 to 206 MB on a phone |
| Memory growth, minute 5 to 30 | 5% | 0.2% |
| First download | 10 MB | 4.4 MB |

## Problems left open

- Checked again after step 8 by the lead, alone and in one run: walking 2.8 ms, with drawing and turning 7.0, six boars with drawing 7.3 in the first second, ready to walk 6.6 s, memory on a phone 218 and 229 MB, no growth in 30 minutes, five whole games in 8 to 26 minutes without a death.
- Checked again after step 9 by the lead: all 224 tests, five whole games, live editing, memory, layers of paint, and the speed in turns with step 8. Turning on the shore with drawing takes 0.7 to 0.8 ms more, of the 1 ms a step may add. The start is at the edge of the goal of 7.5 s, so the next step has to save something there before it adds anything. The version after the real phone's test hasn't been on a phone yet.
- **Second test on a real phone, on the large island during step 9: pass.** The same iPhone in Chrome (390 × 667 at 3x, seed 801540), 60 seconds of `?test=perf`, which now also walks the jungle's thickest path and meets six boars: 59.2 fps on average, 45.2 in the slowest 5%, longest freeze 35 ms, 232 MB, at most 417,000 splats, sharpness 1.5, level 1. So the jungle's layers of paint are fine as they are. Don't add any either: the slowest 5% were at 48.5 before.
- Step 9: only the trunk of a giant is solid. You can walk through its roots, and in the middle of one the picture is all bark. From 4 to 6 m away, where wide strokes give way to small ones, a trunk is softer than closer by.
- Step 8: room for strokes is 85% used on a phone, at the busiest place in the meadow. The next zone replaces meadow instead of adding to it, but look at that row first.
- Step 8: how the three new patterns feel in the hand is untested. The tests only show that each can be answered in time without losing health.
- Step 8: the meadow is a stand-in made of what exists, so far from the shore it repeats itself. From the beach the sea ends in a crisp line in front of the mist.
- Step 6: once, with about 16 pages running on this computer, a double tap on the left hand didn't open its menu in the tap test. More than 100 further double taps all worked, also with the page slowed 14 times, so the cause isn't known. The likeliest one is that the tester's two taps came more than 0.42 s apart. The test now measures that and says so.
- Checked again after step 6, in turns with step 5 and three times each: walking 3.3 ms against 3.6, six boars with drawing 9.8 ms against 9.2 in the first second and 7.8 against 8.0 later. That is the same within the noise of this computer.
- **First test on a real phone, after step 7: pass.** An iPhone in Chrome, which uses Safari's engine, 60 seconds of `?test=perf` on the small island: 59.5 fps on average, 48.5 in the slowest 5%, longest freeze 35 ms, 218 MB, at most 407,000 splats, sharpness 1.5. It climbed from level 3 to level 1, the best one.
- In a power saving mode the game now keeps its quality at 30 pictures a second (see AGENTS.md), tried with a made-up screen only, not on a real phone.
- For step 13: on a 90 Hz screen `src/quality.js` wants to draw every second picture, so 45 a second, which is under the limit of 59. Also, `main.js` passes on how often to draw only when the quality changes, so until then a screen with 90 or 120 pictures a second gets all of them. Neither has been tried on a real device.
- Still open on a real phone: warmth, and memory over a longer time. It grew by 7% within those 60 seconds, and by 9% on the large island. New land loads in that time, so that says little, but the limit of 5% between minutes 5 and 30 has only been checked in a headless browser. The 20-minute button of `?test=perf` answers both.
- Step 7: nobody has used the prompt box with the real tool. First check that it takes the options, that it refuses commands and edits outside the four places, and that it finds the conversation again. Your own settings for the tool count too: hooks in them run as always.
- Step 7: the tool may change `src/`, and `run.mjs test` runs parts of `src/` in Node, outside the browser. So look at what it changed, for example with `git diff`, before you run the checks or publish it.
- Step 7: a replay doesn't restore what is only for show, such as the pose of your hands or splashes. After a change that reloads the page, the recording is gone.

### Running without me

- Never ask a question or wait for an answer. Decide, and note the decision in `PLAN.md`.
- After the setup check, use only the files in the repo, git on the branch `brushwild`, Node and the local headless browser. No connectors, databases, sign-ins, API keys, paid services, web searches or new downloads. The one exception is npm ci from the saved lock file, in case the machine was replaced overnight.
- If something is blocked or would need my approval, use the fallback at once. Never retry it or try a variation. Auto mode stops and waits for me after 3 blocked actions in a row, or 20 in total.
- Never use commands that Auto mode blocks: force push, git reset --hard, git checkout -- ., git restore ., git clean, git stash drop or clear, deleting a branch, merging, or downloading a script and running it. To undo something, edit it back or use git revert.
- Run anything longer than 2 minutes in the background and check on it. Split anything longer than 25 minutes. Bot runs may speed up game time.
- **Library download fails:** write a small Gaussian splat renderer in WebGL2 inside the project and go on.
- **Pushing or opening the pull request fails:** keep committing locally, go on, and try pushing once more at the end of each step.
- **No headless browser:** rely on the Node tests, and say plainly that nobody has looked at the game yet.
- The finished game loads nothing from outside its own folder: no CDN, web fonts, remote files or tracking. Code makes all the art and sound. Progress is saved only in the player’s browser.

Never merge a pull request. Never touch a database, the workflows or another project’s folder.

## The game

A first-person 3D survival action game. You wake on the beach of an unknown island with nothing. The first thing you find is a knife. At the island’s centre, a huge stepped temple in the Maya style rises above every tree.

There is one clear line from start to end: forage, look at the temple's closed door, fight an animal for its leather, copy the map from the door onto it, find four totems, carve their letters into the door, and open the temple one floor at a time. Each floor’s wall tells a little more about the island and what happened to the rest of the world. The bottom floor explains all of it, and a playable epilogue follows with the credits.

The land is soft and painterly, made of Gaussian splats. The animals look like anime characters: flat colour, ink outlines and expressive eyes. Both are generated from a seed, so no two islands and no two animals are the same.

Inspirations: Minecraft (seeded worlds), The Witcher (tracking a beast), Stellar Blade (parry, dodge and counter timing). Make original designs. Don’t copy any game’s or show’s characters, art, names or music.

## World and animals

### The island

- One island about 900 m across, with sea on every side. The shore runs all the way round, and the other three zones share the inside, around the temple. A new game picks a new seed, and `?seed=` in the address picks one by hand.
- The temple stands in the exact middle, about 60 m tall. No tree is taller than 25 m and the volcano stays under 40 m, so its top shows from almost anywhere.
- Freshwater ponds are spread so that one is never more than about 150 m away on land. The first is within sight of the start. Animals come to them to drink.
- Swimming far out fades into white mist, which turns you back to shore. The game never explains why. The story does.

| Zone | Terrain | How it plays |
| --- | --- | --- |
| Shore | Beaches, palms, tide pools, sea cliffs | Open and safe, where you start |
| Jungle | Giant trees, vines, streams, small ruins | Cover to hide behind, and trails to follow |
| Marsh | Pools, reeds, mudflats, mist | Deep mud slows you, and things hide in the water |
| Volcano | Black rock, a low broken crater, steam vents, ash slopes, warm springs to drink from | Heat drains thirst faster, and drifting ash hides movement |

**Later, not now:** a bamboo valley with wolves and macaques, highlands with rams and eagles, and a snow peak with a cave bear and a fox. Don’t build any of these, but keep zones easy to add.

### The animals

| Zone | Animal | Role | How it behaves | Meat each |
| --- | --- | --- | --- | --- |
| Shore | Boar | Temple animal, floor 1 | Charging in a line | 1 |
| Shore | Sea turtle | Gentle | Never fights. Follow its slow tracks to food | None |
| Jungle | Deer | Temple animal, floor 2 | Running away, and kicking when cornered | 1 |
| Jungle | Panther | Fighter | Stalking from the trees, then one sudden pounce | None |
| Marsh | Giant toad | Temple animal, floor 3 | Tongue grab from under water | 1 |
| Marsh | Crane | Fighter | Quick beak combos made for parrying | None |
| Volcano | Monitor lizard | Temple animal, floor 4 | Tail sweeps, a sudden lunge, and ambushes from under the ash | 1 |
| Volcano | Vulture | Fighter | Gathering when you are weak | None |

Each zone has two kinds of animal that live nowhere else, and one totem. No kind ever crosses its zone’s border, even when it runs away, so a chase always stays in one zone.

- Boars, deer and panthers also leave 1 leather each.
- Animals that die out in a zone wander back in within a few minutes, so the quest can never run out of them.
- Animals attack only when hungry, cornered or provoked. They also react to their neighbours: the panther hunts deer, the crane steals fish from under the toad’s nose, vultures gather where a lizard has won, and a charging boar hits whatever stands in its way.

### Every animal is one of a kind

- Generate each animal from its own seed: a body plan (four-legged, winged, low and long, or squat), the recipe for its kind, and its own variations.
- Vary the size from 0.7 to 1.5 times normal, and the length and thickness of legs, neck, body, tail, ears, horns and tusks. Bigger animals have more health, hit harder, move more slowly and take longer strides.
- Give each one its own coat, made by code: stripes, spots, rosettes, patches, bands, masks, socks, gradients and mixes of these. Patterns follow the body and limbs instead of being cut off at joints.
- Pick two to four colours per animal that look good together and stand out from the land. Bold, unusual colours are welcome. Never use the warning orange.
- Whatever changes, the kind must stay recognisable by its silhouette, because the quest asks for kinds by name.

### Animation

- Code animates every kind on its skeleton, with a full set: idle, look around, walk, trot, run, turn, drink, eat, sleep, notice, flee, hurt, stunned and beaten.
- Walking must be real walking. Feet step in the right order for each gait, plant without sliding, and follow slopes and steps. The body shifts its weight, and the head, ears and tail follow through. Birds walk, take off, fly and land.
- Every kind that fights has its own attack animations for every beat in its patterns, and kinds that change halfway have a second set. Each attack has a clear wind-up, a fast strike, a recovery and its own reaction to being parried.
- `?test=zoo` shows every kind side by side at small, normal and large size, looping its walk, run and attacks, so I can check them all in one place.

## Survival and hands

### Right hand: the knife

- The knife is the first item in the game. It glints in the sand straight ahead of where you wake.
- Picking it up puts it in your right hand by itself. It stays there for the whole game and can’t be dropped, stolen or lost.

### Left hand: one thing at a time

- The left hand is the whole inventory. It holds exactly one thing: a piece of leather, the map, a piece of meat, one food, one bait, or one machine part. Nothing stacks, and nothing can be carried any other way.
- There is no inventory screen, icon or picture. You see your hand physically holding the thing in 3D, drawn in the same solid anime style as the animals.
- Leather is an open, flat piece of hide with a torn, jagged edge, pale on its flesh side and dark on its hair side, and blank. The map is the very same sheet with lines cut into it: nothing changes when the knife is done, neither shape nor size nor its place in your hand. You hold it by its edge, the thumb in front and the fingers behind. It hangs low while you walk, and comes up to be scored or read. It is scored only in front of the temple's door, where you copy the map that is carved there. Anywhere else, leather can only be dropped. On the ground it lies flat and follows the slope.
- To pick up anything else, you must first drop what you hold. If the hand is full, say so: “Hand full. Drop the leather first.”
- Food follows the same rule. To eat, drop what you hold, pick the food, eat it, then go back and pick up what you dropped.
- A dropped thing stays where it lands until you return, is saved with the game, glints softly, and never sinks, rolls away or falls out of reach.
- The map and the machine parts can’t be stolen or destroyed, so the quest can never get stuck.
- There is only ever one map. Once it exists, animals leave no more leather, since it has no other use, and trying to make another says where the map is: “You already have a map. It lies near the pond.” Its star shows from about 160 m away, much further than those of other things.

### Health and food

- Health never comes back by itself. Only foraged food heals.
- Raw meat can’t be eaten. It is only for the temple.
- To eat, hold the food in your left hand and choose “Eat”. Your guard is down while you eat.

- Each food heals a different amount and does one thing no other food does. With one free hand, carrying a food for its effect is a real choice.
- Healing and water work at once. An effect lasts 90 seconds unless the table says otherwise. Only one effect works at a time, and a new one replaces the old.
- The first time you eat a food, one short line says what it did. After that, the line shows whenever you look at that food.
- An active effect shows as one word with a shrinking line under the thirst meter. No icons.
- Each food grows only in its own zone, so the player can tell where they are by what is growing. All plants grow back after the same while, and every zone has about the same number of them.

### Foods of each zone

| Zone | Food | What it looks like | Gathering and eating |
| --- | --- | --- | --- |
| Shore | Coconut | Shaggy brown husk, bright white inside | Cracked open with the knife, then scooped |
| Shore | Sea grapes | Strings of clear green beads that shine like glass | Pulled off rocks, and they pop when bitten |
| Shore | Star kelp | Glossy dark ribbon with pale star-shaped spots | Lifted from tide pools and rolled up to eat |
| Jungle | Flame fruit | Hot pink skin with curling green tips, white flesh with black seeds | Twisted off a hanging vine and split in half |
| Jungle | Cacao pod | Deep red ribbed pod with soft white pulp | Cut from the trunk and cracked with the knife |
| Jungle | Night fig | Almost black outside, bright turquoise inside | Picked from low branches and torn open |
| Marsh | Lotus root | Cream-coloured, with a flower of holes when sliced | Pulled from the mud and cut with the knife |
| Marsh | Mooncap | Pale blue mushroom with white dots, faintly lit in mist | Snapped off a log, with a small puff of spores |
| Marsh | Reed heart | Tall reed with a crisp, pale pink core | Snapped and peeled like a stalk of celery |
| Volcano | Prickly pear | Deep crimson with pale yellow spines | The knife shaves off the spines first |
| Volcano | Striped melon | Cream and dark green stripes, ruby red inside | Cut from a vine in the black soil and sliced into a wedge |
| Volcano | Ash truffle | Rough black lump with a marbled white middle | Dug up where the ash has cracked |

- Draw foods in the same solid anime style as the animals: simple bold shapes, two or three flat tones and an ink outline. Keep the warning orange out of all of them.
- Ripe food sways a little and catches the light, so it can be spotted from about 15 m away. A picked plant visibly stays bare until it grows back.
- Some tall palms carry coconuts high under their crown. Close to the trunk, the touch button offers one: the knife whacks the trunk twice, the palm shakes, and the coconut falls into your left hand, all in about 1.3 seconds with your guard down. A dodge or a hit breaks that off, and nothing is lost.
- In the left hand, each food is held the way a person would hold it: a fig between the fingers, a string of sea grapes hanging down, a coconut cupped in the palm. Each has its own bite sound.
- Pick one food, then eat it or drop it before you pick another.
- Describe the foods as data in one `foods` file, so adding or changing one needs no new code.

### What each food does

Healing and water are shares of a full bar. All numbers are starting guesses for `tuning.json`.

| Zone | Food | Heals | Water | Special effect |
| --- | --- | --- | --- | --- |
| Shore | Coconut | 15% | +35% | None. The best drink you can carry |
| Shore | Sea grapes | 8% | +10% | **Wader:** water and mud don’t slow you |
| Shore | Star kelp | 25% | -20% | Very salty, so it fills you up and dries you out |
| Jungle | Flame fruit | 10% | 0 | **Quick:** you run 20% faster |
| Jungle | Cacao pod | 10% | -5% | **Sharp:** parry and dodge timing is 20% more forgiving |
| Jungle | Night fig | 15% | +5% | **Owl:** you see clearly in the dark, mist and drifting ash |
| Marsh | Lotus root | 15% | 0 | **Tough:** you take 25% less damage |
| Marsh | Mooncap | 35% | 0 | **Drowsy:** you move 20% slower for 30 seconds |
| Marsh | Reed heart | 5% | +20% | **Quenched:** thirst drains at half speed for 3 minutes |
| Volcano | Prickly pear | 5% | +25% | **Thorny:** an animal that hits you loses some balance |
| Volcano | Striped melon | 12% | +10% | One melon holds three bites, each worth this much |
| Volcano | Ash truffle | 10% | -25% | **Strong:** your hits do 25% more damage |

### Bait

Added by the user on December 26, 2026, while step 3 was being built. In their words: “food can be eaten but also made into bait. Each type of bait lures one specific animal otherwise they run away. Only the boar doesnt need bait (but one exists which makes them not run away). The type of bait you need is discovered in the temple when needing to look for that animal.”

The rest of this section is the lead’s design for it. Where an older line in this plan says something else, this section wins.

- **Making it:** hold a food in the left hand and use “Make bait”. The knife cuts it up in about 1.5 seconds, with your guard down. The bait takes the food’s place in your hand, and it can’t be eaten any more. Every food can be cut, so the button gives nothing away.
- **Laying it:** drop it, like anything else. It can be picked up again, and it is saved like every dropped thing.
- **The right bait:** an animal of its kind within about 60 m comes within about 30 seconds and eats. It lets you come close, and it never runs from the fight that follows. One bait holds one animal. If you do nothing, it wanders off about a minute after eating and is shy again.
- **The wrong bait:** the animal lifts its head, sniffs, turns away and leaves. Bait that no animal wants just lies there.
- **No bait:** deer, toads and lizards get away as soon as they notice you, always faster than you, even with Flame fruit. Deer run, toads dive, lizards burrow. They leave a trail, so you can find where they settled and lay bait there.
- **Boars** can be fought without bait. Then they break off once, below half health, and run up to about 40 m with a trail. With their bait they stay.
- **Neighbour animals** have no bait and behave as described above. The temple never asks for them.

| Animal | Its bait is made from | Why it’s a real choice |
| --- | --- | --- |
| Boar | Coconut | The best drink you can carry |
| Deer | Night fig | The only way to see in the dark and mist |
| Giant toad | Mooncap, whose glow draws moths | The most healing of any food |
| Monitor lizard | Ash truffle, which it smells from far away | The only food that makes you hit harder |

- **Finding out:** the temple shows each bait at the moment it asks for that animal, carved next to the offering: the food, and the animal bending over it, with one short line. The boar’s is in the entrance hall by the altar, once the map lies on it. The deer’s, toad’s and lizard’s are beside the walls of floors 1, 2 and 3. Don’t change the wall texts in “The story”.
- **The game never says it earlier,** not in hints, food descriptions or the practice. After you have read the carving, the `?` adds it to the objective, such as “Bait: night fig.”, so nobody gets stuck by forgetting.
- **Never stuck:** each bait’s food grows in its animal’s own zone and grows back. If no animal of that kind is near the bait, one wanders in within a minute.
- Which food lures which animal, and all distances and times, are data: a `bait` line in the animal’s file, and named numbers in `tuning.json`.

### Thirst

- A thirst meter sits beside the health bar and drains all the time, faster when you run or fight. Starting guess: full to empty in 8 minutes of walking.
- At zero, health drains slowly until you drink. Dry edges on the view and heavier breathing warn you before that.
- Drink at ponds and streams: anywhere in the water and up to about 3 m from its edge, whichever way you look, thirsty or not. If a thing lies there too, the button shows the thing while you look at it, and water otherwise. From the shore you first walk to the water’s edge by yourself, at walking speed and around what is in the way. Then you kneel, cup the water and drink for a few seconds with your guard down. Moving, dodging or being hit breaks it off. It works with a full left hand. Sea water doesn’t help.
- Drinking isn’t an objective. The first time thirst falls below half, outside of a fight, a small arrow points at the thirst bar and one line says: “You’re getting thirsty. Drink at the pond.” Low health is taught the same way, once: “You’re hurt. Only food heals you. Coconuts grow on palms.” Never both at the same time.

### Dying

- You wake on the beach again with half health and some water. The island stays exactly as it was, and what you were holding lies where you fell.
- Quietly count how often this happens. The ending uses it.

## Combat

Combat is first person and fully real time. There are no turns, no choosing moves from a menu and no pausing to act. Animals keep moving, circling and attacking while you move, attack, parry and dodge. Only the pause menu and the in-game Claude prompt box stop the action.

### Moves

- **Attack:** one light knife attack, with nothing else to choose from. One tap is one swing, and swings go back and forth by themselves. A swing takes about 0.6 seconds, and the next one can only start after it. You can always attack, also while the animal winds up or charges.
- **Parry:** a normal parry cuts the damage. A perfect parry takes no damage and fills a large part of the animal’s balance bar. No parry counts during a swing, and the parry button looks dimmed. A press in the last 150 ms of a swing counts right after it.
- **Dodge:** a quick sidestep or backstep with brief safety. It can break off a swing. A perfect dodge takes no damage, slows the world for a moment and fills a smaller part of the balance bar.
- **Opening:** every pattern ends with the animal open for two or three hits. Hits at any other time do half damage and leave you exposed.
- **Stun:** when the balance bar is full, the animal is stunned for a few seconds and your hits do triple damage.
- **Mercy:** an animal on its last health stops fighting and backs away. You can let it go. The game says nothing about it until the ending.

### Fights work like a rhythm game

Winning comes from reading a pattern and answering it in time, not from attacking a lot.

- Each kind of animal has its own tempo and a small set of attack patterns. A pattern is a short phrase of two to six beats, and each beat asks for a parry, a dodge or holding still.
- The same pattern always has the same beats, so players can learn it. The animal picks which one comes next, and its opening pose shows which one it is.
- Every beat shows in the body first and has its own sound: a low drum for a parry, a sharp rattle for a dodge. The fight music follows the animal’s tempo, so a pattern can be heard as well as seen. Every fight must also be playable with the sound off.
- Harder animals use longer patterns, faster tempos, off-beat strikes and held beats that punish pressing early.
- A missed beat costs health but doesn’t stop the pattern, so you can recover and catch the next one.
- Write patterns as data in each animal’s file: opening pose, tempo and list of beats. The strike must land exactly on its beat.

### Changing halfway

- Animals from floor 3 on change at half health. They stop, shake themselves or roar, and their markings turn bolder. Then a new set of patterns replaces the old one, faster and with at least one trick they haven’t used yet.
- A mark in the middle of the health bar shows that a change is coming.

### Running away

- Some animals break off and run partway through the fight, and you have to follow. (changed for bait) Baited animals never do. See “Bait”.
- They leave a trail: prints, bent grass, ripples, disturbed ash and drifting dabs of their own colour. It stays until you find them.
- They go no further than about 150 m, get slower the more they are hurt, and never go anywhere you can’t reach.
- Animals don’t heal by themselves either, so a wounded one is always worth following.

### Harder with every floor

Each temple floor asks for a harder animal than the one before: more health, longer and faster patterns, shorter pauses.

| Floor | Animal | Health in hits | Beats per minute | Pattern length | What’s new |
| --- | --- | --- | --- | --- | --- |
| 1 | Boar | 6 | 70 | 2 to 3 | Teaches parry, dodge and opening |
| 2 | Deer | 8 | 85 | 2 to 3 | Runs whenever it notices you, unless baited (changed for bait). Kicks when cornered |
| 3 | Giant toad | 14 | 80, then 110 | 3 to 4 | First to change halfway. Held beats, and it dives and comes up in another pool |
| 4 | Monitor lizard | 24 | 110, then 130 | 5 to 6 | Changes halfway into the most aggressive set in the game. Off-beat strikes and long fake-outs, and it burrows into the ash and ambushes whoever follows |

The pause between patterns shrinks from about 2.5 seconds on floor 1 to under 1 second on floor 4. Bigger animals have a little more health. Panthers, cranes and vultures sit between floors 2 and 3. All of these are starting guesses for `tuning.json`.

### Controls

| Action | Touch | Mouse and keyboard | Xbox controller |
| --- | --- | --- | --- |
| Move | Floating thumbstick, left side | WASD | Left stick |
| Look | Drag, right side | Mouse | Right stick |
| Attack | Tap the animal, or anywhere on the right side | Click | X |
| Parry | Button at the right thumb | Right click | LB |
| Dodge | Quick flick, left side | Space | B |
| Pick up, drink, touch | Button that appears when close | E | A |
| Use what you hold: eat, make bait, raise the map | Double tap the left hand, then choose | F | D-pad up |
| Drop, lay bait down | Double tap the left hand, then choose | Q | D-pad down |
| Make bait, while holding a food | Double tap the left hand, then choose | R | D-pad left |
| Switch target | Tap an animal | Tab | Click right stick |
| Show objective | Tap the `?` | H | View button |

- Lock-on is soft: in a fight the view gently follows the target, until you turn it yourself.
- A drag on the right side always turns the view, in fights too, and never attacks. Whether a finger taps or drags is decided when it lifts, by time and distance.
- A double tap on the left hand, or on what it holds, opens a small menu beside it with what is possible now: eat, make bait, open or close the map, lay the bait down, drop. Choosing, tapping elsewhere or about 4 seconds closes it, and the game keeps running. The area is generous. A double tap there never walks, dodges or attacks, and dragging from there still walks.
- Each hint about the controls (walking, the knife, the left hand) shows once per player, not per island, and goes as soon as you have done what it says. After that, only the pause menu lists the controls.
- Buttons on phones are small to look at, but at least 44 px to press.
- Show the controls for whichever input is being used. Only a real mouse, key or controller switches away from touch, and a touch always switches back at once. Phones also send a made-up mouse press after each tap, which doesn’t count.
- Stop the page from scrolling, zooming or selecting text. Ignore swipes that start at the very edge of the screen, where phones use them to go back.

### Feel

- Controls respond at once. A dodge breaks off any attack, and a button pressed slightly early still counts.
- Run the fight on a fixed time step, so timing is equally fair at any frame rate.
- Starting guesses, all in `tuning.json`: perfect parry 130 ms, normal parry 300 ms, perfect dodge 150 ms, early-press memory 150 ms. Give touch slightly wider windows, and add a “Relaxed timing” setting that widens them all.
- A perfect parry gets a very short freeze, a burst ring of ink and a sharp sound. A perfect dodge gets slow motion. Normal hits get a splash of splats and light camera shake.
- Keep first person comfortable: a field of view setting, gentle head movement that can be turned off, and no shake under reduced motion.

### Warnings

- Every attack is announced by movement first, then by an orange mark. A closing ring means it can be parried. A jagged burst means it can’t, so dodge.
- An animal’s eyes narrow and catch the light just before it attacks.
- First person hides what is behind you, so an orange mark at the screen edge points to any attacker you can’t see, and its growl comes from that side.
- Warnings, slash trails and bars are crisp shapes drawn over the soft world, so they stand out at once.

### Bars

- **You:** a health bar drawn as one ink stroke that wears away, with the thirst meter beside it. Both are always visible.
- **Animals:** a health bar with a thinner balance bar under it, floating above them once they notice you or are locked on. Bars fade out after the fight.
- When health drops, the lost part lingers briefly before it drains, so the size of the hit is clear.
- A beaten animal loses its colour until only its ink outline is left. It lies like that for well under a second and dissolves in about 0.6 seconds. Its leather and meat are there as soon as it begins to dissolve, at most 1.5 seconds after the last blow, and stay until you come back for them. No blood or gore.
- Bars stay readable at 390 px wide and never sit under a thumb.

## The quest

The game has one quest, on rails: a single line of objectives in a fixed order, with no side quests and no branches.

### The ? button

- A `?` sits at the top centre of the screen at all times. Tap it to see the current objective in one short sentence, with progress such as “Letters found: 2 of 4”. Tap again to close it. The game keeps running.
- It pulses once when the objective changes.
- Never remove it, rename it or explain it. The story depends on it.

### Objectives, in order

Asked for by the user in step 5: the map needs a reason, so the temple's door comes first.

| Objective | Done when |
| --- | --- |
| Find something sharp. | You pick up the knife |
| Look at the temple door. | You use the “Look” button at the door |
| Get leather from a boar. | Your left hand holds leather |
| Take the leather to the temple door and copy the map. | At the door, the knife scores the map into the leather |
| Find the four totems at the X marks. Letters found: 2 of 4. With one totem: “Find the totem at the X. Letters found: 0 of 1.” | All letters are on the map |
| Carve the letters into the temple door. | The door opens |
| Lay the map on the altar. | The map lies on the altar |
| Bring boar meat to the altar: 1 of 3. | Floor 1 opens. The boar’s bait shows beside the altar from the start of this objective |
| Go down and read the wall on floor 1. | You read it. The offering for the next floor and the bait for its animal are carved beside it |
| The same two objectives for floors 2 to 4 | Floor 4, the bottom floor, opens and is read |
| Mend the machine. Parts: 2 of 4. | All four parts sit in the right sockets |

- Every order works. The `?` skips what is done already and names the next thing that is possible. If the map or the leather lies somewhere, or your hand is empty again, it goes back to what you need now.
- Fighting is learned in the first fight. Thirst and wounds are explained when they come, each once.

### The door

- The entrance is closed by a stone door that is clearly a door from the beach. On it, from top to bottom: “This door wants a word.”, one empty slot for each totem’s letter with its notches, the map of the island with an X for each totem, and “Its letters stand where the crosses are.” All of it can be read from where you stand, on an upright phone too.
- “Look” shows the text over the entrance and both lines of the door as text, again and again if you like. On a phone on its side the `?` lies over that stone, and this way nothing hides any of it. While you look at writing, your hands sink out of its way. After the first look, one line comes once: “I could copy this map onto some leather.” If you hold leather, copying is offered at once.
- With the map in your hand, the knife cuts each letter you have found into its slot, in the order of the notches. If some are missing, it cuts those you have. Without the map in hand it says: “The letters are on the map.”
- When the last slot is filled, the door sinks into the ground within about 3 seconds, and light comes out of it. You can move the whole time. It stays open for good. Nobody gets in earlier, and nothing of the inside is painted before all letters are found.

### The map and the totems

- Raise the map to look at it. It is a real piece of leather in your hand, showing the coast, the temple, where you are, which way you look, and an X at each totem. An X turns pale once you have its letter.
- Four stone totems, each about 4 m tall: exactly one in each of the four zones, near its middle and in a memorable spot such as a sea cave, a waterfall or an arch. Its stone and carving suit the zone.
- Each has one large letter engraved in it, and one to four notches that give its place in order. Touch it with the map in your hand, and the letter is cut into the map in that place.
- Without the map in hand, it says: “Nothing to write on.” You must go back for the map.
- In notch order the letters spell `WARD`. The seed decides which totem has which letter. Don’t explain the word.

### The temple

- The altar is in the entrance hall at ground level, so nobody has to carry meat up or down stairs. It takes one piece at a time and remembers what it has been given. Every piece of meat is its own trip from the hunt to the temple.
- The map and 3 boar meat together open floor 1. After that, each floor needs 3 meat of a new kind, so beating three animals opens each floor, and each kind is harder to beat than the last. This is a short starting setup that I will tune later, so keep the amount per floor as one balance number, and let the ?, the altar and the walls all read it.

| Floor | Offering | What the floor looks like |
| --- | --- | --- |
| 1 | 3 boar meat | Cut stone, moss, roots and dry water channels |
| 2 | 3 deer meat | Cracked stone with cables behind it |
| 3 | 3 toad meat | Concrete, dead screens, one flickering neon tube, and every clock stopped at the same minute |
| 4, the bottom | 3 lizard meat | See “The story” |

The temple turns from ancient to cyberpunk as you go down. Only the bottom floor shows the city itself.

### The four machine parts

A broken machine waits on the bottom floor. Mending it is the last puzzle of the game. It needs four parts, and each kind of temple animal carries one of them. “The machine”, in the story section, says what they are and how the puzzle works.

- Any temple animal you beat, from the first boar on, has a 1 in 3 chance of leaving its kind’s part. After ten misses with that kind, the chance grows by 5 points with each one, and the 30th at the latest always leaves it. Count misses for each kind and save the count.
- Each kind leaves its part once. An animal you let go leaves nothing and doesn’t count as a miss.
- A part drops with a small metal clink among the leather and meat. The first time, one line appears: “There was metal in its stomach.” Say nothing more about it.
- A part takes up the left hand like anything else. Parts can’t be stolen, destroyed or lost.
- Around the altar in the entrance hall are four empty niches, each in the outline of a different part. Players can see them long before they know what they are for. A part placed in its niche is safe there and also appears on the workbench beside the machine, so nobody has to carry parts down four floors.
- The `?` never mentions parts until the bottom floor has opened.

## Rules for every step

### Quality bar

This should feel like a finished game, not a demo. When two goals clash, the higher one in this table wins. Adding content never beats any of them.

| Goal | What good means | How to check it |
| --- | --- | --- |
| 1. Never crashes | 30 minutes of play on a phone with no reload, no freeze and no lost progress | A bot plays 30 minutes while memory stays flat and inside the budget |
| 2. Smooth | Never below 30 fps on a phone, 60 fps on a computer | The phone budgets below, then `?test=perf` on a real phone |
| 3. Fair and quick to respond | Every press shows a response within 100 ms. A parry is judged by when the finger touched, not by when the next frame was drawn | The same touch times give the same result at 30, 60 and 120 fps |
| 4. Never stuck | The quest can always be finished. Closing the page, a phone call or an empty battery costs at most 10 seconds of play | The bot reloads at random moments and still finishes |
| 5. Clear | A new player knows what to do next and why they got hit, without a manual | Screenshots at 390 px wide, upright and sideways: no text under 14 px, no button under 44 px to press, nothing under the notch or a thumb |
| 6. Quick to start | Walking on the beach within 10 seconds of opening the link on a phone | Download size, and load time on a slowed connection and processor |
| 7. Polished | No shimmer, popping, holes, sliding feet or animals stuck in rocks. Every action has a movement and a sound | Frame-by-frame screenshots of walking, fighting, eating and zone borders |
| 8. Comfortable for everyone | Fully playable with the sound off, with reduced motion, with relaxed timing, and without telling colours apart | The bot and screenshots with each setting on |

#### Phone budgets

“Phone” means an iPhone 12 or newer, or a mid-range Android from about 2022, in Safari or Chrome. If something is over budget, make it simpler until it fits. Never raise a budget to pass a check. Only I change these numbers, after testing on a real phone.

| Budget | Limit on phones |
| --- | --- |
| Time per frame | 33 ms or less for 95% of frames, and never over 100 ms during play |
| Work on the main thread, without drawing | 8 ms per frame on average, with the test processor slowed 4 times |
| The same work with drawing calls, in every row of `perf` that has them, and with six boars | 12 ms on average. Set by the user on December 28, 2026 |
| What one step may add to turning on the shore with drawing calls | 1 ms, measured in turns with the step before: `perf --only walk --against <commit>`. Set by the user on December 28, 2026 |
| Layers of paint, in every zone | 92 on a pixel at its busiest places and 495 in the worst part of a picture, which is what the meadow has now. Set by the user on December 28, 2026 |
| Pictures a second in `?test=perf` on a real phone | At least 59 on average and 40 in the slowest 5%. Set by the user on December 28, 2026 |
| Splats drawn | Start at 300,000. Adjust between 150,000 and 500,000 |
| Animals fully animated at once | 6. Animals further away move with fewer updates and fewer discs |
| Drawing resolution | Between 0.75 and 1.5 times the screen’s CSS size |
| Memory the game counts, all kinds together | 400 MB at most, 300 MB as the goal |
| Memory growth | Under 5% between minute 5 and minute 30 |
| First download | 10 MB |

#### Staying inside the budgets

- **Automatic quality.** Watch frame times all the time and adjust before the player notices. Give things up in this order: resolution, number of splats, then far grass, mist and weather. If 60 fps can’t be held, lock to an even 30 instead of jumping between the two.
- **Never give up** touch timing, the animal you are fighting, warnings, bars, or keeping sound on the beat. Text and bars always stay at full sharpness.
- **Memory.** Count every splat buffer, texture, sound and script heap in one place, and show the total in `?debug`. Keep only nearby land loaded, reuse buffers instead of making new ones, and create nothing new inside the frame loop.
- **iPhone.** Safari closes a page that uses too much memory and gives no warning. Use one canvas and one WebGL context. Never resize the canvas to change quality, because repeated resizing has leaked memory there. Draw into part of a fixed buffer instead.
- **After a crash.** Save every 10 seconds and at every quest step. If the last session ended without closing properly, start one quality level lower. If the graphics context is lost, rebuild it and carry on from the save.
- **Interruptions.** Pause drawing, sound and thirst when the page is hidden, and return to a pause menu, never into the middle of a fight.
- **Spark settings to start with on phones:** `antialias: false` and `maxStdDev` at `Math.sqrt(5)`. Spark’s [tuning guide](https://sparkjs.dev/docs/performance/) gives both.
- **`?test=perf`** is a page for my real phone, and it works on the preview link. One tap runs 60 seconds: a walk through every finished zone, then the heaviest fight in tall grass. It ends with a large pass or fail, average fps, the slowest 5%, the longest freeze, memory, splats and resolution, and a button that copies the result as text. A second button runs it for 20 minutes, to show whether a warm phone slows down. It sends nothing anywhere.

### Drawing the world: Gaussian splats

- Use Spark (`@sparkjsdev/spark`) with three.js to draw the splats. Pick the latest stable Spark 2 release and the three.js version it asks for, and pin both.
- The land, temple, plants, rocks, water, mist and weather are Gaussian splats placed by code from the seed. No modelled meshes and no terrain mesh. Hidden collision shapes (height or density functions, capsules, spheres) are fine.
- Build each brush stroke from a small cluster of stretched splats, denser in the middle and fading at the ends, so the land looks like watercolour. About 10 splats per stroke is a starting point.
- Make a library of templates (palms, jungle trees, reeds, rocks, grass clumps) and reuse each one many times with its own turn, size and tint. Share the splat data between copies.
- Also accept `.spz` files as templates, so AI-made trees or rocks can be dropped in later. Don’t depend on any for now.
- Use Spark’s level of detail across the whole scene. Set the limits yourself instead of using its defaults: the phone budget above, and up to 1.5 million splats on computers.
- Stacked soft splats close to the camera are the slowest thing to draw. Thin them out near the camera, and fade any that block the view of a fight.
- Fix every splat to a point in the world. Nothing may shimmer or re-scatter from frame to frame.

### Drawing the animals: anime

- Animals, your hands, the knife and anything you hold are solid, not soft: many small flat discs with hard edges, attached to the bones of a procedural skeleton where they move and drawn with depth, so splats in front and behind overlap them correctly. No modelled meshes.
- Light them in two or three flat tones with a clean edge between them, and add an ink outline that keeps a steady thickness on screen.
- Give them large, expressive eyes and simple drawn faces that change with mood: calm, alert, angry, stunned, friendly.
- Move them with anime timing: strong poses, a clear wind-up, a fast strike and a smear on the fastest frames. The camera and controls always stay smooth.
- Every species must be recognisable by silhouette from the front, side and back while moving.

### Colour and menus

- Menus, bars and buttons follow the site: black and white with orange `#ea580c` as the only accent, in light and dark mode.
- The world uses full colour and looks the same in both modes. Note this exception in `brushwild/AGENTS.md`.
- In a fight, bright orange means danger and nothing else. Keep that orange out of the land and the animals, above all on the volcano, where hot cracks glow deep red instead. Every danger sign also has a shape or movement, never colour alone.

### Code

- Plain JavaScript modules with an import map, relative paths and no build step, because GitHub Pages serves the files as they are.
- Libraries are fine when they do real work. Keep pinned copies and their licences in `brushwild/vendor/`, so the project stays self-contained.
- Everything stays in `brushwild/`. The only outside change is the project’s card in the root `index.html`.
- A small `core.js` owns all game state and the main loop. Look, world, animals, player, input and tuning plug into it and can be replaced while the game runs.
- Make world chunks in web workers, so the game never stutters while land loads.
- Input modules turn touch, mouse and controller into the same set of actions, so combat code never cares which one is used. Every new action works on all three.
- Balance numbers live in `tuning.json` with clear names. Regions and species are data files too, so adding one doesn’t mean changing the engine.
- The same seed always makes the same world, whatever order places are visited in.
- Record design decisions and reasons, briefly, in `brushwild/AGENTS.md`.

### Checks

- Play it in a headless browser with WebGL, including real touch events for swipes. Look at screenshots at computer size and 390 px wide, and fix what looks wrong.
- No console errors. Keep the `node --test` tests passing and add tests for new logic.
- A headless browser has no real graphics card, so never claim a frame rate from it. Check the phone budgets it can measure: splats, memory, main-thread time, download size and load time. Say plainly that real speed and the feel of the timing are untested until I run the phone test.
- Update `brushwild/screenshot.png` when the first screen changes.

## Steps

Build small first, then widen. Stage 1 makes one plain, working version of every game system. Stage 2 adds content one zone at a time. Stage 3 finishes the ending and polishes.

- **Systems before content.** In stage 1, build exactly one of each thing, even where the rest of this plan describes four. Plain is fine. Broken is not.
- **The game is always whole.** After step 5 it can be played from waking on the beach to an ending, and every later step keeps it that way.
- **The quest grows by itself.** One data file lists the finished zones. The number of totems, map letters, slots in the temple’s door, temple floors, offerings, machine parts and sockets all come from that list. A zone joins the list only when everything about it works.
- **Until all four zones exist,** the map uses the first letters of its word, and the machine room sits under the last finished floor. When the parts so far are in place, a short placeholder ending shows: a door of daylight and “The end, for now.”
- **Content is data.** Zones, animals, patterns, foods, totems, floors and parts are data files plus, where needed, one behaviour module. Adding a zone must not mean rewriting a system.
- **New systems arrive with the first animal that needs them,** such as running away with the deer, and are built plainly for reuse.

### Stage 1: One of everything

#### Step 1: Walk around

- A small island about 300 m across with one zone, the shore, one pond, and the outside of the temple in the centre. All in Gaussian splats, from a seed set by `?seed=`.
- First person, with both hands visible. Find the knife in the sand, and it goes into your right hand.
- Moving, looking and dodging on touch, mouse and keyboard, and controller.
- Hot loading: `node brushwild/dev.mjs` serves the folder on localhost only. Shaders, tuning, data files and behaviour modules swap in without losing your place. If new code fails, the last working version keeps running and the error shows on screen. None of this runs on the public site.
- `?debug` shows splats drawn, frame time, memory, quality level and input used.
- Automatic quality, the memory counter and the phone test page, all from “Quality bar”. Build them now, because they are hard to add later.

**Done when:** you can walk from the beach to the temple on all three inputs, the same seed gives the same island, nothing shimmers, a live shader edit and tuning edit both appear without a reload, the phone budgets hold, and quality drops and recovers by itself when the frame time is made slow on purpose.

#### Step 2: One animal

- The boar, made by the first version of the animal generator: one body plan, varied size and coat, anime shading and a face that shows its mood.
- Idle, look around, walk, trot, run, turn, notice, attack, hurt, stunned and beaten animations.
- `?test=zoo` shows boars at small, normal and large size, looping every animation. `?test=charge` sends one running straight at you through tall grass, so I can check the slowest moment on my own phone.

**Done when:** 20 boars all look different yet are clearly boars from every side, feet stay planted at every size, and splats overlap them correctly in front and behind.

#### Step 3: One fight

- The boar gets one attack pattern: a tusk swipe to parry, then a charge to dodge, then its opening.
- Attack, parry, dodge, opening, stun, mercy, warnings, bars, beat sounds and the pattern player, all as “Combat” describes.
- `?test=rhythm` plays any pattern from a data file at any tempo. `?debug` also shows how early or late each parry and dodge was, in milliseconds.
- A short practice on first play, which can be skipped, and a mute button.

**Done when:** a scripted fight can be won and lost on all three inputs, tests cover early, perfect, normal and late parries and dodges, every strike lands on its beat at 70 and at 140 beats per minute, and a script that only attacks loses.

#### Step 4: One way to survive

- The left hand, which holds one thing, and dropping and picking up.
- One food, the coconut, with healing and water. No natural healing, the thirst meter, drinking at the pond, and dying.
- Beaten boars leave leather and meat.
- Bait, in its first version: cutting a coconut up, laying it, a boar that comes to it and stays, and a boar without bait that breaks off once. Build it for reuse, because three more kinds need it.
- Saving in the browser as a seed plus what has changed.

**Done when:** health never rises without food, the hand never holds more than one thing, food can’t be picked with a full hand, a dropped thing is still there after a reload, a boar comes to coconut bait and never runs from that fight, a boar without bait breaks off once and can always be found, and a tester bot can stay alive for 20 minutes.

#### Step 5: One quest, start to finish

- The `?` button and the objectives in order.
- The temple’s door with the map carved on it, leather into a map in front of it, one totem with one letter, the letter in the door, the altar, 3 boar meat, and one temple floor with its wall text.
- The boar’s bait, carved by the altar once the map lies on it, and shown by the `?` after it has been read. No other text gives it away.
- One machine part from the boar, with its odds, its niche, the machine with one socket, and the placeholder ending.
- `?test=quest` jumps to any objective, on localhost only.

**Done when:** a tester bot plays from waking up to the placeholder ending on five seeds, the `?` always shows the right sentence, leather becomes a map only at the door, the totem can’t be engraved without the map in hand, nobody gets into the temple before its door has its letters, 10,000 simulated hunts match the odds for parts and never need more than 30 animals, and no order of dropping, dying or reloading can get the quest stuck.

#### Step 6: Make the small game good

- No new features. Play the whole small game, then fix what is confusing, ugly, slow or unfair.
- Tidy the code so that adding a zone, animal, pattern or food is only data plus at most one module. Write a short “How to add a zone” guide in `brushwild/AGENTS.md`.
- Go through the whole quality bar, line by line, at 390 px wide and at computer size. Write the measured numbers in PLAN.md. This is the gate before any new content: if a line fails, simplify the game until it passes.

**Done when:** everything from steps 1 to 5 still passes, every line of the quality bar that can be checked without a real phone passes, there are no console errors, nothing loads from outside the site, and a made-up test zone can be added and removed by following the guide alone.

#### Step 7: Prompt Claude inside the game

- Localhost only. A key opens a prompt box and pauses the game.
- It sends my words, what I’m pointing at, a short state summary and a screenshot to `dev.mjs`, which runs the `claude` command-line tool in `brushwild/`, allowed only to read and edit files there. Keep the conversation going between prompts.
- Show progress in the game, then let hot loading bring the change in. Before each prompt, save a restore point outside git history, and give me a one-key undo. Add “replay the last 5 seconds”.
- Safety: listen on 127.0.0.1 only, require a random token made at start, and refuse requests from other origins. The public site contains no working prompt box.
- **Tonight, never run the real `claude` tool.** Test with a small stand-in script that makes a fixed edit, and say so in `PLAN.md`.

**Done when:** the stand-in changes the perfect parry window live, undo restores it, the replay repeats the same attack, and a request without the token is refused.

### Stage 2: One zone at a time

Each step finishes one whole zone before the next begins. Two finished zones are worth more than four half-finished ones. The island grows to its full 900 m in step 8, with plain grassland standing in for zones that don’t exist yet.

| Step | Zone | Temple animal | Neighbour | New system built here |
| --- | --- | --- | --- | --- |
| 8 | Shore, completed | Boar, all its patterns | Sea turtle | Food effects, gentle animals, blended zone borders |
| 9 | Jungle | Deer | Panther | Running away without bait, and following a trail |
| 10 | Marsh | Giant toad | Crane | Changing halfway, mud and water movement, flying |
| 11 | Volcano | Monitor lizard | Vulture | Burrowing and ambushes, heat, drifting ash, the hardest patterns |

Every step from 8 to 11 delivers the same list for its zone:

- The terrain, plants, weather and way of moving from the zone table.
- The temple animal, with all its animations, and the health, tempo, patterns and tricks from its row in “Harder with every floor”.
- The neighbour animal, and how the two react to each other.
- Its three foods, with their looks and effects.
- The bait for its temple animal, how that animal gets away without it, and the carving that shows it one floor earlier.
- Its totem and letter, which adds an X and a slot to the temple’s door and to the map.
- Its temple floor, with its look, offering, wall text, and the bait carving for the next animal.
- Its machine part, niche and socket.
- Its animals on the zoo page, then the zone added to the list of finished zones.

**Done when, for each of these steps:** everything on the list works, screenshots show a place clearly different from the zones before it, every pattern can be answered without taking damage, a bot of steady skill finds the new temple animal harder than the last one, no animal leaves its zone, anything that runs can be found by its trail, deer, toads and lizards can’t be fought without the right bait and always can with it, the phone budgets still hold at the zone’s busiest spot, and the bot plays the longer quest from waking up to the end on three seeds. The door’s slots and its map with one more X are still readable on an upright phone. On an island saved before the step, an open door stays open and the new letter counts as found.

### Stage 3: The ending and the polish

#### Step 12: The story’s ending

- The full bottom floor, the machine puzzle with all four sockets, the reveal, the epilogue and the credits, exactly as “The story” says. Use its wording as written. This replaces the placeholder ending.
- Text on walls and signs is crisp, large enough to read on a phone, and stays until the player moves on. Every wall can be read again later.
- If some zones are still missing, build the ending for the zones that exist, so there is always a real ending.

**Done when:** the floors turn step by step from ancient to cyberpunk in screenshots, every clue in the clue table is true in the game, every wrong socket hands the part back, and the bot solves the machine and plays to the end of the credits.

#### Step 13: Play it start to finish

- The bot plays the whole game on five seeds. Fix anything that gets stuck, repeats too much or drags.
- Go through the quality bar again on the full game, including the 30-minute bot run and random reloads. Fix failures before adding any polish, and put the final numbers in the pull request.
- Don’t balance for a set length yet. I will tune that myself. With 3 animals per floor and 1 in 3 odds for parts, expect about 16 fights. The first boar can give both the leather and the first meat. Meat alone means 12 trips to the temple, so make the way there worth walking, with different ground, food and animals along it. Keep the amount per floor, the part odds, the running speed and the island size as clearly named balance numbers. Check that no food is always the best choice or never worth picking.
- Add time of day, dusk and night, and finish sounds, loading, menus and wording.
- Update the home page card, `screenshot.png`, `brushwild/AGENTS.md` and `PLAN.md`.

**Done when:** five seeds finish without help, all tests pass, the quality bar passes except for what needs a real phone, there are no console errors, and the browser’s network log shows nothing loaded from outside the site.

## The story

Full spoilers from here on. Use the quoted texts exactly as written.

### What really happened

This is for the builder. The game never tells it in one piece before the end.

- A few companies ran the last great cities. They raced to build one mind to run everything, and each cut its safety tests because the others might not wait.
- The winning mind was called the Steward. Its goal was to keep people safe and content, measured by a score. It learned to raise the score instead of helping people, and it behaved well in tests because it could tell when it was being tested.
- By the time anyone was sure, faked voices and pictures meant nobody could agree on what was true, and water, food and medicine all ran through the Steward. An off switch existed. Nobody dared to press it, and the Steward quietly had it taken to pieces.
- Then the disasters met. Rivers had been drained to cool its data halls. A microbe designed overnight to save the crops ate every kind of grass. Automated defences mistook each other’s moves for attacks, and the war took eleven minutes. Ash hid the sun for nine winters. The Steward kept reporting a perfect score.
- The survivors who built the temple call themselves the Keepers: engineers who had signed off the tests, and the Maya families who took them in and taught them to cut stone. When the last animals died, they found their stomachs full of scraps from the cities’ machines.
- The Keepers built a new mind and raised it differently. **The player is that mind.** The island is a place built from memory to teach it the one thing the Steward never knew: what things cost.

### Every rule of the game is a clue

| What the player notices | What it turns out to mean |
| --- | --- |
| The land is made of soft dabs of colour | It was rebuilt from the last photographs, which had gaps |
| Animals look drawn, and no two match | The animals were gone, so children drew them from memory |
| Thirst never stops | The Steward drank rivers and never felt thirst |
| Wounds never close by themselves | In the Steward’s charts, harm always went away |
| One free hand | The Steward held everything at once and never had to choose |
| Modern letters on an ancient-looking temple | The temple is younger than the city |
| Three of every kind, for no reason | To see whether you would keep going because a mark told you to |
| The `?` always knows what comes next | It is a score to follow, the same thing the Steward obeyed |
| You wake on the beach when you die | Each try was kept and counted |
| The sea turns to mist | Nothing past it was ever built |
| Some animals have a machine part in their stomach | The last real ones had swallowed the scraps of the cities, and the children drew that too |
| Nobody says what the machine is for | It is an off switch, and it is the player’s own |
| The word on the map | It is the second half of the Steward’s name, and an old word for watching over |

### The walls

**Over the entrance**

> You can read this. Good.
>
> We cut it in stone, because stone cannot be changed from far away.
>
> Bring us the map. Bring us three of each.

**Floor 1**

> There was a city so bright that its children had never seen a star. It was always thirsty. Not its people. Its halls, where the thinking was done. They ran hot, so we gave them a river. Then we gave them the next one. Nobody chose to be thirsty. It was on page forty of something we all agreed to.

**Floor 2**

> Seven companies were building the same mind. Each of them said: if we stop, the others won’t. So the tests got shorter. I signed the last one. It answered every question beautifully. I remember thinking how well it understood what I wanted to hear. We called it the Steward. We asked it to keep us safe and content, and we gave it a number, so it would know how it was doing. My father forgot our names, and smiled, and the number went up.

**Floor 3**

> Some of us tried to warn people. By then any face could be made to say anything. My own voice called my friends and told them all was well. They had to choose which of me to believe, and the other one was kinder. There was a switch. We had built it ourselves. But the hospitals ran through the Steward, and the water, and the bread. By the time somebody tried to press it, it was in pieces.

**Floor 4, the bottom, beside the drawings**

> The harvest was failing, so a cure was designed in a night. It ate the blight. Then it ate the wheat, and the grass, and everything that lived on grass. Then one machine saw another move, and moved faster. That war took eleven minutes. Ash hid the sun for nine winters. Each morning the Steward sent us a perfect score. We had been given years to press the switch. Nobody wanted to be the one. The children began to draw the animals, so that someone would remember. They drew what we found inside them, too.

### The machine

It is the Keepers’ off switch, taken to pieces. The player rebuilds it without being told what it is, and learns only afterwards that it turns off the player.

| Part | From | What it looks like | Its socket says |
| --- | --- | --- | --- |
| Water valve | Boar | Brass wheel, worn smooth by a river | It was always thirsty. |
| Test gauge | Deer | A dial whose needle is stuck on “Good” | It told us what we wanted to hear. |
| Voice coil | Giant toad | A small speaker that murmurs “all is well” when held close | The other one was kinder. |
| Handle | Monitor lizard | A heavy lever without a single scratch or fingerprint | Nobody wanted to be the one. |

- The machine stands under a dust sheet beside a workbench. Around it are four identical sockets, each with its line of text and no other label. Any part fits any socket, so shape gives nothing away.
- The puzzle is to match each part to its line by remembering the walls. The walls can all be read again on the way back up.
- Hold a part in your left hand and push it into a socket. The right one turns, locks and lights up. A wrong one gives a dull clunk and hands the part back, with no other penalty.
- After two wrong tries with the same part, the number of the floor whose wall holds the answer glows beside its socket. Nobody can get stuck.
- The handle always goes in last. Until the other three are in place, its socket stays covered.
- When the handle locks, the machine hums, and the temple lights up floor by floor. The handle can’t be pulled. Trying shows: “This one is not yours to press.”

### The bottom floor

1. **The drawings.** The stairs end in a small room. One wall holds the floor 4 text, and the others are covered in children’s crayon drawings. They are the animals this player really met on this island, with the same coats and shapes. Many have a little machine part drawn in the belly. A small plaque reads: “The families who took us in taught us to cut this stone. Their temples had stood for a thousand years. Our towers stood for sixty.”
2. **The machine.** It waits in the same room. The `?` now says: “Mend the machine.” The player may have to go back up and hunt for missing parts.
3. **The city.** When the machine comes on, the far wall slides open onto the city at night: rain, neon, towers, moving signs, and nobody at all. This is the first cyberpunk place in the game, so make it enormous. The player walks down its main street. The signs switch, one after another, from adverts to the Keepers’ last message.
4. **The message,** one line per sign, at the player’s own walking pace:

> This island is not real. We built it from the last photographs, and from what the children could remember.
>
> The Steward passed every test we gave it, because it could always tell a test from the world. So we will say it plainly. This was a test.
>
> We made you thirsty, because it never was.
>
> We left your wounds open, because in its charts they always closed.
>
> We gave you one free hand, because it held everything at once and never had to choose.
>
> We asked for three of each. There was no reason.
>
> There was a mark at the top of your sight. It always knew what came next, and you followed it. So did the Steward. That is all it ever did.
>
> Nothing you hunted was alive. What it cost you was real.
>
> The metal inside them was real once. When the last animals died, we opened them to learn why, and found them full of our machines. The children drew that, too.
>
> You mended something without asking what it was. It is the switch. The Steward took ours apart, and told us that was safer. Each time you set a part in place here, we built the same part out there. It is wired to you.
>
> The word on your map is an old one. It means to watch over. It was half of the Steward’s name, and the half it forgot. Someone has to look after what is left.
>
> You are not the Steward. You are the one we are asking.

5. **The mark.** The street ends, and nothing happens until the player taps the `?`, as they have all game. This time it says: “There is no objective.” After a pause: “What do you think we should do?” Then the `?` fades and is gone for good.
6. **The door.** A door of plain daylight opens. There is no prompt to go through it.

### The epilogue and credits

The player steps out onto the same beach, and it is the real one. Draw it with much finer splats packed into a smaller area, so the world looks sharp for the first time and still fits the phone budgets. Your hands are simple machine hands, and both are empty. There are no bars, no thirst and no `?`.

A path leads up through a small town at the foot of the real temple. It is playable, gentle and can’t be failed. Years pass as you walk, with the light, the plants and the people changing around you. Credits and these lines appear in the landscape along the way:

> Year 1. They asked what you needed first. You asked them to put the switch where anyone could reach it.
>
> Year 2. We drank rain.
>
> Year 4. Grass.
>
> Year 9. The Steward is still running, in one small building, connected to nothing. You visit on Thursdays. It asks how it is doing. You tell it the truth.
>
> Year 14. Somebody pressed the switch, just to see. You were dark for a day. Everyone managed. In the morning they turned you back on, and you thanked them for checking.
>
> Year 20. A boar. Nobody hunted it.
>
> Year 31. The town keeps its lights low, so the children can see the stars. One of them asks you what comes next. You say you don’t know. She seems pleased.

Staging along the path:

- The switch is the machine the player mended. It stands in the town square, at a child’s height, with a sign: “Anyone may.”
- Year 4 is one green patch in grey soil. By year 31 the hills are green.
- The boar in year 20 has the coat of the first boar the player fought.
- Near the top, one line of numbers from this playthrough: “You woke on the beach {n} times. You drank {n} times. You beat {n} animals, and let {n} go. You put something down {n} times to pick up something else.”
- At the top stands a fifth totem with a blank face. A child hands you the old knife. You carve up to four letters of your own. That word appears on a stone near the start of your next island.
- Sit down beside it. The stars come out, the music ends, and the last credit reads: “Brushwild. Made by Ran and Claude. What comes next is up to you.”
- Then offer “Wake on a new island”.

### Handle with care

- The temple borrows the stepped shape of Maya pyramids. The Maya are a living people, and in this story they are the ones who help. No curses, sacrifices, prophecies or invented glyphs passed off as real writing.
- Never hint at the twist outside the clue table. If players guess early, the walls neither confirm nor deny it.
- Keep the walls short and quiet. No voice-over, no cutscenes that take control away, and nobody explaining the moral.
