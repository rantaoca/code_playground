// One animal against you: what it does, when it strikes, and what your answers are worth. Pure rules in fixed steps,
// without drawing, sound or a browser, so the tests can fight whole fights.
// Patterns are data in the animal's file (score.js explains them). This file plays any of them. It never waits for a
// picture: a strike lands in the step of its beat, and an answer counts from the moment you touched.
//
// foe   the animal: at, size, state, play(), mood(), watch(), go(), stop(), and led: true while the fight moves it
// you   the player's state, see player/moves.js
// tell  hears everything worth showing or playing: tell(name, detail)
import { clamp, ease, span, turnTo } from '../lib/math.js';
import { nextBeat, score } from './score.js';
import { judge } from './timing.js';

const HOOK = 0.12; // a press can reach us this late and still undo a hit
const DASH = 1.35; // how gently a dash starts

export const fullHealth = (kind, size) => kind.fight.health * (0.75 + 0.25 * size);
const tough = (size) => 0.7 + 0.3 * size; // bigger ones hit harder

export class Fight {
  // time is the core: freeze(), thaw() and setPace(). windows() gives the timing for the device in use right now.
  // free(x, z, room) says whether the animal can stand there, push(at) keeps it away from others.
  /** @param {any} parts */
  constructor({ foe, you, kind, tuning, windows, random, time, tell = () => {}, free = () => true, push = () => {}, practice = false, only = null, gentle = false, flees = false, brief = false, ambush = false, won = 0 }) {
    this.foe = foe; this.you = you; this.kind = kind; this.tuning = tuning; this.windows = windows; this.random = random; this.time = time; this.tell = tell; this.free = free; this.push = push;
    this.practice = practice; this.only = only; this.gentle = gentle; this.flees = flees; this.brief = brief; this.ambush = ambush; this.won = practice ? 0 : won; this.played = [];
    this.full = fullHealth(kind, foe.size);
    foe.state.health ??= this.full; foe.state.balance ??= 0;
    this.phase = 'rise'; this.since = 0; this.clock = null; this.score = null; this.grid = null; this.bpm = kind.fight.bpm;
    this.case = null; this.lastHit = null; this.missed = null; this.waiting = null; this.done = { parry: false, dodge: false, hits: 0 };
    this.log = []; this.over = null; this.way = random() < 0.5 ? -1 : 1; this.slowUntil = 0; this.lost = 0; this.until = 0;
  }

  get health() { return this.foe.state.health; }
  get beat() { return 60 / this.bpm; }
  // The strike that comes next or is landing now, for the marks on screen.
  get note() { return this.phase === 'pattern' ? this.score.notes[Math.min(this.score.next, this.score.notes.length - 1)] : null; }

  enter(phase, more) { this.phase = phase; this.since = this.clock; this.foe.led = !['rest', 'home'].includes(phase); if (this.foe.led) this.foe.stop(); this.tell(phase, more); }

  // Sets another tempo. The grid goes on from the next beat.
  setTempo(bpm) { if (this.grid) this.grid = { from: nextBeat(this.grid, this.clock), beat: 60 / bpm }; this.bpm = bpm; }

  start(clock) {
    const { foe, kind } = this;
    this.clock = clock;
    if (this.phase !== 'rise') { this.since = clock; return; } // your first blow has already made it run or give up
    foe.mood('angry');
    if (this.ambush && kind.fight.ambush) { this.grid = { from: clock, beat: this.beat }; this.tell('ambush'); this.begin(clock, 'ambush'); return; } // it began with a jump
    foe.play(kind.fight.rise.move, { seconds: kind.fight.rise.seconds });
    this.enter('rise');
  }

  step(dt, clock) {
    if (this.clock === null) this.start(clock);
    this.clock = clock;
    const { foe, you } = this, dx = you.x - foe.at.x, dz = you.z - foe.at.z;
    this.far = span(dx, dz); this.toYou = Math.atan2(-dx, -dz);
    if (this.slowUntil && clock >= this.slowUntil) { this.slowUntil = 0; this.time.setPace(1); }
    if (foe.led) foe.watch({ x: you.x, y: you.y + 1.45, z: you.z });
    // It gives up when you are far away or out of its reach for a while.
    const { leash, bored } = this.kind.fight, away = this.far > leash || (this.phase === 'rest' && clock - this.until > bored);
    this.lost = away ? this.lost + dt : 0;
    if (this.lost > 2) { this.end('lost'); return; }
    this[`_${this.phase}`]?.(dt, clock, clock - this.since);
    this.settle(clock);
    this.forgive(clock);
  }

