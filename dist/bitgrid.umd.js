/*! bitgrid v1.0.0 | MIT */
((r,e)=>typeof module<"u"?module.exports=e:typeof define<"u"&&define.amd?define(()=>e):r.BitGrid=e)(globalThis,(()=>{const T = { light: ["#eeede7", "#111", .18], dark: ["#141412", "#ecebe6", .17] },
  { floor: fl, ceil: ce, hypot: hy, sin, abs, max, min, random: rn } = Math,
  F3 = Float32Array,
  ob = (v) => v && typeof v == "object",
  cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v),
  pg = (g) => (Array.isArray(g) && g.length ? g.map(String) : [...(g == "ascii" ? " .:-=+*#%@" : (typeof g == "string" && g) || "01")]),
  dn = (d, w) => (d == "compact" ? [11, 14, 10] : d == "airy" ? [22, 26, 13] : ob(d) ? [d.cellW || 16, d.cellH || 20, d.fontSize || 12].map((v) => max(6, v)) : w < 360 ? [14, 18, 10.5] : w < 560 ? [16, 20, 11.5] : [17, 21, 12]);

function createBitGrid(cv, opts = {}) {
  const ctx = cv?.getContext?.("2d");
  if (!ctx) throw new TypeError("2d");
  const { window: W, document: D } = globalThis,
    mM = W?.matchMedia?.("(prefers-reduced-motion: reduce)"),
    cM = W?.matchMedia?.("(prefers-color-scheme: dark)"),
    raf = W?.requestAnimationFrame?.bind(W) || ((f) => setTimeout(() => f(Date.now()), 16)),
    caf = W?.cancelAnimationFrame?.bind(W) || clearTimeout,
    R = () => cv.getBoundingClientRect?.() || 0,
    pls = [],
    o = { glyphs: "01", font: "{size}px monospace", interactive: 1, ambient: 1, ...opts };

  let gl = pg(o.glyphs), bin = gl.length == 2, rm = !!mM?.matches, pal = T.light, key = "",
    w = 0, h = 0, cs = 0, rs = 0, cw = 17, ch = 21, fs = 12, ox = 0, oy = 0, C, E, H,
    pc = -1, pr = -1, vis = 1, hid = !!D?.hidden, pau = 0, dead = 0, id = null, lf = 0, dr = 1, rt = 0;

  const f1 = (i) => (C[i] = bin ? +(C[i] < .5) : 1 - C[i]),
    iv = (i, wv, e) => cl(C[i] * .65 + wv * 1.6 + e * .9),
    gA = (i, wv, e) => (bin ? gl[+(C[i] >= .5)] : gl[min(gl.length - 1, fl(iv(i, wv, e) * gl.length))]),
    hv = (c, r) => o.onHover?.(c >= 0 && c < cs && r >= 0 && r < rs ? { col: c, row: r, glyph: gA(r * cs + c, 0, E[r * cs + c]), cols: cs, rows: rs } : null),
    clr = () => ((pc = pr = -1), hv(-1, -1)),
    sy = () => {
      const p = o.polarity, b = cM?.matches ? T.dark : T.light;
      pal = ob(p) ? [p.bg || b[0], Array.isArray(p.ink) ? `rgb(${p.ink})` : p.ink || b[1], cl(p.baseAlpha ?? b[2])] : T[p] || (p == "auto" ? b : T.light);
      dr = 1;
    },
    lp = (fn, y0 = 0, y1 = rs - 1, x0 = 0, x1 = cs - 1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) fn(x, y, y * cs + x); },
    bd = (f) => {
      const r = R(), nw = max(1, fl(r.width || cv.width || 300)), nh = max(1, fl(r.height || cv.height || 150)), [a, b, c] = dn(o.density, nw), k = [nw, nh, a, b, c] + "";
      if (!f && k == key) return;
      key = k; w = nw; h = nh; cw = a; ch = b; fs = c;
      const dpr = min(W?.devicePixelRatio || 1, 2);
      cv.width = fl(w * dpr); cv.height = fl(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      cs = max(1, fl((w - 20) / cw)); rs = max(1, fl((h - 20) / ch));
      ox = (w - cs * cw) / 2; oy = (h - rs * ch) / 2;
      const n = cs * rs, cx = (cs - 1) / 2, cy = (rs - 1) / 2, mR = hy(cx, cy) || 1, bw = max(1.2, rs * .14);
      C = new F3(n); E = new F3(n); H = new F3(n);
      lp((x, y, i) => {
    const d = hy((x - cx) / mR, ((y - cy) / mR) * 1.15), h0 = abs((sin(x * 13 + y * 78) * 999) % 1), rg = sin(d * 8.5) * .5 + .5;
        C[i] = bin ? +(h0 < .5 + (rg - .5) * .35) : cl(rg * .55 + h0 * .45);
        H[i] = h0 * 2.2;
        E[i] = min(.45, max(0, .22 - d * .28) + max(0, 1 - abs(y - (x * .55 * rs) / cs - rs * .22) / bw) * .26);
      });
      dr = 1; o.onResize?.({ cols: cs, rows: rs, total: n, width: w, height: h });
    },
    fp = (cx, cy, rad = 2.2, str = .92, rg) => {
      const rc = ce(rad);
      lp((x, y, i) => {
        const d = hy(x - cx, y - cy);
        if (rg ? abs(d - rad) < .72 : d <= rad) {
          const s = rg ? 1 : 1 - d / rad;
          rn() < (rg ? .28 : s * .55) && f1(i);
          E[i] = max(E[i], s * str);
        }
      }, max(0, fl(cy - rc)), min(rs - 1, ce(cy + rc)), max(0, fl(cx - rc)), min(cs - 1, ce(cx + rc)));
    },
    dw = (t) => {
      ctx.globalAlpha = 1; ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = pal[1]; ctx.font = o.font.replace("{size}", fs);
      const am = o.ambient && !rm;
      if (am && t - lf > 180) for (let k = 2; k--; lf = t) { const i = fl(rn() * C.length); f1(i); E[i] = max(E[i], .55); }
      if (!rm) for (let p = pls.length; p--;) {
        const u = pls[p];
        (u.r += .32, u.l -= .022) <= 0 || u.r > hy(cs, rs) ? pls.splice(p, 1) : fp(u.x, u.y, u.r, .85 * u.l, 1);
      }
      let ls = -1;
      lp((x, y, i) => {
        const e = (E[i] = rm ? E[i] : max(0, E[i] - .016)),
          wv = am ? sin(t * 85e-5 + x * .22 + y * .14 + H[i]) * .06 : 0,
          a = fl(cl(pal[2] + (bin ? (C[i] >= .5) * .09 + wv + e * .78 : iv(i, wv, e) * .5 + e * .55), .1) * 50) / 50;
        if (a != ls) ctx.globalAlpha = ls = a;
        ctx.fillText(gA(i, wv, e), ox + (x + .5) * cw, oy + (y + .5) * ch);
      });
      dr = 0;
    },
    ok = () => !dead && !pau && vis && !hid,
    st = () => id != null && (caf(id), (id = null)),
    tk = (t) => { id = null; if (!ok()) return; const more = !rm && (o.ambient || pls[0] || E.some(Boolean)); (more || dr) && (dw(t), more && ok() && (id = raf(tk))); },
    go = () => id == null && ok() && (id = raf(tk)),
    fr = (c, r) => {
      const x = c == null ? fl(cs / 2) : cl(fl(c), 0, cs - 1), y = r == null ? fl(rs / 2) : cl(fl(r), 0, rs - 1);
      rm ? (fp(x, y, 3.5, 0.9), (dr = 1)) : (pls.push({ x, y, r: 0.4, l: 1 }), fp(x, y, 1.6, 1));
      return go(), [x, y];
    },
    tc = (e) => {
      const r = R(), c = fl((e.clientX - (r.left || 0) - ox) / cw), rw = fl((e.clientY - (r.top || 0) - oy) / ch);
      return [c, rw, c >= 0 && c < cs && rw >= 0 && rw < rs];
    },
    rb = () => dead || (bd(), go()),
    ix = (f) => (e) => o.interactive && !dead && f(e),
    ev = [
      [cv, "pointermove", ix((e) => { const [c, r, s] = tc(e); s ? (c != pc || r != pr) && (fp((pc = c), (pr = r)), hv(c, r), (dr = 1), go()) : pc > -1 && clr(); })],
      [cv, "pointerleave", ix(clr)],
      [cv, "click", ix((e) => { const [c, r, s] = tc(e); hv(...fr(s ? c : null, s ? r : null)); })],
      [W, "resize", () => (clearTimeout(rt), (rt = setTimeout(rb, 100)))],
      [D, "visibilitychange", () => ((hid = !!D.hidden) ? st() : go())],
      [mM, "change", (e) => ((rm = !!e.matches) && (pls.length = 0), (dr = 1), go())],
      [cM, "change", () => (o.polarity == "auto" || ob(o.polarity)) && (sy(), go())],
    ],
    bind = (m) => ev.map(([t, e, f]) => t?.[m + "EventListener"]?.(e, f));

  bind("add");
  const { IntersectionObserver: IO, ResizeObserver: RO } = W || {},
    io = IO && new IO((es) => ((vis = es[0].isIntersecting) ? go() : st())),
    ro = RO && cv.parentElement && new RO(rb);
  io?.observe(cv); ro?.observe(cv.parentElement);

  sy(); bd(1); dw(0);
  !rm && o.ambient && go();

  return {
    setOptions(n = {}) {
      if (dead) return;
      const pd = o.density, g0 = bin;
      Object.assign(o, n);
      "glyphs" in n && ((gl = pg(o.glyphs)), (bin = gl.length == 2));
      "polarity" in n && sy();
      (("density" in n && n.density !== pd) || bin != g0) && bd(1);
      dr = 1; go();
    },
    pulse: (c, r) => dead || fr(c, r),
    flip: (c, r, a, s) => dead || (fp(fl(c), fl(r), a, s), (dr = 1), go()),
    resize: () => dead || (bd(1), go()),
    pause: () => ((pau = 1), st()),
    resume: () => dead || ((pau = 0), go()),
    destroy: () => dead || ((dead = 1), st(), clearTimeout(rt), io?.disconnect(), ro?.disconnect(), bind("remove")),
  };
};return{createBitGrid}})())
