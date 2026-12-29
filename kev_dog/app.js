import { PROMPT, REACTIONS, question, describe, rank, pick } from './dog.js';
import { MODEL_URL, makeDownloader } from './download.js';
import { ANIMATION, showMomo } from './momo.js';
import { makePlayer } from './player.js';
import { startTour } from './tour.js';
import { log, explain, startReport, runChecks, watchReport, watchGraphics, watchForCrash, report } from './report.js';

const $ = (id) => document.getElementById(id);
const CHECK = { message: 'Sit!', reaction: 'sits down' }; // Kev is quite sure about this one.
// Set while Kev loads. If it's still there on the next visit, the phone closed the page halfway.
const LOADING = 'kev_dog.loading';

// Ways to run Kev, from fastest to gentlest. A graphics chip can give up on work that takes too long in one go, so the
// next one hands it over in more parts. If the chip gives up, the page reloads and tries that.
const SETTINGS = [
  { parts: 12 },
  { parts: 60 },
];
const SETTING = 'kev_dog.parts';
const AGAIN = 'kev_dog.again'; // Set just before a reload, to go on by itself afterwards.

let jev;
let settingNumber = Number(localStorage.getItem(SETTING)) || 0;
if (!SETTINGS[settingNumber]) settingNumber = 0;
const setting = () => SETTINGS[settingNumber];
let used = false; // Whether Kev has gone to the graphics chip here. After a failure, he needs a fresh page.

const MB = (bytes) => Math.round(bytes / 1e6);

/* ---------- Loading ---------- */

function warn(text) {
  $('warning').textContent = text;
  $('warning').hidden = false;
}

// Remembers the next gentler setting, and says whether there is one.
function goGentler() {
  const more = settingNumber + 1 < SETTINGS.length;
  localStorage.setItem(SETTING, more ? settingNumber + 1 : 0);
  return more;
}
function restart(how) {
  localStorage.setItem(AGAIN, how);
  localStorage.removeItem(LOADING); // This reload isn't a crash.
  location.reload();
}

