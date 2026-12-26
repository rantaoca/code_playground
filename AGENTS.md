# Coding Playground

A test environment for experimental projects.

## Structure

- Each project is self-contained in its own top-level folder, including its code, dependencies, and docs.
- Keep the root clean. It holds only the project folders, the landing page that lists them (`index.html`), `README.md`, this file, and repo config such as `.gitignore` and `.claude/`.
- When you add a project, add a card for it to `index.html`.
- Keep each card's screenshot current. When you update a project, retake the screenshot of its first screen in the same PR, or add one if its card has none. Save it as `screenshot.png` in the project's folder: an 800×500 window at 2x, in light mode.

## Look and feel

These apply to every project page. Older projects may not follow them yet: update one only when asked.

- **Black and white, with orange (`#ea580c`) as the only accent.** Use orange for very few things, such as the one item that matters most on a page. Don't use it for small text, which would be hard to read.
- **Light and dark mode.** Follow the device's setting with `color-scheme: light dark` and `light-dark()` colors. No switch needed.
- **A way home.** Each project's first screen has a "← Coding playground" link at the top left that goes to the home page. Screens deeper in a project link back one level.

## Design decisions

- Document each design decision in an `AGENTS.md` in the most relevant folder: the project's folder, or a subfolder if it only affects that part. Create the file if it doesn't exist.
- Only add to this root file when a decision affects the whole repo.
- Keep entries short: what was decided and why.

## Hosting

- GitHub Pages serves the live site from `main`. Cloudflare Workers (project `code-playground`) builds a preview link for each pull request, so changes can be tried before merging.
- Cloudflare's config is written by the build command in its dashboard, not kept in the repo, so the root stays clean. It publishes every file except hidden ones such as `.git` and `.claude/`.
- The two sites have different addresses, so link between pages with relative paths.
