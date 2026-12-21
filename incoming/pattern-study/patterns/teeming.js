// ===== Patternflow pattern =====
// Title:   Teeming
// Family:  foundry
// Idea:    Two sand flasks stand one above the other, cut away so the hollow casting tree inside each shows: a cup on top, a sprue down the middle and the parts hung off it on short gates, or for a few parts a runner bar with the parts in a row. A ladle pours iron, bronze or aluminium into the upper flask and the metal fills its tree from the bottom up. The level climbs the sprue as one bright line, and wherever it reaches a gate set high on a part it stalls while the metal spills over and falls into the hollow below, then climbs on. Meanwhile the lower flask, poured the round before, cools and has its sand knocked away until its tree stands bare. When the upper cup brims the ladle tips back, the bare tree drops onto the board, and the stack comes down over it.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: sand casting and the gating of a casting tree, where a gate low on a part fills it calmly from below and a gate high on it lets the metal fall in, and the sprue's level stands still while a part below its gate fills, like a chain of communicating vessels; original, pattern round 574
// Round:   574
// ===============================
// @matrix 64x128
// @knobs Gate=-1..1, Cavities=0..4, Pour=-1..1, Damp=-1..1
//
// Knob 1: Gate. Where each part's gate meets it. At -1 the gates sit at the bottom of the parts, which fill with the sprue as one rising level. At 1 they sit at the top, so the level climbs the sprue to each gate, stops, and the metal falls into the part in a bright jet that splashes until the part is full to the gate. Both flasks are remade, and the upper one is poured again to where it was.
// Knob 2: Cavities. How many parts hang on each tree: about 1, 2, 3 at the opening, 4 or 6, one more or one fewer from flask to flask. Fewer parts are bigger, and three or fewer sometimes stand in a row on a runner bar fed by risers. Both flasks are remade.
// Knob 3: Pour. How fast the ladle pours. At -1 a thin stream takes most of a minute, and the first parts have gone dark red before the last one fills. At 1 a thick stream fills the tree in a few seconds, throws more sparks, and overruns the cup when it brims, so a glowing flash spreads over the top of the flask.
// Knob 4: Damp. How wet the sand is. Dry sand is pale and quiet and falls away grain by grain. Wet sand is darker and steams: wisps rise from the cup and the vents while the upper flask is poured, and off the lower one as it is knocked out, in clumps. The gas it gives off burns in little flames at the vent mouths, the stream spits, the rind of sand by the metal burns black, and gas holes are left in the tops of the parts.
//
// The picture. Dark foundry air at the top, where a hand ladle on its shank tilts further as it empties and pours a stream into the upper cup, white for iron, yellow for bronze, orange for aluminium. Under the level the metal goes from white to yellow, orange and red as it ages, the thin gates and edges first and the thick middles of the parts last, and goes cold grey, dull bronze or silver; aluminium cools fastest. The sand next to it glows while it is hot and is burnt dark after. Each flask is rammed with one of four sands, black green sand, pale silica, olivine or red, at its own shade, and the hollows not yet reached are black. In the lower flask the steel sides lift off and the sand falls away top first in crumbs. The bare tree lies on the board while the stack comes down over it.
//
// The device twin, teeming.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds, the flasks' random generator is a xorshift seeded from two 32-bit draws and the steam's is a second one from a fixed seed.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const SH = 55; // a flask's rows: the open top, 52 of sand, the board, a gap under it
const OA = 15, OB = OA + SH; // the upper flask, poured; the lower one, cooling
const NP = 8; // parts at most
const NSP = 48; // sparks at most
const NST = 48; // wisps of steam at most
const EMPTY = 65535;
const POUR = 0, HOLD = 1, DROP = 2, STEP = 3;
const THOLD = 100, TKNOCK = 150, TDROP = 50, TSTEP = 100, LAG = 30, TDOWN = 32;
const FL = 3; // how far a bare tree drops onto the board
const POOL = [1, 2, 3, 4, 6];
const CUPHW = [5, 4, 4, 3, 3];
const SANDS = [40, 40, 40, 66, 58, 42, 46, 52, 36, 64, 38, 28]; // green sand black with coal dust, pale silica, olivine, red
const RATE = [80, 105, 139, 182, 240, 316, 416, 547, 720, 720]; // Q8 pixels a tick, 3 to the power -1..1 by eighths of the knob
// the colour of metal as it cools, by Q16 temperature: a heat of iron, of bronze or of aluminium, which
// pours cooler and goes cold silver
const RK = [0, 6554, 14418, 24904, 36045, 47186, 57672, 65536];
const RC = [
  [[34, 31, 30], [60, 12, 8], [128, 18, 5], [205, 44, 5], [246, 104, 12], [255, 172, 42], [255, 226, 124], [255, 250, 218]],
  [[88, 56, 28], [96, 30, 10], [150, 30, 6], [215, 62, 8], [250, 120, 16], [255, 182, 54], [255, 212, 108], [255, 230, 156]],
  [[76, 74, 72], [96, 66, 58], [118, 46, 34], [150, 36, 18], [188, 50, 18], [214, 74, 24], [230, 102, 36], [240, 132, 56]],
];
const HOT = [255, 236, 170, 12, 255, 210, 112, 9, 246, 150, 84, 8]; // each metal's stream, and how far its blue flickers
const SPK = [256, 96, 16]; // how much each throws sparks
const KM = [256, 320, 640]; // how fast each cools, Q8
const MOUTH = [255, 180, 70, 255, 156, 30, 240, 100, 30]; // each in the ladle's mouth
// the ladle's tilt, 10 to 50 degrees, Q8
const LCOS = [252, 250, 247, 244, 241, 237, 232, 227, 222, 216, 210, 203, 196, 189, 181, 173, 165];
const LSIN = [44, 55, 66, 77, 88, 98, 108, 118, 128, 138, 147, 156, 165, 173, 181, 189, 196];
// where the nearest cavity is from a pixel of sand, nearest first: the eight round it, then the ring past them
const RDX = [-1, 1, 0, 0, -1, 1, -1, 1, -2, 2, 0, 0, -2, 2, -2, 2, -1, 1, -1, 1, -2, 2, -2, 2];
const RDY = [0, 0, -1, 1, -1, -1, 1, 1, 0, 0, -2, 2, -1, -1, 1, 1, -2, -2, 2, 2, -2, -2, 2, 2];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// tables, built from integers so the twin builds the same ones
const EXPT = new Int32Array(256); // e^(-i/32), Q16
const COL = new Uint8Array(3 * 257 * 3); // the colour of metal m, i steps into its cooling, at (m * 257 + i) * 3; 256 is cold
const KQ = new Int32Array(27); // cooling steps a tick, Q16, by metal and distance to the sand, at m * 9 + d
(function tables() {
  EXPT[0] = 65535;
  for (let i = 1; i < 256; i++) EXPT[i] = (EXPT[i - 1] * 63520) >>> 16;
  for (let m = 0; m < 3; m++)
    for (let i = 0; i <= 256; i++) {
      const T = i < 256 ? EXPT[i] : 0;
      let k = 0;
      while (k < 6 && T >= RK[k + 1]) k++;
      const f = (((T - RK[k]) << 8) / (RK[k + 1] - RK[k])) | 0;
      for (let c = 0; c < 3; c++) COL[(m * 257 + i) * 3 + c] = RC[m][k][c] + (((RC[m][k + 1][c] - RC[m][k][c]) * f) >> 8);
    }
  for (let m = 0; m < 3; m++)
    for (let d = 0; d < 9; d++) KQ[m * 9 + d] = (((2097152 / (120 + 230 * (d < 1 ? 1 : d))) | 0) * KM[m]) >> 8;
})();

