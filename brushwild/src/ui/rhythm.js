// ?test=rhythm: plays any pattern from the animals' files at any tempo, again and again, in the real game. Nothing costs
// health. The line shows the pattern: rings to parry, bursts to dodge, a bar while it is open, and your own presses.
// ?bpm= and ?pattern= choose what it starts with.
import { describe } from '../fight/timing.js';
import { clamp } from '../lib/math.js';

const section = /** @type {HTMLElement} */ (document.getElementById('zoo'));
const FOLDER = 'data/animals/', SLOWEST = 40, FASTEST = 200;

export default {
  name: 'rhythm',
  order: 37, // after the fight
  after: ['fight', 'ui'],
  start(core) {
    const { shared, state } = core, { island } = shared.scene, animals = core.get('animals'), fights = core.get('fight'), p = state.player, query = new URLSearchParams(location.search);
    const pieces = Object.entries(core.files).filter(([path, file]) => path.startsWith(FOLDER) && file.fight)
      .flatMap(([path, file]) => Object.keys(file.fight.patterns).map((name) => ({ kind: path.slice(FOLDER.length, -5), name })));
    let at = Math.max(0, pieces.findIndex(({ name }) => name === query.get('pattern'))), me = null, bpm = Number(query.get('bpm')) || 0, drawn = null, fought = false;

    // In the tall grass, where it is hardest to see.
    const spot = island.place(46, -9 * island.side);
    Object.assign(p, { x: spot.x, z: spot.z, y: island.floor(spot.x, spot.z), yaw: island.yaw - 0.4 * island.side, pitch: -0.1, vx: 0, vz: 0 });
    state.things.knife.taken = true; state.hands.right = 'knife'; state.awake = true;
    document.getElementById('title').hidden = true;

    section.hidden = false; section.className = 'rhythm';
    section.innerHTML = `<a class="home" href="./">← Brushwild</a><div class="bar">
      <div class="step"><button data-tempo="-5" aria-label="Slower">−</button><strong id="tempo"></strong><button data-tempo="5" aria-label="Faster">+</button></div>
      <div class="step"${pieces.length > 1 ? '' : ' hidden'}><button data-by="-1" aria-label="Previous pattern">◀</button><strong id="piece"></strong><button data-by="1" aria-label="Next pattern">▶</button></div>
      <div class="line"><i class="now"></i></div><p role="status">Parry the ring, dodge the burst.</p></div>`;
    const line = section.querySelector('.line'), now = /** @type {HTMLElement} */ (line.querySelector('.now')), said = section.querySelector('p');

    const bring = () => {
      if (me) animals.remove(me);
      me = animals.add({ kind: pieces[at].kind, seed: 6, size: 1, x: p.x - Math.sin(p.yaw) * 4, z: p.z - Math.cos(p.yaw) * 4, yaw: p.yaw + Math.PI, behave: false });
      fought = false;
    };
    const label = () => {
      const { kind, name } = pieces[at];
      bpm ||= core.files[`${FOLDER}${kind}.json`].fight.bpm;
      section.querySelector('#tempo').textContent = `${bpm} beats a minute`;
      section.querySelector('#piece').textContent = `${kind}: ${name}`;
    };
    // Where a moment lies on the line, in percent.
    const place = (score, clock) => clamp((clock - score.from) / (score.closes - score.from), 0, 1) * 100;
    const mark = (kind, left, wide = 0) => { const one = document.createElement('i'); one.className = kind; one.style.left = `${left}%`; if (wide) one.style.width = `${wide}%`; line.append(one); return one; };
    const draw = (score) => {
      drawn = score;
      for (const old of line.querySelectorAll('i:not(.now)')) old.remove();
      const beats = Math.round((score.closes - score.from) / score.beat);
      for (let i = 0; i <= beats; i++) mark('beat', i / beats * 100);
      mark('open', place(score, score.opens), 100 - place(score, score.opens));
      for (const note of score.notes) mark(note.ask, place(score, note.lands));
    };

    const choose = (event) => {
      const button = /** @type {HTMLElement} */ (event.target).closest('button');
      if (!button) return;
      if (button.dataset.tempo) { bpm = clamp(bpm + Number(button.dataset.tempo), SLOWEST, FASTEST); fights.now?.setTempo(bpm); }
      if (button.dataset.by) { at = (at + Number(button.dataset.by) + pieces.length) % pieces.length; bpm = 0; bring(); }
      label();
    };
    section.addEventListener('click', choose);
    const undo = [
      core.on('press', (action) => { if (drawn && fights.now?.phase === 'pattern' && action !== 'touch') mark(`you ${action}`, place(drawn, state.clock)); }),
      core.on('fight', ({ name, detail }) => { if (name === 'judged') said.textContent = describe(detail); }),
    ];
    label();

    return {
      get foe() { return me; }, get bpm() { return bpm; },
      frame() {
        if (!core.ready) return;
        if (state.mode === 'title') core.setMode('play');
        const { now: fight } = fights;
        if (!fight) {
          if (!me || fought) bring(); // the first one, or a new one because you walked away
          if (me.rig && me.ready) { fought = true; fights.begin(me, { only: pieces[at].name, gentle: true })?.setTempo(bpm); }
          return;
        }
        Object.assign(me.state, { health: fight.full, balance: Math.min(me.state.balance ?? 0, 50) }); // it never ends
        const { score } = fight;
        if (score && score !== drawn) draw(score);
        now.style.left = score ? `${place(score, state.clock)}%` : '0';
      },
      stop() { section.removeEventListener('click', choose); for (const run of undo) run(); if (me) animals.remove(me); section.hidden = true; section.className = ''; },
    };
  },
};
