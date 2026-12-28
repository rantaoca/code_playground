// Small number helpers shared by the page, the workers and the tests.
export const TAU = Math.PI * 2;
export const clamp = (x, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x);
export const mix = (a, b, t) => a + (b - a) * t;
// Much faster than Math.hypot, for what runs in every picture.
export const span = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
export const smooth = (lo, hi, x) => { const t = clamp((x - lo) / (hi - lo)); return t * t * (3 - 2 * t); };
// Moves towards a target at the same speed at any frame rate.
export const ease = (from, to, perSecond, dt) => to + (from - to) * Math.exp(-perSecond * dt);
export const turnTo = (from, to) => { const d = (to - from) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };

export const hex = (text) => {
  const n = parseInt(text.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const mixColour = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
