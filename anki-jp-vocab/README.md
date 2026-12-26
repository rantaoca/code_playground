# Getting Started (For Humans)

**On your phone:** open the [review page](https://rantaoca.github.io/code_playground/anki-jp-vocab/review/) and sign in. Add words, check each card Claude makes, and tap Add to Anki.

Emoji pictures are [Twemoji](https://github.com/jdecked/twemoji), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## On a computer

Run this pipeline from Claude Code:

```
/anki-jp-vocab
```

### Summary

Turns messy pasted Japanese vocab into finished Anki cards.

Example input:

```
ひま　free
漬物　つけもの
鳥　とり　bird
```

Example output, for 漬物:

- Expression: 漬物[つけもの]
- Meaning: Japanese pickles
- Example: 漬物[つけもの]はご 飯[はん]に 合[あ]います。
  → Pickles go well with rice.
- Image: 🖼️ (illustration of pickles)
- Audio: 🔊 word, 🔊 sentence

How it works:

1. Claude drafts the cards
2. You review/edit/approve them in a browser UI (`localhost:8877`)
3. Approved cards get pushed straight into Anki via AnkiConnect

On iPhone, Claude can also send you a link that adds one card straight to AnkiMobile. The link format is in [AGENTS.md](AGENTS.md).


### Human Workflow

For Shirabe iOS App:
1. Star new words to the latest anki list
2. When ready, export list as txt, copy to keep to send to computer
3. Rename old list with date of export, then create a new anki list
4. On computer, run this skill for that list