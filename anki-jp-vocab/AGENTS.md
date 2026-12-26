# Anki JP Vocab

## `add/`: add a card from a link

`add/index.html` is a static page that opens AnkiMobile with one card filled in. It exists because the Claude app won't open `anki://` links, but it does open `https://` ones.

To give someone a card, link to the page with the card after the `#`, and percent-encode every value (`encodeURIComponent`):

```
https://rantaoca.github.io/code_playground/anki-jp-vocab/add/#expression=...&meaning=...&exampleJpn=...&example=...&image=...&audioWord=...&audioSentence=...&tags=...
```

- `expression` and `meaning` are required.
- Always add furigana to the kanji in `expression` and `exampleJpn`, written `kanji[reading]`, with a half-width space directly before each kanji run unless it starts the field, and no spaces anywhere else: `漬物[つけもの]はご 飯[はん]に 合[あ]います。` Kana before the kanji stays outside: `ご 飯[はん]`, not `ご飯[はん]`.
- `image`, `audioWord` and `audioSentence` are `https://` links to files, which AnkiMobile downloads. Each link must end in the file type, such as `.png` or `.mp3`; if it doesn't, add a dummy ending like `?file=x.png`. Without audio, the card uses the device's Japanese voice.
- Generate audio from the original Japanese, never from the furigana version. Leave out the `[readings]` and the spaces added for them, as `tts_text()` in `app.py` does: `漬物はご飯に合います。`
- Separate tags with spaces.

Design decisions:

- **Card data goes after the `#`**, so it never reaches the server.
- **The note type and deck are fixed in the page**, so a link can't redirect elsewhere or write to another deck. They match `DECK_NAME` and `MODEL_NAME` in `app.py`, so phone and desktop cards end up together. Change both places at once.
- **Anki returns to this page after adding a card.** The page passes its own address as `x-success`, with `added=1`, which shows the card as added and sends nothing. The address is always this page, never one from the link. Anki doesn't return if the add fails, such as for a duplicate.
- **Anki opens by itself only once per visit**, so reloading or going back doesn't add the card twice.