  // --- What it does ---

  _rise(dt, clock, t) {
    this.face(dt); this.slide(dt, t < 0.35 && this.far < 4 ? -4 : 0, 14); // a jump back first
    if (t < this.kind.fight.rise.seconds) return;
    this.grid = { from: clock, beat: this.beat };
    this.rest(this.kind.fight.first ?? 0.6);
  }

  // Between two patterns it circles around you.
  rest(seconds) { this.until = this.clock + seconds; this.turnAt = 0; this.foe.mood('angry'); this.enter('rest'); }

  _rest(dt, clock) {
    const { foe, you } = this, { circle, near } = this.kind.fight, r = circle + 0.6 * foe.size;
    foe.watch({ x: you.x, y: you.y + 1.45, z: you.z });
    if (clock >= this.until && this.far < near) { foe.stop(); this.enter('square'); return; }
    if ((this.turnAt -= dt) > 0) return;
    this.turnAt = 0.2;
    if (this.far > near || clock >= this.until) { foe.go(you.x, you.z, this.kind.fight.after ?? 'run'); return; }
    // The next point on the circle, on the other side if the way is blocked.
    for (let i = 0; i < 2; i++) {
      const w = Math.atan2(foe.at.x - you.x, foe.at.z - you.z) + this.way * 0.55, x = you.x + Math.sin(w) * r, z = you.z + Math.cos(w) * r;
      if (this.free(x, z, 0.5)) { foe.go(x, z, Math.abs(this.far - r) > 1.6 ? 'trot' : 'walk'); return; }
      this.way = -this.way;
    }
    foe.go(you.x, you.z, 'walk');
  }

  // Turns to you, then starts a pattern on the beat.
  _square(dt, clock, t) {
    this.face(dt, 5); this.slide(dt, 0);
    if (this.far > this.kind.fight.near * 1.4) { this.enter('rest'); return; }
    if (Math.abs(turnTo(this.foe.at.yaw, this.toYou)) > 0.3 && t < 1.5) return;
    this.begin(nextBeat(this.grid, clock));
  }

  begin(from, name = this.pick(), pattern = this.kind.fight.patterns[name] ?? this.kind.fight.ambush) {
    if (name !== 'ambush') this.played.unshift(name);
    this.score = score(pattern, from, this.beat);
    this.enter('pattern', name);
    this.foe.play(this.score.pose, { seconds: Math.max(0.2, this.score.notes[0].winds - this.clock) });
    this.winding = -1;
  }

  pick() {
    // It knows more patterns the more of its kind you have won against. A new one comes second, so a fight always begins with
    // something you may know. None comes three times in a row.
    const { patterns } = this.kind.fight, { won, played } = this, [last, before] = played, known = Object.keys(patterns).filter((name) => (patterns[name].from ?? 0) <= won), fresh = won && known.find((name) => patterns[name].from === won);
    const names = known.length < 2 ? known : known.filter((name) => name !== (played.length ? last === before && last : fresh)), pick = names[Math.floor(this.random() * names.length)], name = this.only ?? ((played.length === 1 && fresh) || pick);
    return name;
  }

  _pattern(dt, clock) {
    const { score: s, foe } = this, { notes } = s, note = notes[s.next];
    if (!note) { // After the last strike it runs on for a moment, then stands open.
      this.runOn(dt);
      if (clock >= s.opens - 1e-9) this.open();
      return;
    }
    if (this.winding < note.i && clock >= note.winds - 1e-9) {
      this.winding = note.i;
      foe.mood('angry');
      foe.play(note.move, { hit: note.lands - clock, strike: note.strike, after: note.after });
      this.tell('wind', note);
    }
    if (!note.warned && clock >= note.warns - 1e-9 && note.ask !== 'still') { note.warned = true; this.tell('warn', note); }
    this.approach(dt, clock, note);
    if (this.practice && note.ask !== 'still' && clock >= note.lands - 0.02 && !this.waiting && !note.held && this.reaches(note)) this.hold(note);
    if (clock >= note.lands - 1e-9) { note.landed = true; s.next++; this.land(note); }
  }

