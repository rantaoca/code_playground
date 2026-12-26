# PWA Timer

A countdown timer that can be added to a phone's home screen, and notifies you when it ends even if you've left it. No build step.

- `index.html`: the page.
- `sw.js`: its service worker. Shows the notification, and opens the timer without a connection.
- `server/`: the Neon function `pwatimer`, which waits for the timer to end and sends a push message. `node --test` runs its tests.
- `db/`: which timers are running, and the key that signs the messages.

## Design decisions

- **A server does the waiting once you leave.** Phones stop the page soon after, and a service worker only runs for a few seconds when something wakes it. Only a push message can do that while the app is closed. The page still counts too, for the screen and the sound.
- **Being notified after you leave needs a sign-in,** so strangers can't use the server. The timer works without it.
- **It tells you when it's safe to leave,** once the server has the timer. If that fails, it says to keep the app open.
- **The server waits inside the function,** with `waitUntil`, because Neon's scheduled triggers only repeat. Neon allows 15 minutes, so a longer wait is handed to a new request every 14, and also when Neon restarts the function. If the server stops with no warning, that timer's message is lost.
- **Every start gets a new id.** When a wait ends, it sends a message only if its id is still in the database, so a paused or restarted timer never sends an old one.
- **The message is empty,** and `sw.js` has the text. An empty message needs no encryption, and nothing about the timer goes to Apple or Google.
- **The server makes its own signing key** and keeps it in the database, so there's no secret to set up.
- **It counts to a clock time, not down in steps,** so a slowed or paused page is still right when it catches up. The server is told the seconds left, in case the phone's clock is off.
- **Coming back late makes no sound.** It only says when the timer finished.
- **The running timer is saved in the browser,** since phones often close a page in the background.
- **Notifications go through the service worker,** because phones refuse them from the page. On an iPhone they only work once the timer is on the home screen.
- **The home-screen app covers the whole site (`scope`),** so that signing in happens inside it. An iPhone keeps that sign-in separate from Safari's.
