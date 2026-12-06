# Moth & Lantern

A cozy night-garden arcade game: guide a small glowing moth through the dark, collect drifting light motes, and dodge the spiders and bats.

**[Play it](https://andriusrimkus.github.io/moth-and-lantern/)**: runs in any modern browser, on desktop and on phones.

![Moth & Lantern gameplay: the moth glows inside a golden lantern ring while a spider hangs on its thread and a bat swoops by](docs/screenshot.png)

## How to play

- Collect the floating **light motes** for points. New ones drift in over time.
- **Spiders** drop from the top on silk threads, hang for a moment, then climb back up. A short glinting thread warns you where one is about to drop.
- **Bats** swoop across the garden in arcs. A red arrow at the screen edge warns you just before one arrives.
- Grab the **golden lantern** when it shows up: a few seconds of invulnerability plus a mote magnet.
- You have 3 hearts. After a hit you blink for a moment and can't be hit again. Things speed up as your score grows. Your best score is saved in your browser.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys / WASD | Fly |
| Mouse | The moth follows the cursor |
| Touch | Drag a finger and the moth flies toward it (a little above your fingertip, so you can still see it) |
| P / Esc, or the pause button | Pause and resume |
| M, or the speaker button | Mute and unmute |
| Enter / Space, or tap | Start and play again |

The game pauses on its own when you switch tabs.

## How it's built

- **One HTML file.** [`index.html`](index.html) holds everything: JavaScript, CSS and all the art. It makes no network requests at all, so no CDNs, web fonts or analytics.
- **Hand-written SVG art.** Every sprite in [`assets/src/`](assets/src) is a hand-written SVG using a 16-color palette (see [`ART_STYLE.md`](ART_STYLE.md)). The SVGs are inlined as strings and rasterized once at the screen's real resolution, so they stay crisp on high-DPI displays.
- **Synthesized audio.** The chimes and thumps are made with the Web Audio API on the fly. There are no audio files.
- **Plain JavaScript.** One canvas, one `requestAnimationFrame` loop with delta time, no frameworks. The world size follows the screen shape, so it plays in landscape on desktop and in portrait on phones.

The editable sources are in [`src/`](src) (`game.html` template, `game.js`, `game.css`). To rebuild `index.html` after a change (Node 24, no dependencies):

```sh
node tools/build.mjs
```

To play locally, open `index.html` in a browser, or serve the folder with any static file server.

## Credits

Made by Andrius Rimkus. The code and the hand-written SVG art were produced together with AI coding assistants. Released under the [MIT License](LICENSE).