function newState() {
  return {
    init: 0, acc: 0, rs: 1,
    own: new Uint8Array(W * H), // 0 sand, 1 the sprue's system, 2 + j the hollow of part j under its gate
    dist: new Uint8Array(W * H), // distance to the sand, 1..8
    tf: new Uint16Array(W * H), // the tick of its flask's clock a pixel filled, EMPTY before
    grain: new Uint8Array(W * H), // low four bits the sand's grain, high four when it falls at the knock
    hole: new Uint8Array(W * H), // metal: a gas hole's rank, 0 none; sand: 255 a vent, 1..24 the rind, which way its cavity is
    scr: new Uint8Array(W * H),
    AS: new Int32Array(H + 1), // pixels of the sprue's system in rows >= y
    AB: new Int32Array(NP * (H + 1)),
    pcx: new Int32Array(NP), pcy: new Int32Array(NP), prx: new Int32Array(NP), pry: new Int32Array(NP),
    pside: new Int32Array(NP),
    gb: new Int32Array(NP), gm: new Int32Array(NP), gs: new Int32Array(NP), // a gate's floor, mouth and start
    capS: new Int32Array(NP), capB: new Int32Array(NP), VB: new Int32Array(NP), LB: new Int32Array(NP),
    spT: new Uint16Array(W), spTB: new Uint16Array(W), // the tick the flash on top reached a column
    sx: new Int32Array(NSP), sy: new Int32Array(NSP), svx: new Int32Array(NSP), svy: new Int32Array(NSP), sl: new Int32Array(NSP),
    wx: new Int32Array(NST), wy: new Int32Array(NST), wvx: new Int32Array(NST), wvy: new Int32Array(NST),
    wa: new Int32Array(NST), wl: new Int32Array(NST), // steam: where, how fast, how old, how long it lasts,
    wf: new Int32Array(NST), // and whether it is off the knock-out, free to rise over the flasks
    vent: new Int32Array(NP), // the upper flask's vent over each part, -1 none
    ws: 0, wsB: 0, rq: 0x2545f491, // steam to come, and its own generator so the flasks' draws stay as they are
    heatA: new Int32Array(W), heatB: new Int32Array(W),
    buf: new Uint8Array(W * H * 3),
    pile: new Uint8Array(W * SH * 3), // the last tree as it lay on the board, while the stack comes down over it
    tc: new Int32Array(2), tint: new Int32Array(2), mtl: new Int32Array(2), // each flask's sprue column, sand and metal
    o: OA, n: 0, np: 2, gq: 8, rate: 240, w: 135, seedA: 1, seedB: 1,
    VS: 0, LS: H, capT: 0, recv: 0,
    mt: 0, mtB: 0, aEnd: 0, bEnd: 0, kB: 0,
    phase: POUR, pt: 0, spill: 0, spe: 0, spa: 0, T: 0,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  s.rs = x;
  return x;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);
const hash = (a) => (Math.imul(a, -1640531535) >>> 0) >>> 24; // 0..255

// ---- the mould ----

// Is (dx, dy) inside a part of kind t with half sizes rx, ry?
function inside(t, dx, dy, rx, ry) {
  const u = ((dx * 256) / rx) | 0, v = ((dy * 256) / ry) | 0;
  const e = u * u + v * v;
  if (t === 0) return e <= 65536; // a disc
  if (t === 1) return e <= 65536 && e >= 18000; // a ring
  if (t === 2) { // a wheel: rim, hub and four spokes
    if (e > 65536) return false;
    if (e >= 34000 || e <= 7000) return true;
    return (u < 0 ? -u : u) <= 40 || (v < 0 ? -v : v) <= 40;
  }
  if (t === 3) { // a bell: a dome on a flaring skirt
    if (v < -256 || v > 256) return false;
    if (v < 0) return u * u * 2 + v * v <= 65536;
    const hw = 181 + ((v * 75) >> 8);
    return (u < 0 ? -u : u) <= hw;
  }
  // a nut: a hexagon with a round hole
  const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
  return av <= 222 && 222 * au + 128 * av <= 56832 && e >= 10000;
}

// Lay a flask's tree in rows o..o+SH-1 from seed, and make it the one being poured.
function build(s, o, seed) {
  const own = s.own, y0 = o, y1 = o + SH;
  const keep = s.rs;
  s.rs = seed;
  // the knob's number of parts, give or take one from job to job
  let n = POOL[s.np] + rndi(s, 3) - 1;
  if (n < 1) n = 1;
  // a tree: the sprue anywhere across the flask, the parts on both sides of it or, near an edge, on one;
  // or for a few parts sometimes a runner bar: the sprue down one end, the parts in a row along a runner
  const comb = n <= 3 && rndi(s, 2) === 0, lf = comb ? rndi(s, 2) : 0;
  const tc = comb ? (lf ? 6 + rndi(s, 4) : 54 + rndi(s, 4)) : n >= 4 ? 22 + rndi(s, 21) : 10 + rndi(s, 45), f = o === OA ? 0 : 1;
  s.tc[f] = tc; s.tint[f] = (rndi(s, 4) << 9) | (110 + rndi(s, 300)); s.mtl[f] = rndi(s, 3);
  for (let i = y0 * W; i < y1 * W; i++) { own[i] = 0; s.tf[i] = EMPTY; s.hole[i] = 0; s.grain[i] = rnd(s) >>> 24; }
  for (let k = 0; k < 5; k++) { const hw = CUPHW[k]; for (let x = tc - hw; x < tc + hw; x++) own[(o + 1 + k) * W + x] = 1; }
  for (let y = o + 6; y <= o + 49; y++) { const hw = y > o + 44 ? 3 : 2; for (let x = tc - hw; x < tc + hw; x++) own[y * W + x] = 1; }
  if (comb) {
    for (let y = o + 45; y <= o + 47; y++) for (let x = lf ? tc + 2 : 3; x <= (lf ? 60 : tc - 4); x++) own[y * W + x] = 1;
    const sx0 = lf ? tc + 5 : 3, sw = (((lf ? 60 : tc - 6) - sx0 + 1) / n) | 0;
    for (let j = 0; j < n; j++) {
      let rx = ((sw - 6) >> 1) - rndi(s, 2);
      if (rx > 14) rx = 14 - rndi(s, 3);
      if (rx < 3) rx = 3;
      const ry = 6 + rndi(s, 10);
      const cx = sx0 + j * sw + (sw >> 1), cy = o + 42 - ry - rndi(s, 3);
      let t = rndi(s, 5);
      if ((t === 1 || t === 2 || t === 4) && (rx < 7 || ry < 7)) t = t === 2 ? 3 : 0;
      s.pside[j] = lf; s.pcx[j] = cx; s.pcy[j] = cy; s.prx[j] = rx; s.pry[j] = ry;
      for (let y = cy - ry; y <= cy + ry; y++)
        for (let x = cx - rx; x <= cx + rx; x++)
          if (inside(t, x - cx, y - cy, rx, ry)) own[y * W + x] = 10 + j;
    }
  }
  // the parts: alternate sides from a random one, each side's parts in slots down it
  const first = comb ? 0 : rndi(s, 2), okL = tc >= 20, okR = tc <= 44;
  let nl = 0, nr = 0;
  for (let j = 0; j < n && !comb; j++) {
    const sd = okL && okR ? (j + first) & 1 : okR ? 1 : 0;
    s.pside[j] = sd;
    if (sd) nr++; else nl++;
  }
  let kl = 0, kr = 0;
  const py0 = o + 9, py1 = o + 47;
  for (let j = 0; j < n && !comb; j++) {
    const sd = s.pside[j], m = sd ? nr : nl, k = sd ? kr++ : kl++;
    const sh = ((py1 - py0) / m) | 0;
    let ry = (sh >> 1) - 2 - rndi(s, 3);
    if (ry > 15) ry = 15 - rndi(s, 3);
    if (ry < 5) ry = 5;
    let rx = 7 + rndi(s, 6);
    if (n >= 4) rx = 6 + rndi(s, 5);
    if (!(okL && okR)) rx += 3;
    const cap = sd ? (56 - tc) >> 1 : (tc - 8) >> 1;
    if (rx > cap) rx = cap;
    let cy = py0 + k * sh + (sh >> 1);
    const room = (sh >> 1) - ry - 1;
    if (room > 0) cy += rndi(s, 2 * room + 1) - room;
    const lo = sd ? tc + 5 + rx : 2 + rx, hi = sd ? 61 - rx : tc - 6 - rx;
    const cx = lo + rndi(s, hi - lo + 1);
    let t = rndi(s, 5);
    if ((t === 1 || t === 2 || t === 4) && (rx < 7 || ry < 7)) t = t === 2 ? 3 : 0;
    s.pcx[j] = cx; s.pcy[j] = cy; s.prx[j] = rx; s.pry[j] = ry;
    for (let y = cy - ry; y <= cy + ry; y++)
      for (let x = cx - rx; x <= cx + rx; x++)
        if (inside(t, x - cx, y - cy, rx, ry)) own[y * W + x] = 10 + j;
  }
  // the gates: a part's rows, then a gate of two or three rows set by the knob, cut from the sprue out to the part
  for (let j = 0; j < n; j++) {
    let rt = H, rb = -1;
    for (let y = s.pcy[j] - s.pry[j]; y <= s.pcy[j] + s.pry[j]; y++)
      for (let x = s.pcx[j] - s.prx[j]; x <= s.pcx[j] + s.prx[j]; x++)
        if (own[y * W + x] === 10 + j) { if (y < rt) rt = y; if (y > rb) rb = y; }
    const gh = s.pry[j] >= 10 ? 3 : 2;
    const gmax = rb, gmin = rt + gh - 1;
    const gb = gmax - ((s.gq * (gmax - gmin)) >> 4);
    s.gb[j] = gb;
    const sd = s.pside[j];
    let gs = sd ? tc + 2 : tc - 3;
    if (comb) {
      // a riser up from the runner beside the part, on the sprue's side, to the gate
      const rx0 = sd ? s.pcx[j] - s.prx[j] - 3 : s.pcx[j] + s.prx[j] + 2;
      for (let y = gb - gh + 1; y <= o + 44; y++) { own[y * W + rx0] = 1; own[y * W + rx0 + 1] = 1; }
      gs = sd ? rx0 + 2 : rx0 - 1;
    }
    s.gs[j] = gs;
    for (let y = gb - gh + 1; y <= gb; y++) {
      let x = gs;
      while (x > 0 && x < W - 1 && own[y * W + x] !== 10 + j) x += sd ? 1 : -1;
      if (own[y * W + x] !== 10 + j) continue;
      if (y === gb) s.gm[j] = x;
      for (let xx = gs; xx !== x; xx += sd ? 1 : -1) own[y * W + xx] = 1;
    }
  }
  // a vent pricked down through the sand to the top of each part, where nothing else is in the way
  for (let j = 0; j < n; j++) {
    const x = s.pcx[j];
    let y = s.pcy[j] - s.pry[j];
    while (y < s.pcy[j] && own[y * W + x] !== 10 + j) y++;
    let clear = 1;
    for (let yy = y - 1; yy > o; yy--) if (own[yy * W + x]) { clear = 0; break; }
    if (clear) for (let yy = y - 1; yy > o; yy--) s.hole[yy * W + x] = 255;
    if (o === OA) s.vent[j] = clear ? x : -1;
  }
  if (o === OA) for (let j = n; j < NP; j++) s.vent[j] = -1;
  // the rind: sand two pixels or less from a cavity remembers the nearest, to burn and glow from it
  for (let y = y0 + 1; y < y1 - 2; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (own[i] || s.hole[i]) continue;
      for (let c = 0; c < 24; c++) {
        const xx = x + RDX[c], yy = y + RDY[c];
        if (xx < 1 || xx > W - 2 || yy <= y0 || yy >= y1 - 2) continue;
        if (own[yy * W + xx]) { s.hole[i] = c + 1; break; }
      }
    }
  // distance to the sand, a 3-4 chamfer over the flask's rows
  const d = s.scr;
  for (let i = y0 * W; i < y1 * W; i++) d[i] = own[i] ? 255 : 0;
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!d[i]) continue;
      let v = d[i];
      const l = x > 0 ? d[i - 1] + 3 : 3, u = y > y0 ? d[i - W] + 3 : 3;
      const ul = x > 0 && y > y0 ? d[i - W - 1] + 4 : 4, ur = x < W - 1 && y > y0 ? d[i - W + 1] + 4 : 4;
      if (l < v) v = l; if (u < v) v = u; if (ul < v) v = ul; if (ur < v) v = ur;
      d[i] = v;
    }
  for (let y = y1 - 1; y >= y0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      if (!d[i]) continue;
      let v = d[i];
      const r = x < W - 1 ? d[i + 1] + 3 : 3, dn = y < y1 - 1 ? d[i + W] + 3 : 3;
      const dr = x < W - 1 && y < y1 - 1 ? d[i + W + 1] + 4 : 4, dl = x > 0 && y < y1 - 1 ? d[i + W - 1] + 4 : 4;
      if (r < v) v = r; if (dn < v) v = dn; if (dr < v) v = dr; if (dl < v) v = dl;
      d[i] = v;
    }
  for (let i = y0 * W; i < y1 * W; i++) { const q = ((d[i] + 1) / 3) | 0; s.dist[i] = q < 1 ? 1 : q > 8 ? 8 : q; }
  // gas holes wait in the upper half of each part
  for (let j = 0; j < n; j++)
    for (let a = 0; a < 10; a++) {
      const x = s.pcx[j] - s.prx[j] + rndi(s, 2 * s.prx[j] + 1);
      const y = s.pcy[j] - s.pry[j] + rndi(s, s.pry[j]);
      const i = y * W + x;
      if (own[i] === 10 + j && s.dist[i] >= 2) s.hole[i] = 1 + rndi(s, 255);
    }
  // a part's rows down to its gate's floor fill with the sprue, the rest is its own hollow
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, q = own[i];
      if (q >= 10) own[i] = y > s.gb[q - 10] ? 2 + q - 10 : 1;
    }
  // areas by rows from the bottom
  const AS = s.AS, AB = s.AB;
  AS[y1] = 0;
  for (let j = 0; j < NP; j++) AB[j * (H + 1) + y1] = 0;
  for (let y = y1 - 1; y >= y0; y--) {
    let c = 0;
    for (let j = 0; j < NP; j++) AB[j * (H + 1) + y] = AB[j * (H + 1) + y + 1];
    for (let x = 0; x < W; x++) {
      const q = own[y * W + x];
      if (q === 1) c++;
      else if (q >= 2) AB[(q - 2) * (H + 1) + y]++;
    }
    AS[y] = AS[y + 1] + c;
  }
  s.o = o; s.n = n;
  for (let j = 0; j < NP; j++) {
    s.capS[j] = j < n ? AS[s.gb[j] + 1] * 256 : 0;
    s.capB[j] = j < n ? AB[j * (H + 1) + y0] * 256 : 0;
    s.VB[j] = 0;
    s.LB[j] = y1;
  }
  s.capT = AS[o + 1] * 256;
  s.VS = 0; s.LS = y1; s.recv = 0;
  s.mt = 0;
  s.rs = keep;
}

