// Menus, prompts and messages. Always crisp HTML on top of the painting.
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

// What to press for each action, by device. Touch has its own buttons.
const NAMES = { keys: { touch: 'E', skip: 'Enter', use: 'F', drop: 'Q', bait: 'R' }, pad: { touch: 'A', skip: 'Y', use: '↑', drop: '↓', bait: '←' }, touch: { touch: '', skip: '', use: '', drop: '', bait: '' } };
const HOW = {
  touch: 'Left thumb walks, right thumb looks. Flick left to dodge.',
  keys: 'WASD to walk, mouse to look, Space to dodge.',
  pad: 'Left stick walks, right stick looks, B to dodge.',
};
// The pause menu lists the controls, for anyone who skipped the practice.
const KEYS = {
  touch: { Attack: 'Tap or swipe, right side', Parry: 'Parry button', Dodge: 'Flick, left side', Drop: 'Hold the left button', '?': 'Tap it' },
  keys: { Attack: 'Click', Parry: 'Right click', Dodge: 'Space', 'Pick up, drink': 'E', 'Eat, make, open': 'F', 'Make bait': 'R', Drop: 'Q', '?': 'H', Mute: 'M' },
  pad: { Attack: 'X', Parry: 'LB', Dodge: 'B', 'Pick up, drink': 'A', 'Eat, make, open': 'D-pad up', 'Make bait': 'D-pad left', Drop: 'D-pad down', '?': 'View button', Mute: 'Y when paused' },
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
// What the button says when you can touch something.
const TOUCH = { knife: () => 'Pick up the knife', lying: (name) => `Pick up the ${name}`, fruit: (name) => `Pick the ${name}`, water: () => 'Drink' };

export default {
  name: 'ui',
  order: 95,
  start(core) {
    const { state, shared } = core, title = $('title'), pause = $('pause'), prompt = $('prompt'), start = /** @type {HTMLButtonElement} */ ($('start')), say = $('say'), menu = $('menu');
    const view = /** @type {HTMLInputElement} */ ($('view')), bob = /** @type {HTMLInputElement} */ ($('bob')), undo = [];
    const listen = (on, name, run) => { on.addEventListener(name, run); undo.push(() => on.removeEventListener(name, run)); };
    const parry = $('parry'), word = $('word'), held = $('held'), use = $('use'), bait = $('bait'), drop = $('drop');
    let holds = null, pressed = 0, dropped = false, filled = -1;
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
      if (mode !== 'play') { prompt.hidden = held.hidden = true; showing = holds = null; pressed = 0; say.classList.remove('on'); }
      for (const link of [$('another'), $('elsewhere')]) { delete link.dataset.sure; link.textContent = 'A different island'; }
      if (mode === 'pause') { $('keys').innerHTML = Object.entries(KEYS[shared.using]).map(([what, how]) => `<dt>${what}</dt><dd>${how}</dd>`).join(''); $('resume').focus({ preventScroll: true }); }
      if (mode === 'play') {
        /** @type {HTMLElement} */ (document.activeElement)?.blur?.();
        if (!told) { told = shared.using; tell(HOW[told], 9); }
      }
    };
    const using = (name) => {
      document.body.dataset.using = name;
      if (told && told !== name && state.mode === 'play') { told = name; tell(HOW[name], 6); }
      showing = holds = null; teach(lesson);
      for (const [button, action] of /** @type {[HTMLElement, string][]} */ ([[use, 'use'], [bait, 'bait'], [drop, 'drop']])) button.querySelector('kbd').textContent = NAMES[name][action];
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
    // What you hold: a tap uses it, holding the button drops it. If it can only be dropped, a tap is enough.
    const press = (action, event) => core.get('input').press(action, event.timeStamp);
    listen(use, 'pointerdown', (event) => {
      event.preventDefault();
      const facts = core.get('things').about;
      if (facts?.holds) { core.get('input').hold('use', true); press('use', event); } else if (state.hands.left?.kind !== 'food' && !facts?.button && shared.using === 'touch') press('drop', event); else { pressed = performance.now(); dropped = false; }
    });
    listen(window, 'pointerup', (event) => { core.get('input').hold('use', false); if (pressed && !dropped && event.target instanceof Node && use.contains(event.target)) press('use', event); pressed = 0; });
    listen(window, 'pointercancel', () => { core.get('input').hold('use', false); pressed = 0; });
    listen(bait, 'pointerdown', (event) => { event.preventDefault(); press('bait', event); });
    listen(drop, 'pointerdown', (event) => { event.preventDefault(); press('drop', event); });
    listen(view, 'input', () => { state.settings.view = Number(view.value); core.emit('settings'); });
    listen(bob, 'change', () => { state.settings.bob = bob.checked; core.emit('settings'); });
    view.value = String(state.settings.view); bob.checked = state.settings.bob;
    const another = new URLSearchParams(location.search);
    another.set('seed', String(Math.floor(Math.random() * 1e6)));
    // Leaving an island you have begun takes two taps.
    const leave = /** @type {HTMLAnchorElement[]} */ ([$('another'), $('elsewhere')]);
    for (const link of leave) { link.href = `?${another}`; listen(link, 'click', (event) => { if (!state.awake || link.dataset.sure) return; event.preventDefault(); link.dataset.sure = 'yes'; link.textContent = 'Leave this one behind?'; }); }
    if (state.awake) { $('intro').textContent = 'Your island is as you left it.'; leave[1].hidden = false; }
    using(shared.using); settings(); show(state.mode);

    return {
      tell,
      frame() {
        if (start.disabled && core.ready) { start.disabled = false; start.textContent = state.awake ? 'Keep going' : 'Start'; }
        const things = core.get('things'), near = state.mode === 'play' && !shared.taking && !shared.doing ? things?.near : null;
        const name = near ? near.label ?? TOUCH[near.what](near.thing && near.what !== 'knife' ? things.nameOf(near.thing) : '') : null;
        if (name !== showing) {
          showing = name; prompt.hidden = !name;
          if (name) {
            const food = near.thing?.kind === 'food' && state.known[near.thing.of] ? core.files['data/foods.json'][near.thing.of].says : near.more ?? '', [title, more] = prompt.lastElementChild.children;
            title.textContent = name; more.textContent = food; prompt.firstElementChild.textContent = NAMES[shared.using].touch;
          }
        }
        // While you hold a button to make something, it stays where it is.
        const { left } = state.hands, works = shared.doing?.what === 'score' && !shared.doing.made, has = state.mode === 'play' && left && (!shared.doing || works) && !lesson ? `${left.kind}${shared.raised ? ' open' : ''}` : null;
        if (has !== holds) {
          holds = has; held.hidden = !has; pressed = 0;
          const food = left?.kind === 'food', touch = shared.using === 'touch', facts = has ? things.about : null, does = food ? 'Eat' : shared.raised ? facts?.closes : facts?.button;
          use.hidden = !does && !touch; bait.hidden = !food; drop.hidden = touch && !facts?.holds;
          use.lastElementChild.innerHTML = does ? `${does}${facts?.holds ? '<small>Hold</small>' : touch ? '<small>Hold to drop</small>' : ''}` : 'Drop';
        }
        // The button fills while you hold it.
        const full = pressed ? (performance.now() - pressed - 90) / (core.tuning.survive.hand.hold - 90) : 0;
        const bar = works ? shared.doing.share ?? 0 : Math.max(0, Math.min(1, full));
        if (bar !== filled) { filled = bar; /** @type {HTMLElement} */ (use.firstElementChild).style.transform = `scaleX(${bar})`; }
        if (full >= 1 && !dropped) { dropped = true; pressed = 0; core.get('input').press('drop'); }
        const fights = state.mode === 'play' && Boolean(shared.foe) && shared.using === 'touch';
        if (parry.hidden === fights) parry.hidden = !fights;
        if (wordUntil && performance.now() > wordUntil) { wordUntil = 0; word.classList.remove('on'); }
        if (sayUntil && performance.now() > sayUntil) { sayUntil = 0; say.classList.remove('on'); }
      },
      stop() { for (const run of undo) run(); },
    };
  },
};
