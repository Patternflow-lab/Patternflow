// ===== Patternflow pattern =====
// Title:   Cabbage Water
// Family:  electrolysis
// Idea:    Graphite leads dipped in red cabbage juice split the water, so acid blooms red round every lead on the plus side and alkali blooms green and yellow round every lead on the minus side, each lead streaming its own bubbles, and where two blooms meet they cancel back into the juice's violet, until the current is turned round and every bloom runs through the whole rainbow to the other end.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 628
// Round:   628
// ===============================
// @matrix 64x128
// @knobs Reversal=-1..1, Electrodes=0..4, Buffer=-1..1, Salt=-1..1
//
// Knob 1: Reversal. How often the battery is turned round. At -1 about every ten minutes, so
// every lead keeps its side and its bloom settles; in the middle every fifteen to forty-five
// seconds, and the old bloom hangs on for a few seconds while the new colour grows inside it, so
// each turn runs through the rainbow from the tip outwards; at 1 about twice a second, so the acid
// and alkali undo each other and every lead keeps only a small core ringed with dark violet.
// Knob 2: Electrodes. How many leads hang in the juice: two at 0, four at 2, six at 4. The jar is
// set up with plus and minus by turns from the left.
// Knob 3: Buffer. What the water holds against a change. At -1 nothing, and the colour runs on
// until a red half and a green half of the jar meet at one dark seam; in the middle tall flames of
// colour stand in the violet; at 1 the buffer swallows most of what a lead makes, and only a small
// hard-edged core stays at each tip.
// Knob 4: Salt. How much salt carries the current. A pinch at -1 makes small cores and a few
// bubbles; at 1 the leads fizz in thick strings and the blooms fill the jar.
//
// The panel is a tall jar of the juice lit from behind, the surface eight LEDs from the top. Each
// lead is a graphite rod hung from above with only its sharpened end bare, swayed from side to
// side and lowered and raised by a slow hand, each lead at its own pace in its own lane. The plus
// side makes acid and oxygen at the tip and the minus side alkali and twice as much hydrogen, so
// the minus leads fizz harder. The bubbles rise in strings, one column each side of the rod. They
// drag a thread of the juice up to the surface, and the juice comes back down a little way out on
// either side, so a bloom stands as a flame with skirts. Acid and alkali are one signed quantity
// on a 32 by 64 grid that spreads to its neighbours, fades slowly back to neutral, and meets
// itself with the other sign as water. Its size becomes a pH through a log table and the pH
// becomes the colour red cabbage turns: red, pink, purple, violet at neutral, blue, teal, green
// and yellow. The violet is the darkest, so a bloom is brighter than the juice round it. Every
// fifteen to forty seconds the hand lifts out a lead whose terminal has another in the juice,
// holds it out for a few seconds, and dips it again anywhere clear of the others, clipped to
// either terminal. The current runs only while both terminals have a lead in the juice.

const W = 64, H = 128, N = W * H;
const GW = 32, GH = 64, NG = GW * GH;
const SG = 4; // the first grid row of juice
const SURF = 8; // the surface, LED row
const TICK = 16667; // 60 ticks a second
const PRE = 1500; // ticks run before the panel opens: twenty-five seconds
const ME = 6; // most leads
const NB = 192; // bubbles

// the knobs' anchors at -1, 0 and 1
const FLA = [36000, 1800, 30]; // ticks between turns of the battery, on average
const SRA = [120, 400, 1100]; // acid or alkali a lead makes a tick
const BRA = [22, 60, 150]; // the chance of an oxygen bubble a tick, of 256; hydrogen twice
const UPA = [40, 70, 120]; // how hard the bubbles drag the juice up, of 256
const BGA = [70, 140, 255]; // the chance a bubble is a big one, of 256
const BFA = [0, 3, 40]; // acid or alkali the buffer swallows in each cell a tick
const DCA = [4096, 640, 320]; // and the share of it the juice takes back, one in so many

// red cabbage from pH 0 to 14
const KEY = [
  210, 0, 36, 236, 12, 52, 240, 24, 80, 222, 30, 118, 176, 28, 146, 124, 24, 146, 86, 20, 124,
  52, 16, 100, 34, 38, 132, 16, 84, 170, 6, 150, 176, 28, 196, 112, 100, 220, 40, 196, 226, 18,
  244, 214, 8,
];

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}