function stampRow(s, y, q) {
  const b = y * W;
  for (let x = 0; x < W; x++) if (s.own[b + x] === q && s.tf[b + x] === EMPTY) s.tf[b + x] = s.mt;
}

// Pour f (Q8 pixels) into the tree. What the full tree cannot take comes back.
function pourIn(s, f) {
  let rem = f;
  s.recv = 0;
  for (let guard = 0; guard < 24 && rem > 0; guard++) {
    let cnt = 0;
    for (let j = 0; j < s.n; j++) if (s.VB[j] < s.capB[j] && s.capS[j] <= s.VS) cnt++;
    if (cnt) {
      const share = ((rem + cnt - 1) / cnt) | 0;
      for (let j = 0; j < s.n && rem > 0; j++) {
        if (s.VB[j] >= s.capB[j] || s.capS[j] > s.VS) continue;
        let t = s.capB[j] - s.VB[j];
        if (t > share) t = share;
        if (t > rem) t = rem;
        s.VB[j] += t; rem -= t;
        s.recv |= 1 << j;
      }
      continue;
    }
    let cap = s.capT;
    for (let j = 0; j < s.n; j++) if (s.VB[j] < s.capB[j] && s.capS[j] > s.VS && s.capS[j] < cap) cap = s.capS[j];
    let add = cap - s.VS;
    if (add > rem) add = rem;
    s.VS += add; rem -= add;
    if (s.VS >= s.capT) break;
  }
  // levels and the ticks their rows filled
  let r = s.LS;
  while (r > s.o + 1 && s.AS[r - 1] * 256 <= s.VS) { r--; stampRow(s, r, 1); }
  s.LS = r;
  for (let j = 0; j < s.n; j++) {
    let rb = s.LB[j];
    const top = s.gb[j] + 1, base = j * (H + 1);
    while (rb > top && s.AB[base + rb - 1] * 256 <= s.VB[j]) { rb--; stampRow(s, rb, 2 + j); }
    s.LB[j] = rb;
  }
  // the stream keeps the surface it lands on white
  if (r < s.o + SH) { const b = r * W; for (let x = 0; x < W; x++) if (s.own[b + x] === 1) s.tf[b + x] = s.mt; }
  return rem;
}

