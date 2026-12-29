# Coding Playground

A test environment for experimental projects.

## Structure

- Each project is self-contained in its own top-level folder, including its code, dependencies, and docs.
- The one shared folder is `account/`, the sign-in page and database access that any project can use.
- Keep the root clean. It holds only the project folders, `account/`, the landing page that lists them (`index.html`), `README.md`, this file, and repo config such as `.gitignore`, `.github/`, and `.claude/`.
- When you add a project, add a card for it to `index.html`.
- Keep "Under the hood" in `README.md` current. When you add a project, or change what's technically unusual about one, update its entry in the same PR: one or two sentences, with the technologies in bold.
- Keep each card's screenshot current. When you update a project, retake the screenshot of its first screen in the same PR, or add one if its card has none. Save it as `screenshot.png` in the project's folder: an 800×500 window at 2x, in dark mode to match the home page.

## Look and feel

These apply to every project page. Older projects may not follow them yet: update one only when asked.

- **Black and white, with orange (`#ea580c`) as the only accent.** Use it for the main button on a screen, the line under a section heading, the title's full stop, and the one item that matters most. Everything else stays black and white. Text on an orange button is near-black (`#0a0a0a`), since white is hard to read on it. For the same reason, don't use orange for small text.
- **Light and dark mode.** Follow the device's setting with `color-scheme: light dark` and `light-dark()` colors. No switch needed. The home page is the exception: it's always dark.
- **A way home.** Each project's first screen has a "← Coding playground" link at the top left that goes to the home page. Screens deeper in a project link back one level.

## Database

Projects work signed out and save in the browser, unless their `AGENTS.md` says why not. Signing in is optional and syncs to one Neon project shared by all of them.

- **Each project has its own Postgres schema,** named after its folder. Every table has row-level security, so users reach only their own rows.
- **Never commit database passwords or API keys.** The repo is public. The Neon addresses in `account/account.js` are meant to be public.
- **Two databases.** The live site uses Neon's `production` branch. Everything else (PR previews, localhost) uses the `test` branch, with throwaway accounts and data.
- **Database changes are SQL files in the project's `db/` folder,** numbered in the order they run. Once merged, never edit one: add another.
- **In a PR,** run the new file on `test` by hand, so the preview works. Say in the PR what changes in the database, above all if it deletes or rewrites data.
- **Merging runs it on `production`.** `.github/workflows/database.yml` runs each new file once and records it in `playground.migrations`. If a file fails, nothing in it is applied. It uses the `NEON_API_KEY` repository secret, a key limited to this one Neon project.
- **The page and the database update at slightly different times,** so a change must work with the old page too. Add things first, and remove old ones in a later PR.

## Server functions and files

For what a static page can't do, such as using a paid service's key.

- **One Neon function per project,** in its `server/` folder. It checks the user's sign-in on every request, and accepts only this site's addresses.
- **`.github/workflows/server.yml` puts it on Neon:** the `test` branch from a pull request, `production` after a merge.
- **Keys are GitHub repository secrets,** given to both functions, so a preview can be tried in full. That's safe because only the test accounts can sign in there. Each key is optional, so a page must work when a service isn't connected.
- **Files go in Neon's storage,** in a bucket named after the project. Only the function writes to it.

## Design decisions

- Document each design decision in an `AGENTS.md` in the most relevant folder: the project's folder, or a subfolder if it only affects that part. Create the file if it doesn't exist.
- Only add to this root file when a decision affects the whole repo.
- Keep entries short: what was decided and why.

## Hosting

- GitHub Pages serves the live site from `main`. Cloudflare Workers (project `code-playground`) builds a preview link for each pull request, so changes can be tried before merging.
- Cloudflare's config is written by the build command in its dashboard, not kept in the repo, so the root stays clean. It publishes every file except hidden ones such as `.git` and `.claude/`.
- The two sites have different addresses, so link between pages with relative paths.
- **If a preview link can't test something,** such as a big saved download or a service that only accepts the live address, the live page can load a pull request's code itself, with `?pr=<number>`. See `kev_dog/start.js`. Only allow pull requests from this repo, never forks: the live address also holds the sign-in.
