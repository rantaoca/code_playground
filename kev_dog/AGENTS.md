# Jeff the Dog

A test of running Kev, a small decision model, in a phone's browser. You say or do something, and Kev picks how Jeff reacts. No build step.

- `index.html`, `style.css`, `app.js`: the page.
- `start.js`: starts the page, or a pull request's version of it.
- `download.js`: downloads Kev.
- `player.js`: runs Kev on the graphics chip.
- `recordings/`: what the player plays, one file for chips with half precision (`q4f16`) and one without (`q4`).
- `record/`: makes the recordings. Only needed when Kev or the library changes.
- `report.js`: the log and the checks.
- `dog.js`: Jeff's reactions, the prompt, and how Kev's chances become a choice.

`open-jev` writes the questions and reads the answers. Kev 0.6B is an open copy of TypeSafe's Jev, built on Qwen3 0.6B. It can't write. It gives a chance to each option it's shown.

## Design decisions

- **The model comes straight from Hugging Face** (`onnx-community/kev-0.6b-ONNX`, about 340 MB) and the browser keeps a copy. It's too big for GitHub. It only downloads after a tap.
- **Pull requests are tried on the live page with `?pr=<number>`** (`start.js`). Hugging Face refuses the usual previews on `workers.dev`, and each preview link would download Kev again. The live address keeps one copy of Kev for all versions. The import map in `index.html` is the one part it can't replace.
- **`?pr=` only runs pull requests from this repository, not from forks.** The live address also holds the sign-in the other projects use, so a stranger's code must never run there.
- **It downloads in 8 MB pieces,** each kept and tried again up to 5 times, so an interruption doesn't lose everything. The screen stays on meanwhile, and the exact model version is fixed so pieces always match.
- **The page hands memory back itself** (`free` in `download.js`), piece by piece. Left to the browser, it can stay in use for a long time.
- **Kev runs from a recording, without the AI library** (`player.js`). The library (onnxruntime-web) made iPhones close the page about 25 seconds after Kev started, whatever was asked. The cause: Safari optimizes the library's code while it runs, and that takes gigabytes. In Safari's engine on Linux, with a pretend graphics chip, one question led to over 2 GB and constant questions to over 4 GB. With the optimizer off, it stayed at 370 MB. With the player it peaks at 272 MB. An iPhone allows 1.5 to 2 GB.
- **This works because every question is filled up to the same size** (192 pieces of text). Then the library tells the graphics chip the same 1,186 steps each time, and only six inputs differ, which `player.js` works out. The recorder stops if that's ever not true, and compares the player's answers with the library's.
- **What didn't work against that:** freeing memory sooner, smaller questions, and reusing bind groups, since loading Kev is enough to set off the optimizer. Padding the library's busiest functions so Safari skips them was a chase without an end.
- **Kev goes to the graphics chip piece by piece,** so the page never holds all 335 MB.
- **On waking up, Kev gets one question with a known answer,** since each kind of graphics chip could get it wrong in its own way.
- **When it fails, the page tests each part itself** (`report.js`): the network, storage, the graphics chip and memory. It writes a report with a Copy button, because phones can't show us a log. The log is kept as it goes, so it survives the phone closing the page. Nothing is sent anywhere.
- **It needs a graphics chip the browser can use (WebGPU).** The player has no slower mode. The page checks before downloading.
- **It notices when the phone gave up.** Safari reloads a page that uses too much memory. While Kev is awake, the page leaves a note every second and takes it away when it's closed normally, so a note left behind means a crash.
- **Each reaction comes with a hint about when a dog would do it.** On 24 messages not used for tuning, Kev's first choice made sense for 18, up from 13 without hints.
- **Kev is asked in rounds:** 5 groups of about 10 reactions, then a final between the best 2 of each. One question with all 49 (about 700 tokens) made an iPhone take the graphics chip away after 5 seconds. Rounds do as well: 36 of 49 test messages, the same as all at once.
- **If the graphics chip gives up, the page reloads and tries smaller rounds by itself.** The setting that works is remembered.
- **Kev's favorites are toned down.** It gives some reactions, such as wiggling with joy, to almost anything. `USUAL` in `dog.js` has its answers to three messages that say nothing. They're stored, so the phone doesn't have to ask again.
- **No memory.** With earlier messages included, Kev repeated what the dog had just done: 1 of 12 choices made sense. The best of four other ways to write the history got 4 of 6.
- **Jeff picks by chance between close choices,** so he isn't the same every time. In the same tests, this made no more mistakes.
- **The prompt can be changed on the page,** because trying things out is the point.
- **Nothing is saved.** Reloading starts again, apart from the model.
