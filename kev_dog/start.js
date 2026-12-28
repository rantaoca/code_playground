/* Starts the page. With ?pr=13 it runs that pull request's code instead, at the live address, so Kev isn't downloaded again. */

const REPO = 'rantaoca/code_playground';

// The code of a pull request. Only from this repository: anyone can open one from their own copy, and this address
// also holds the sign-in that the other projects use.
export async function findCode(number, realFetch = (...args) => fetch(...args)) {
  if (!/^\d+$/.test(number)) throw new Error('that isn’t a pull request number');
  const answer = await realFetch(`https://api.github.com/repos/${REPO}/pulls/${number}`, { cache: 'no-store' });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  const { head } = await answer.json();
  if (head.repo?.full_name !== REPO || !/^[0-9a-f]{40}$/.test(head.sha)) throw new Error('it isn’t from this repository');
  return { version: head.sha.slice(0, 7), folder: `https://cdn.jsdelivr.net/gh/${REPO}@${head.sha}/kev_dog/` };
}

async function startPullRequest(number) {
  const note = Object.assign(document.createElement('p'), { className: 'small', textContent: `Getting pull request ${number}…` });
  note.style.margin = '12px 24px 0';
  document.body.prepend(note);
  try {
    const { version, folder } = await findCode(number);
    const answer = await fetch(`${folder}index.html`);
    if (!answer.ok) throw new Error(`its page answered ${answer.status}`);
    const page = new DOMParser().parseFromString(await answer.text(), 'text/html');
    document.querySelector('main').replaceWith(page.querySelector('main'));
    document.querySelector('link[rel=stylesheet]').href = `${folder}style.css`;
    note.textContent = `Testing pull request ${number}, version ${version}.`;
    await import(`${folder}app.js`);
  } catch (e) {
    note.textContent = `Pull request ${number} didn’t load: ${e.message}.`;
  }
}

if (typeof document !== 'undefined') {
  const number = new URLSearchParams(location.search).get('pr');
  if (number) startPullRequest(number);
  else import('./app.js');
}
