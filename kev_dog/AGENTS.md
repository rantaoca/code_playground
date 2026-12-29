# Jeff the Dog

A test of running Kev, a small decision model, in a phone's browser. You say or do something, and Kev picks how Jeff reacts. No build step.

- `index.html`, `style.css`, `app.js`: the page.
- `start.js`: starts the page, or a pull request's version of it.
- `download.js`: downloads Kev.
- `graphics.js`: keeps memory steady while Kev answers.
- `report.js`: the log and the checks.
- `dog.js`: Jeff's reactions, the prompt, and how Kev's chances become a choice.

Kev 0.6B is an open copy of TypeSafe's Jev, built on Qwen3 0.6B. It can't write. It gives a chance to each option it's shown.

## Design decisions

- **The model comes straight from Hugging Face** (`onnx-community/kev-0.6b-ONNX`, about 340 MB) and the browser keeps a copy. It's too big for GitHub. It only downloads after a tap.
- **Pull requests are tried on the live page with `?pr=<number>`** (`start.js`). Hugging Face refuses the usual previews on `workers.dev`, and each preview link would download Kev again. The live address keeps one copy of Kev for all versions. The import map in `index.html` is the one part it can't replace.
- **`?pr=` only runs pull requests from this repository, not from forks.** The live address also holds the sign-in the other projects use, so a stranger's code must never run there.
- **It downloads in 8 MB pieces,** each kept and tried again up to 5 times. The library's own download is one 335 MB request, so an interruption lost everything. The screen stays on meanwhile, and the exact model version is fixed so pieces always match.
- **The page hands memory back itself** (`free` in `download.js`). Left to the browser, two copies of Kev (745 MB) stayed in the page after loading, and an iPhone closed the page at the first message. The weights now go into one block, which is released as soon as the graphics chip has them.
- **Graphics memory is reused between questions** (`graphics.js`). The library makes about 1,300 bind groups for each question, and Safari hardly ever frees them, so an iPhone closed the page after 11 to 22 questions. It's a [known problem](https://github.com/microsoft/onnxruntime/issues/33750) without a fix so far. Every question is filled up to the same size, and memory is handed out in a fixed order, so each step finds last time's bind group. After the first question, no new ones are made. Kev's answers stay the same.
- **The library's memory setting has to be `lazyRelease`.** The others shuffle memory, and then under 20% was reused.
- **When it fails, the page tests each part itself** (`report.js`): the network, storage, the graphics chip and memory. It writes a report with a Copy button, because phones can't show us a log. The log is kept as it goes, so it survives the phone closing the page. Nothing is sent anywhere.
- **It needs a graphics chip the browser can use (WebGPU).** The browser's slower mode lacks an operation this copy of Kev uses. The page checks before downloading.
- **It notices when the phone gave up.** Safari reloads a page that uses too much memory. A note in the browser from before loading shows that this happened.
- **Each reaction comes with a hint about when a dog would do it.** On 24 messages not used for tuning, Kev's first choice made sense for 18, up from 13 without hints.
- **Kev is asked in rounds:** 5 groups of about 10 reactions, then a final between the best 2 of each. One question with all 49 (about 700 tokens) made an iPhone take the graphics chip away after 5 seconds. Rounds do as well: 36 of 49 test messages, the same as all at once.
- **If the graphics chip gives up, the page reloads and tries a lighter setting by itself.** The library can't recover without a reload. The setting that works is remembered.
- **Kev's favorites are toned down.** It gives some reactions, such as wiggling with joy, to almost anything. `USUAL` in `dog.js` has its answers to three messages that say nothing. They're stored, so the phone doesn't have to ask again.
- **No memory.** With earlier messages included, Kev repeated what the dog had just done: 1 of 12 choices made sense. The best of four other ways to write the history got 4 of 6.
- **Jeff picks by chance between close choices,** so he isn't the same every time. In the same tests, this made no more mistakes.
- **The prompt can be changed on the page,** because trying things out is the point.
- **Nothing is saved.** Reloading starts again, apart from the model.
