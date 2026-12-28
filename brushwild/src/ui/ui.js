// Menus, prompts and messages. Always crisp HTML on top of the painting.
import { handArea } from '../input/aim.js';

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

// What to press for each action, by device. Touch has its own buttons.
const NAMES = { keys: { touch: 'E', skip: 'Enter', use: 'F', drop: 'Q', bait: 'R' }, pad: { touch: 'A', skip: 'Y', use: '↑', drop: '↓', bait: '←' }, touch: { touch: '', skip: '', use: '', drop: '', bait: '' } };
// The pause menu lists the controls, for anyone who skipped the practice.
const KEYS = {
  touch: { Walk: 'Drag, left side', Look: 'Drag, right side', Attack: 'Tap', Parry: 'Parry button', Dodge: 'Flick, left side', 'Eat, make, drop': 'Double tap left hand' },
  keys: { Walk: 'W A S D', Attack: 'Click', Parry: 'Right click', Dodge: 'Space', 'Pick up, drink': 'E', 'Eat, make, open': 'F', 'Make bait': 'R', Drop: 'Q', '?, mute': 'H, M' },
  pad: { Walk: 'Left stick', Attack: 'X', Parry: 'LB', Dodge: 'B', 'Pick up, drink': 'A', 'Eat, make, open': 'D-pad up', 'Make bait': 'D-pad left', Drop: 'D-pad down', '?': 'View button', Mute: 'Y when paused' },
};
const MENU = 4000; // how long the menu of the left hand stays, in ms
// The practice, one sentence at a time.
const LESSON = {
  parry: { touch: 'The ring has closed. Press <b>Parry</b> now.', keys: 'The ring has closed. <b>Right click</b> now to parry.', pad: 'The ring has closed. Press <b>LB</b> now to parry.' },
  dodge: { touch: 'A burst can’t be parried. <b>Flick</b> on the left to dodge.', keys: 'A burst can’t be parried. Press <b>Space</b> to dodge.', pad: 'A burst can’t be parried. Press <b>B</b> to dodge.' },
  attack: { touch: 'It’s out of breath. <b>Tap</b> it to attack.', keys: 'It’s out of breath. <b>Click</b> to attack.', pad: 'It’s out of breath. Press <b>X</b> to attack.' },
  done: 'Ring: parry. Burst: dodge. Then attack.',
};
// Why a hit got through. Too late is only known a moment after it.
const WHY = { early: 'Too early', late: 'Too late', wrong: 'Dodge that one' };
// What the button says when you can touch something.
const TOUCH = { knife: () => 'Pick up the knife', lying: (name) => `Pick up the ${name}`, fruit: (name) => `Pick the ${name}`, water: () => 'Drink', palm: (name) => `Knock down a ${name}`, cut: (name) => `Cut off the ${name}` };

