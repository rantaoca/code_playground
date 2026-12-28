/* Downloads Kev in pieces. Each piece is kept, so a download that's interrupted carries on where it stopped. */

const PIECE = 8e6;
const TRIES = 5;
const STALLED = 60e3;
const STORE = 'kev_dog.model';
// The exact version of the model, so pieces from different versions never mix.
const VERSION = '5a827091b3d58fe4fdfc02a5a5b2ce364047d678';

export const MODEL_URL = `https://huggingface.co/onnx-community/kev-0.6b-ONNX/resolve/${VERSION}/`;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Gives memory back at once. Left to itself, the browser can keep hundreds of MB around until the phone closes the page.
export function free(bytes) {
  try {
    bytes.buffer.transfer(0);
  } catch { /* An older browser, which has to clean up by itself. */ }
}

export function makeDownloader({ realFetch = (...args) => fetch(...args), openStore = () => caches.open(STORE), pause = wait, log = () => {} } = {}) {
  let store;

  async function getPiece(url, n) {
    const key = `${url}?piece=${n}`;
    store ??= openStore().catch(() => null); // Without a store it still works, but starts again each time.
    const kept = await (await store)?.match(key).catch(() => null);
    if (kept) return { bytes: new Uint8Array(await kept.arrayBuffer()), size: Number(kept.headers.get('x-size')) };
    for (let attempt = 1; ; attempt++) {
      try {
        const answer = await realFetch(url, {
          headers: { Range: `bytes=${n * PIECE}-${(n + 1) * PIECE - 1}` },
          cache: 'no-store', // The pieces are kept here instead, and an old answer could point to an expired address.
          signal: AbortSignal.timeout(STALLED),
        });
        if (answer.status !== 206) {
          if (answer.status !== 429 && answer.status < 500) return { answer };
          throw new Error(`the server answered ${answer.status}`);
        }
        const size = Number(answer.headers.get('content-range')?.split('/')[1]);
        const bytes = new Uint8Array(await answer.arrayBuffer());
        if (!size || bytes.length !== Math.min(PIECE, size - n * PIECE)) throw new Error('a piece arrived incomplete');
        await (await store)?.put(key, new Response(bytes, { headers: { 'x-size': size } })).catch(() => {});
        return { bytes, size };
      } catch (e) {
        log(`${url.split('/').pop()} piece ${n}, try ${attempt}: ${e.name}: ${e.message}`);
        if (attempt === TRIES) throw new Error(`${url.split('/').pop()} stopped at ${Math.round((n * PIECE) / 1e6)} MB: ${e.message}`);
        await pause(1000 * 2 ** (attempt - 1));
      }
    }
  }

  // The model's weights, in one block of memory.
  async function getWeights(path, onProgress = () => {}) {
    const url = MODEL_URL + path;
    let all, size, at = 0;
    for (let n = 0; n === 0 || n * PIECE < size; n++) {
      const piece = await getPiece(url, n);
      if (piece.answer) throw new Error(`${path}: the server answered ${piece.answer.status}`);
      if (!all) {
        size = piece.size;
        log(`${path}: ${size} bytes`);
        all = new Uint8Array(size);
      }
      all.set(piece.bytes, at);
      at += piece.bytes.length;
      free(piece.bytes);
      onProgress(at, size);
    }
    return all;
  }

  // Stands in for fetch(), for the model's small files. Anything else goes straight to the real one.
  async function fetchKept(input, options = {}) {
    const url = String(input.url ?? input);
    const partly = new Headers(options.headers).has('range');
    if (!url.startsWith('https://huggingface.co/') || partly || (options.method ?? 'GET') !== 'GET') return realFetch(input, options);
    const pinned = url.replace('/resolve/main/', `/resolve/${VERSION}/`);
    const { answer, bytes, size } = await getPiece(pinned, 0);
    log(`${pinned.split('/').pop()}: ${answer ? `answer ${answer.status}` : `${size} bytes`}`);
    if (answer) return answer; // Such as a file that doesn't exist.
    if (size > PIECE) throw new Error(`${pinned.split('/').pop()} is too big for this`);
    return new Response(bytes, { headers: { 'content-length': size } });
  }

  return { getWeights, fetchKept };
}
