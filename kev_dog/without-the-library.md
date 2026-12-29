# Running Kev without the AI library

Kev is a small AI model that runs on the phone's graphics chip. The usual way to run one on a web page is ONNX Runtime Web ("the library" below). On an iPhone, that made Safari close the page about 25 seconds after Kev started.

The page now plays back a recording of what the library tells the graphics chip, and doesn't load the library at all. In Safari's engine, the most memory it used went from over 4,300 MB to about 270 MB, with exactly the same answers.

This explains how the cause was found, how the recording works, and what to watch out for.

## The cause

The library is one 29 MB WebAssembly file with about 16,000 functions. Safari first turns that into quick, simple machine code. When a function runs often, Safari compiles it again in the background with its optimizer, called OMG. A few of the library's functions are huge, and optimizing hundreds of functions takes gigabytes. iPhones reportedly close a page somewhere between 1.5 and 2 GB.

So the memory went to optimizing the library's code. It didn't go to Kev, the questions or the graphics chip.

### What we tried first

Each of these fixed something real, but the iPhone still closed the page.

| Change | Why it seemed right | What happened |
|---|---|---|
| Smaller questions | A question of about 700 pieces of text made the iPhone take the graphics chip away after 5 seconds | That stopped, but then the page itself was closed |
| Freeing the page's spare copies of Kev | 745 MB was still held after loading | Still closed |
| Reusing bind groups, the lists of memory each step uses | The library made about 1,350 for every question, and Safari is slow to clear them | The phone made none after the first question, and still closed |

The last report from the phone gave it away: most crashes came about 25 seconds after Kev started, whatever he was asked.

### How we found it

We ran Safari's engine on Linux (WebKitGTK 2.52), with a **pretend graphics chip** that accepts every command and does nothing. That leaves only the library's own code. We asked questions non-stop and measured the page's memory twice a second.

| Run | Most memory | At the end |
|---|---|---|
| The library, asked non-stop | over 4,300 MB | still that high |
| The library, asked once | 2,300 MB | 2,300 MB |
| Optimizer skips functions over 50,000 bytes | 3,700 MB | 3,700 MB |
| Optimizer skips functions over 10,000 bytes | 1,700 MB | 900 MB |
| Optimizer off | 1,100 MB, while starting | 360 MB |
| **The recording, asked 174 times** | **270 MB** | 270 MB |

Memory grew without any graphics work, and dropped when the optimizer was held back. That's the proof. The setting is `JSC_maximumOMGCandidateCost`, an environment variable for Safari's engine. A web page can't change it.

One question was already enough, so asking less could never have fixed it.

### A fix that didn't work

Safari doesn't optimize functions over 100,000 bytes. So we padded the library's busiest functions with code that does nothing, to push them past that limit. With 44 to 284 functions padded, the peak was still 2,400 to 3,500 MB, because there were always more. It also made the file up to twice as big. We stopped there.

## The idea

The library is large because it can run almost any model. It reads the model, plans the work, writes small programs for the graphics chip, and tells the chip which to run, in what order, on which memory. The chip does the actual math.

For one model and one question length, that plan is always the same. So it only has to be made once, on another computer.

Two things make it always the same:

- **Every question is filled up to 384 pieces of text.** The library plans by size, so a different length means different steps. We checked that filling up changes Kev's answers by exactly zero.
- **Kev answers in one go.** He doesn't write text word by word, which would need a growing plan. He reads the question once and gives a number for each option.

## Recording

`record/record.js` runs the real library in Node, with the `webgpu` package as the graphics chip.

1. **Listen in.** The recorder wraps the graphics functions the library calls, such as `createBuffer`, `writeBuffer`, `dispatchWorkgroups` and `submit`. Each still does its job, and is also written down.
2. **Hide what differs between chips.** Subgroups work differently on each chip, so the library is told there are none. Otherwise the recording might only suit the computer it was made on.
3. **Ask two different questions,** and compare what the library sent to the chip. What's the same in both is stored. What differs depends on the question, so the player has to be able to make it.
4. **Find Kev's data.** The recorder looks up every piece the library loaded in Kev's own files, and stores only where it is. That keeps 335 MB out of the recording.
5. **Check itself.** It plays the second question back, which isn't the one it stored, and stops if the answers differ from the library's.

Only six things depend on the question. `inputsFor` in `player.js` makes them:

| Input | Size in bytes |
|---|---|
| Where the question starts | 384 |
| Which pieces are on the same side of that point | 147,456 |
| Which pieces belong to what the owner said | 384 |
| The text itself, as numbers | 3,072 |
| Which pieces may look at which others, given that point | 147,456 |
| Where Kev should answer | 384 |

