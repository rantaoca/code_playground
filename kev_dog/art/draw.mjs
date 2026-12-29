/* Draws Momo's animations into ../momo/: momo.png with every picture, and animations.json with their order.
   Usage: node draw.mjs. It needs Playwright with Chromium, which turns the shapes into pixels. */

import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { PARTS, COLORS, UNIT } from './shapes.mjs';
import { ANIMATIONS, STAMPS, WIDTH, HEIGHT, LEFT, TOP } from './animations.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const FINE = 6; // Each pixel is chosen by a vote among 6×6 smaller ones.
const COLUMNS = 16; // Pictures in a row of momo.png.
const INK_VOTE = 1.2; // Outlines count a bit more, so they don't break up.

const browser = await chromium.launch();
const page = await browser.newPage();
const { png, count, animations } = await page.evaluate(async ({ COLUMNS, PARTS, COLORS, UNIT, ANIMATIONS, STAMPS, WIDTH, HEIGHT, LEFT, TOP, FINE, INK_VOTE }) => {
  const palette = Object.values(COLORS).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

  // One part as pixels: for each, the number of its color, or -1 for nothing.
  async function toPixels(shapes) {
    const image = new Image();
    image.src = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH * FINE}" height="${HEIGHT * FINE}" viewBox="${-LEFT * UNIT} ${-TOP * UNIT} ${WIDTH * UNIT} ${HEIGHT * UNIT}" shape-rendering="crispEdges">${shapes}</svg>`)}`;
    await image.decode();
    const big = canvas(WIDTH * FINE, HEIGHT * FINE).getContext('2d');
    big.drawImage(image, 0, 0);
    const { data } = big.getImageData(0, 0, WIDTH * FINE, HEIGHT * FINE);
    const nearest = (at) => {
      if (data[at + 3] < 128) return -1;
      const distance = palette.map((color) => color.reduce((sum, value, i) => sum + (value - data[at + i]) ** 2, 0));
      return distance.indexOf(Math.min(...distance));
    };
    return Array.from({ length: WIDTH * HEIGHT }, (_, pixel) => {
      const votes = new Map(), left = (pixel % WIDTH) * FINE, top = Math.floor(pixel / WIDTH) * FINE;
      for (let y = top; y < top + FINE; y++) for (let x = left; x < left + FINE; x++) {
        const color = nearest((y * WIDTH * FINE + x) * 4);
        votes.set(color, (votes.get(color) ?? 0) + (color === 0 ? INK_VOTE : 1));
      }
      return [...votes].sort((a, b) => b[1] - a[1])[0][0];
    });
  }
  const parts = {};
  for (const [name, shapes] of Object.entries(PARTS)) parts[name] = await toPixels(shapes);

  // A frame is a list of parts, from back to front, each moved by whole pixels. `flip` mirrors it: 'x' to face
  // the other way, or 'y' to lie on his back.
  const ON_BACK = 2 * TOP + 53; // His ears then rest on the ground.
  function toFrame(layers) {
    const frame = new Array(WIDTH * HEIGHT).fill(-1);
    const set = (x, y, color) => { if (color >= 0 && x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) frame[y * WIDTH + x] = color; };
    const names = Object.keys(COLORS);
    for (const [name, moveX = 0, moveY = 0, flip] of layers) {
      const put = (x, y, color) => set(flip === 'x' ? WIDTH - 1 - x : x, flip === 'y' ? ON_BACK - y : y, color);
      if (STAMPS[name]) {
        const { at: [left, top], rows, colors } = STAMPS[name];
        rows.forEach((row, y) => [...row].forEach((letter, x) => { if (letter !== '.') put(LEFT + left + x + moveX, TOP + top + y + moveY, names.indexOf(colors[letter])); }));
      } else if (parts[name]) parts[name].forEach((color, i) => put((i % WIDTH) + moveX, Math.floor(i / WIDTH) + moveY, color));
      else throw new Error(`No part called ${name}`);
    }
    return frame;
  }
  // Every different picture is kept once.
  const frames = [], seen = new Map();
  const number = (layers) => {
    const frame = toFrame(layers), key = frame.join();
    if (!seen.has(key)) seen.set(key, frames.push(frame) - 1);
    return seen.get(key);
  };
  const animations = Object.fromEntries(Object.entries(ANIMATIONS).map(([name, { start = [], loop, ...rest }]) => [name, { start: start.map(number), loop: loop.map(number), ...rest }]));
  const sheet = canvas(WIDTH * COLUMNS, HEIGHT * Math.ceil(frames.length / COLUMNS)), context = sheet.getContext('2d');
  frames.forEach((frame, i) => {
    const pixels = context.createImageData(WIDTH, HEIGHT);
    frame.forEach((color, at) => { if (color >= 0) pixels.data.set([...palette[color], 255], at * 4); });
    context.putImageData(pixels, (i % COLUMNS) * WIDTH, Math.floor(i / COLUMNS) * HEIGHT);
  });
  return { png: sheet.toDataURL().split(',')[1], count: frames.length, animations };
}, { COLUMNS, PARTS, COLORS, UNIT, ANIMATIONS, STAMPS, WIDTH, HEIGHT, LEFT, TOP, FINE, INK_VOTE });
await browser.close();

writeFileSync(new URL('../momo/momo.png', import.meta.url), Buffer.from(png, 'base64'));
writeFileSync(new URL('../momo/animations.json', import.meta.url), `${JSON.stringify({ width: WIDTH, height: HEIGHT, columns: COLUMNS, animations })}\n`);
console.log(`${Object.keys(animations).length} animations, ${count} pictures, ${Math.round(png.length * 0.75 / 1024)} KB`);
