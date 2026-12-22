# Portfolio: how the motion site works

The page is one continuous film told by a shoal of 3D clownfish. They spell words, look at the pointer, and swim round the text. Before each project they draw its picture, then burst apart to show the footage. A clownfish stripe wipes from one colour field to the next, with a large fish riding it in front of the page.

## Files
| File | Job |
| --- | --- |
| `docs/index.html` | All copy, links and scene order |
| `docs/assets/site/style.css` | Layout, type, fallback fields |
| `docs/assets/site/fish3d.js` | The clownfish: mesh, light and drawing. No model file, no texture |
| `docs/assets/site/icons.js` | The picture each project opens with |
| `docs/assets/site/school.js` | How the shoal moves; no drawing in here |
| `docs/assets/site/stage.js` | Colour fields, stripe, shadows, camera, and the large fish in front |
| `docs/assets/site/sound.js` | Music and effects, made with Web Audio. No audio files |
| `docs/assets/site/main.js` | Scroll direction, palettes, camera moves, film mode, controls |
| `docs/assets/site/feed.js` | The playable inside the phone |
| `docs/assets/site/media/` | Recordings of the real builds, about 1.7 MB |
| `docs/assets/site/fonts/` | Anybody and Be Vietnam Pro (OFL), self-hosted |

## Editing
- **Copy and links:** edit `index.html`. No build step.
- **A word spelled by fish:** `data-word` on `.slot`; `data-tall` is the stacked version for upright screens, with `/` for a new line. `|` separates words that follow each other while the scene is pinned.
- **A new scene:** add a `<section data-field="…">` with a `.stage`. Add `pin` and `data-len` (in screen heights) to hold it while it plays, and `data-film` for its seconds in film mode.
- **A project's picture:** `data-icon` names a drawing in `icons.js`, made on a 160 × 100 board. Fish take the colour of the spot they land on, so use few, flat colours.
- **Music:** `data-energy` from 1 (pads only) to 3 (full band) sets the arrangement of a scene in film mode. The score runs at 120 beats a minute, so keep `data-film` odd: with the one-second cut, every scene then lands on a bar.
- **A new colour field:** add it to `FIELDS` in `main.js` (field, then four fish colours; the first is the striped one) and to the `[data-field]` rules in `style.css`.
- **Text that fish must avoid:** add `data-dry`.

## Rules it keeps
- No third-party request, and it opens from `file://`.
- The swim loop works on typed arrays and allocates nothing. Neighbours come from a uniform grid, seven at most.
- Sound is off until the visitor turns it on or starts the film.
- On a slow GPU the page lowers its resolution first, then drops the shadows.
- `prefers-reduced-motion` and the Pause button both stop everything. Without WebGL2 or JavaScript the page is plain type on flat colour.
- The site folder stays under 5 MB; `npm run test:portfolio` checks it.

## Checks
`npm run test:portfolio` checks links, palettes, SEO and size. `npm run serve`, then `npm run test:portfolio:visual`, walks every scene at nine screen setups and fails on errors, sideways scroll or text that does not fit.
