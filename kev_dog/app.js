import { REACTIONS, PROMPT, NOTHING, question, describe, rank, pick } from './dog.js';
import { makeFetch } from './download.js';
import { log, explain, startReport, runChecks, watchReport, report } from './report.js';

const $ = (id) => document.getElementById(id);
const SAMPLES = ['I pet the dog', 'Sit!', 'I throw a stick', 'I put down a bowl of food', 'The doorbell rings', 'Bad dog!', 'I pick up my car keys', 'Who’s a good boy?'];
const SHOWN = 5;
// Set while Kev loads. If it's still there on the next visit, the phone closed the page halfway.
const LOADING = 'kev_dog.loading';

let jev, loadSeconds;
let prompt = PROMPT, favorites;

const MB = (bytes) => Math.round(bytes / 1e6);
function el(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/* ---------- Loading ---------- */

function warn(text) {
  $('warning').textContent = text;
  $('warning').hidden = false;
}

async function wake() {
  $('wake').disabled = true;
  $('warning').hidden = true;
  $('progress').hidden = false;
  $('loading').textContent = 'Starting…';
  $('report').hidden = true;
  startReport();
  localStorage.setItem(LOADING, 'downloading');
  let step;
  const next = (name) => log(`step: ${step = name}`);
  next('getting the code');
  const awake = await navigator.wakeLock?.request('screen').catch(() => null); // A dark screen stops the download.
  navigator.storage?.persist?.().catch(() => {}); // Asks the browser not to clear Kev when space runs low.
  const start = performance.now();
  try {
    const [{ OpenJev }, { env }] = await Promise.all([import('open-jev'), import('@huggingface/transformers')]);
    env.fetch = makeFetch({ log });
    env.useBrowserCache = false; // download.js keeps the files instead.
    next('downloading Kev');
    jev = await OpenJev.load({
      model: 'kev-0.6b',
      device: 'webgpu', // This copy of Kev doesn't run on the main processor in a browser.
      onProgress({ progress, loaded, total }) {
        $('progress').value = progress;
        if (progress === 1 && step === 'downloading Kev') {
          next('starting Kev');
          localStorage.setItem(LOADING, 'starting');
        }
        $('loading').textContent = progress < 1 ? `${MB(loaded)} of ${MB(total)} MB` : 'Almost there. Jeff is stretching…';
      },
    });
    next('asking Kev the first question');
    favorites = await getFavorites();
    loadSeconds = (performance.now() - start) / 1000;
    showStats(jev.runtime);
    log(`awake after ${loadSeconds.toFixed(1)}s`);
    $('intro').hidden = true;
    $('chat').hidden = false;
    $('message').focus();
  } catch (e) {
    console.error(e);
    log(`FAIL while ${step}: ${explain(e)}`);
    warn(`Jeff didn’t wake up. It went wrong while ${step}: ${e?.message ?? e}${step === 'downloading Kev' ? '. Tap the button to carry on where it stopped.' : ''}`);
    $('wake').disabled = false;
    $('progress').hidden = true;
    $('loading').textContent = '';
    localStorage.removeItem(LOADING);
    await check();
  }
  localStorage.removeItem(LOADING);
  awake?.release();
}

// Tests each part Kev needs, and shows the report with a button to copy it.
async function check() {
  $('report').hidden = false;
  $('copy').disabled = $('wake').disabled = true;
  $('copy').textContent = 'Checking what’s wrong…';
  await runChecks();
  $('copy').disabled = $('wake').disabled = false;
  $('copy').textContent = 'Copy report';
}

const askKev = async (message) => (await jev.decide(describe(message), [question(prompt)]))[0].probabilities;

async function getFavorites() {
  const found = [];
  for (const message of NOTHING) found.push(await askKev(message));
  return found;
}

function showStats({ dtype }) {
  $('stats').textContent = `Kev 0.6B (${dtype}) took ${loadSeconds.toFixed(1)} seconds to load. It chooses between ${Object.keys(REACTIONS).length} reactions.`;
}

/* ---------- Chat ---------- */

function chances(ranked, chosen, ms) {
  return el('details', {},
    el('summary', { textContent: `What else he considered (${Math.round(ms)} ms)` }),
    el('ul', { className: 'chances' }, ...ranked.slice(0, SHOWN).map(({ reaction, chance }) => {
      const fill = el('span');
      fill.style.width = `${chance * 100}%`;
      return el('li', { className: reaction === chosen.reaction ? 'chosen' : '' }, el('span', { textContent: reaction }), el('span', { textContent: percent(chance) }), el('div', { className: 'bar' }, fill));
    })));
}
const percent = (chance) => (chance < 0.01 ? 'under 1%' : `${Math.round(chance * 100)}%`);

let busy = false;
async function send(message) {
  if (busy || !message) return;
  busy = true;
  const reply = el('div', { className: 'jeff' }, el('p', { className: 'thinking', textContent: '…' }));
  $('log').append(el('p', { className: 'you', textContent: message }), reply);
  scrollTo({ top: document.body.scrollHeight });
  await new Promise((painted) => requestAnimationFrame(() => setTimeout(painted)));
  try {
    const wanted = $('prompt').value.trim() || PROMPT;
    if (wanted !== prompt) {
      prompt = wanted;
      favorites = null;
    }
    favorites ??= await getFavorites();
    const start = performance.now();
    const ranked = rank(await askKev(message), favorites);
    const ms = performance.now() - start;
    const chosen = pick(ranked);
    reply.replaceChildren(el('p', { textContent: `Jeff ${chosen.reaction}.` }), chances(ranked, chosen, ms));
  } catch (e) {
    console.error(e);
    reply.replaceChildren(el('p', { textContent: `Something went wrong. ${e.message}` }));
  }
  scrollTo({ top: document.body.scrollHeight });
  busy = false;
}

$('form').onsubmit = (e) => {
  e.preventDefault();
  if (busy) return;
  const message = $('message').value.trim();
  $('message').value = '';
  send(message);
};
$('samples').append(...SAMPLES.map((text) => el('button', { type: 'button', textContent: text, onclick: () => send(text) })));
$('prompt').value = PROMPT;
$('wake').onclick = wake;

watchReport((text) => { $('report-text').textContent = text; });
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(report());
    $('copy').textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren($('report-text'));
    $('copy').textContent = 'Selected. Copy it by hand.';
  }
});
$('check').addEventListener('click', () => {
  startReport();
  check();
});
const unfinished = localStorage.getItem(LOADING);
if (unfinished) {
  localStorage.removeItem(LOADING);
  $('report').hidden = false;
  log(`the page closed while ${unfinished}`);
  warn(unfinished === 'downloading'
    ? 'Last time, the page closed during the download. What arrived is kept, so you can carry on.'
    : 'Last time, the page closed while Kev was starting. Your device probably ran out of memory. Closing other tabs and apps may help.');
}
if (location.hostname.endsWith('.workers.dev')) {
  warn('Kev can’t download on a preview link, because Hugging Face refuses requests from its address. Use the live site.');
}
if (!(await navigator.gpu?.requestAdapter().catch(() => null))) {
  $('wake').disabled = true;
  warn('This browser can’t run Kev, because it can’t use your device’s graphics chip (WebGPU). On an iPhone, you need iOS 26 or later.');
}
