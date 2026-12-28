// What of the marsh is only needed near it: how its plants look, and what is painted there besides them.
import { FOODS } from './marsh-foods.js';
import { PLANTS } from './marsh-plants.js';

export { paint } from './marsh-paint.js';
export const plants = { ...PLANTS, ...FOODS };
