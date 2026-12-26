# Coding Playground

A test environment for experimental projects.

## Structure

- Each project is self-contained in its own top-level folder, including its code, dependencies, and docs.
- Keep the root clean. It holds only the project folders, the landing page that lists them (`index.html`), `README.md`, this file, and repo config such as `.gitignore` and `.claude/`.
- When you add a project, add a card for it to `index.html`.

## Design decisions

- Document each design decision in an `AGENTS.md` in the most relevant folder: the project's folder, or a subfolder if it only affects that part. Create the file if it doesn't exist.
- Only add to this root file when a decision affects the whole repo.
- Keep entries short: what was decided and why.

## Hosting

- GitHub Pages serves the live site from `main`. Cloudflare Workers (project `code-playground`) builds a preview link for each pull request, so changes can be tried before merging.
- Cloudflare's config is written by the build command in its dashboard, not kept in the repo, so the root stays clean. It publishes every file except hidden ones such as `.git` and `.claude/`.
- The two sites have different addresses, so link between pages with relative paths.
