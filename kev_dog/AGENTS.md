# Dog Sim

A test of running Kev, a small decision model, in a phone's browser. You say or do something, and Kev picks how Momo reacts. No build step.

The folder is still called `kev_dog`, so that the link stays the same.

- `index.html`, `style.css`, `app.js`: the page.
- `start.js`: starts the page, or a pull request's version of it.
- `download.js`: downloads Kev.
- `player.js`: runs Kev on the graphics chip. `multiply.js`: its own programs for multiplying.
- `recordings/`: what the player plays, one file for chips with half precision (`q4f16`) and one without (`q4`).
- `record/`: makes the recordings. Only needed when Kev or the library changes.
- `without-the-library.md`: how and why Kev runs from a recording, in detail. Keep it in step with `player.js` and `record/`.
- `report.js`: the log and the checks.
- `dog.js`: Momo's reactions, the prompt, and how Kev's chances become a choice.
- `momo.js`: shows Momo, and says which animation goes with which reaction.
- `tour.js`: a hidden test mode that steps through all 49 animations without loading Kev. Open the page with `?test`, or `?pr=<number>&test`.
- `momo/`: his pictures and their order. Don't edit these: `art/draw.mjs` makes them.
- `art/`: how Momo is drawn. `shapes.mjs` has his parts, `animations.mjs` has the frames. After a change, run `node draw.mjs` there. It needs Playwright.

`open-jev` writes the questions and reads the answers. Kev 0.6B is an open copy of TypeSafe's Jev, built on Qwen3 0.6B. It can't write. It gives a chance to each option it's shown.

## Design decisions

- **The model comes straight from Hugging Face** (`onnx-community/kev-0.6b-ONNX`, about 340 MB) and the browser keeps a copy. It's too big for GitHub. It only downloads after a tap.
- **Pull requests are tried on the live page with `?pr=<number>`** (`start.js`). Hugging Face refuses the usual previews on `workers.dev`, and each preview link would download Kev again. The live address keeps one copy of Kev for all versions. The import map in `index.html` is the one part it can't replace.
- **`?pr=` only runs pull requests from this repository, not from forks.** The live address also holds the sign-in the other projects use, so a stranger's code must never run there.
- **It downloads in 8 MB pieces,** each kept and tried again up to 5 times, so an interruption doesn't lose everything. The screen stays on meanwhile, and the exact model version is fixed so pieces always match.
- **The page hands memory back itself** (`free` in `download.js`), piece by piece. Left to the browser, it can stay in use for a long time.
- **Kev runs from a recording, without the AI library** (`player.js`, explained in `without-the-library.md`). The library (onnxruntime-web) made iPhones close the page about 25 seconds after Kev started, whatever was asked. The cause: Safari optimizes the library's code while it runs, and that takes gigabytes. In Safari's engine on Linux, with a pretend graphics chip, one question led to over 2 GB and constant questions to over 4 GB. With the optimizer off, it stayed at 370 MB. With the player it peaks at 272 MB. An iPhone allows 1.5 to 2 GB.
- **This works because every question is filled up to the same size** (384 pieces of text). Then the library tells the graphics chip the same steps each time, and only six inputs differ, which `player.js` works out. The recorder stops if that's ever not true, and compares the player's answers with the library's.
- **What didn't work against that:** freeing memory sooner, smaller questions, and reusing bind groups, since loading Kev is enough to set off the optimizer. Padding the library's busiest functions so Safari skips them was a chase without an end.
- **Kev goes to the graphics chip piece by piece,** so the page never holds all 335 MB.
- **On waking up, Kev gets one question with a known answer,** since each kind of graphics chip could get it wrong in its own way.
- **When it fails, the page tests each part itself** (`report.js`): the network, storage, the graphics chip and memory. It writes a report with a Copy button, because phones can't show us a log. The log is kept as it goes, so it survives the phone closing the page. Nothing is sent anywhere.
- **It needs a graphics chip the browser can use (WebGPU).** The player has no slower mode. The page checks before downloading.
- **It notices when the phone gave up.** Safari reloads a page that uses too much memory. While Kev is awake, the page leaves a note every second and takes it away when it's closed normally, so a note left behind means a crash.
- **Kev sees a short version of each reaction,** such as "beg: owner eats". All 49 fit in one question of about 340 pieces of text, down from 600 with the full sentences.
- **Kev is asked once, about all 49 reactions.** Six smaller questions, in rounds, meant 1,152 pieces of text for each reply instead of 384. One question also does better: Kev's first choice made sense for 39 of 49 test messages, up from 36. The rounds came from a time when a question of 700 pieces made an iPhone take the graphics chip away after 5 seconds.
- **The work of a question is handed to the chip in 12 parts,** so no single one takes long. If the chip still gives up, the page reloads and uses 60. The setting that works is remembered.
- **The page tries three programs for the multiplications, and keeps the fastest.** They take most of the time, and give the same numbers. The library's has 128 workers wait for each other, and ours (`multiply.js`) don't. Which is faster depends on the chip.
- **Kev's favorites are toned down.** It gives some reactions, such as wiggling with joy, to almost anything. `USUAL` in `dog.js` has its answers to three messages that say nothing. They're stored, so the phone doesn't have to ask again.
- **No memory.** With earlier messages included, Kev repeated what the dog had just done: 1 of 12 choices made sense. The best of four other ways to write the history got 4 of 6.
- **Momo picks by chance between close choices,** so he isn't the same every time. In the same tests, this made no more mistakes.
- **There's no chat log.** Momo is in the middle, with one line saying what he does and a box to type in. The report shows on the first screen when Momo doesn't wake up, or after "Test this device", which keeps the log of the last visit.
- **Momo is a blue merle Australian shepherd in pixel art, drawn in code.** His parts are shapes, turned into pixels one by one and stacked. Between frames they only move by whole pixels, so nothing shimmers. Eyes, nose and mouth are placed pixel by pixel. He has a big head, short legs and faces you, so you can read his mood.
- **6 frames a second,** which suits the style. Each animation is a start that plays once and a loop. Sitting, lying, staying, sleeping and cuddling last until the next message. The rest go back to idling after a few seconds. To get up, he plays the start backwards.
- **Every reaction has its own animation.** They share about 20 poses and a few props, so most are a few lines in `art/animations.mjs`. A new reaction needs one there, and a line in `ANIMATION` in `momo.js`. You only show up as a hand or legs, and his toys and bowls are orange.
- **All pictures are in one file,** `momo/momo.png` (about 260 KB), so the page loads one file. Pictures that are the same are kept once.
- **He's shown at whole sizes only** (2, 3 or 4 times as big), so every pixel is a clean square. Your hand, your lap and the door are stretched to the edge of the screen, so they aren't cut off in mid-air. When you're standing, your legs end at about the height of his forehead when he jumps up, so they don't take over the picture. With less motion set on the device, he holds one picture.
- **Momo's picture lies on top of its frame** and can't stretch it, since the picture is sized to fit the frame. Just after an update, a phone mixed the new page with the old style file, which gave the frame no height, and they made each other grow without end.
- **The style file's link has a number** (`style.css?v=2`). Browsers keep files for 10 minutes, so raise it when the page and its style change together.
- **Nothing is saved.** Reloading starts again, apart from the model.
