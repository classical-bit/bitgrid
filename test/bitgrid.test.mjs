import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { createBitGrid } from "../src/bitgrid.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function createMockEnv({
  width = 400,
  height = 240,
  reducedMotion = false,
  prefersDark = false,
} = {}) {
  const rafQueue = new Map();
  let nextRafId = 1;
  const winListeners = new Map();
  const docListeners = new Map();
  const ioInstances = [];
  const roInstances = [];
  const mqMap = new Map();

  function addTo(map, type, fn) {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(fn);
  }
  function removeFrom(map, type, fn) {
    map.get(type)?.delete(fn);
  }

  function makeMQ(query, initial) {
    const listeners = new Set();
    const mq = {
      media: query,
      matches: initial,
      addEventListener(type, fn) {
        if (type === "change") listeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === "change") listeners.delete(fn);
      },
      trigger(nextMatches) {
        mq.matches = nextMatches;
        for (const fn of [...listeners]) fn({ matches: nextMatches, media: query });
      },
      get listenerCount() {
        return listeners.size;
      },
    };
    mqMap.set(query, mq);
    return mq;
  }

  makeMQ("(prefers-reduced-motion: reduce)", reducedMotion);
  makeMQ("(prefers-color-scheme: dark)", prefersDark);

  class MockIntersectionObserver {
    constructor(cb) {
      this.cb = cb;
      this.observed = [];
      this.disconnected = false;
      ioInstances.push(this);
    }
    observe(el) {
      this.observed.push(el);
    }
    disconnect() {
      this.disconnected = true;
    }
    emit(isIntersecting) {
      this.cb([{ isIntersecting }]);
    }
  }

  class MockResizeObserver {
    constructor(cb) {
      this.cb = cb;
      this.observed = [];
      this.disconnected = false;
      roInstances.push(this);
    }
    observe(el) {
      this.observed.push(el);
    }
    disconnect() {
      this.disconnected = true;
    }
  }

  const mockWindow = {
    devicePixelRatio: 2,
    matchMedia: (q) => mqMap.get(q) || makeMQ(q, false),
    requestAnimationFrame: (fn) => {
      const id = nextRafId++;
      rafQueue.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id) => {
      rafQueue.delete(id);
    },
    addEventListener: (t, fn) => addTo(winListeners, t, fn),
    removeEventListener: (t, fn) => removeFrom(winListeners, t, fn),
    IntersectionObserver: MockIntersectionObserver,
    ResizeObserver: MockResizeObserver,
  };

  const mockDocument = {
    hidden: false,
    addEventListener: (t, fn) => addTo(docListeners, t, fn),
    removeEventListener: (t, fn) => removeFrom(docListeners, t, fn),
  };

  const draws = [];
  const fills = [];
  const alphas = [];
  let currentFill = "";
  let currentAlpha = 1;
  const ctx = {
    font: "",
    textAlign: "",
    textBaseline: "",
    set fillStyle(v) {
      currentFill = v;
      fills.push(v);
    },
    get fillStyle() {
      return currentFill;
    },
    set globalAlpha(v) {
      currentAlpha = v;
      alphas.push(v);
    },
    get globalAlpha() {
      return currentAlpha;
    },
    setTransform() {},
    fillRect() {
      draws.push({ type: "rect", fill: currentFill });
    },
    fillText(text, x, y) {
      draws.push({ type: "text", text, x, y, fill: currentFill, alpha: currentAlpha });
    },
  };

  const canvasListeners = new Map();
  const canvas = {
    width: 0,
    height: 0,
    clientWidth: width,
    clientHeight: height,
    parentElement: {},
    getContext: (type) => (type === "2d" ? ctx : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    addEventListener: (t, fn) => addTo(canvasListeners, t, fn),
    removeEventListener: (t, fn) => removeFrom(canvasListeners, t, fn),
    dispatch(type, event = {}) {
      for (const fn of [...(canvasListeners.get(type) || [])]) fn(event);
    },
    listenerCount(type) {
      return canvasListeners.get(type)?.size || 0;
    },
  };

  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = mockWindow;
  globalThis.document = mockDocument;

  return {
    canvas,
    ctx,
    draws,
    fills,
    rafQueue,
    ioInstances,
    roInstances,
    mqMap,
    winListeners,
    docListeners,
    flushFrame(ts = 16) {
      const entries = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, fn] of entries) fn(ts);
    },
    restore() {
      globalThis.window = prevWin;
      globalThis.document = prevDoc;
    },
  };
}

