# Portfolio: how the motion site works

The page is one continuous film told by a shoal of fish. The fish spell words, scatter from the pointer, and swim round the text. A clownfish stripe wipes from one colour field to the next.

## Files
| File | Job |
| --- | --- |
| `docs/index.html` | All copy, links and scene order |
| `docs/assets/site/style.css` | Layout, type, fallback fields |
| `docs/assets/site/school.js` | WebGL2 fields, stripe and fish; the simulation |
| `docs/assets/site/main.js` | Scroll direction, palettes, film mode, controls |
| `docs/assets/site/feed.js` | The playable inside the phone |
| `docs/assets/site/media/` | Recordings of the real builds, about 1.7 MB |
| `docs/assets/site/fonts/` | Anybody and Be Vietnam Pro (OFL), self-hosted |

## Editing
- **Copy and links:** edit `index.html`. No build step.
- **A word spelled by fish:** `data-word` on `.slot`; `data-tall` is the stacked version for upright screens, with `/` for a new line. `|` separates words that follow each other while the scene is pinned.
- **A new scene:** add a `<section data-field="…">` with a `.stage`. Add `pin` and `data-len` (in screen heights) to hold it while it plays, and `data-film` for its seconds in film mode.
- **A new colour field:** add it to `FIELDS` in `main.js` (field, then four fish colours; the first is the striped one) and to the `[data-field]` rules in `style.css`.
- **Text that fish must avoid:** add `data-dry`.

## Rules it keeps
- No third-party request, and it opens from `file://`.
- The swim loop works on typed arrays and allocates nothing. Neighbours come from a uniform grid, seven at most.
- `prefers-reduced-motion` and the Pause button both stop everything. Without WebGL2 or JavaScript the page is plain type on flat colour.
- The site folder stays under 5 MB; `npm run test:portfolio` checks it.

## Checks
`npm run test:portfolio` checks links, palettes, SEO and size. `npm run serve`, then `npm run test:portfolio:visual`, walks every scene at nine screen setups and fails on errors, sideways scroll or text that does not fit.
