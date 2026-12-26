# Making cards through the API

For any Claude session. Cards you send appear in Needs review on the person's page, with a picture and recordings.

- **Live:** `https://br-late-cell-boz9w5tv-ankijpvocab.compute.c-11.us-east-2.aws.neon.tech`
- **Test** (for trying changes to this project): `https://br-mute-bar-boyp085h-ankijpvocab.compute.c-11.us-east-2.aws.neon.tech`

## The key

Requests need the person's key in an `X-Api-Key` header. In a cloud session it's saved as a network secret for the address above and added to each request, so send none yourself.

A 401 means it's missing or out of date. Ask for it with `request_credential` (header `X-Api-Key`, no prefix), and tell the person to get one at Add words > Make a key on [the page](https://rantaoca.github.io/code_playground/anki-jp-vocab/review/). They should never paste it in the chat. Each address has its own keys.

If the network refuses the address, the session is in the wrong cloud environment. This needs the one named `code_playground`, which allows the server, its file storage and `cdn.jsdelivr.net`.

## Requests

- `GET /cards`: the cards waiting in Needs review and Needs edit. Look here first, so you don't add a word twice.
- `GET /pictures?source=irasutoya&q=傘`: a list of `{title, thumb, url}`. The sources are `irasutoya`, `pixabay` and `wikipedia`.
- `GET /picture?url=...`: one of those pictures, as a file.
- `POST /cards` with `{"cards": [...]}`: saves cards. Answers `{"saved": 2, "problems": []}`. Tell the person about any problems.

Each card is `{"expression", "meaning", "exampleJpn", "example", "picture"}`.

- **New card:** no `id`. The server records the word and the sentence.
- **Changing one:** its `id` and only what changes. If its Japanese changes, its recordings are made again. It goes to Needs review, so do what its `note` asks.
- **`record`**, such as `["word", "sentence"]`: makes just these recordings, or none with `[]`. Use it to add missing ones to an old card.

Send at most 20 cards at a time, and allow 5 minutes. If a request is cut off, check `GET /cards` before sending it again.

## The text

- `expression`: the word, with furigana.
- `meaning`: a few words of English.
- `exampleJpn`: one short, natural sentence using the word, with furigana, at JLPT N3 or easier.
- `example`: that sentence in English.

Write furigana as `kanji[reading]` with a half-width space before the kanji, unless it starts the field, and no other spaces: `漬物[つけもの]はご 飯[はん]に 合[あ]います。`

## The picture

Every new card gets one, unless nothing fits. **Look at a picture before you choose it.** The titles are often wrong.

1. **Emoji**, if one clearly shows the word. They're drawings from Twemoji, named by their code, such as `2602` for ☂:
   ```
   curl -sf -o a.svg https://cdn.jsdelivr.net/npm/@twemoji/svg@15.0.0/2602.svg && npx --yes @resvg/resvg-js-cli --fit-width 512 a.svg a.png
   ```
2. **Irasutoya**, searched with the plain Japanese word.
3. **Pixabay**, searched in English, or **Wikipedia** for a particular thing, such as a dish or a place.

Download the first few results for each word and open them. `montage` can put many on one sheet, with labels. A good picture shows the meaning at a glance, on its own, at the size of a phone. Turn down one that has the word written in it, shows something else more clearly, or could stand for several words on the list. If none of them is good, search for something from the sentence, or leave `picture` out and say so.

`picture` is a `url` from the search, or a file as `data:image/png;base64,...`.
