// What of the jungle is only needed near it: how its plants look, and what is painted there besides them.
import { FOODS } from './jungle-foods.js';
import { PLANTS } from './jungle-plants.js';

export { paint } from './jungle-paint.js';
export const plants = { ...PLANTS, ...FOODS };