  // Backs off or comes closer until its wind-up begins, then runs so that it arrives exactly on the beat.
  approach(dt, clock, note) {
    const { foe, you } = this, { size } = foe, slow = Math.sqrt(size), touch = this.reach;
    if (clock < note.runs) {
      const last = this.score.notes[note.i - 1];
      if (last?.past && !this.stopped && !this.case && clock < last.lands + last.past * this.score.beat) {
        // It thunders on past you, and around you if you are still in its way.
        const off = turnTo(foe.at.yaw, this.toYou), near = this.far < touch + 1.6 && Math.abs(off) < 0.9;
        last.side ??= off > 0 ? -1 : 1; foe.at.speed = 7.2 * slow; foe.at.turn = ease(foe.at.turn, near ? 3.4 * last.side : 0, 16, dt); foe.at.yaw += foe.at.turn * dt; this.move(dt); return;
      }
      this.face(dt, 4.5);
      const still = last && clock < last.lands + last.after * 0.5, gap = still ? 0 : this.far - Math.max(note.stand, touch + 0.35), most = clock >= note.winds ? 1.3 : 5.6 * slow;
      this.slide(dt, Math.abs(gap) < 0.12 ? 0 : clamp(gap * 3.5, -most, most), 16);
      return;
    }
    if (clock < note.commits || !this.goal) this.goal = { x: you.x, z: you.z };
    const dx = this.goal.x - foe.at.x, dz = this.goal.z - foe.at.z, far = span(dx, dz), left = note.lands - clock, s = clamp((clock - note.runs) / (note.lands - note.runs));
    if (clock < note.commits) this.face(dt, 4.5, Math.atan2(-dx, -dz)); else foe.at.turn = ease(foe.at.turn, 0, 20, dt);
    const need = Math.max(0, far - touch) * Math.max(0.2, Math.cos(turnTo(foe.at.yaw, Math.atan2(-dx, -dz)))), shape = s < 0.995 ? DASH * s ** (DASH - 1) * (1 - s) / (1 - s ** DASH) : 1;
    foe.at.speed = Math.min(need / Math.max(left, dt) * shape, (note.fast ?? 16) * slow);
    this.move(dt);
  }

  runOn(dt) { this.foe.at.speed *= Math.exp(-(this.stopped ? 11 : 3.2) * dt); this.foe.at.turn = ease(this.foe.at.turn, 0, 10, dt); this.move(dt); }

  open() {
    const { foe } = this, { open } = this.kind.fight;
    foe.play(open.move, { seconds: open.seconds }); foe.mood('tired');
    // The better you answered, the longer it stands open. After a pattern that hit you every time it is hardly tired.
    const asked = this.score.notes.filter((n) => n.ask !== 'still'), share = asked.length ? asked.filter((n) => n.answered).length / asked.length : 1, { opens, closes, hits } = this.score;
    this.left = share === 1 ? hits : Math.max(1, hits - 1); this.until = opens + (closes - opens) * (0.35 + 0.65 * share); this.flinch = 0;
    this.enter('open');
  }

  _open(dt, clock) {
    this.slide(dt, 0); this.face(dt, 0.8);
    this.recover(clock, this.kind.fight.open);
    // In the practice it waits for you to try.
    if (this.practice && this.done.hits < 2 && clock < this.until + 5) return;
    if (clock >= this.until || this.left <= 0) this.shut();
  }

  // The opening is over: it jumps back and circles again.
  shut() {
    if (this.brief) { this.flee(); return; } // it only wanted to get past you
    if (this.practice && this.done.parry && this.done.dodge && this.done.hits) this.endPractice(true);
    this.foe.play('shake'); this.enter('shut');
  }

  _shut(dt, clock, t) {
    this.face(dt, 3); this.slide(dt, t < 0.55 ? -3.2 : 0, 14);
    if (t > 0.75) this.rest(this.kind.fight.rest * (0.85 + 0.3 * this.random()));
  }

  // After a hit it flinches, then goes back to the pose of its opening or stun.
  recover(clock, { move, seconds }) { if (this.flinch && clock >= this.flinch) { this.flinch = 0; this.foe.play(move, { seconds }); this.foe.mood(this.phase === 'stun' ? 'stunned' : 'tired'); } }

