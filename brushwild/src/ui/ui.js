// Menus, prompts and messages. Always crisp HTML on top of the painting.
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

// What to press for each action, by device. Touch has its own buttons.
const NAMES = { keys: { touch: 'E' }, pad: { touch: 'A' }, touch: { touch: '' } };
const HOW = {
  touch: 'Left thumb walks, right thumb looks. Flick left to dodge.',
  keys: 'WASD to walk, mouse to look, Space to dodge.',
  pad: 'Left stick walks, right stick looks, B to dodge.',
};
// Why a hit got through. Too late is only known a moment after it.
const WHY = { early: 'Too early', late: 'Too late', wrong: 'Dodge that one' };
const THINGS = { knife: 'Pick up the knife' };

export default {
  name: 'ui',
  order: 95,
  start(core) {
    const { state, shared } = core, title = $('title'), pause = $('pause'), prompt = $('prompt'), start = /** @type {HTMLButtonElement} */ ($('start')), say = $('say'), menu = $('menu');
    const view = /** @type {HTMLInputElement} */ ($('view')), bob = /** @type {HTMLInputElement} */ ($('bob')), undo = [];
    const listen = (on, name, run) => { on.addEventListener(name, run); undo.push(() => on.removeEventListener(name, run)); };
    const parry = $('parry'), word = $('word');
    let sayUntil = 0, showing = null, told = null, wordUntil = 0;

    const tell = (text, seconds = 5) => { say.textContent = text; say.classList.add('on'); sayUntil = performance.now() + seconds * 1000; };
    const play = () => { if (!start.disabled) core.setMode('play'); };
    const show = (mode) => {
      title.hidden = mode !== 'title'; pause.hidden = mode !== 'pause'; menu.hidden = mode !== 'play';
      if (mode !== 'play') { prompt.hidden = true; showing = null; say.classList.remove('on'); }
      if (mode === 'pause') $('resume').focus({ preventScroll: true });
      if (mode === 'play') {
        /** @type {HTMLElement} */ (document.activeElement)?.blur?.();
        if (!told) { told = shared.using; tell(HOW[told], 9); }
      }
    };
    const using = (name) => {
      document.body.dataset.using = name;
      if (told && told !== name && state.mode === 'play') { told = name; tell(HOW[name], 6); }
      showing = null;
    };
    undo.push(core.on('mode', show), core.on('using', using), core.on('confirm', play), core.on('say', (text) => tell(text)));
    undo.push(core.on('fight', ({ name, detail }) => {
      if (name !== 'judged' || !WHY[detail.how]) return;
      word.textContent = WHY[detail.how]; word.classList.add('on'); wordUntil = performance.now() + 900;
    }));
    listen(start, 'click', play);
    listen($('resume'), 'click', () => core.setMode('play'));
    listen(menu, 'click', () => core.setMode('pause'));
    // Acts when the finger lands, not when it lifts.
    listen(prompt, 'pointerdown', (event) => { event.preventDefault(); core.get('input').press('touch', event.timeStamp); });
    listen(view, 'input', () => { state.settings.view = Number(view.value); core.emit('settings'); });
    listen(bob, 'change', () => { state.settings.bob = bob.checked; core.emit('settings'); });
    view.value = String(state.settings.view); bob.checked = state.settings.bob;
    const another = new URLSearchParams(location.search);
    another.set('seed', String(Math.floor(Math.random() * 1e6)));
    /** @type {HTMLAnchorElement} */ ($('another')).href = `?${another}`;
    using(shared.using); show(state.mode);

    return {
      tell,
      frame() {
        if (start.disabled && core.ready) { start.disabled = false; start.textContent = 'Start'; }
        const thing = state.mode === 'play' && !shared.taking ? core.get('player')?.near : null, name = thing && thing === state.things.knife ? 'knife' : null;
        if (name !== showing) {
          showing = name;
          prompt.hidden = !name;
          if (name) { prompt.lastElementChild.textContent = THINGS[name]; prompt.firstElementChild.textContent = NAMES[shared.using].touch; }
        }
        const fights = state.mode === 'play' && Boolean(shared.foe) && shared.using === 'touch';
        if (parry.hidden === fights) parry.hidden = !fights;
        if (wordUntil && performance.now() > wordUntil) { wordUntil = 0; word.classList.remove('on'); }
        if (sayUntil && performance.now() > sayUntil) { sayUntil = 0; say.classList.remove('on'); }
      },
      stop() { for (const run of undo) run(); },
    };
  },
};
