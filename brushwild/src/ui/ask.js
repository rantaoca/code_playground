// The ? at the top of the screen, what you read, and the card at the end. Never explain the ?, and never take it away.
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const KEY = { keys: 'E', pad: 'A', touch: '' }, AWAY = 3.6; // metres from where you began to read

export default {
  name: 'ask',
  order: 96,
  after: ['quest', 'ui'],
  start(core) {
    const { state, shared } = core, quest = core.get('quest'), ask = $('ask'), goal = $('goal'), read = $('read'), ending = $('ending'), stay = $('stay'), undo = [];
    const listen = (on, name, run) => { on.addEventListener(name, run); undo.push(() => on.removeEventListener(name, run)); };
    let open = false, page = null;
    const show = (yes) => { open = yes && state.mode === 'play'; goal.hidden = !open; ask.setAttribute('aria-expanded', String(open)); if (open) { goal.textContent = quest.now.text; turn(null); } };
    const turn = (to) => {
      page = to; read.hidden = !to;
      if (!to) return;
      if (open) show(false);
      read.replaceChildren(...to.text.split('\n\n').map((words) => { const p = document.createElement('p'); p.textContent = words; return p; })); read.scrollTop = 0;
    };
    const pulse = () => { ask.classList.remove('pulse'); void ask.offsetWidth; ask.classList.add('pulse'); };
    const close = () => { ending.hidden = true; };
    ask.setAttribute('aria-label', '?');
    undo.push(core.on('press', (action) => { if (action === 'ask') show(!open); if (action === 'touch' && !ending.hidden) close(); }),
      core.on('objective', () => { if (open) goal.textContent = quest.now.text; pulse(); }),
      core.on('read', (one) => turn(page?.text === one.text ? null : one)), // the same button again puts it away
      core.on('ending', () => { turn(null); show(false); ending.hidden = false; stay.firstElementChild.textContent = KEY[shared.using]; }),
      core.on('mode', (mode) => { ask.hidden = mode !== 'play'; if (mode !== 'play') { show(false); turn(null); } }),
      core.on('fight', ({ name }) => { if (name === 'begin') turn(null); }), core.on('fallen', () => { turn(null); close(); }));
    listen(ask, 'pointerdown', (event) => { event.preventDefault(); core.get('input').press('ask', event.timeStamp); ask.blur(); });
    listen(ask, 'animationend', () => ask.classList.remove('pulse'));
    listen(read, 'click', () => turn(null));
    listen(stay, 'click', () => { close(); stay.blur(); });
    ask.hidden = state.mode !== 'play';
    return {
      get open() { return open; }, get page() { return page; },
      frame() { const p = state.player; if (page && (p.room !== page.room || Math.hypot(p.x - page.x, p.z - page.z) > AWAY)) turn(null); },
      stop() { for (const run of undo) run(); show(false); turn(null); close(); },
    };
  },
};