  stun() {
    const { stun } = this.kind.fight;
    this.case = null; this.goal = null; this.flinch = 0;
    this.foe.play('stunned', { seconds: stun + 1 });
    this.until = this.clock + stun;
    this.enter('stun');
  }

  _stun(dt, clock, t) {
    // It staggers back far enough for you to see all of it.
    this.slide(dt, t < 0.7 && this.far < this.reach + 0.25 ? -2.4 : 0, 7); this.foe.watch(null);
    this.recover(clock, { move: 'stunned', seconds: this.until - clock + 1 });
    if (clock < this.until) return;
    this.foe.state.balance = 0;
    this.shut();
  }

  // On its last health it stops fighting and backs away.
  yield() { this.case = null; this.goal = null; this.foe.state.balance = 0; this.foe.play('yield', { seconds: 60 }); this.foe.mood('hurt'); this.enter('yield'); }

  _yield(dt, clock, t) {
    const { foe } = this;
    this.face(dt, 2); this.slide(dt, t < 0.5 ? 0 : this.far < 9 ? -1.5 * Math.sqrt(foe.size) : 0, 4);
    if (t < 1.5 || (this.far < 7 && t < (this.blocked ? 5 : 9))) return;
    this.end('spared');
  }

  // Badly hurt, it jumps out of whatever it was doing, turns around and runs. src/animals/flee.js leads it from there.
  flee() { this.case = null; this.goal = null; this.flees = false; this.foe.state.balance = 0; this.foe.play('hurt'); this.foe.mood('hurt'); this.enter('flee'); }

  _flee(dt, clock, t) { this.foe.watch(null); this.face(dt, 6, this.toYou + Math.PI); this.slide(dt, t < 0.25 ? -3.4 : 1.5, 12); if (t > 0.5) this.end('fled'); }

  _beaten(dt, clock, t) { this.slide(dt, 0, 9); this.foe.watch(null); if (t > 0.65) this.end('beaten'); }

  end(how) { if (this.over) return; this.over = how; this.time.thaw(); this.time.setPace(1); this.foe.led = false; this.foe.stop(); this.tell('over', how); }

  // --- Moving it ---

  get reach() { return this.kind.fight.long * this.foe.size + 0.85; } // where its snout touches you

  face(dt, rate = 3, yaw = this.toYou) { const { at, size } = this.foe, off = turnTo(at.yaw, yaw); at.turn = ease(at.turn, clamp(off * 6, -rate, rate) / Math.sqrt(size), 14, dt); at.yaw += at.turn * dt; }

  slide(dt, speed, grip = 10) { const { at } = this.foe; at.speed = ease(at.speed, speed, grip, dt); if (!speed && Math.abs(at.speed) < 0.03) at.speed = 0; this.move(dt); }

  // Along the way it faces, or back. It never walks into water, and slides past trunks.
  move(dt) {
    const { at } = this.foe, x = at.x - Math.sin(at.yaw) * at.speed * dt, z = at.z - Math.cos(at.yaw) * at.speed * dt;
    this.blocked = Boolean(at.speed) && !this.free(x, z, -0.35) && this.free(at.x, at.z, -0.35);
    if (this.blocked) { at.speed *= 0.6; return; }
    at.x = x; at.z = z;
    this.push(at);
  }

  // --- Strikes, and your answers ---

  // Would this strike hit someone standing there?
  reaches(note, x = this.you.x, z = this.you.z) {
    const { at } = this.foe, dx = x - at.x, dz = z - at.z, far = span(dx, dz);
    return far < this.reach + (note.wide ?? 0.6) && Math.abs(turnTo(at.yaw, Math.atan2(-dx, -dz))) < 1.25;
  }

  land(note) {
    const { you } = this;
    this.goal = null; this.stopped = false;
    this.tell('strike', note);
    if (note.ask === 'still') return;
    const here = this.reaches(note), before = this.reaches(note, you.dodgeFrom.x, you.dodgeFrom.z);
    this.case = { note, at: note.lands, here, before };
    this.missed = null;
  }