export default {
  name: 'ui',
  order: 95,
  start(core) {
    const { state, shared } = core, title = $('title'), pause = $('pause'), prompt = $('prompt'), start = /** @type {HTMLButtonElement} */ ($('start')), say = $('say'), menu = $('menu');
    const view = /** @type {HTMLInputElement} */ ($('view')), bob = /** @type {HTMLInputElement} */ ($('bob')), undo = [];
    const listen = (on, name, run) => { on.addEventListener(name, run); undo.push(() => on.removeEventListener(name, run)); };
    const parry = $('parry'), word = $('word'), effect = $('effect'), held = $('held'), use = $('use'), bait = $('bait'), drop = $('drop');
    let holds = null, open = 0, pressing = false, filled = -1; // open: until when the menu of the left hand shows on touch
    let feels = '', lasts = -1, sayUntil = 0, showing = null, wordUntil = 0, lesson = null, dim = false, reads = false, writes = false;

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
      if (mode !== 'play') { prompt.hidden = held.hidden = true; showing = holds = null; open = 0; pressing = false; say.classList.remove('on'); }
      for (const link of [$('another'), $('elsewhere')]) { delete link.dataset.sure; link.textContent = 'A different island'; }
      if (mode === 'pause') { $('keys').innerHTML = Object.entries(KEYS[shared.using]).map(([what, how]) => `<dt>${what}</dt><dd>${how}</dd>`).join(''); $('resume').focus({ preventScroll: true }); }
      if (mode === 'play') {
        /** @type {HTMLElement} */ (document.activeElement)?.blur?.();
      }
    };
    const using = (name) => {
      document.body.dataset.using = name;
      prompt.hidden = held.hidden = true;
      showing = holds = null; open = 0; held.style.cssText = ''; teach(lesson);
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
    undo.push(core.on('settings', settings));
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
    // Some things are made for as long as you hold it.
    listen(prompt, 'pointerdown', (event) => { event.preventDefault(); if (core.get('things').near?.holds || shared.doing?.what === 'score') { pressing = true; core.get('input').hold('touch', true); } core.get('input').press('touch', event.timeStamp); });
    // What the left hand can do. With keys and a controller the buttons are always there. On touch they are a menu beside the
    // hand, which a double tap opens.
    for (const [button, action] of /** @type {[HTMLElement, string][]} */ ([[use, 'use'], [bait, 'bait'], [drop, 'drop']])) listen(button, 'pointerdown', (event) => {
      event.preventDefault(); open = 0;
      core.get('input').press(action, event.timeStamp);
    });
    const lift = () => { if (pressing) { pressing = false; core.get('input').hold('touch', false); } };
    listen(window, 'pointerup', lift); listen(window, 'pointercancel', lift);
    undo.push(core.on('hand', () => {
      const area = handArea(core);
      if (!area || state.mode !== 'play' || shared.doing || lesson) return;
      open = performance.now() + MENU; holds = null;
      // Right above the hand, where the finger that opened it doesn't cover it. On its side a phone has more room beside it.
      const flat = innerHeight < 480, x = Math.max(18, Math.min(innerWidth - 190, flat ? area.x + 44 : area.x - 62)), low = innerHeight - area.y + (flat ? -30 : 62);
      held.style.cssText = `left: max(${x}px, 18px + var(--left)); bottom: max(${Math.min(innerHeight - 260, low)}px, 18px + var(--bottom))`;
    }));
    // Tapping elsewhere closes it, and does nothing else, unless you are fighting.
    undo.push(core.on('finger', (finger) => { if (open) { open = 0; finger.used = !shared.foe; } }));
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
      // Takes a line away, if it is still there.
      hush(text) { if (say.textContent === text) sayUntil = Math.min(sayUntil || 1, 1); },
      frame() {
        if (start.disabled && core.ready) { start.disabled = false; start.textContent = state.awake ? 'Keep going' : 'Start'; }
        // While you hold it to make something, it stays, and fills.
        const { left } = state.hands, touch = shared.using === 'touch';
        if (open && performance.now() > open) open = 0;
        const works = state.mode === 'play' && shared.doing?.what === 'score' && !shared.doing.made, things = core.get('things'), near = state.mode === 'play' && !open && !shared.taking && (!shared.doing || works) ? things?.near : null;
        const name = works ? showing ?? 'Copy the map' : near ? near.label ?? TOUCH[near.cut ? 'cut' : near.what](near.thing && near.what !== 'knife' ? things.nameOf(near.thing) : '') : null;
        if (name !== showing) {
          showing = name; prompt.hidden = !name; prompt.classList.toggle('holds', Boolean(near?.holds || works)); prompt.classList.toggle('low', Boolean(shared.reads) && !near?.holds && !works);
          if (name) {
            const food = near?.holds || works ? 'Hold' : near.thing?.kind === 'food' && state.known[near.thing.of] ? core.files['data/foods.json'][near.thing.of].says : near.more ?? '', [title, more] = prompt.lastElementChild.children;
            title.textContent = name; more.textContent = food; prompt.querySelector('kbd').textContent = NAMES[shared.using].touch;
          }
        }
        const has = state.mode === 'play' && left && !shared.doing && !lesson && (!touch || open) ? `${left.kind}${shared.raised ? ' open' : ''}` : null;
        if (has !== holds) {
          holds = has; held.hidden = !has;
          if (!has) open = 0;
          const food = left?.kind === 'food', facts = has ? things.about : null, does = has ? things.does : null;
          use.hidden = !does; bait.hidden = !food; drop.lastElementChild.textContent = facts?.lay ?? 'Drop';
          use.lastElementChild.textContent = does ?? '';
        }
        // The effect of what you ate, for as long as it lasts.
        const now = state.mode === 'play' ? state.player.effect : null, feel = now?.word ?? '', rest = now ? Math.round(now.left / now.lasts * 116) / 116 : -1;
        if (feel !== feels) { feels = feel; effect.hidden = !feel; effect.firstElementChild.textContent = feel; if (feel && shared.bars) effect.style.top = `${Math.round(shared.bars.water.y + 9)}px`; }
        if (rest !== lasts) { lasts = rest; /** @type {HTMLElement} */ (effect.lastElementChild).style.transform = `scaleX(${Math.max(0, rest)})`; }
        const bar = works ? shared.doing.share ?? 0 : 0;
        if (bar !== filled) { filled = bar; /** @type {HTMLElement} */ (prompt.firstElementChild).style.transform = `scaleX(${bar})`; }
        const fights = state.mode === 'play' && Boolean(shared.foe) && shared.using === 'touch';
        if (parry.hidden === fights) parry.hidden = !fights;
        // No parry counts during a swing, except a press shortly before its end.
        const swings = Boolean(state.player.attack) && core.tuning.moves.swing.length - state.player.attack.t > core.tuning.input.memory / 1000;
        if (swings !== dim) { dim = swings; parry.classList.toggle('dim', dim); }
        if (reads !== Boolean(shared.raised || works)) { reads = Boolean(shared.raised || works); document.body.classList.toggle('reads', reads); }
        if (writes !== Boolean(shared.reads)) { writes = Boolean(shared.reads); document.body.classList.toggle('writes', writes); }
        if (wordUntil && performance.now() > wordUntil) { wordUntil = 0; word.classList.remove('on'); }
        if (sayUntil && performance.now() > sayUntil) { sayUntil = 0; say.classList.remove('on'); }
      },
      stop() { for (const run of undo) run(); },
    };
  },
};
