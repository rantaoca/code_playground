// Compares two PNG files of the same size: how many pixels differ, as a share of all of them.
// threshold is 0 to 1, and smaller notices fainter changes. diffFile, if given, gets a picture of the differences.
import { readFileSync, writeFileSync } from 'node:fs';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

export function difference(fileA, fileB, { threshold = 0.05, diffFile } = {}) {
  const a = PNG.sync.read(readFileSync(fileA)), b = PNG.sync.read(readFileSync(fileB));
  if (a.width !== b.width || a.height !== b.height) throw new Error('The pictures are different sizes');
  const diff = new PNG({ width: a.width, height: a.height });
  const changed = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold, includeAA: true });
  if (diffFile) writeFileSync(diffFile, PNG.sync.write(diff));
  return changed / (a.width * a.height);
}