// Pour until the tree holds goal, at the knob's rate, the clock running.
function replay(s, goal) {
  let guard = 0;
  while (s.VS < goal && s.VS < s.capT && guard < 8000) { if (s.mt < 65000) s.mt++; pourIn(s, s.rate); guard++; }
}

// Remake both flasks after a knob changed what they are, keeping how far each has got.
function remake(s) {
  const age = s.mtB - s.bEnd;
  build(s, OB, s.seedB);
  replay(s, s.capT);
  s.bEnd = s.mt; s.mtB = s.mt + age;
  if (s.mtB > 65000) s.mtB = 65000;
  const ph = s.phase;
  const to = ph === POUR ? ((s.VS / ((s.capT >> 10) || 1)) | 0) : 1024;
  build(s, OA, s.seedA);
  replay(s, to >= 1024 ? s.capT : (s.capT >> 10) * to);
  if (ph === HOLD) {
    s.aEnd = s.mt;
    s.mt += s.pt; if (s.mt > 65000) s.mt = 65000;
    s.spe = 0;
    for (let x = 0; x < W; x++) s.spT[x] = EMPTY;
  }
}

function spark(s, n) {
  for (let k = 0; k < NSP && n > 0; k++) {
    if (s.sl[k] > 0) continue;
    s.sx[k] = (s.tc[0] << 8) - 128 + rndi(s, 256);
    s.sy[k] = OA << 8;
    s.svx[k] = rndi(s, 520) - 260;
    s.svy[k] = -(70 + rndi(s, 240));
    s.sl[k] = 18 + rndi(s, 40);
    n--;
  }
}

