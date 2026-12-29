Ran's coding playground: https://rantaoca.github.io/code_playground/

## Under the hood

What's technically interesting about each project. The pages are plain HTML, CSS and JavaScript on **GitHub Pages**, without a build step.

- [Dog Sim](kev_dog/): Kev, a 0.6B AI decision model from **Hugging Face**, runs entirely in the phone's browser on **WebGPU**. The usual AI library (**ONNX Runtime Web**) made Safari run out of memory, so its graphics commands were recorded once and the page plays them back ([how it works](kev_dog/without-the-library.md)). The dog is **pixel art drawn in code**: SVG shapes turned into pixels and stacked into frames.
- [Bayesian Optimizer](bayesian_optimizer/): Suggests what to try next with **Gaussian processes** and **expected improvement**, written from scratch in JavaScript. It can also learn from "better or worse" answers alone, with a **preferential Gaussian process**.
- [Anki JP Vocab](anki-jp-vocab/): Claude makes and fixes Japanese flashcards through a **Claude routine** that the review page starts, an API or an **MCP** connector, with voices from **ElevenLabs**. A link then adds each card to **AnkiMobile**.
- [PWA Timer](pwa_timer_app/): An installable **PWA** that notifies you even when it's closed. A **Neon Function** waits for the timer to end, then wakes the phone's **service worker** with **Web Push**.
- [Sign-in and sync](account/), shared by the projects: **Neon Auth** and **Neon Postgres**, which pages reach directly through the **Data API**. **Row-level security** keeps each user to their own rows, and **GitHub Actions** updates the database after a merge.