describe("createBitGrid", () => {
  test("throws TypeError when canvas lacks a 2D context", () => {
    assert.throws(() => createBitGrid({}), TypeError);
    assert.throws(() => createBitGrid({ getContext: () => null }), TypeError);
  });

  test("renders binary 0/1 glyphs and reports grid size on init", () => {
    const env = createMockEnv({ width: 320, height: 200 });
    try {
      let resizeInfo = null;
      const grid = createBitGrid(env.canvas, {
        onResize: (info) => {
          resizeInfo = info;
        },
      });

      assert.ok(resizeInfo);
      assert.equal(resizeInfo.total, resizeInfo.cols * resizeInfo.rows);
      assert.equal(env.canvas.width, 640); // DPR capped at 2
      assert.equal(env.canvas.height, 400);

      const glyphs = new Set(env.draws.filter((d) => d.type === "text").map((d) => d.text));
      assert.ok(glyphs.size > 0);
      for (const g of glyphs) {
        assert.ok(g === "0" || g === "1", `unexpected glyph: ${g}`);
      }
      assert.equal(env.rafQueue.size, 1);

      grid.destroy();
    } finally {
      env.restore();
    }
  });

  test("supports ascii preset and custom unicode glyphs", () => {
    const env = createMockEnv({ width: 320, height: 200 });
    try {
      const grid = createBitGrid(env.canvas, { glyphs: "ascii", ambient: false });
      const asciiSet = new Set(Array.from(" .:-=+*#%@"));
      const drawnAscii = env.draws.filter((d) => d.type === "text").map((d) => d.text);
      assert.ok(drawnAscii.length > 0);
      for (const ch of drawnAscii) {
        assert.ok(asciiSet.has(ch), `unexpected ascii glyph: ${ch}`);
      }

      env.draws.length = 0;
      const blocks = ["░", "▒", "▓", "█"];
      grid.setOptions({ glyphs: blocks });
      env.flushFrame(32);
      const drawnBlocks = env.draws.filter((d) => d.type === "text").map((d) => d.text);
      assert.ok(drawnBlocks.length > 0);
      for (const ch of drawnBlocks) {
        assert.ok(blocks.includes(ch), `unexpected block glyph: ${ch}`);
      }

      grid.destroy();
    } finally {
      env.restore();
    }
  });

  test("supports density presets and explicit density config", () => {
    const env = createMockEnv({ width: 480, height: 300 });
    try {
      const sizes = [];
      const grid = createBitGrid(env.canvas, {
        density: "airy",
        onResize: (info) => sizes.push(info.total),
      });
      grid.setOptions({ density: "compact" });
      grid.setOptions({ density: { cellW: 40, cellH: 40, fontSize: 16 } });

      assert.equal(sizes.length, 3);
      assert.ok(sizes[1] > sizes[0], "compact should have more cells than airy");
      assert.ok(sizes[2] < sizes[1], "large custom cellW/cellH should have fewer cells");

      grid.destroy();
    } finally {
      env.restore();
    }
  });

  test("supports light, dark, auto, and custom polarity palettes", () => {
    const env = createMockEnv({ prefersDark: true });
    try {
      const grid = createBitGrid(env.canvas, { polarity: "light", ambient: false });
      assert.equal(env.draws[0].fill, "#eeede7");

      env.draws.length = 0;
      grid.setOptions({ polarity: "dark" });
      env.flushFrame(32);
      assert.equal(env.draws[0].fill, "#141412");

      env.draws.length = 0;
      grid.setOptions({ polarity: "auto" });
      env.flushFrame(48);
      assert.equal(env.draws[0].fill, "#141412");

      env.draws.length = 0;
      env.mqMap.get("(prefers-color-scheme: dark)").trigger(false);
      env.flushFrame(64);
      assert.equal(env.draws[0].fill, "#eeede7");

      env.draws.length = 0;
      grid.setOptions({ polarity: { bg: "#000000", ink: "#0f0", baseAlpha: 0.25 } });
      env.flushFrame(80);
      assert.equal(env.draws[0].fill, "#000000");
      assert.ok(env.draws.some((d) => d.type === "text" && d.fill === "#0f0" && d.alpha >= 0.1 && d.alpha <= 1));

      env.draws.length = 0;
      grid.setOptions({ polarity: { bg: "#000000", ink: [0, 255, 0], baseAlpha: 0.3 } });
      env.flushFrame(96);
      assert.ok(env.draws.some((d) => d.type === "text" && d.fill === "rgb(0,255,0)"));

      grid.destroy();
    } finally {
      env.restore();
    }
  });

  test("handles pointer hover, leave, and click pulse physics", () => {
    const env = createMockEnv({ width: 320, height: 200 });
    try {
      const hovers = [];
      const grid = createBitGrid(env.canvas, {
        ambient: false,
        onHover: (cell) => hovers.push(cell),
      });

      env.canvas.dispatch("pointermove", { clientX: 80, clientY: 60 });
      assert.ok(hovers.length === 1 && hovers[0] !== null);
      assert.ok(hovers[0].glyph === "0" || hovers[0].glyph === "1");

      env.canvas.dispatch("click", { clientX: 80, clientY: 60 });
      env.flushFrame(32);
      assert.ok(env.rafQueue.size === 1, "active pulse keeps animation loop running");

      env.canvas.dispatch("pointerleave");
      assert.equal(hovers.at(-1), null);

      grid.pulse();
      grid.flip(2, 2, 1.5, 0.8);
      grid.destroy();
    } finally {
      env.restore();
    }
  });

  test("respects prefers-reduced-motion including live changes", () => {
    const env = createMockEnv({ reducedMotion: true });
    try {
      const grid = createBitGrid(env.canvas, { ambient: true });
      assert.equal(env.rafQueue.size, 0, "should not schedule loop under reduced motion");

      env.canvas.dispatch("click", { clientX: 100, clientY: 100 });
      env.flushFrame(16);
      assert.equal(env.rafQueue.size, 0, "single static redraw only under reduced motion");

      // User disables reduced motion live
      env.mqMap.get("(prefers-reduced-motion: reduce)").trigger(false);
      assert.equal(env.rafQueue.size, 1, "loop starts once reduced motion turns off");

      grid.destroy();
    } finally {
      env.restore();
    }
  });

  test("pauses when off-screen via IntersectionObserver and supports manual pause/resume", () => {
    const env = createMockEnv();
    try {
      const grid = createBitGrid(env.canvas);
      assert.equal(env.ioInstances.length, 1);
      assert.equal(env.rafQueue.size, 1);

      env.ioInstances[0].emit(false);
      assert.equal(env.rafQueue.size, 0, "pauses when scrolled off-screen");

      env.ioInstances[0].emit(true);
      assert.equal(env.rafQueue.size, 1, "resumes when visible again");

      grid.pause();
      assert.equal(env.rafQueue.size, 0);

      grid.resume();
      assert.equal(env.rafQueue.size, 1);

      grid.destroy();
    } finally {
      env.restore();
    }
  });

  test("destroy cleans up observers, listeners, and pending rAF", () => {
    const env = createMockEnv();
    try {
      const grid = createBitGrid(env.canvas);
      grid.destroy();

      assert.equal(env.rafQueue.size, 0);
      assert.equal(env.ioInstances[0].disconnected, true);
      assert.equal(env.roInstances[0].disconnected, true);
      assert.equal(env.canvas.listenerCount("pointermove"), 0);
      assert.equal(env.canvas.listenerCount("pointerleave"), 0);
      assert.equal(env.canvas.listenerCount("click"), 0);
      assert.equal(env.winListeners.get("resize").size, 0);
      assert.equal(env.docListeners.get("visibilitychange").size, 0);
      assert.equal(env.mqMap.get("(prefers-reduced-motion: reduce)").listenerCount, 0);
      assert.equal(env.mqMap.get("(prefers-color-scheme: dark)").listenerCount, 0);

      // Calling methods after destroy is a safe no-op
      assert.doesNotThrow(() => {
        grid.setOptions({ polarity: "dark" });
        grid.pulse();
        grid.flip(1, 1);
        grid.resize();
        grid.resume();
        grid.destroy();
      });
    } finally {
      env.restore();
    }
  });

  test("built minified ESM and UMD bundles load and render cleanly", async () => {
    const env = createMockEnv();
    try {
      const esm = await import("../dist/bitgrid.min.mjs");
      assert.equal(typeof esm.createBitGrid, "function");
      const g1 = esm.createBitGrid(env.canvas, { ambient: false });
      g1.destroy();

      const umdCode = readFileSync(resolve(root, "dist/bitgrid.min.js"), "utf8");
      const sandbox = { globalThis: {}, console, setTimeout, clearTimeout };
      vm.runInNewContext(umdCode, sandbox);
      assert.equal(typeof sandbox.globalThis.BitGrid.createBitGrid, "function");
      const g2 = sandbox.globalThis.BitGrid.createBitGrid(env.canvas, {
        glyphs: "ascii",
        ambient: false,
      });
      g2.destroy();
    } finally {
      env.restore();
    }
  });

  test("pauses when tab is hidden via visibilitychange", () => {
    const env = createMockEnv();
    try {
      const grid = createBitGrid(env.canvas);
      assert.equal(env.rafQueue.size, 1);

      globalThis.document.hidden = true;
      for (const fn of env.docListeners.get("visibilitychange")) fn();
      assert.equal(env.rafQueue.size, 0, "stops loop while tab is hidden");

      globalThis.document.hidden = false;
      for (const fn of env.docListeners.get("visibilitychange")) fn();
      assert.equal(env.rafQueue.size, 1, "resumes loop when tab returns");

      grid.destroy();
    } finally {
      env.restore();
    }
  });

  test("ignores pointer and click events when interactive is false", () => {
    const env = createMockEnv();
    try {
      const hovers = [];
      const grid = createBitGrid(env.canvas, {
        interactive: false,
        ambient: false,
        onHover: (cell) => hovers.push(cell),
      });

      env.canvas.dispatch("pointermove", { clientX: 80, clientY: 60 });
      env.canvas.dispatch("click", { clientX: 80, clientY: 60 });
      env.canvas.dispatch("pointerleave");

      assert.equal(hovers.length, 0);
      assert.equal(env.rafQueue.size, 0);

      grid.destroy();
    } finally {
      env.restore();
    }
  });

  test("emits complete hover payload and handles fallback center pulse", () => {
    const env = createMockEnv({ width: 320, height: 200 });
    try {
      const hovers = [];
      const grid = createBitGrid(env.canvas, {
        ambient: false,
        onHover: (cell) => hovers.push(cell),
      });

      // Click outside grid bounds falls back to pulsing the center cell.
      env.canvas.dispatch("click", { clientX: -50, clientY: -50 });
      assert.equal(hovers.length, 1);
      const cell = hovers[0];
      assert.equal(cell.col, Math.floor(cell.cols / 2));
      assert.equal(cell.row, Math.floor(cell.rows / 2));
      assert.equal(typeof cell.glyph, "string");

      grid.destroy();
    } finally {
      env.restore();
    }
  });
});