// a wisp of steam off the wet sand: from the upper flask's cup or the vent of a part the metal has reached,
// or, b, off the lower flask where its sand has just been knocked from the hot castings
function steam(s, b) {
  let k = 0;
  while (k < NST && s.wl[k] > 0) k++;
  if (k === NST) return;
  let r = s.rq;
  r ^= r << 13; r ^= r >>> 17; r ^= r << 5; r >>>= 0;
  s.rq = r;
  let x, y = OA;
  if (b) {
    let f = ((s.kB << 8) / (256 + s.w)) >> 1; // the row the knock has got down to
    if (f > SH - 3) f = SH - 3;
    if (f < 2) return;
    x = 2 + (((r >>> 16) * 60) >>> 16);
    y = OB + 1 + (((r & 65535) * f) >>> 16);
  } else {
    const j = ((r >>> 16) * (s.n + 1)) >>> 16;
    if (j === s.n) x = s.tc[0] - 3 + (r & 7);
    else if (s.vent[j] >= 0 && ((s.recv >> j) & 1 || s.VS >= s.capS[j])) x = s.vent[j] + ((r >>> 3) & 1) - ((r >>> 4) & 1);
    else return;
  }
  s.wx[k] = (x << 8) + 128; s.wy[k] = y << 8;
  s.wvx[k] = ((r >>> 5) & 63) - 32; s.wvy[k] = -(48 + ((r >>> 11) & 63));
  s.wa[k] = 0; s.wl[k] = 40 + ((r >>> 20) & 63); s.wf[k] = b;
}

