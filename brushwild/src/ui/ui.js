// Menus, prompts and messages. Always crisp HTML on top of the painting.
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

// What to press for each action, by device. Touch has its own buttons.
const NAMES = { keys: { touch: 'E', skip: 'Enter' }, pad: { touch: 'A', skip: 'Y' }, touch: { touch: '', skip: '' } };
const HOW = {
  touch: 'Left thumb walks, right thumb looks. Flick left to dodge.',
  keys: 'WASD to walk, mouse to look, Space to dodge.',
  pad: 'Left stick walks, right stick looks, B to dodge.',
};
// The pause menu lists the controls, for anyone who skipped the practice.
const KEYS = {
  touch: { Attack: 'Tap or swipe, right side', Parry: 'Parry button', Dodge: 'Flick, left side' },
  keys: { Attack: 'Click', Parry: 'Right click', Dodge: 'Space', Mute: 'M' },
  pad: { Attack: 'X', Parry: 'LB', Dodge: 'B', Mute: 'Y when paused' },
};
const ARMED = { touch: 'Tap or swipe on the right to use the knife.', keys: 'Click to use the knife.', pad: 'X to use the knife.' };
// The practice, one sentence at a time.
const LESSON = {
  parry: { touch: 'The ring has closed. Press <b>Parry</b> now.', keys: 'The ring has closed. <b>Right click</b> now to parry.', pad: 'The ring has closed. Press <b>LB</b> now to parry.' },
  dodge: { touch: 'A burst can’t be parried. <b>Flick</b> on the left to dodge.', keys: 'A burst can’t be parried. Press <b>Space</b> to dodge.', pad: 'A burst can’t be parried. Press <b>B</b> to dodge.' },
  attack: { touch: 'It’s out of breath. <b>Tap or swipe</b> on the right to attack.', keys: 'It’s out of breath. <b>Click</b> to attack.', pad: 'It’s out of breath. Press <b>X</b> to attack.' },
  done: 'Ring: parry. Burst: dodge. Then attack.',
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
    let sayUntil = 0, showing = null, told = null, wordUntil = 0, lesson = null;

    const tell = (text, seconds = 5) => { say.textContent = text; say.classList.add('on'); sayUntil = performance.now() + seconds * 1000; };
    const card = $('lesson'), gesture = $('gesture'), skip = $('skip'), mute = $('mute'), sound = /** @type {HTMLInputElement} */ ($('sound')), relaxed = /** @type {HTMLInputElement} */ ($('relaxed'));
    const teach = (what) => {
      lesson = what;
      card.hidden = !what || state.mode !== 'play';
      gesture.hidden = card.hidden || shared.using !== 'touch' || what === 'parry';
      parry.classList.toggle('ask', what === 'parry' && !card.hidden);
      if (!what) return;
      card.firstElementChild.innerHTML = LESSON[what][shared.using]; gesture.className = what; skip.firstElementChild.textContent = NAMES[shared.using].skip;
      sayUntil = 0; say.classList.remove('on');
    };
    const stopPractice = () => { if (core.get('fight')?.now?.practice) core.emit('skip'); };
    const settings = () => { sound.checked = state.settings.sound; relaxed.checked = state.settings.relaxed; mute.setAttribute('aria-pressed', String(!state.settings.sound)); mute.setAttribute('aria-label', state.settings.sound ? 'Mute' : 'Unmute'); };
    const play = () => { if (!start.disabled) core.setMode('play'); };
    const show = (mode) => {
      title.hidden = mode !== 'title'; pause.hidden = mode !== 'pause'; menu.hidden = mute.hidden = mode !== 'play';
      teach(lesson);
      if (mode !== 'play') { prompt.hidden = true; showing = null; say.classList.remove('on'); }
      if (mode === 'pause') { $('keys').innerHTML = Object.entries(KEYS[shared.using]).map(([what, how]) => `<dt>${what}</dt><dd>${how}</dd>`).join(''); $('resume').focus({ preventScroll: true }); }
      if (mode === 'play') {
        /** @type {HTMLElement} */ (document.activeElement)?.blur?.();
        if (!told) { told = shared.using; tell(HOW[told], 9); }
      }
    };
    const using = (name) => {
      document.body.dataset.using = name;
      if (told && told !== name && state.mode === 'play') { told = name; tell(HOW[name], 6); }
      showing = null; teach(lesson);
    };
    undo.push(core.on('mode', show), core.on('using', using), core.on('confirm', play), core.on('say', (text) => tell(text)));
    undo.push(core.on('fight', ({ name, detail }) => {
      const practice = core.get('fight')?.now?.practice;
      if (name === 'begin') { sayUntil = 0; say.classList.remove('on'); }
      if (name === 'wait') teach(detail.ask);
      else if (name === 'open' && practice) teach('attack');
      else if (name === 'go' || name === 'shut' || name === 'end' || (name === 'hit' && lesson === 'attack')) teach(null);
      else if (name === 'practised') { teach(null); if (detail) tell(LESSON.done, 6); }
      if (name !== 'judged' || practice || !WHY[detail.how]) return;
      word.textContent = WHY[detail.how]; word.classList.add('on'); wordUntil = performance.now() + 900;
    }));
    undo.push(core.on('settings', settings), core.on('taken', () => tell(ARMED[shared.using], 6)));
    listen(mute, 'click', () => { core.emit('mute'); mute.blur(); });
    listen(sound, 'change', () => core.emit('mute'));
    listen(relaxed, 'change', () => { state.settings.relaxed = relaxed.checked; core.emit('settings'); });
    listen(skip, 'pointerdown', (event) => { event.preventDefault(); stopPractice(); });
    listen(window, 'keydown', (event) => { if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return; if (event.code === 'KeyM') core.emit('mute'); if (event.code === 'Enter' && state.mode === 'play') stopPractice(); });
    undo.push(core.on('other', stopPractice)); // the spare button of a controller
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
    using(shared.using); settings(); show(state.mode);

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
