/*
 * The connector, which lets any Claude chat make cards, on a phone too. It speaks MCP over plain requests and
 * keeps nothing between them. The rules for a good card are also in ../api.md, so change both.
 */
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

const INSTRUCTIONS = `Makes Japanese vocab cards for Anki. Cards appear on the person's review page, https://rantaoca.github.io/code_playground/anki-jp-vocab/review/, where they check them and add them to Anki.

To make cards: call list_waiting_cards so no word is added twice, choose a picture for each word, then send them with add_cards, at most 20 at a time. The server records the audio. Afterwards list the words, and anything it reports as missing.

Pictures: use an emoji if one clearly shows the word. Otherwise call find_pictures and look at the pictures before choosing, because the titles are often wrong. Try irasutoya with the plain Japanese word, then pixabay in English, or wikipedia for a particular thing, such as a dish or a place. A good picture shows the meaning at a glance at the size of a phone, without the word written in it. If nothing fits, leave the picture out and say so.`;

const TEXT = {
  expression: { type: 'string', description: 'The word, with furigana: 漬物[つけもの]' },
  meaning: { type: 'string', description: 'A few words of English' },
  exampleJpn: {
    type: 'string',
    description: 'One short, natural sentence using the word, at JLPT N3 or easier, with furigana. Write it as kanji[reading], with a half-width space before the kanji unless it starts the field, and no other spaces: 漬物[つけもの]はご 飯[はん]に 合[あ]います。',
  },
  example: { type: 'string', description: 'That sentence in English' },
  picture: { type: 'string', description: 'An emoji, such as ☂️, or the exact address of a picture from find_pictures' },
};
const list = (properties, required) => ({
  type: 'object',
  properties: { cards: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'object', properties, required } } },
  required: ['cards'],
});

const TOOLS = [
  {
    name: 'list_waiting_cards',
    title: 'See waiting cards',
    description: "The cards waiting on the person's page. Those with status needs_edit have a note saying what to change.",
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'find_pictures',
    title: 'Find pictures',
    description: 'Shows up to four small pictures for a search, each with its address. Black behind a drawing is only where it is see-through.',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', enum: ['irasutoya', 'pixabay', 'wikipedia'] },
        search: { type: 'string', description: 'One plain word. Japanese for irasutoya, English for pixabay' },
        skip: { type: 'integer', minimum: 0, description: 'How many results to pass over, to see more' },
      },
      required: ['source', 'search'],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'add_cards',
    title: 'Add cards',
    description: "Adds new cards to the person's page and records the word and the sentence. Can take a minute. If it's cut off, check list_waiting_cards before trying again.",
    inputSchema: list(TEXT, ['expression', 'meaning', 'exampleJpn', 'example']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'change_cards',
    title: 'Change waiting cards',
    description: 'Changes waiting cards and puts them in Needs review. Send the id and only what changes. If the Japanese changes, its recordings are made again.',
    inputSchema: list({
      id: { type: 'string', description: 'From list_waiting_cards' },
      ...TEXT,
      record: { type: 'array', items: { type: 'string', enum: ['word', 'sentence'] }, description: "Recordings to make now, if they're missing" },
    }, ['id']),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
];

// Answers one message. `run` has a function for each tool. Returns nothing for a message that needs no answer.
export async function connect({ id, method, params = {} }, run) {
  if (id === undefined) return null;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (method === 'initialize') {
    return reply({
      protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'anki-cards', title: 'Anki cards', version: '1.0.0' },
      instructions: INSTRUCTIONS,
    });
  }
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: TOOLS });
  if (method !== 'tools/call') return fail(-32601, `No method ${method}.`);
  if (!TOOLS.some((tool) => tool.name === params.name)) return fail(-32602, `No tool ${params.name}.`);
  try {
    const out = await run[params.name](params.arguments || {});
    return reply({ content: Array.isArray(out) ? out : [{ type: 'text', text: JSON.stringify(out) }] });
  } catch (e) {
    if (!e.status) console.error(e);
    // As a result, so Claude can read it and do something about it.
    return reply({ content: [{ type: 'text', text: e.status ? e.message : 'Something went wrong on the server. Try again.' }], isError: true });
  }
}
