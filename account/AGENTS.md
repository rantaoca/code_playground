# Account

Sign-in for every project, on Neon Auth and Neon's Data API.

- `account.js`: signing in and out, and requests to a project's tables. A project loads it with `<script src="../account/account.js"></script>`.
- `index.html`, `page.js`: the sign-in page. Link to it with `../account/?from=<project folder>` to come back afterwards.

## Design decisions

- **No sign-up.** The owner is the only user. New accounts are turned off in Neon as well as missing from the page, and are added in Neon by hand.
- **Email and password only.** Google sign-in needed more setup than one user is worth.
- **The first password comes from "Set or reset password",** which emails a link, so nobody else ever sees it.
- **The session is Neon's cookie, not a token in `localStorage`,** so scripts can't read it. It's a partitioned cookie, which iPhones accept from iOS 26.2. If a browser drops it, the page says so.
- **`from` accepts only a folder name,** so a link can't send anyone to another site.
- **The address decides the database:** `rantaoca.github.io` uses the live one, and anything else uses the test one. Sign-in is hidden on the live site while `LIVE` is null.
