export type BitGridGlyphPreset = "01" | "ascii";

export type BitGridDensityPreset = "auto" | "compact" | "airy";

export interface BitGridDensityConfig {
  cellW?: number;
  cellH?: number;
  fontSize?: number;
}

export interface BitGridPalette {
  bg?: string;
  ink?: string | [number, number, number];
  baseAlpha?: number;
}

export interface BitGridHoverInfo {
  col: number;
  row: number;
  glyph: string;
  cols: number;
  rows: number;
}

export interface BitGridResizeInfo {
  cols: number;
  rows: number;
  total: number;
  width: number;
  height: number;
}

export interface BitGridOptions {
  /** Glyph ramp: `"01"`, `"ascii"`, a custom string, or an array of glyph strings. */
  glyphs?: BitGridGlyphPreset | string | string[];
  /** Cell spacing and font sizing preset or explicit config. */
  density?: BitGridDensityPreset | BitGridDensityConfig;
  /** Light/dark polarity, `"auto"` (prefers-color-scheme), or custom palette. */
  polarity?: "light" | "dark" | "auto" | BitGridPalette;
  /** Canvas font template; `{size}` is replaced with the resolved font size. */
  font?: string;
  /** Enable pointer hover flip and click ring pulse interactions. */
  interactive?: boolean;
  /** Enable calm ambient wave and sparse background flips. */
  ambient?: boolean;
  /** Called when the hovered or clicked cell changes, or with `null` on leave. */
  onHover?: ((cell: BitGridHoverInfo | null) => void) | null;
  /** Called whenever the grid dimensions are recomputed. */
  onResize?: ((info: BitGridResizeInfo) => void) | null;
}

export interface BitGridInstance {
  /** Update one or more options live without recreating the canvas. */
  setOptions(next: Partial<BitGridOptions>): void;
  /** Emit an expanding ring pulse at the given cell (defaults to center). */
  pulse(col?: number, row?: number): void;
  /** Perturb cells within `radius` around `(col, row)`. */
  flip(col: number, row: number, radius?: number, strength?: number): void;
  /** Recompute grid dimensions and redraw. */
  resize(): void;
  /** Manually pause the animation loop. */
  pause(): void;
  /** Resume the animation loop if visible and not destroyed. */
  resume(): void;
  /** Stop the loop, disconnect observers, and remove all event listeners. */
  destroy(): void;
}

export declare function createBitGrid(
  canvas: HTMLCanvasElement,
  options?: BitGridOptions
): BitGridInstance;

export default createBitGrid;