// log2 of a positive integer, Q8, by squaring: the same in integers on both sides
function ilog2(x) {
  let n = 0;
  while (x >>> (n + 1) !== 0) n++;
  let m = n >= 15 ? x >>> (n - 15) : x << (15 - n);
  let r = n << 8;
  for (let b = 128; b > 0; b >>= 1) {
    m = (m * m) >>> 15;
    if (m >= 65536) {
      m >>>= 1;
      r += b;
    }
  }
  return r;
}

// the colours, a sixteenth of a pH apart
const CL = new Uint8Array(225 * 3);
for (let k = 0; k < 14; k++)
  for (let j = 0; j < 16; j++)
    for (let c = 0; c < 3; c++) {
      const a = KEY[k * 3 + c], b = KEY[k * 3 + 3 + c];
      CL[(k * 16 + j) * 3 + c] = a + tdiv((b - a) * j, 16);
    }
for (let c = 0; c < 3; c++) CL[224 * 3 + c] = KEY[42 + c];

// the lamp behind the jar: brightest a little above the middle
const BL = new Uint8Array(N);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = 2 * x - 63, dy = y - 44;
    let g = 255 - ((dx * dx * 14) >> 10) - ((dy * dy * 11) >> 10);
    BL[y * W + x] = g < 112 ? 112 : g;
  }

