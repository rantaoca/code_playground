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