async function wake(goOn = false) {
  if (used) return restart('new');
  $('wake').disabled = true;
  $('warning').hidden = true;
  $('progress').hidden = false;
  $('loading').textContent = 'Starting…';
  $('report').hidden = true;
  if (!goOn) startReport();
  log(`setting ${settingNumber + 1} of ${SETTINGS.length}: ${JSON.stringify(setting())}`);
  localStorage.setItem(LOADING, 'downloading');
  startWatching();
  let step;
  const next = (name) => log(`step: ${step = name}`);
  next('getting the code');
  const awake = await navigator.wakeLock?.request('screen').catch(() => null); // A dark screen stops the download.
  navigator.storage?.persist?.().catch(() => {}); // Asks the browser not to clear Kev when space runs low.
  const start = performance.now();
  try {
    const [{ OpenJev }, { env, PreTrainedModel, Tensor }] = await Promise.all([import('open-jev'), import('@huggingface/transformers')]);
    const { getWeights, fetchKept } = makeDownloader({ log });
    env.fetch = fetchKept;
    env.useBrowserCache = false; // download.js keeps the files instead.
    next('downloading Kev');
    const chip = await navigator.gpu.requestAdapter();
    const dtype = chip?.features.has('shader-f16') ? 'q4f16' : 'q4';
    for (const file of ['config.json', 'tokenizer_config.json', 'tokenizer.json']) await fetchKept(MODEL_URL + file);
    const graph = new Uint8Array(await (await fetchKept(`${MODEL_URL}onnx/model_${dtype}.onnx`)).arrayBuffer());
    const recording = await (await fetch(new URL(`recordings/${dtype}.json`, import.meta.url))).json();
    next('getting the graphics chip ready');
    used = true;
    const player = await makePlayer({ recording, graph, adapter: chip, parts: setting().parts, log });
    next('downloading Kev');
    await getWeights(`onnx/model_${dtype}.onnx_data`, player.load, (loaded, total) => {
      $('progress').value = loaded / total;
      $('loading').textContent = loaded < total ? `${MB(loaded)} of ${MB(total)} MB` : 'Almost there. Momo is stretching…';
    });
    next('starting Kev');
    localStorage.setItem(LOADING, 'starting');
    // open-jev writes the question and reads the answer. In between, the player stands in for the library's model.
    PreTrainedModel.from_pretrained = async () => async ({ input_ids }) => {
      const answer = await player.ask(Array.from(input_ids.data, Number));
      return { logits: new Tensor('float32', answer, [1, answer.length]) };
    };
    jev = await OpenJev.load({
      model: 'kev-0.6b',
      device: 'webgpu',
      dtype,
      maxLength: recording.size, // A longer message is cut to fit.
    });
    next('checking Kev’s answers');
    const answer = (await askKev(CHECK.message))[REACTIONS[CHECK.reaction]];
    log(`  after "${CHECK.message}" he ${CHECK.reaction}: ${percent(answer)}`);
    if (!(answer > 0.5)) throw new Error('Kev’s answers aren’t right on this graphics chip');
    next('ready');
    localStorage.setItem(SETTING, settingNumber);
    log(`awake after ${((performance.now() - start) / 1000).toFixed(1)}s`);
    showChat();
    act('idle');
    $('caption').textContent = 'Momo is awake.';
    $('message').focus();
  } catch (e) {
    console.error(e);
    log(`FAIL while ${step}: ${explain(e)}`);
    await new Promise((done) => setTimeout(done, 300)); // Time for the reason to arrive.
    if (used && step !== 'downloading Kev' && goGentler()) return restart('next');
    warn(`Momo didn’t wake up. It went wrong while ${step}: ${e?.message ?? e}${step === 'downloading Kev' ? '. Tap the button to carry on where it stopped.' : ''}`);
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

async function askKev(message) {
  const [{ probabilities }] = await jev.decide(describe(message), [question(PROMPT)]);
  return probabilities;
}

/* ---------- Momo ---------- */

function showChat() {
  $('intro').hidden = $('report').hidden = true;
  document.body.classList.add('awake');
  $('chat').hidden = false;
}

const testing = new URLSearchParams(location.search).has('test'); // See tour.js.
let momo; // Stays empty if his pictures don't load. The captions still work then.
const act = (animation) => momo?.play(animation);
const percent = (chance) => (chance < 0.01 ? 'under 1%' : `${Math.round(chance * 100)}%`);

let busy = false;
async function send(message) {
  if (busy || !message) return;
  busy = true;
  act('listen');
  $('caption').textContent = '…';
  log(`message of ${message.length} letters`); // Not the message itself: the report may be shared.
  localStorage.setItem(LOADING, 'replying');
  await new Promise((painted) => requestAnimationFrame(() => setTimeout(painted)));
  try {
    const start = performance.now();
    const { reaction } = pick(rank(await askKev(message)));
    log(`reply in ${Math.round(performance.now() - start)} ms`);
    act(ANIMATION[reaction]);
    $('caption').textContent = `Momo ${reaction}.`;
  } catch (e) {
    console.error(e);
    log(`FAIL while replying: ${explain(e)}`);
    goGentler();
    act('idle');
    $('caption').textContent = 'Kev stopped working. Reload the page to wake Momo up again.';
    $('problem').textContent = e?.message ?? String(e);
  }
  localStorage.removeItem(LOADING);
  busy = false;
}

$('form').onsubmit = (e) => {
  e.preventDefault();
  if (busy) return;
  const message = $('message').value.trim();
  $('message').value = '';
  send(message);
};
$('wake').onclick = () => wake();
showMomo($('momo'), 'asleep').then((shown) => {
  momo = shown;
  if (testing) {
    showChat();
    startTour(momo, { stage: $('stage'), caption: $('caption'), form: $('form') });
  } else if (jev) act('idle');
}, (e) => log(`Momo’s pictures didn’t load: ${explain(e)}`));

// A phone's keyboard covers the bottom of the page. This fits Momo and the box to type in above it.
function fit() {
  document.documentElement.style.setProperty('--height', `${visualViewport.height}px`);
  document.body.classList.toggle('short', visualViewport.height < 480);
  if (!$('chat').hidden) scrollTo(0, 0);
}
visualViewport?.addEventListener('resize', fit);
if (window.visualViewport) fit();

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
watchGraphics();
const startWatching = watchForCrash();

// The chip can need a moment after a crash.
async function chipReady() {
  for (let i = 0; i < 4; i++) {
    if (await navigator.gpu?.requestAdapter().catch(() => null)) return true;
    if (!navigator.gpu) break;
    await new Promise((done) => setTimeout(done, 1000));
  }
  return false;
}

const unfinished = localStorage.getItem(LOADING), again = localStorage.getItem(AGAIN);
localStorage.removeItem(LOADING);
localStorage.removeItem(AGAIN);
let goOn = again === 'next';
if (unfinished) {
  $('report').hidden = false;
  log(`the page closed while ${unfinished}`);
  if (unfinished === 'downloading') {
    warn('Last time, the page closed during the download. What arrived is kept, so you can carry on.');
  } else if (goGentler()) {
    settingNumber++;
    goOn = true;
  } else {
    warn('Your device closed the page each time, probably because it ran out of memory. Closing other tabs and apps may help.');
  }
}
if (location.hostname.endsWith('.workers.dev')) {
  warn('Kev can’t download on a preview link, because Hugging Face refuses requests from its address. Use the live page with ?pr= and the pull request’s number.');
}
if (testing) {
  // Kev isn't needed.
} else if (!(await chipReady())) {
  log('no graphics chip offered');
  $('wake').disabled = true;
  $('report').hidden = false;
  warn('This browser can’t use your device’s graphics chip (WebGPU), which Kev needs. On an iPhone, you need iOS 26 or later. If Kev just failed, close this tab and open the page again.');
} else if (goOn || again === 'new') {
  await wake(goOn);
}
