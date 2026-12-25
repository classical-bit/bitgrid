# bitgrid

A tiny zero-dependency HTML Canvas engine for interactive monochrome ASCII and binary (`0`/`1`) visualizations — **under 3 KB gzipped**.

- **Zero runtime dependencies** (`esbuild` is dev-only for minification)
- **< 3 KB gzipped** (`dist/bitgrid.min.mjs`: `2.94 KB`, `dist/bitgrid.min.js`: `2.98 KB`)
- **Configurable glyphs** (`"01"`, `"ascii"`, custom string, or `string[]`)
- **Interactive physics** — pointer hover flip & click expanding ring pulse
- **Light / dark polarity** (`"light"`, `"dark"`, `"auto"`, or custom `{ bg, ink, baseAlpha }`)
- **Respectful by default** — live `prefers-reduced-motion`, off-screen `IntersectionObserver` pausing, and `visibilitychange` throttling
- **TypeScript declarations** included (`dist/bitgrid.d.ts`)

## Quick Start

### ES Module

```js
import { createBitGrid } from "bitgrid";

const grid = createBitGrid(document.querySelector("canvas"), {
  glyphs: "01",          // "01" | "ascii" | custom string / string[]
  density: "auto",       // "auto" | "compact" | "airy" | { cellW, cellH, fontSize }
  polarity: "light",     // "light" | "dark" | "auto" | { bg, ink, baseAlpha }
  interactive: true,
  ambient: true,
  onHover: (cell) => {}, // { col, row, glyph, cols, rows } | null
  onResize: (info) => {} // { cols, rows, total, width, height }
});
```

### UMD / Browser Global

```html
<script src="./dist/bitgrid.min.js"></script>
<script>
  const grid = BitGrid.createBitGrid(document.querySelector("canvas"), {
    glyphs: "ascii",
    polarity: "dark",
  });
</script>
```

## API

### `createBitGrid(canvas, options?)`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `glyphs` | `"01" \| "ascii" \| string \| string[]` | `"01"` | Glyph ramp mapped across cell state & energy |
| `density` | `"auto" \| "compact" \| "airy" \| { cellW, cellH, fontSize }` | `"auto"` | Cell spacing and font sizing |
| `polarity` | `"light" \| "dark" \| "auto" \| { bg?, ink?, baseAlpha? }` | `"light"` | Surface & glyph palette (`ink` accepts any CSS color or `[r, g, b]`) |
| `font` | `string` | `"{size}px monospace"` | Font template (`{size}` replaced with resolved size) |
| `interactive` | `boolean` | `true` | Enables pointer hover flip and click ring pulse |
| `ambient` | `boolean` | `true` | Enables calm wave and sparse background flips |
| `onHover` | `(cell \| null) => void` | — | Fires on hovered/clicked cell change and pointer leave |
| `onResize` | `(info) => void` | — | Fires when grid dimensions change |

### Instance Methods

- `grid.setOptions(partial)` — live-update options without recreating the canvas
- `grid.pulse(col?, row?)` — emit an expanding ring pulse (defaults to center)
- `grid.flip(col, row, radius?, strength?)` — perturb cells around `(col, row)`
- `grid.resize()` — recompute dimensions and redraw
- `grid.pause()` / `grid.resume()` — manual loop control
- `grid.destroy()` — stop rAF, disconnect observers, and remove all listeners

## Development

```bash
npm run build   # builds dist/* and enforces the < 3 KB gzipped budget
npm test        # runs unit & bundle smoke tests via node:test
npm run check   # build + size gate + tests
```

Open `index.html` over any static server (or deploy directly to GitHub Pages) to explore the interactive playground.

## License

[MIT](LICENSE) © 2026 classical bit
