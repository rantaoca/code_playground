// Says in one short sentence where a thing lies, by what is near it: "It lies near the pond." Pure maths, no drawing.
import { span } from '../lib/math.js';

const NEAR = 14;

export function whereIs({ island, totems = [] }, { x, z, room = null }) {
  if (room) return 'It lies in the temple.';
  const { u, v } = island.temple.local(x, z), { foot } = island.temple, beach = island.inland(x, z), woke = span(island.start.x - x, island.start.z - z), one = totems.length === 1;
  const steps = (far) => `${Math.round(far / 10) * 10} steps from`, temple = span(Math.max(0, Math.abs(u) - foot), Math.max(0, Math.abs(v) - foot)), totem = Math.min(...totems.map((of) => span(of.x - x, of.z - z)));
  const marks = [['where you woke up', woke, true], ['the temple', temple, true], [one ? 'the totem' : 'a totem', totem, one], [`${island.pools?.length > 1 ? 'a' : 'the'} pond`, island.pondEdge(x, z), false], ['a stream', island.zones.wet(x, z), false]];
  // Near something, that says it. Further away only what there is one of helps.
  const [name, far] = marks.filter((mark) => mark[1] < NEAR || mark[2]).sort((a, b) => Number(a[1] >= NEAR) - Number(b[1] >= NEAR) || a[1] - b[1])[0];
  if (beach < 0) return woke < 30 ? 'It floats near the beach.' : `It floats near the beach, ${steps(woke)} where you woke up.`;
  if (far < NEAR) { const [only, away] = marks.filter((mark) => mark[2]).sort((a, b) => a[1] - b[1])[0]; return `It lies near ${name}${name.startsWith('a ') ? `, ${steps(away)} ${only}` : ''}.`; }
  if (beach < NEAR) return `It lies on the beach, ${steps(far)} ${name}.`;
  return `It lies ${steps(far)} ${name}.`;
}
