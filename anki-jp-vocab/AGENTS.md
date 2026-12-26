# Anki JP Vocab

- `review/`: the page for reviewing cards on a phone and adding them to Anki.
- `server/`: the Neon function `ankijpvocab`, which holds the keys and does what the page can't.
- `db/`: the tables behind both.
- `api.md`: how any Claude session makes cards. The skill `anki-cards` points to it.
- `routine.md`: what Claude's routine does with a batch, on top of `api.md`.
- `server/connector.mjs`: the same for Claude chats, as a connector. Keep its rules in step with `api.md`.
- `cards.js`: the rules for furigana, spoken text and the AnkiMobile link, shared by all of them.
- `add/`: adds one card from a link.
- `app.py` and `index.html`: the older desktop pipeline. It doesn't share cards with the review page.

Run the tests with `node --test` in this folder.

## `review/`: review cards on a phone

A card moves through four queues: Needs review, Needs edit, Being edited (Claude has it) and Added.

- **Cards live only in the database,** unlike other projects, because Claude edits them there. Signed out, the page shows examples.
- **Claude works in batches,** because a routine can only be started about 30 times an hour. It uses the Claude plan, not the paid API.
- **A batch is a row in `batches` that exists only while Claude works.** Deleting it, for any reason, returns its unfixed cards to Needs edit with their notes. That makes cancelling, failing and taking back the same thing.
- **Claude gets a one-time key, not a sign-in.** It opens one batch for 3 hours, and only its hash is stored. A card taken back is no longer in the batch, so Claude can't overwrite it.
- **Any Claude session can work on the cards through the API,** with a key made on the page. It reaches one person's waiting cards, can't delete, and isn't a sign-in, so sessions need neither a password nor the database. Making a new key turns off the old one.
- **Claude chats use a connector,** because they can't make web requests of their own. It's part of the same function, at `/mcp`, and takes the same key, so there's no second sign-in to build. To add it: claude.ai > Customize > Connectors > Add custom connector, with the function's address and `/mcp`, and the key as its API key.
- **Its pictures are small and at most four at a time,** since an answer to a chat has a size limit.
- **An emoji is saved as a link to its drawing, and the page turns it into a PNG** the first time it shows the card. The server can't draw, and Anki needs a PNG.
- **The key goes in `X-Api-Key`,** not `Authorization`, because a cloud environment adds it to every request there, and the routine runs in the same environment with a key of its own.
- **Claude's cards arrive with a picture and both recordings,** so there's little left to do on the phone. Claude picks the picture, because it has to be looked at. The server makes the recordings, so none are forgotten and Claude needs no ElevenLabs key. If one fails, the card is saved without it.
- **Fixing a card doesn't bring back a recording you removed.** It only replaces one that its new text made wrong.
- **The chosen voice is kept in the database,** so Claude's cards use it too. Without a choice it's ElevenLabs' first one, because its free plan refuses the voices added from its library, the Japanese ones included.
- **Changing a card's Japanese drops its recording,** so the audio never says something else.
- **A recording can be removed,** because the phone's own voice often reads a short word better. Anki uses that voice when the field is empty.
- **Audio is made from the text without furigana.** The server takes it from the database with `Cards.spoken()`, not from the page.
- **Pictures and audio are copied to Neon's file storage** in a public bucket, since AnkiMobile downloads them without signing in. Names are random. The page can't write there: only the server can.
- **Anki doesn't say when it refuses a card,** such as a word it already has. So if you come back without Anki's confirmation, the page asks what happened.
- **No AI-made pictures.** They come from Twemoji, Irasutoya, Wikipedia, Pixabay, the clipboard or an upload.
- **Emoji come first,** because one often fits a simple noun and they share a style. The page searches them itself in `emoji.json`, by the Japanese word and then the meaning. `emoji.build.mjs` makes that file.
- **Irasutoya and Pixabay go through the server** (for Claude, Wikipedia too), since they don't let a page read their pictures. For everything else the page redraws the picture and uploads it, which shrinks it and removes a photo's location.
- **Links can carry cards:** `review/#cards=` and a percent-encoded JSON list of `{expression, meaning, exampleJpn, example}`. The page asks before saving them.

## Keys

The live and test functions read these from GitHub's repository secrets. Each is optional, and the page says what isn't connected. After changing one, run the "Update servers" workflow.

- `ELEVENLABS_API_KEY`: voices.
- `PIXABAY_API_KEY`: picture search beyond Irasutoya.
- `ANKI_ROUTINE_URL` and `ANKI_ROUTINE_TOKEN`: the API trigger of the Claude routine "Anki cards". Its prompt says to download `routine.md` from `main` and follow it, so it needs no access to this repository, and has no connectors.

## `add/`: add a card from a link

`add/index.html` is a static page that opens AnkiMobile with one card filled in. It exists because the Claude app won't open `anki://` links, but it does open `https://` ones.

To give someone a card, link to the page with the card after the `#`, and percent-encode every value (`encodeURIComponent`):

```
https://rantaoca.github.io/code_playground/anki-jp-vocab/add/#expression=...&meaning=...&exampleJpn=...&example=...&image=...&audioWord=...&audioSentence=...&tags=...
```

- `expression` and `meaning` are required.
- Always add furigana to the kanji in `expression` and `exampleJpn`, written `kanji[reading]`, with a half-width space directly before each kanji run unless it starts the field, and no spaces anywhere else: `漬物[つけもの]はご 飯[はん]に 合[あ]います。` Kana before the kanji stays outside: `ご 飯[はん]`, not `ご飯[はん]`.
- `image`, `audioWord` and `audioSentence` are `https://` links to files, which AnkiMobile downloads. Each link must end in the file type, such as `.png` or `.mp3`; if it doesn't, add a dummy ending like `?file=x.png`. Without audio, the card uses the device's Japanese voice.
- Generate audio from the original Japanese, never from the furigana version. Leave out the `[readings]` and the spaces added for them, as `Cards.spoken()` in `cards.js` does: `漬物はご飯に合います。`
- Separate tags with spaces.

Design decisions:

- **Card data goes after the `#`**, so it never reaches the server.
- **The note type and deck are fixed in `cards.js`**, so a link can't redirect elsewhere or write to another deck. They match `DECK_NAME` and `MODEL_NAME` in `app.py`, so phone and desktop cards end up together. Change both places at once.
- **Anki returns to this page after adding a card.** The page passes its own address as `x-success`, with `added=1`, which shows the card as added and sends nothing. The address is always this page, never one from the link. Anki doesn't return if the add fails, such as for a duplicate.
- **Anki opens by itself only once per visit**, so reloading or going back doesn't add the card twice.
