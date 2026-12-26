# Anki JP Vocab

## `add/`: add a card from a link

`add/index.html` is a static page that opens AnkiMobile with one card filled in. It exists because the Claude app won't open `anki://` links, but it does open `https://` ones.

To give someone a card, link to the page with the card after the `#`, and percent-encode every value (`encodeURIComponent`):

```
https://rantaoca.github.io/code_playground/anki-jp-vocab/add/#expression=...&meaning=...&exampleJpn=...&example=...&tags=...
```

`expression` and `meaning` are required. Separate tags with spaces.

Design decisions:

- **Card data goes after the `#`**, so it never reaches the server.
- **The note type and deck are fixed in the page**, so a link can't redirect elsewhere or write to another deck. It uses note type `Japanese` and deck `1 Japanese::Japanese Personal Vocab`, not the `Japanese Vocab AI Gen` pair the desktop app uses.
- **Anki opens by itself only once per visit**, so reloading or going back doesn't add the card twice.
