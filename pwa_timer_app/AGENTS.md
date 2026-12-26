# PWA Timer

A countdown timer that can be added to a phone's home screen. No build step: `index.html` is the page, and `sw.js` is its service worker.

## Design decisions

- **The page does the counting, not the service worker,** because browsers stop a service worker after a few seconds.
- **It can't ring on a locked phone.** The phone pauses the page, and waking it would need a server that sends push messages. So the page keeps the screen on, and says when the timer finished if you come back late.
- **It counts to a clock time, not down in steps,** so a slowed or paused page is still right when it catches up.
- **The running timer is saved in the browser,** since phones often close a page in the background.
- **Notifications go through the service worker,** because phones refuse them from the page. On an iPhone they only work once the timer is on the home screen. They only show when you're looking at something else.
