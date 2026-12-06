# Art Style — Moth & Lantern

Cozy night-garden arcade game. A small glowing moth collects light motes in a dark garden while dodging spiders and bats.

## Look
- Flat vector, soft and rounded shapes, friendly and slightly chunky proportions (big heads/eyes, small bodies).
- Not pixel art. Smooth curves (`<path>`, `<circle>`, `<ellipse>`) are welcome.
- Night scene: dark cool surroundings, with warm light sources (moth, motes, lantern) as the focal points.

## Grid and sizes
- Base grid: 64×64 px.
- Characters and enemies: 64×64.
- Small pickups (light mote): 32×32.
- Power-ups: 64×64.
- Tiles: 64×64, seamless left/right edges.
- UI icons: 32×32.
- Background: 960×540.

## Palette (only these colors)
| Role | Hex |
| --- | --- |
| Outline / darkest ink | `#14112b` |
| Night deep | `#1b1f4a` |
| Night mid | `#2b3270` |
| Night light / far hills | `#3e4a8f` |
| Foliage dark | `#1f4a4f` |
| Foliage mid | `#2f6e6a` |
| Foliage light | `#5a9e8f` |
| Glow core (near white) | `#fff6d6` |
| Glow warm yellow | `#ffd76a` |
| Amber | `#f5a442` |
| Deep orange | `#d9692b` |
| Moth fur / cream | `#e8d8b8` |
| Moth wing dusty mauve | `#b89ac9` |
| Wing shade | `#7d6aa8` |
| Danger red (eyes, heart) | `#e5484d` |
| Stone grey (spider, bat) | `#4a4560` |

## Outline rule
- 2 px outline in `#14112b` on all characters, enemies, items, tiles and UI icons (stroke-width 2, round joins/caps).
- Glow halos and the background have no outline.

## Light
- Light comes from the top-left: highlights on top-left edges, shading on bottom-right.
- Glowing objects (moth body, motes, lantern) also cast a soft halo: a radial gradient from a warm palette color to fully transparent (`stop-opacity="0"`). Radial and linear gradients are allowed, made only from palette colors. A simple `feGaussianBlur` is allowed only on halo/fx shapes.

## Files and sprites
- One asset per file. Never combine different assets into one sprite sheet or atlas.
- Animations are separate frame files (`bat-1.svg`, `bat-2.svg`). A sheet is allowed only for the frames of one asset's animation: `<asset>-<anim>_sheet_<W>x<H>.png`, one row, fixed grid.

## Perspective
- Side view (2D side-scroller / arena). Characters face right by default.