  // The best answer to a strike among the last parry and dodge, or null.
  answer({ note, at, here, before }) {
    const { you } = this, w = this.windows(), helped = (did, off, how) => Boolean(w.plain && judge(w.plain[did], off) !== how); // it only counted, or was only perfect, because of what you ate
    if (here || before) { const off = you.dodgeAt - at, how = judge(w.dodge, off); if (how === 'perfect' || how === 'normal') return { did: 'dodge', how, off, sharp: helped('dodge', off, how) }; }
    if (here && note.ask === 'parry') { const off = you.guardAt - at, how = judge(w.parry, off); if (how === 'perfect' || how === 'normal') return { did: 'parry', how, off, sharp: helped('parry', off, how) }; }
    return null;
  }

  settle(clock) {
    const c = this.case;
    if (!c) return;
    const answer = this.answer(c);
    if (answer) { this.case = null; this.resolve(c, answer); return; }
    if (!c.here && !c.before) { this.case = null; c.note.answered = true; this.judged(c, { did: null, how: 'away', off: null }); return; }
    if (clock < c.at + this.windows().late - 1e-9) return;
    this.case = null;
    if (!c.here) { c.note.answered = true; this.judged(c, { did: null, how: 'away', off: null }); return; }
    this.hurt(c);
  }

  resolve(c, answer) {
    const { you, foe, time } = this, { feel, balance } = this.tuning.fight, { note } = c, perfect = answer.how === 'perfect';
    if (note.ask in this.done) this.done[note.ask] = true;
    note.answered = true;
    if (answer.did === 'parry') { you.guard = null; you.guardAt = -9; } else you.dodgeAt = -9;
    this.judged(c, answer);
    you.exposed = 0; // a good answer makes up for it
    if (answer.did === 'parry') {
      this.stopped = true;
      if (perfect) { foe.play('parried'); foe.mood('alert'); time.freeze(feel.freeze); } else { this.wound(note, feel.block); this.knock(feel.blockKnock); }
    } else if (perfect && !this.practice) { time.setPace(feel.slow); this.slowUntil = this.clock + feel.slowFor; }
    const more = balance[answer.did][answer.how];
    if (more) this.tip(more);
  }

  // Fills the balance bar. When it is full, the animal is stunned.
  tip(more) {
    const { state, size } = this.foe;
    if (['stun', 'yield', 'beaten', 'flee'].includes(this.phase)) return;
    state.balance = Math.min(100, state.balance + more / Math.max(1, Math.sqrt(size)) / (this.kind.fight.steady ?? 1));
    if (state.balance >= 100) this.stun();
  }

  hurt(c) {
    const { you } = this, { note } = c, { feel } = this.tuning.fight, w = this.windows();
    // Why: too early, the wrong answer, or none at all. Too late only shows in a moment.
    const parried = you.guardAt - c.at, dodged = you.dodgeAt - c.at, early = (off) => off > -1 && off < 0;
    const why = note.ask === 'dodge' && parried > w.parry.normal[0] - 0.1 && parried <= w.late ? { did: 'parry', how: 'wrong', off: parried }
      : note.ask === 'parry' && early(parried) ? { did: 'parry', how: 'early', off: parried } : early(dodged) ? { did: 'dodge', how: 'early', off: dodged } : { did: null, how: 'none', off: null };
    this.stopped = true;
    const harm = this.wound(note, 1), before = { stagger: you.stagger, exposed: you.exposed };
    you.stagger = note.floors ?? feel.stagger; you.attack = null; you.exposed = 0;
    this.knock(note.knock ?? feel.knock);
    this.lastHit = { c, harm, before };
    this.missed = { c, entry: this.judged(c, why) };
  }

  // Takes your health. Returns how much.
  wound(note, share) {
    const { you, foe } = this, { exposed } = this.tuning.fight.feel, harm = this.practice || this.gentle ? 0 : (note.harm ?? 0) * tough(foe.size) * share * (you.exposed ? exposed : 1);
    you.health = Math.max(0, you.health - harm);
    this.tell('wound', { harm, share, note });
    if (you.health <= 0) this.end('fallen');
    return harm;
  }

  knock(far) { const { you } = this, { grip } = this.tuning.walk, l = Math.max(0.2, this.far); you.vx += (you.x - this.foe.at.x) / l * far * grip; you.vz += (you.z - this.foe.at.z) / l * far * grip; }

