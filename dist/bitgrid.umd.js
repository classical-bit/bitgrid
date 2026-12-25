/*! bitgrid v1.0.0 | MIT License | classical bit */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else if (typeof define === "function" && define.amd) {
    define(factory);
  } else {
    root.BitGrid = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const { floor, ceil, hypot, sin, abs, max, min, random } = Math;
  const { isArray } = Array;
  const GridBuffer = Float32Array;

  /**
   * Default light/dark monochrome palettes stored as [background, inkColor, baseAlpha].
   * Ink transparency is applied via ctx.globalAlpha so any valid CSS color works without parsing.
   */
  const PALETTES = {
    light: ["#eeede7", "#111", 0.18],
    dark: ["#141412", "#ecebe6", 0.17],
  };

  function clamp(value, low = 0, high = 1) {
    return min(high, max(low, value));
  }

  function isObject(value) {
    return Boolean(value) && typeof value === "object";
  }

  function parseGlyphs(input) {
    if (isArray(input) && input.length > 0) return input.map(String);
    if (input === "ascii") return [..." .:-=+*#%@"];
    // Spread into characters so multi-byte Unicode symbols/emoji stay intact.
    if (typeof input === "string" && input.length > 0) return [...input];
    return ["0", "1"];
  }

  /** Returns [cellW, cellH, fontSize] for the chosen density preset or viewport width. */
  function resolveDensity(density, width) {
    if (density === "compact") return [11, 14, 10];
    if (density === "airy") return [22, 26, 13];
    if (isObject(density)) {
      return [
        max(6, density.cellW || 16),
        max(6, density.cellH || 20),
        max(6, density.fontSize || 12),
      ];
    }
    // Auto density scales spacing down on narrow viewports so glyphs stay airy and legible.
    if (width < 360) return [14, 18, 10.5];
    if (width < 560) return [16, 20, 11.5];
    return [17, 21, 12];
  }

  /** Deterministic pseudo-random value in [0, 1) for a grid coordinate. */
  function hashCell(col, row) {
    const value = sin(col * 13 + row * 78) * 999;
    return abs(value % 1);
  }

  /**
   * Create an interactive monochrome binary/ASCII canvas grid.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {import("./bitgrid.d.ts").BitGridOptions} [userOptions]
   * @returns {import("./bitgrid.d.ts").BitGridInstance}
   */
  function createBitGrid(canvas, userOptions = {}) {
    const ctx = canvas?.getContext?.("2d");
    if (!ctx) {
      throw new TypeError("2D context required");
    }

    const { window: win, document: doc } = globalThis;
    const motionQuery = win?.matchMedia?.("(prefers-reduced-motion: reduce)") || null;
    const colorSchemeQuery = win?.matchMedia?.("(prefers-color-scheme: dark)") || null;

    const scheduleFrame = win?.requestAnimationFrame
      ? win.requestAnimationFrame.bind(win)
      : (fn) => setTimeout(() => fn(Date.now()), 16);
    const cancelFrame = win?.cancelAnimationFrame
      ? win.cancelAnimationFrame.bind(win)
      : clearTimeout;

    const options = {
      glyphs: "01",
      font: "{size}px monospace",
      interactive: true,
      ambient: true,
      ...userOptions,
    };

    let glyphs = parseGlyphs(options.glyphs);
    let isBinary = glyphs.length === 2;
    let reducedMotion = Boolean(motionQuery?.matches);
    let palette = PALETTES.light;

    let gridKey = "";
    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let cellW = 17;
    let cellH = 21;
    let fontSize = 12;
    let offsetX = 0;
    let offsetY = 0;

    // Typed arrays keep per-frame rendering free of GC allocations.
    // Initialized immediately by buildGrid(true) below before the first draw.
    let cells;
    let energy;
    let phase;
    const pulses = [];

    let pointerCol = -1;
    let pointerRow = -1;
    let isVisible = true;
    let isTabHidden = Boolean(doc?.hidden);
    let isPaused = false;
    let isDestroyed = false;
    let rafId = null;
    let lastAmbientFlip = 0;
    let needsRedraw = true;
    let resizeTimer = null;

    function getBounds() {
      return canvas.getBoundingClientRect?.() || { left: 0, top: 0 };
    }

    function isInsideGrid(col, row) {
      return col >= 0 && col < cols && row >= 0 && row < rows;
    }

    function forEachCell(callback, rowStart = 0, rowEnd = rows - 1, colStart = 0, colEnd = cols - 1) {
      for (let row = rowStart; row <= rowEnd; row++) {
        for (let col = colStart; col <= colEnd; col++) {
          callback(col, row, row * cols + col);
        }
      }
    }

    function flipCell(index) {
      cells[index] = isBinary ? (cells[index] < 0.5 ? 1 : 0) : 1 - cells[index];
    }

    function cellIntensity(index, wave, cellEnergy) {
      return clamp(cells[index] * 0.65 + wave * 1.6 + cellEnergy * 0.9);
    }

    function glyphFor(index, wave, cellEnergy) {
      if (isBinary) {
        return glyphs[cells[index] >= 0.5 ? 1 : 0];
      }
      const intensity = cellIntensity(index, wave, cellEnergy);
      const glyphIndex = min(glyphs.length - 1, floor(intensity * glyphs.length));
      return glyphs[glyphIndex];
    }

    function emitHover(col, row) {
      if (!options.onHover) return;
      const index = row * cols + col;
      options.onHover(
        isInsideGrid(col, row)
          ? { col, row, glyph: glyphFor(index, 0, energy[index]), cols, rows }
          : null
      );
    }

    function clearPointer() {
      pointerCol = -1;
      pointerRow = -1;
      emitHover(-1, -1);
    }

    function syncPalette() {
      const polarity = options.polarity;
      const systemPalette = colorSchemeQuery?.matches ? PALETTES.dark : PALETTES.light;

      if (isObject(polarity)) {
        const ink = isArray(polarity.ink)
          ? `rgb(${polarity.ink})`
          : polarity.ink || systemPalette[1];
        palette = [
          polarity.bg || systemPalette[0],
          ink,
          clamp(polarity.baseAlpha ?? systemPalette[2]),
        ];
      } else if (polarity === "dark") {
        palette = PALETTES.dark;
      } else if (polarity === "auto") {
        palette = systemPalette;
      } else {
        palette = PALETTES.light;
      }

      needsRedraw = true;
    }

    function buildGrid(force = false) {
      const bounds = getBounds();
      const nextW = max(1, floor(bounds.width || canvas.width || 300));
      const nextH = max(1, floor(bounds.height || canvas.height || 150));
      const [nextCellW, nextCellH, nextFontSize] = resolveDensity(options.density, nextW);
      const nextKey = [nextW, nextH, nextCellW, nextCellH, nextFontSize].join();

      // Skip rebuilding when ResizeObserver fires without an actual size/density change.
      if (!force && nextKey === gridKey) return;

      gridKey = nextKey;
      width = nextW;
      height = nextH;
      cellW = nextCellW;
      cellH = nextCellH;
      fontSize = nextFontSize;

      // Cap DPR at 2 to stay sharp on high-DPI displays without excessive fill-rate cost.
      const dpr = min(win?.devicePixelRatio || 1, 2);
      canvas.width = floor(width * dpr);
      canvas.height = floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Must be set after resizing canvas.width/height because that resets 2D context state.
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      cols = max(1, floor((width - 20) / cellW));
      rows = max(1, floor((height - 20) / cellH));
      offsetX = (width - cols * cellW) / 2;
      offsetY = (height - rows * cellH) / 2;

      const total = cols * rows;
      const centerCol = (cols - 1) / 2;
      const centerRow = (rows - 1) / 2;
      const maxRadius = hypot(centerCol, centerRow) || 1;
      const bandWidth = max(1.2, rows * 0.14);

      cells = new GridBuffer(total);
      energy = new GridBuffer(total);
      phase = new GridBuffer(total);

      // Seed an organic field: concentric ring density plus a subtle diagonal lift.
      forEachCell((col, row, index) => {
        const dist = hypot((col - centerCol) / maxRadius, ((row - centerRow) / maxRadius) * 1.15);
        const rand = hashCell(col, row);
        const ring = sin(dist * 8.5) * 0.5 + 0.5;

        cells[index] = isBinary
          ? (rand < 0.5 + (ring - 0.5) * 0.35 ? 1 : 0)
          : clamp(ring * 0.55 + rand * 0.45);

        // Pre-scaled by the wave phase factor so draw() avoids an extra multiply per cell.
        phase[index] = rand * 2.2;

        const radialLift = max(0, 0.22 - dist * 0.28);
        const bandCenter = (col * 0.55 * rows) / cols + rows * 0.22;
        const bandLift = max(0, 1 - abs(row - bandCenter) / bandWidth) * 0.26;
        energy[index] = min(0.45, radialLift + bandLift);
      });

      needsRedraw = true;
      options.onResize?.({ cols, rows, total, width, height });
    }

    function flipArea(centerCol, centerRow, radius = 2.2, strength = 0.92, ringOnly = false) {
      const bound = ceil(radius);
      forEachCell(
        (col, row, index) => {
          const dist = hypot(col - centerCol, row - centerRow);
          const inside = ringOnly ? abs(dist - radius) < 0.72 : dist <= radius;
          if (!inside) return;

          const falloff = ringOnly ? 1 : 1 - dist / radius;
          const flipChance = ringOnly ? 0.28 : falloff * 0.55;
          if (random() < flipChance) {
            flipCell(index);
          }
          energy[index] = max(energy[index], falloff * strength);
        },
        max(0, floor(centerRow - bound)),
        min(rows - 1, ceil(centerRow + bound)),
        max(0, floor(centerCol - bound)),
        min(cols - 1, ceil(centerCol + bound))
      );
    }

    function draw(now) {
      const [bgColor, inkColor, baseAlpha] = palette;

      ctx.globalAlpha = 1;
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = inkColor;
      ctx.font = options.font.replace("{size}", fontSize);

      const animate = options.ambient && !reducedMotion;

      // Sparse ambient flips keep the field calm and alive rather than frantic.
      if (animate && now - lastAmbientFlip > 180) {
        lastAmbientFlip = now;
        for (let k = 0; k < 2; k++) {
          const index = floor(random() * cells.length);
          flipCell(index);
          energy[index] = max(energy[index], 0.55);
        }
      }

      // Advance expanding click pulses from back to front so splice() stays index-safe.
      // Each pulse is stored as [col, row, radius, life].
      if (!reducedMotion) {
        const maxPulseRadius = hypot(cols, rows);
        for (let p = pulses.length - 1; p >= 0; p--) {
          const pulse = pulses[p];
          pulse[2] += 0.32;
          pulse[3] -= 0.022;
          if (pulse[3] <= 0 || pulse[2] > maxPulseRadius) {
            pulses.splice(p, 1);
          } else {
            flipArea(pulse[0], pulse[1], pulse[2], 0.85 * pulse[3], true);
          }
        }
      }

      // Quantize alpha in 0.02 steps to cut down redundant ctx.globalAlpha state writes.
      let lastAlpha = -1;
      forEachCell((col, row, index) => {
        const cellEnergy = reducedMotion ? energy[index] : max(0, energy[index] - 0.016);
        energy[index] = cellEnergy;

        const wave = animate
          ? sin(now * 0.00085 + col * 0.22 + row * 0.14 + phase[index]) * 0.06
          : 0;

        const lift = isBinary
          ? (cells[index] >= 0.5 ? 0.09 : 0) + wave + cellEnergy * 0.78
          : cellIntensity(index, wave, cellEnergy) * 0.5 + cellEnergy * 0.55;

        const alpha = floor(clamp(baseAlpha + lift, 0.1, 1) * 50) / 50;
        if (alpha !== lastAlpha) {
          ctx.globalAlpha = alpha;
          lastAlpha = alpha;
        }

        ctx.fillText(
          glyphFor(index, wave, cellEnergy),
          offsetX + (col + 0.5) * cellW,
          offsetY + (row + 0.5) * cellH
        );
      });

      needsRedraw = false;
    }

    function canRun() {
      return !isDestroyed && !isPaused && isVisible && !isTabHidden;
    }

    function stopLoop() {
      if (rafId !== null) {
        cancelFrame(rafId);
        rafId = null;
      }
    }

    function tick(now) {
      rafId = null;
      if (!canRun()) return;

      // Energy decays cleanly to exact 0, so some(Boolean) reliably detects active glow.
      const shouldContinue =
        !reducedMotion && (options.ambient || pulses.length > 0 || energy.some(Boolean));

      if (!shouldContinue && !needsRedraw) return;

      draw(now);
      if (shouldContinue && canRun()) {
        rafId = scheduleFrame(tick);
      }
    }

    function startLoop() {
      if (rafId === null && canRun()) {
        rafId = scheduleFrame(tick);
      }
    }

    function triggerPulse(col, row) {
      const targetCol = col == null ? floor(cols / 2) : clamp(floor(col), 0, cols - 1);
      const targetRow = row == null ? floor(rows / 2) : clamp(floor(row), 0, rows - 1);

      if (reducedMotion) {
        flipArea(targetCol, targetRow, 3.5, 0.9);
        needsRedraw = true;
      } else {
        pulses.push([targetCol, targetRow, 0.4, 1]);
        flipArea(targetCol, targetRow, 1.6, 1);
      }

      startLoop();
      return [targetCol, targetRow];
    }

    function pointerToCell(event) {
      const bounds = getBounds();
      const col = floor((event.clientX - (bounds.left || 0) - offsetX) / cellW);
      const row = floor((event.clientY - (bounds.top || 0) - offsetY) / cellH);
      return [col, row, isInsideGrid(col, row)];
    }

    function handleResize() {
      if (isDestroyed) return;
      buildGrid();
      startLoop();
    }

    function onlyWhenInteractive(handler) {
      return (event) => {
        if (options.interactive && !isDestroyed) {
          handler(event);
        }
      };
    }

    // Centralized list guarantees destroy() detaches the exact same listener references.
    const bindings = [
      [
        canvas,
        "pointermove",
        onlyWhenInteractive((event) => {
          const [col, row, inside] = pointerToCell(event);
          if (!inside) {
            if (pointerCol !== -1) clearPointer();
            return;
          }
          if (col !== pointerCol || row !== pointerRow) {
            pointerCol = col;
            pointerRow = row;
            flipArea(col, row);
            emitHover(col, row);
            needsRedraw = true;
            startLoop();
          }
        }),
      ],
      [canvas, "pointerleave", onlyWhenInteractive(clearPointer)],
      [
        canvas,
        "click",
        onlyWhenInteractive((event) => {
          const [col, row, inside] = pointerToCell(event);
          const [targetCol, targetRow] = triggerPulse(inside ? col : null, inside ? row : null);
          emitHover(targetCol, targetRow);
        }),
      ],
      [
        win,
        "resize",
        () => {
          clearTimeout(resizeTimer);
          resizeTimer = setTimeout(handleResize, 100);
        },
      ],
      [
        doc,
        "visibilitychange",
        () => {
          isTabHidden = Boolean(doc.hidden);
          if (isTabHidden) {
            stopLoop();
          } else {
            startLoop();
          }
        },
      ],
      [
        motionQuery,
        "change",
        (event) => {
          reducedMotion = Boolean(event.matches);
          if (reducedMotion) pulses.length = 0;
          needsRedraw = true;
          startLoop();
        },
      ],
      [
        colorSchemeQuery,
        "change",
        () => {
          if (options.polarity === "auto" || isObject(options.polarity)) {
            syncPalette();
            startLoop();
          }
        },
      ],
    ];

    function setListeners(prefix) {
      const method = `${prefix}EventListener`;
      for (const [target, eventName, handler] of bindings) {
        target?.[method]?.(eventName, handler);
      }
    }

    setListeners("add");

    const { IntersectionObserver: IO, ResizeObserver: RO } = win || {};
    const intersectionObserver = IO
      ? new IO((entries) => {
          isVisible = Boolean(entries[0].isIntersecting);
          if (isVisible) {
            startLoop();
          } else {
            stopLoop();
          }
        })
      : null;
    intersectionObserver?.observe(canvas);

    // Observe the parent element rather than canvas to avoid resize loops from intrinsic sizing.
    const resizeObserver = RO && canvas.parentElement ? new RO(handleResize) : null;
    resizeObserver?.observe(canvas.parentElement);

    syncPalette();
    buildGrid(true);
    // Start at t = 0 so lastAmbientFlip shares the same timeline as requestAnimationFrame.
    draw(0);
    if (!reducedMotion && options.ambient) {
      startLoop();
    }

    return {
      setOptions(next = {}) {
        if (isDestroyed) return;
        const prevDensity = options.density;
        const wasBinary = isBinary;

        Object.assign(options, next);

        if ("glyphs" in next) {
          glyphs = parseGlyphs(options.glyphs);
          isBinary = glyphs.length === 2;
        }
        if ("polarity" in next) {
          syncPalette();
        }
        // Binary grids seed discrete 0/1 values; multi-glyph ramps seed continuous [0, 1] values.
        if (("density" in next && next.density !== prevDensity) || isBinary !== wasBinary) {
          buildGrid(true);
        }

        needsRedraw = true;
        startLoop();
      },

      pulse(col, row) {
        if (!isDestroyed) triggerPulse(col, row);
      },

      flip(col, row, radius, strength) {
        if (isDestroyed) return;
        flipArea(floor(col), floor(row), radius, strength);
        needsRedraw = true;
        startLoop();
      },

      resize() {
        if (isDestroyed) return;
        buildGrid(true);
        startLoop();
      },

      pause() {
        isPaused = true;
        stopLoop();
      },

      resume() {
        if (isDestroyed) return;
        isPaused = false;
        startLoop();
      },

      destroy() {
        if (isDestroyed) return;
        isDestroyed = true;
        stopLoop();
        clearTimeout(resizeTimer);
        intersectionObserver?.disconnect();
        resizeObserver?.disconnect();
        setListeners("remove");
      },
    };
  }
  return { createBitGrid };
});
