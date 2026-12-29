/* A hidden way to look at every animation, without Kev: open the page with ?test (or ?pr=18&test). */

import { ANIMATION } from './momo.js';

export function startTour(momo, { stage, caption, form }) {
  const all = Object.entries(ANIMATION);
  let at = 0;
  const count = Object.assign(document.createElement('p'), { className: 'small' });
  const row = Object.assign(document.createElement('div'), { id: 'tour' });
  function show(number) {
    at = (number + all.length) % all.length;
    const [reaction, animation] = all[at];
    momo.play(animation);
    caption.textContent = `Momo ${reaction}.`;
    count.textContent = `${at + 1} of ${all.length}`;
  }
  const button = (text, step, className = '') => {
    const made = Object.assign(document.createElement('button'), { type: 'button', textContent: text, className });
    made.addEventListener('click', () => show(at + step));
    return made;
  };
  row.append(button('Back', -1), button('Again', 0), button('Next', 1, 'primary'));
  form.replaceWith(count, row);
  stage.addEventListener('click', () => show(at + 1)); // Tapping Momo goes on too.
  show(0);
}