The recorder compares these byte for byte with what the library made, for both questions. If one is ever different, it stops instead of writing a recording that's subtly wrong.

### What's in a recording

There are two, because some chips have half-precision numbers (`q4f16`, such as iPhones) and some don't (`q4`).

| | `q4f16` | `q4` |
|---|---|---|
| Programs for the chip | 39 | 36 |
| Times a program is run, for each question | 1,186 | 1,153 |
| Pieces of graphics memory | 577 | 569 |
| Graphics memory in total | 422 MB | 521 MB |
| File size | 183 KB | 178 KB |
| File size when compressed | 24 KB | 23 KB |

In the file:

- `buffers`: the size of each piece of graphics memory.
- `weights`, `small`: where each part of Kev is in his two files, and which memory it goes to.
- `own`: a few numbers the library made itself, under 300 bytes.
- `pipelines`: the programs, and what kind of memory each uses.
- `uniforms`: the settings for each step, such as the sizes of the tables.
- `fixed`: data that's sent with every question but never changes, compressed.
- `steps`: everything to do, in order: `input`, `fixed`, `copy` or `run`.
- `multiply`: which program does the multiplications.
- `answer`: where the answer ends up.

## Playing it back

`player.js` does the rest in about 200 lines.

- **Starting:** it makes the graphics memory and the programs, and prepares the bind group for each step once. The 1,186 steps share 714 of them.
- **Loading Kev:** each 8 MB piece goes to the graphics chip as it arrives and is then let go. The page never holds all 335 MB.
- **Asking:** it makes the six inputs, sends the steps in order, and reads the answer. The steps go in 12 parts, so no single one keeps the chip busy for long. If the chip still gives up, the page reloads and uses 60.

`open-jev` still writes the question and reads the answer. The page gives it the player in place of the library's model.

### Why it needs so little memory

- **There's almost no code to optimize:** a short script instead of 16,000 functions. The page loads no WebAssembly at all.
- **Nothing piles up.** Memory, programs and bind groups are made once and reused.
- **Kev is only in one place,** on the graphics chip.

Kev himself isn't smaller. The chip still holds all of him and does the same math.

## Making it faster

With the crash gone, replies were still slow. The iPhone needed up to 11 small questions for each one, at about a second each. Three changes since:

- **One question for each reply.** All 49 reactions fit in 384 pieces of text, in short versions. On a simulated chip, that took 14 seconds, against 39 for the six small questions it replaced. Kev's first choice also made sense more often: 39 of 49 test messages, up from 36.
- **Three programs for the multiplications.** 196 of the 1,186 steps multiply big tables. In the library's program, 128 workers keep waiting for each other. In ours (`multiply.js`), each works alone on 4 or 8 rows. Which is fastest depends on the chip, so the page times all three on a real step when Kev starts. On our test machine, the library's own was fastest. All three give the same numbers.
- **A smaller recording.** The fixed data is compressed, so the files are less than half the size, even though questions are twice as long.

## How we know it's right

- **Same numbers.** On a question that wasn't the recorded one, the biggest difference from the library is exactly 0, for both recordings and all three multiplication programs. The recorder checks this each time.
- **Real questions.** Compared with the library on an ordinary processor, the first choice was the same for 3 of 4 messages. The other one was a close call. That difference comes from the library, whose processor and graphics versions don't give exactly the same numbers. On the same graphics chip, ours matches it exactly.
- **On each device.** When Kev wakes up, he gets one question with a known answer, in case a graphics chip gets it wrong in its own way.
- **Tests.** `player.test.js` checks the inputs, and that no step reads memory before something has filled it.
- **On a real iPhone,** the page no longer closes.

## The limits

- **It only works for this model and this question length.** A different version of Kev, or longer questions, needs new recordings.
- **It needs WebGPU.** The library can fall back to the processor. The player can't.
- **It doesn't get the library's improvements** until it's recorded again.
- **The memory test isn't in this repository.** It needs WebKitGTK and the pretend graphics chip described above. The numbers are from one machine, and the runs weren't all equally long, so read them as rough sizes.

This would suit other models that answer in one go and can use a fixed size. A model that writes text would need a recording for each step of its growing memory, or a fixed size for that too.

## Recording again

Do this after changing the model version, the library version or the question length (`SIZE` in `record/record.js`).

```
cd kev_dog/record
npm install
node record.js q4f16 <folder with Kev's .onnx files>
node record.js q4 <folder with Kev's .onnx files>
cd .. && node --test
```

It needs a graphics chip, or a simulated one such as Mesa's lavapipe, which takes a minute or two for each recording. If it stops with an error, the model or library no longer fits what the player expects. Then `inputsFor` in `player.js` is the first place to look.