function tick(s) {
  s.T++;
  if (s.mt < 65000) s.mt++;
  if (s.mtB < 65000) s.mtB++;
  s.pt++;
  for (let k = 0; k < NSP; k++) {
    if (s.sl[k] <= 0) continue;
    s.sx[k] += s.svx[k]; s.sy[k] += s.svy[k]; s.svy[k] += 11; s.sl[k]--;
    if (s.sx[k] < 0 || s.sx[k] >= W << 8 || s.sy[k] > OA << 8) s.sl[k] = 0;
  }
  for (let k = 0; k < NST; k++) {
    if (s.wl[k] <= 0) continue;
    s.wx[k] += s.wvx[k]; s.wy[k] += s.wvy[k]; s.wa[k]++;
    if (s.wa[k] >= s.wl[k] || s.wy[k] < -(4 << 8)) s.wl[k] = 0;
  }
  if ((s.phase === POUR && s.pt >= TDOWN) || s.phase === HOLD) {
    s.ws += (s.w * s.w) >> 9;
    while (s.ws >= 256) { s.ws -= 256; steam(s, 0); }
    if (s.kB > 0 && s.kB < 2 * TKNOCK + 40) {
      s.wsB += (s.w * s.w) >> 8;
      while (s.wsB >= 256) { s.wsB -= 256; steam(s, 1); }
    }
  }
  if (s.kB > 0 && s.kB < 2 * TKNOCK + 40) s.kB++;
  const pouring = (s.phase === POUR && s.pt >= TDOWN) || (s.phase === HOLD && s.pt < LAG);
  if (pouring) {
    s.spa += (s.rate * (96 + s.w) * SPK[s.mtl[0]]) >> 18;
    if (s.spa >= 256) { spark(s, s.spa >> 8); s.spa &= 255; }
  }
  if (s.phase === POUR) {
    if (s.pt < TDOWN) return; // the ladle coming down
    const rem = pourIn(s, s.rate);
    if (!s.kB && s.VS * 2 >= s.capT) s.kB = 1; // the lower flask is knocked out while the upper fills
    if (s.VS >= s.capT) { s.phase = HOLD; s.pt = 0; s.spill = rem; s.spe = 0; s.aEnd = s.mt; }
  } else if (s.phase === HOLD) {
    if (s.pt < LAG) s.spill += s.rate;
    if (!s.kB) s.kB = 1;
    // the flash spreads a column at a time either side of the cup
    const e = s.spill >> 9;
    while (s.spe < e && s.spe < 26) {
      s.spe++;
      const l = s.tc[0] - 6 - s.spe, r = s.tc[0] + 5 + s.spe;
      if (l > 0) s.spT[l] = s.mt;
      if (r < W - 1) s.spT[r] = s.mt;
    }
    if (s.pt >= THOLD && s.kB >= ((TKNOCK * (256 + s.w)) >> 8)) { s.phase = DROP; s.pt = 0; }
  } else if (s.phase === DROP) {
    if (s.pt >= TDROP) {
      // the bare tree stays on the board in the colours it had, until the stack comes down over it
      const pile = s.pile, cb = s.mtl[1] * 771, m9 = s.mtl[1] * 9, holeT = (s.w * s.w) >> 8;
      pile.fill(0);
      for (let x = 0; x < W; x++) { const q = ((SH - 2) * W + x) * 3; pile[q] = 48; pile[q + 1] = 48; pile[q + 2] = 54; }
      for (let ly = 1; ly < SH - 2 - FL; ly++)
        for (let x = 1; x < W - 1; x++) {
          const i = (OB + ly) * W + x;
          if (!s.own[i] || s.tf[i] === EMPTY) continue;
          const k = cool(s, i, s.mtB, m9), q = ((ly + FL) * W + x) * 3;
          let r = COL[cb + k * 3], g = COL[cb + k * 3 + 1], bl = COL[cb + k * 3 + 2];
          const sh = 256 - (((80 - s.dist[i] * 10) * k) >> 8);
          r = (r * sh) >> 8; g = (g * sh) >> 8; bl = (bl * sh) >> 8;
          if (s.hole[i] && s.hole[i] <= holeT && k > 6) { r >>= 2; g >>= 2; bl >>= 2; }
          pile[q] = r; pile[q + 1] = g; pile[q + 2] = bl;
        }
      // the stack steps down: the upper flask's rows become the lower's, a new flask goes on top
      const a = OA * W, b = OB * W;
      for (let i = 0; i < SH * W; i++) {
        s.own[b + i] = s.own[a + i]; s.dist[b + i] = s.dist[a + i]; s.tf[b + i] = s.tf[a + i];
        s.grain[b + i] = s.grain[a + i]; s.hole[b + i] = s.hole[a + i];
      }
      for (let x = 0; x < W; x++) s.spTB[x] = s.spT[x];
      s.tc[1] = s.tc[0]; s.tint[1] = s.tint[0]; s.mtl[1] = s.mtl[0];
      s.mtB = s.mt; s.bEnd = s.aEnd; s.kB = 0;
      s.seedB = s.seedA;
      s.seedA = rnd(s) | 1;
      build(s, OA, s.seedA);
      s.spe = 0; s.spill = 0;
      for (let x = 0; x < W; x++) s.spT[x] = EMPTY;
      s.phase = STEP; s.pt = 0;
    }
  } else if (s.pt >= TSTEP) { s.phase = POUR; s.pt = TDOWN; s.mt = 0; } // the ladle came down as the stack did
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  const gq = (cl(kv[0], -256, 256) + 256) >> 5;
  let np = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (np > 4) np = 4;
  const p = cl(kv[2], -256, 256) + 256;
  s.rate = RATE[p >> 6] + (((RATE[(p >> 6) + 1] - RATE[p >> 6]) * (p & 63)) >> 6);
  s.w = (cl(kv[3], -256, 256) + 256) >> 1;
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    s.seedB = rnd(s) | 1;
    s.seedA = rnd(s) | 1;
    s.np = np; s.gq = gq;
    // the lower flask was poured a round ago; the upper is a third full when the picture starts
    build(s, OB, s.seedB);
    replay(s, s.capT);
    s.bEnd = s.mt; s.mtB = s.mt + 300;
    for (let x = 0; x < W; x++) { s.spT[x] = EMPTY; s.spTB[x] = EMPTY; }
    build(s, OA, s.seedA);
    replay(s, (s.capT >> 10) * 360);
    s.phase = POUR; s.pt = TDOWN;
  }
  if (gq !== s.gq || np !== s.np) {
    s.gq = gq; s.np = np;
    if (s.phase === POUR || s.phase === HOLD) remake(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// ---- drawing ----

function put(buf, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  buf[o] = r; buf[o + 1] = g; buf[o + 2] = b;
}
function add(buf, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  const R = buf[o] + r, G = buf[o + 1] + g, B = buf[o + 2] + b;
  buf[o] = R > 255 ? 255 : R; buf[o + 1] = G > 255 ? 255 : G; buf[o + 2] = B > 255 ? 255 : B;
}
const tri = (p) => { const q = p & 255; return q < 128 ? q : 255 - q; }; // 0..127

// the white of the stream, flickering along it
function hot(buf, x, y, ph, m) {
  const f = tri(ph) >> 2, h = m * 4; // 0..31
  put(buf, x, y, HOT[h], HOT[h + 1] - f, HOT[h + 2] - ((f * HOT[h + 3]) >> 2));
}

function cool(s, i, clock, m9) {
  let k = ((clock - s.tf[i]) * KQ[m9 + s.dist[i]]) >> 16;
  return k < 0 ? 0 : k > 256 ? 256 : k;
}

// The tick of the knock-out the sand at (x, ly) lets go: the top first, dry sand grain by grain and
// quickly, wet sand later and in clumps that hold together as they fall.
function kth(x, ly, gr, w, salt) {
  const clump = hash(((ly >> 2) << 4) + (x >> 2) + salt) >> 4;
  const j = (((gr >> 4) * (256 - w) + clump * w) >> 8) << 1;
  return (((ly << 1) + j) * (256 + w)) >> 8;
}

// One flask: its data rows o.., drawn yo rows lower, by its clock; kb how far its knock-out has got,
// mf one more than how far its bare tree has fallen, 0 while it stands in its sand.
function flask(s, o, yo, clock, kb, mf, heat, f) {
  const buf = s.buf, own = s.own, tf = s.tf;
  // the sand: its batch's colour, darker the wetter it is
  const w = s.w, salt = s.tint[f], t3 = (salt >> 9) * 3, cb = s.mtl[f] * 771, m9 = s.mtl[f] * 9, fb = ((salt & 511) * (330 - ((w * 210) >> 8))) >> 8;
  let sr = (SANDS[t3] * fb) >> 8, sg = (SANDS[t3 + 1] * fb) >> 8, sb = (SANDS[t3 + 2] * fb) >> 8;
  if (sr < 8) sr = 8; if (sg < 8) sg = 8; if (sb < 8) sb = 8; // so the grain never takes it under black
  const holeT = (s.w * s.w) >> 8;
  for (let ly = 0; ly < SH - 1; ly++) {
    const y = o + ly, sy = y + yo;
    if (sy < 0 || sy >= H) continue;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, q = (sy * W + x) * 3;
      if (ly === SH - 2) { // the board it stands on
        buf[q] = 48; buf[q + 1] = 48; buf[q + 2] = 54;
        continue;
      }
      if (ly === 0) continue; // the open top
      if (x === 0 || x === W - 1) { // the steel sides, lifted off for the knock
        if (!kb) { const rv = ((ly & 15) === 7); buf[q] = rv ? 90 : 58; buf[q + 1] = rv ? 92 : 60; buf[q + 2] = rv ? 100 : 68; }
        continue;
      }
      const gr = s.grain[i], h = s.hole[i], c = own[i];
      const sand = !kb || kb < kth(x, ly, gr, w, salt) + (c || !h || h === 255 ? 0 : h <= 8 ? 36 : 18);
      if (!c) {
        if (sand && h === 255) { buf[q] = (sr * 3) >> 3; buf[q + 1] = (sg * 3) >> 3; buf[q + 2] = (sb * 3) >> 3; }
        else if (sand) {
          const g = (gr & 15) - 8;
          let r = sr + g, gg = sg + g, b = sb + (g >> 1);
          if (h) {
            // the rind: burnt dark by the metal next to it, the wetter the darker, and glowing while that is hot
            const j = i + RDY[h - 1] * W + RDX[h - 1];
            if (tf[j] !== EMPTY) {
              const k = cool(s, j, clock, m9), near = h <= 8;
              const bu = k >= 32 ? 256 : k << 3;
              const dk = (bu * (near ? 96 + (w >> 1) : 48 + (w >> 2))) >> 8;
              r = (r * (256 - dk)) >> 8; gg = (gg * (256 - dk)) >> 8; b = (b * (256 - dk)) >> 8;
              const hot = 256 - k * 3;
              if (hot > 0) {
                const gl = near ? hot : hot >> 1;
                r += (gl * 180) >> 8; gg += (gl * 50) >> 8; b += (gl * 6) >> 8;
                if (r > 255) r = 255;
              }
            }
          }
          buf[q] = r; buf[q + 1] = gg; buf[q + 2] = b;
        }
      } else if (tf[i] !== EMPTY) {
        const k = cool(s, i, clock, m9);
        let r = COL[cb + k * 3], g = COL[cb + k * 3 + 1], b = COL[cb + k * 3 + 2];
        // cold metal shaded darker at its edges than in its thick middle, so a part reads as solid
        const sh = 256 - (((80 - s.dist[i] * 10) * k) >> 8);
        r = (r * sh) >> 8; g = (g * sh) >> 8; b = (b * sh) >> 8;
        if (s.hole[i] && s.hole[i] <= holeT && k > 6) { r >>= 2; g >>= 2; b >>= 2; }
        if (k < 160) heat[x] += 160 - k;
        if (mf) { put(buf, x, sy + mf - 1, r, g, b); continue; }
        buf[q] = r; buf[q + 1] = g; buf[q + 2] = b;
      } else if (sand) {
        // the hollow: shadowed sand
        buf[q] = (sr * 5) >> 4; buf[q + 1] = (sg * 5) >> 4; buf[q + 2] = (sb * 5) >> 4;
      }
    }
  }
  if (kb) {
    // crumbs falling from where the sand let go
    for (let ly = 1; ly < SH - 2; ly++)
      for (let x = 1; x < W - 1; x++) {
        const i = (o + ly) * W + x;
        if (own[i]) continue;
        const gr = s.grain[i], h = s.hole[i];
        const a = kb - kth(x, ly, gr, w, salt) - (!h || h === 255 ? 0 : h <= 8 ? 36 : 18);
        if (a < 0) continue;
        const dy = (a * a * 3) >> 4;
        if (dy > 14 || ly + dy > SH - 3) continue;
        const sy = o + ly + dy + yo;
        if (sy < 0 || sy >= H) continue;
        if (s.buf[(sy * W + x) * 3] > 90) continue;
        const g = (gr & 15) - 8;
        put(buf, x, sy, (sr + g) >> 1, (sg + g) >> 1, (sb + (g >> 1)) >> 1);
      }
  }
}

// the gas a hot part drives out of wet sand, burning where its vent comes out at row y, at most hmax tall
function flames(s, heat, o, y, hmax) {
  const buf = s.buf, T = s.T, w = s.w;
  for (let x = 1; x < W - 1; x++) {
    if (s.hole[(o + 1) * W + x] !== 255) continue;
    let h = (heat[x] * w) >> 15;
    if (h <= 0) continue;
    const fl = 128 + tri(x * 53 + T * 7) + (tri(x * 97 - T * 13) >> 1);
    h = (h * fl) >> 8;
    if (h > hmax) h = hmax;
    const sway = tri(x * 29 + T * 4) - 64; // -64..63
    for (let k = 0; k < h; k++) {
      const xs = x + (((sway * k) / (h * 24)) | 0);
      const f = ((k * 256) / h) | 0; // 0 at the vent, 256 at the tip
      let r, g, b;
      if (k === 0) { r = 50; g = 80; b = 220; }
      else if (f < 96) { r = 255; g = 214; b = 110; }
      else if (f < 176) { r = 255; g = 150; b = 36; }
      else { r = 200; g = 64; b = 14; }
      const a = 160 + (w >> 2) - (f >> 2);
      add(buf, xs, y - k, (r * a) >> 8, (g * a) >> 8, (b * a) >> 8);
      if (f < 96 && k > 0) { add(buf, xs - 1, y - k, (r * a) >> 10, (g * a) >> 10, (b * a) >> 10); add(buf, xs + 1, y - k, (r * a) >> 10, (g * a) >> 10, (b * a) >> 10); }
    }
  }
}

// the flash over the top of a flask where its cup overran
function flash(s, spT, y, clock, m) {
  for (let x = 1; x < W - 1; x++) {
    if (spT[x] === EMPTY) continue;
    let k = ((clock - spT[x]) * KQ[m * 9 + 1]) >> 16;
    k = k < 0 ? 0 : k > 256 ? 256 : k;
    const c = (m * 257 + k) * 3;
    put(s.buf, x, y, COL[c], COL[c + 1], COL[c + 2]);
  }
}

// the hand ladle: a round-bottomed pot on a shank, its lip at (px, py), tilted by step tk, held from the
// right if mir; full of metal whose surface glows in the mouth and lights the air over it
function ladle(s, px, py, tk, full, pouring, mir, m) {
  const buf = s.buf, c = LCOS[tk], sn = LSIN[tk], T = s.T;
  for (let y = py - 15; y <= py + 14; y++) {
    if (y < 0 || y >= OA) continue;
    for (let x = mir ? px - 3 : px - 30; x <= (mir ? px + 30 : px + 3); x++) {
      if (x < 0 || x >= W) continue;
      const dx = mir ? px - x : x - px, dy = y - py;
      const u = dx * c + dy * sn, v = dy * c - dx * sn; // Q8, along the rim from the lip and down the pot
      const uc = u + 2048; // across the pot from its middle
      const au = uc < 0 ? -uc : uc;
      let hw = 2048 - ((v * 2) / 12 | 0); // 8 px at the rim, 6 at the foot
      if (v > 2304) { const e = v - 2304; hw -= (e * e) >> 10; } // the rounded foot
      let r = -1, g = 0, b = 0;
      if (v >= 0 && v <= 3072 && au <= hw) {
        r = 44; g = 44; b = 50;
        if (uc < -hw + 640) { r = 76; g = 76; b = 84; } // the side the light comes from
        else if (uc > hw - 384) { r = 26; g = 26; b = 30; }
        if (v < 320) {
          if (full && au < hw - 300) { const f = tri(x * 37 + T * 5) >> 2; r = MOUTH[m * 3]; g = MOUTH[m * 3 + 1] + f; b = MOUTH[m * 3 + 2] + f; } // the metal in the mouth
          else { r = 104; g = 100; b = 104; }
        } else if (v < 640 && full && au < hw - 300) { r = 170; g = 60; b = 14; } // hot lining under the surface
      }
      if (r < 0 && u >= -8192 && u < -3840 && v >= 896 && v <= 1536) { r = 66; g = 54; b = 44; if (v < 1100) { r = 92; g = 80; b = 66; } } // the shank
      if (r < 0 && u >= -128 && u <= 512 && v >= -256 && v <= 192) { r = pouring ? 255 : 104; g = pouring ? 200 : 100; b = pouring ? 110 : 104; } // the lip
      if (r >= 0) { put(buf, x, y, r, g, b); continue; }
      // the light off the metal on the air above the mouth
      if (full && v < 0 && v >= -1024 && au <= hw) {
        const a = 1024 + v; // 0..1024
        add(buf, x, y, (a * 70) >> 10, (a * 26) >> 10, (a * 6) >> 10);
      }
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const buf = s.buf, own = s.own, tf = s.tf, ph = s.phase, pt = s.pt, T = s.T;
  const w = s.w, tc = s.tc[0];
  // the air, and the grate under the stack
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 3;
      let r = 5, g = 4, b = 4;
      if (y >= OB + SH && ((x % 5) < 2 || y === H - 1)) { r = 30; g = 30; b = 34; }
      buf[q] = r; buf[q + 1] = g; buf[q + 2] = b;
    }
  // where the two flasks are: stepping down a flask's height together
  let yo = 0;
  if (ph === STEP) {
    const u = ((pt << 8) / TSTEP) | 0; // 0..256
    yo = -SH + ((SH * u * u) >> 16);
  }
  const heatA = s.heatA, heatB = s.heatB;
  for (let x = 0; x < W; x++) { heatA[x] = 0; heatB[x] = 0; }
  let fall = 0;
  if (ph === DROP && pt > 20) { fall = ((pt - 20) * (pt - 20)) >> 6; if (fall > FL) fall = FL; }
  if (ph === STEP) {
    const pile = s.pile;
    for (let ly = 1; ly < SH - 1; ly++)
      for (let x = 0; x < W; x++) {
        const q = (ly * W + x) * 3;
        if (pile[q] | pile[q + 1] | pile[q + 2]) put(buf, x, OB + ly, pile[q], pile[q + 1], pile[q + 2]);
      }
  }
  flask(s, OB, yo, s.mtB, ph === STEP ? 0 : s.kB, ph === DROP ? fall + 1 : 0, heatB, 1);
  flask(s, OA, yo, s.mt, 0, 0, heatA, 0);
  if (ph === STEP || !s.kB) flash(s, s.spTB, OB + yo, s.mtB, s.mtl[1]);
  if (ph === HOLD || ph === DROP) flash(s, s.spT, OA, s.mt, s.mtl[0]);
  const m = s.mtl[0];
  // the upper flask's moving metal: the stream down the sprue, the fronts, the gates and jets
  if (ph === POUR && pt >= TDOWN) {
    const wide = s.rate < 150 ? 1 : s.rate < 450 ? 2 : 4;
    const x0 = tc - (wide >> 1) - (wide === 1 ? (T >> 2) & 1 : 0);
    for (let y = OA + 1; y < s.LS; y++)
      for (let x = x0; x < x0 + wide; x++) {
        const i = y * W + x;
        if (own[i] === 1 && tf[i] === EMPTY) hot(buf, x, y, y * 9 - T * 7 + x * 40, m);
      }
    // the front: the row the level is crossing
    if (s.LS > OA + 1) {
      const y = s.LS - 1, b = y * W;
      for (let x = 1; x < W - 1; x++) if (own[b + x] === 1 && tf[b + x] === EMPTY) hot(buf, x, y, x * 23 + T * 5, m);
    }
    for (let j = 0; j < s.n; j++) {
      if (s.LB[j] > s.gb[j] + 1 && s.VB[j] > s.AB[j * (H + 1) + s.LB[j]] * 256) {
        const y = s.LB[j] - 1, b = y * W;
        for (let x = 1; x < W - 1; x++) if (own[b + x] === 2 + j && tf[b + x] === EMPTY) hot(buf, x, y, x * 23 + T * 5, m);
      }
      if (!(s.recv & (1 << j))) continue;
      // metal running along the gate's floor and falling from its mouth
      const sd = s.pside[j], gb = s.gb[j], dir = sd ? 1 : -1;
      for (let x = s.gs[j]; x !== s.gm[j] + dir; x += dir) hot(buf, x, gb, x * 31 - T * 9, m);
      const vx = 70 + (s.rate >> 1);
      let py = gb, lx = s.gm[j], lyy = gb;
      for (let k = 1; k < 64; k++) {
        const nx = s.gm[j] + dir * ((k * vx) >> 8), ny = gb + ((k * k * 36) >> 8);
        let stop = 0;
        for (let yy = py; yy <= ny; yy++) {
          if (yy >= H || nx < 0 || nx >= W) { stop = 1; break; }
          const i = yy * W + nx;
          if (!own[i] || tf[i] !== EMPTY) { stop = 1; break; }
          hot(buf, nx, yy, yy * 17 - T * 11, m);
          lx = nx; lyy = yy;
        }
        if (stop) break;
        py = ny + 1;
      }
      // a long fall splashes
      const fh = lyy - gb;
      if (fh >= 5) {
        let nd = fh / 3 | 0;
        if (nd > 6) nd = 6;
        for (let k = 0; k < nd; k++) {
          const hh = hash(T * 7919 + j * 104729 + k * 613);
          const hx = lx + ((hh & 15) >> 1) - 4, hy = lyy - 1 - (hh >> 6);
          if (hx < 1 || hx >= W - 1 || hy < 0) continue;
          const i = hy * W + hx;
          if (own[i] && tf[i] === EMPTY) put(buf, hx, hy, HOT[m * 4], HOT[m * 4 + 1] - 20, HOT[m * 4 + 2] - 50);
        }
      }
    }
  }
  // gas burning off the wet sand: over the upper flask into the air, between the flasks a little
  if ((ph === POUR || ph === HOLD) && w > 0) {
    flames(s, heatA, OA, OA, 13);
    if (!s.kB) flames(s, heatB, OB, OB, 2);
  }
  // the ladle: down at the start of the pour, tilting as it empties, back and up after
  let ly = -30, tk = 0;
  if (ph === POUR) { ly = pt < TDOWN ? -((TDOWN - pt) >> 1) : 0; tk = s.capT ? ((s.VS * 16) / s.capT) | 0 : 0; }
  else if (ph === STEP && pt > TSTEP - TDOWN) ly = -((TSTEP - pt) >> 1);
  else if (ph === HOLD) { tk = pt < LAG ? 16 : 16 - ((pt - LAG) >> 2); if (tk < 0) tk = 0; ly = pt < LAG ? 0 : -((pt - LAG) >> 2); }
  if (tk > 16) tk = 16;
  const pouring = (ph === POUR && pt >= TDOWN) || (ph === HOLD && pt < LAG);
  if (ly > -16) {
    const mir = tc < 32 ? 1 : 0;
    ladle(s, mir ? tc + 1 : tc - 2, 6 + ly, tk, ph === POUR || pouring, pouring, mir, m);
    if (pouring) {
      const wide = s.rate < 150 ? 1 : s.rate < 450 ? 2 : 3;
      for (let y = 7; y <= OA; y++) {
        const x0 = (mir ? tc : tc - 1) - (wide >> 1);
        for (let x = x0; x < x0 + wide; x++) hot(buf, x, y, y * 13 - T * 9 + x * 50, m);
      }
    }
  }
  // steam, a veil that spreads and fades as it rises
  for (let k = 0; k < NST; k++) {
    if (s.wl[k] <= 0) continue;
    const a = s.wa[k], l = s.wl[k];
    const rr = 1 + ((a * 3) / l | 0), r2 = rr * rr + 1;
    const v = a < 8 ? a * 10 : (((l - a) * 80) / (l - 8)) | 0;
    const cx = s.wx[k] >> 8, cy = s.wy[k] >> 8;
    for (let dy = -rr; dy <= rr; dy++) {
      const y = cy + dy;
      if (y >= OA && !s.wf[k]) continue;
      for (let dx = -rr; dx <= rr; dx++) {
        const d = dx * dx + dy * dy;
        if (d >= r2) continue;
        const c = ((v * (r2 - d)) / r2) | 0;
        add(buf, cx + dx, y, c, c, c + (c >> 3));
      }
    }
  }
  // sparks
  for (let k = 0; k < NSP; k++) {
    if (s.sl[k] <= 0) continue;
    const x = s.sx[k] >> 8, y = s.sy[k] >> 8, l = s.sl[k];
    if (l > 30) add(buf, x, y, 255, 240, 170);
    else if (l > 12) add(buf, x, y, 255, 170, 50);
    else add(buf, x, y, 190, 60, 10);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, buf[o], buf[o + 1], buf[o + 2]);
    }
}