function newState() {
  return {
    E: new Int32Array(NG), // acid plus, alkali minus
    T: new Int32Array(NG),
    PT: new Int32Array(1024), // how far from neutral, sixteenths of a pH, by size
    F: new Uint8Array(N * 3),
    LX: new Int32Array(ME), // the lead's left column, Q8
    LY: new Int32Array(ME), // its tip, Q8
    LS: new Int32Array(ME), // 0 in the juice, 1 going up, 2 going down, 3 out of the jar
    LO: new Int32Array(ME), // ticks left out of the jar
    LW: new Int32Array(ME), // the terminal it is clipped to, 1 or -1
    CX: new Int32Array(ME), // the middle of its sway, Q8
    AX: new Int32Array(ME), // how far it sways each way, LEDs
    CY: new Int32Array(ME), // the middle of its depth, LEDs
    AY: new Int32Array(ME), // how far it rises and sinks, LEDs
    PX: new Int32Array(ME), // the two phases, Q8 of 4096 to the turn
    PY: new Int32Array(ME),
    VX: new Int32Array(ME), // and how fast they turn
    VY: new Int32Array(ME),
    BX: new Int32Array(NB),
    BY: new Int32Array(NB),
    BV: new Int32Array(NB),
    BS: new Int32Array(NB),
    BA: new Uint8Array(NB),
    FO: new Int32Array(W), // foam along the surface
    init: 0,
    on: 0,
    acc: 0,
    rs: 1,
    tk: 0,
    ne: 0,
    sg: 1,
    fl: 0,
    mv: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

// how far a size of acid or alkali sits from neutral, sixteenths of a pH: a log
function buildPT(PT) {
  const l0 = ilog2(3), span = ilog2(3 + 1023) - l0;
  for (let i = 0; i < 1024; i++) PT[i] = tdiv(112 * (ilog2(3 + i) - l0), span);
}

// a slow path for lead i: a hand sways it from side to side about a middle and lowers and
// raises it, each at its own pace. The jar is first set up with lead i in lane i, plus and
// minus by turns; after that a lead goes back anywhere clear of the others' sway, clipped to
// either terminal so long as both still have a lead.
function place(s, i, free) {
  const ax = 1 + rndi(s, tdiv(28, s.ne) - 2);
  if (!free) {
    const lw = tdiv(56 << 8, s.ne);
    s.CX[i] = (4 << 8) + tdiv(lw * (2 * i + 1), 2);
    s.AX[i] = ax;
    s.LW[i] = i & 1 ? -1 : 1;
  } else {
    let ok = false;
    for (let t = 0; t < 16 && !ok; t++) {
      const c = 4 + ax + rndi(s, 55 - 2 * ax);
      ok = true;
      for (let j = 0; j < s.ne; j++) if (j !== i && iabs((s.CX[j] >> 8) - c) < ax + s.AX[j] + 5) ok = false;
      if (ok) {
        s.CX[i] = c << 8;
        s.AX[i] = ax;
      }
    }
    let pos = 0, neg = 0;
    for (let j = 0; j < s.ne; j++)
      if (j !== i) {
        if (s.LW[j] > 0) pos++;
        else neg++;
      }
    s.LW[i] = pos === 0 ? 1 : neg === 0 ? -1 : rndi(s, 2) ? 1 : -1;
  }
  s.CY[i] = 64 + rndi(s, 34);
  s.AY[i] = 12 + rndi(s, 14);
  s.PX[i] = rndi(s, 4096) << 8;
  s.PY[i] = rndi(s, 4096) << 8;
  s.VX[i] = 100 + rndi(s, 200);
  s.VY[i] = 200 + rndi(s, 300);
}
const pathX = (s, i) => s.CX[i] + s.AX[i] * (SIN[s.PX[i] >> 8] >> 6);
const pathY = (s, i) => (s.CY[i] << 8) + s.AY[i] * (SIN[s.PY[i] >> 8] >> 6);

function layout(s) {
  for (let i = 0; i < s.ne; i++) {
    place(s, i, 0);
    s.LX[i] = pathX(s, i);
    s.LY[i] = pathY(s, i);
    s.LS[i] = 0;
  }
}

function spare(s, i) {
  for (let j = 0; j < s.ne; j++) if (j !== i && s.LW[j] === s.LW[i]) return true;
  return false;
}

function tick(s) {
  const E = s.E, T = s.T;
  // the battery
  const I = at3(FLA, s.k1);
  if (s.fl > I + (I >> 1)) s.fl = rndi(s, I);
  if (s.fl > 0) s.fl--;
  else {
    s.sg = -s.sg;
    s.fl = (I >> 1) + rndi(s, I);
  }
  // now and then a lead is lifted out and dipped again elsewhere
  if (s.mv > 0) s.mv--;
  else {
    let busy = false;
    for (let i = 0; i < s.ne; i++) if (s.LS[i] !== 0) busy = true;
    if (!busy) {
      // the hand takes a lead whose terminal keeps another in the juice, when there is one
      let n = 0;
      for (let i = 0; i < s.ne; i++) if (spare(s, i)) n++;
      let k = rndi(s, n > 0 ? n : s.ne);
      for (let i = 0; i < s.ne; i++)
        if (n === 0 || spare(s, i)) {
          if (k === 0) {
            s.LS[i] = 1;
            break;
          }
          k--;
        }
    }
    s.mv = 900 + rndi(s, 1500);
  }
  const S = at3(SRA, s.k4), br = at3(BRA, s.k4), up = at3(UPA, s.k4), big = at3(BGA, s.k4);
  const bf = at3(BFA, s.k3), dec = at3(DCA, s.k3);
  for (let i = 0; i < s.ne; i++) {
    s.PX[i] = (s.PX[i] + s.VX[i]) & 0xfffff;
    s.PY[i] = (s.PY[i] + s.VY[i]) & 0xfffff;
    if (s.LS[i] === 1) {
      s.LY[i] -= 150;
      if (s.LY[i] < -512) {
        s.LS[i] = 3;
        s.LO[i] = 240 + rndi(s, 900);
      }
    } else if (s.LS[i] === 3) {
      if (--s.LO[i] <= 0) {
        place(s, i, 1);
        s.LX[i] = pathX(s, i);
        s.LS[i] = 2;
      }
    } else {
      const py = pathY(s, i);
      s.LX[i] = pathX(s, i);
      if (s.LS[i] === 0) s.LY[i] = py;
      else {
        s.LY[i] += 120;
        if (s.LY[i] >= py) {
          s.LY[i] = py;
          s.LS[i] = 0;
        }
      }
    }
  }
  // the current runs only while both terminals have a lead in the juice
  let pos = 0, neg = 0;
  for (let i = 0; i < s.ne; i++)
    if (s.LY[i] >> 8 >= SURF + 3) {
      if (s.LW[i] > 0) pos++;
      else neg++;
    }
  s.on = pos > 0 && neg > 0 ? 1 : 0;
  for (let i = 0; i < s.ne && s.on; i++) {
    const ty = s.LY[i] >> 8, lx = s.LX[i] >> 8;
    if (ty < SURF + 3) continue;
    const q = s.LW[i] * s.sg; // 1 makes acid and oxygen, -1 alkali and hydrogen
    const gx = (lx + 1) >> 1, gy = ty >> 1;
    E[gy * GW + gx] += q * S;
    E[(gy - 1) * GW + gx] += q * (S >> 1);
    // bubbles off the bare tip
    let r = q < 0 ? br * 2 : br;
    while (r > 0) {
      if (rndi(s, 256) < r) {
        let b = -1;
        for (let k = 0; k < NB; k++)
          if (!s.BA[k]) {
            b = k;
            break;
          }
        if (b >= 0) {
          s.BA[b] = 1;
          s.BS[b] = rndi(s, 256) < big ? 1 : 0;
          const sd = rndi(s, 2);
          s.BX[b] = s.BS[b] ? (sd ? lx + 2 : lx - 2) : sd ? lx + 2 : lx - 1;
          s.BY[b] = (ty - rndi(s, 3)) << 8;
          s.BV[b] = 60 + rndi(s, 60);
          if (s.BS[b]) s.BV[b] += 30;
        }
      }
      r -= 256;
    }
  }
  // spread to the neighbours, faster along the surface, and fade back to neutral
  for (let gy = SG; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      const i = gy * GW + gx, c = E[i];
      const l = gx > 0 ? E[i - 1] : c, rr = gx < GW - 1 ? E[i + 1] : c;
      const u = gy > SG ? E[i - GW] : c, d = gy < GH - 1 ? E[i + GW] : c;
      let n = c + tdiv(l + rr + u + d - 4 * c, 16);
      if (gy <= SG + 1) n += tdiv(l + rr - 2 * c, 4);
      n -= tdiv(n, dec);
      T[i] = n > bf ? n - bf : n < -bf ? n + bf : 0;
    }
  s.E = T;
  s.T = E;
  // the bubbles drag a thread of juice up from each working tip
  const F = s.E;
  for (let i = 0; i < s.ne && s.on; i++) {
    const ty = s.LY[i] >> 8;
    if (ty < SURF + 3) continue;
    const gx = ((s.LX[i] >> 8) + 1) >> 1, gt = (ty >> 1) - 1;
    for (let c = -1; c <= 1; c++) {
      const x = gx + c;
      if (x < 0 || x >= GW) continue;
      const a = c === 0 ? up : up >> 1;
      for (let gy = SG; gy < gt; gy++) {
        const k = gy * GW + x;
        F[k] += tdiv((F[k + GW] - F[k]) * a, 256);
      }
    }
  }
  // and it comes back down a little way out on either side
  for (let i = 0; i < s.ne && s.on; i++) {
    if (s.LY[i] >> 8 < SURF + 3) continue;
    const gx = ((s.LX[i] >> 8) + 1) >> 1, dn = up >> 2;
    for (let c = 3; c <= 6; c++)
      for (let sd = -1; sd <= 1; sd += 2) {
        const x = gx + sd * c;
        if (x < 0 || x >= GW) continue;
        for (let gy = GH - 1; gy > SG; gy--) {
          const k = gy * GW + x;
          F[k] += tdiv((F[k - GW] - F[k]) * dn, 256);
        }
      }
  }
  // bubbles rise and burst into foam
  for (let b = 0; b < NB; b++) {
    if (!s.BA[b]) continue;
    s.BY[b] -= s.BV[b];
    if (s.BY[b] < SURF << 8) {
      s.BA[b] = 0;
      const x = s.BX[b];
      if (x >= 0 && x < W) s.FO[x] = s.FO[x] + 26 > 255 ? 255 : s.FO[x] + 26;
    }
  }
  for (let x = 0; x < W; x++) if (s.FO[x] > 0) s.FO[x] -= (s.FO[x] >> 7) + 1;
  s.tk++;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const ne = 2 + ((s.k2 + 128) >> 8);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.ne = ne;
    buildPT(s.PT);
    layout(s);
    const I = at3(FLA, s.k1);
    s.fl = (I >> 1) + rndi(s, I);
    s.mv = PRE + 600 + rndi(s, 1800);
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  if (ne !== s.ne) {
    s.ne = ne;
    layout(s);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a grid row read at panel column x, four times over: a quarter of the way to the neighbour
function wide(E, r, x) {
  const k = x >> 1, c = E[r + k];
  if (x & 1) return 3 * c + (k < GW - 1 ? E[r + k + 1] : c);
  return (k > 0 ? E[r + k - 1] : c) + 3 * c;
}

// add white light to a bubble in column x, one LED wide or two, its top at y, Q8; it is
// shared between the two rows it straddles so it rises smoothly, and stays in its column
function pearl(F, x, y, v, wd) {
  const iy = y >> 8, fy = y & 255;
  for (let j = 0; j < 2; j++) {
    const yy = iy + j;
    if (yy < SURF || yy >= H) continue;
    const w = ((j ? fy : 256 - fy) * v) >> 8;
    for (let i = 0; i < wd; i++) {
      const xx = x + i;
      if (xx < 0 || xx >= W) continue;
      const o = (yy * W + xx) * 3;
      const r = F[o] + w, g = F[o + 1] + w, bb = F[o + 2] + w + (w >> 4);
      F[o] = r > 255 ? 255 : r;
      F[o + 1] = g > 255 ? 255 : g;
      F[o + 2] = bb > 255 ? 255 : bb;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let p = 0; p < N; p++) display.setPixel(p & 63, p >> 6, 0, 0, 0);
    return;
  }
  const E = s.E, F = s.F, PT = s.PT;
  // the air over the jar
  for (let y = 0; y < SURF; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      F[o] = 7;
      F[o + 1] = 6;
      F[o + 2] = 11;
    }
  // the juice, its colour by pH, lit from behind
  for (let y = SURF; y < H; y++) {
    const half = (2 * y - 1) >> 2;
    const g0 = half < SG ? SG : half, g1 = half + 1 > GH - 1 ? GH - 1 : half + 1 < SG ? SG : half + 1;
    const w1 = y & 1 ? 1 : 3, w0 = 4 - w1;
    const r0 = g0 * GW, r1 = g1 * GW;
    for (let x = 0; x < W; x++) {
      const v = w0 * wide(E, r0, x) + w1 * wide(E, r1, x);
      let a = iabs(v) >> 8;
      if (a > 1023) a = 1023;
      const ph = v > 0 ? 112 - PT[a] : 112 + PT[a];
      const p = y * W + x, o = p * 3, c = ph * 3, l = BL[p];
      let rr = (CL[c] * l) >> 8, gg = (CL[c + 1] * l) >> 8, bb = (CL[c + 2] * l) >> 8;
      if (y === SURF) {
        rr += 40;
        gg += 40;
        bb += 46;
      }
      F[o] = rr > 255 ? 255 : rr;
      F[o + 1] = gg > 255 ? 255 : gg;
      F[o + 2] = bb > 255 ? 255 : bb;
    }
  }
  // foam on the surface
  for (let x = 0; x < W; x++) {
    const f = s.FO[x];
    if (f === 0) continue;
    let o = ((SURF - 1) * W + x) * 3;
    F[o] = 7 + ((f * 190) >> 8);
    F[o + 1] = 6 + ((f * 190) >> 8);
    F[o + 2] = 11 + ((f * 200) >> 8);
    if (f > 140) {
      o = ((SURF - 2) * W + x) * 3;
      const g = f - 140;
      F[o] = 7 + ((g * 170) >> 8);
      F[o + 1] = 6 + ((g * 170) >> 8);
      F[o + 2] = 11 + ((g * 180) >> 8);
    }
  }
  // bubbles
  for (let b = 0; b < NB; b++) {
    if (!s.BA[b]) continue;
    if (s.BS[b]) pearl(F, s.BX[b], s.BY[b], 210, 2);
    else pearl(F, s.BX[b], s.BY[b], 190, 1);
  }
  // the leads, graphite rods with the juice in front of them below the surface
  for (let i = 0; i < s.ne; i++) {
    const ty = s.LY[i] >> 8, x = s.LX[i] >> 8;
    for (let y = 0; y <= ty && y < H; y++) {
      for (let c = 0; c < 2; c++) {
        if (y >= ty - 1 && c === 1) continue;
        const o = (y * W + x + c) * 3;
        const base = c ? 54 : 24;
        if (y < SURF) {
          F[o] = base;
          F[o + 1] = base;
          F[o + 2] = base + 6;
        } else {
          F[o] = base + (F[o] >> 2);
          F[o + 1] = base + (F[o + 1] >> 2);
          F[o + 2] = base + 6 + (F[o + 2] >> 2);
        }
      }
    }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
