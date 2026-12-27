// Says in one short sentence where a thing lies, by what is near it: "It lies near the pond." Pure maths, no drawing.
import { span } from '../lib/math.js';

const NEAR = 14;

export function whereIs({ island, totems = [] }, { x, z, room = null }) {
  if (room) return 'It lies in the temple.';
  const { u, v } = island.temple.local(x, z), { foot } = island.temple, beach = island.inland(x, z);
  const marks = [[island.pools?.length > 1 ? 'a pond' : 'the pond', island.pondEdge(x, z)], ['the temple', span(Math.max(0, Math.abs(u) - foot), Math.max(0, Math.abs(v) - foot))], [totems.length > 1 ? 'a totem' : 'the totem', Math.min(...totems.map((one) => span(one.x - x, one.z - z)))]];
  const [name, far] = marks.sort((a, b) => a[1] - b[1])[0];
  if (far < NEAR) return `It lies near ${name}.`;
  if (beach < 0) return 'It floats near the beach.';
  if (beach < NEAR) return 'It lies on the beach.';
  return `It lies ${Math.round(far / 10) * 10} steps from ${name}.`;
}
