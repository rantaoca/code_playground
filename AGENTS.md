# Coding Playground

A test environment for experimental projects.

## Structure

- Each project is self-contained in its own top-level folder, including its code, dependencies, and docs.
- The one shared folder is `account/`, the sign-in page and database access that any project can use.
- Keep the root clean. It holds only the project folders, `account/`, the landing page that lists them (`index.html`), `README.md`, this file, and repo config such as `.gitignore` and `.claude/`.
- When you add a project, add a card for it to `index.html`.
- Keep each card's screenshot current. When you update a project, retake the screenshot of its first screen in the same PR, or add one if its card has none. Save it as `screenshot.png` in the project's folder: an 800×500 window at 2x, in light mode.

## Look and feel

These apply to every project page. Older projects may not follow them yet: update one only when asked.

- **Black and white, with orange (`#ea580c`) as the only accent.** Use orange for very few things, such as the one item that matters most on a page. Don't use it for small text, which would be hard to read.
- **Light and dark mode.** Follow the device's setting with `color-scheme: light dark` and `light-dark()` colors. No switch needed.
- **A way home.** Each project's first screen has a "← Coding playground" link at the top left that goes to the home page. Screens deeper in a project link back one level.

## Database

Projects work signed out and save in the browser. Signing in is optional and syncs to one Neon project shared by all of them.

- **Each project has its own Postgres schema,** named after its folder. Every table has row-level security, so users reach only their own rows.
- **Never commit database passwords or API keys.** The repo is public. The Neon addresses in `account/account.js` are meant to be public.
- **Two databases.** The live site uses Neon's `production` branch. Everything else (PR previews, localhost) uses the `test` branch, with throwaway accounts and data.
- **Database changes are SQL files in the project's `db/` folder,** numbered in the order they run. Once merged, never edit one: add another.
- **In a PR:** run the new file on `test` and try the preview. When the owner approves, run it on `production`, check that both branches' schemas match, then merge.
- **The live page keeps running while the database changes,** so a change must work with the old page too. Add things first, and remove old ones in a later PR.

## Design decisions

- Document each design decision in an `AGENTS.md` in the most relevant folder: the project's folder, or a subfolder if it only affects that part. Create the file if it doesn't exist.
- Only add to this root file when a decision affects the whole repo.
- Keep entries short: what was decided and why.

## Hosting

- GitHub Pages serves the live site from `main`. Cloudflare Workers (project `code-playground`) builds a preview link for each pull request, so changes can be tried before merging.
- Cloudflare's config is written by the build command in its dashboard, not kept in the repo, so the root stays clean. It publishes every file except hidden ones such as `.git` and `.claude/`.
- The two sites have different addresses, so link between pages with relative paths.