  // A press that was made in time but reached us late still counts, and one made just too late is named as such.
  forgive(clock) {
    const { lastHit: hit, missed, you } = this;
    if (hit && !this.over) {
      const answer = this.answer(hit.c);
      if (answer) { this.lastHit = this.missed = null; you.health += hit.harm; Object.assign(you, hit.before); this.log.pop(); this.resolve(hit.c, answer); return; }
      if (clock > hit.c.at + this.windows().late + HOOK) this.lastHit = null;
    }
    if (!missed) return;
    const { c, entry } = missed, off = Math.max(c.note.ask === 'parry' ? you.guardAt : -9, you.dodgeAt) - c.at;
    if (off > 0 && entry.how === 'none') { Object.assign(entry, { how: 'late', did: you.guardAt > you.dodgeAt ? 'parry' : 'dodge', off, ms: Math.round(off * 1000) }); this.tell('judged', entry); this.missed = null; } else if (clock > c.at + 0.5) this.missed = null;
  }

  // Remembers how each strike was answered: off in seconds, before the strike is negative.
  judged(c, { did, how, off, sharp = false }) {
    const entry = { ask: c.note.ask, did, how, off, sharp, ms: off === null ? null : Math.round(off * 1000) };
    this.log.push(entry);
    if (this.log.length > 40) this.log.shift();
    this.tell('judged', entry);
    return entry;
  }

  // Your knife arrives. Says what it did, or null if the animal is out of reach.
  strike(attack) {
    const { foe, you, phase } = this, { state, at, size } = foe, { knife } = this.tuning.fight, dx = at.x - you.x, dz = at.z - you.z;
    if (this.over || phase === 'beaten' || phase === 'flee') return null;
    if (span(dx, dz) > knife.reach + knife.body * size || Math.abs(turnTo(you.yaw, Math.atan2(-dx, -dz))) > knife.arc) return null;
    if (phase === 'yield') { state.health = 0; foe.play('beaten'); this.enter('beaten'); return this.said('beaten', this.full); }
    const how = phase === 'stun' ? 'stun' : phase === 'open' ? 'open' : phase === 'rise' && !this.grid && !this.struck ? 'first' : 'glance';
    this.struck = true;
    const harm = knife[how] * (this.practice && how !== 'glance' ? 0.34 : 1), { yields } = this.kind.fight, left = state.health - harm;
    if (how === 'glance') {
      attack.bounced = true; you.exposed = this.tuning.fight.feel.exposedFor;
      if (phase === 'rest') this.until = this.clock; // and it comes for you at once
    }
    if (how === 'open') { this.left--; this.tip(knife.tip); }
    if (how !== 'glance') this.done.hits++;
    // Without bait it breaks off, however hard the blow was.
    if (this.flees && (this.brief || left < this.full * this.kind.fight.flees)) { state.health = Math.max(left, yields + 1); this.said(how, harm); this.flee(); return how; }
    // The last blow is always a choice: first it gives up.
    state.health = Math.max(left, Math.min(state.health, yields * 0.5));
    if (left <= yields) { this.said('mercy', harm); this.yield(); return 'mercy'; }
    if (how !== 'glance' && this.phase !== 'rise') { foe.play('hurt'); this.flinch = this.clock + 0.4; at.speed -= 1.6; }
    return this.said(how, harm);
  }

  said(how, harm) { this.tell('hit', { how, harm }); return how; }

  // --- The practice: at the right moment time stands still until you have pressed the right thing ---

  hold(note) {
    const { you } = this;
    note.held = true;
    if (this.answer({ note, at: note.lands, here: true, before: true })) return; // already done
    you.guard = you.dodge = you.attack = null; you.stagger = 0; you.guardAt = you.dodgeAt = -9;
    this.waiting = note;
    this.time.freeze(Infinity);
    this.tell('wait', note);
  }

  // Someone pressed something. Time goes on if it is what the practice waits for.
  pressed(action) {
    const { waiting } = this;
    if (!waiting || !['parry', 'dodge', 'attack'].includes(action)) return;
    if (action !== waiting.ask && !(action === 'dodge' && waiting.ask === 'parry' && this.done.parry)) { this.tell('wrong', waiting); return; }
    this.waiting = null; this.time.thaw(); this.tell('go', waiting);
  }

  endPractice(all = false) { if (!this.practice) return; this.practice = false; this.waiting = null; this.time.thaw(); this.tell('practised', all); }
}
