// ===== Patternflow pattern =====
// Title:   Cotton Candy
// Family:  cottoncandy
// Idea:    Sugar melted in a spinning head is flung out through fine holes and freezes in flight into threads finer than a hair, which settle round the bowl's wall as a web that billows up in the head's own wind, until a paper cone swept round the rim gathers the web into a cloud, layer on layer in the colour of each scoop.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 548; the cotton candy machine (William Morrison and John C. Wharton, patented 1899), in which a heated head spinning thousands of times a minute throws molten sugar through fine holes and the jets stretch and set into glassy fibres before they reach the bowl
// Round:   548
// ===============================
// @matrix 64x128
// @knobs Floss=-1..1, Bags=0..4, Cone=-1..1, Damp=-1..1
//
// Knob 1: Floss. How fine the threads come off the head. At -1 three thick strands fly, bright all the way to the wall, the web on the wall stays low and the cloud comes out small and dense; at the opening six threads spiral out; at 1 nine threads so fine they go to mist before they reach the wall, the web stands high and the cloud swells to fill the panel's width.
// Knob 2: Bags. How many bags the seller keeps hung on the rail, none to four. At 0 the rail stays bare: every cloud goes to whoever is waiting, or behind the counter when nobody is. Otherwise the rail opens with that many bags, at the opening two. Someone who has waited a while with no cloud held out buys one off it, and a finished cloud goes back into a gap when nobody is waiting, or on the toss of a coin when someone is.
// Knob 3: Cone. How the cone is worked. At -1 it is swept slowly round the rim and held low, and the cloud comes out a wide flat cushion with big lumps; at the opening it goes round about every four seconds and comes out round; at 1 it is swept fast and lifted as it fills, and the cloud stands up as a tall twisted tower.
// Knob 4: Damp. The night air. At -1 it is dry: the floss stays fine and scatters the light, so every cloud comes out pale, nearly white, the web stands lofty on the wall and loose wisps lift off the rim and float away. At 1 it is damp: the floss takes up water and collapses, the clouds come out smaller, deeper in colour and glossy with the light showing through them, and nothing floats off.
//
// The picture. A stall at a night fair under a striped awning, with bagged
// clouds hanging from a rail and dim fair lights behind. On a red and white
// cart stands the machine: a wide steel bowl with the head turning in the
// middle, its heater glowing orange through the slots. Sugar melts in the head
// and is thrown out through fine holes; the jets set as they fly, and because
// the holes go round with the head they trail behind it in spiral arms that
// turn. The threads settle on the bowl's wall in a web that the head's own
// wind carries round and heaps up above the rim, coloured by the sugars that
// went in. A paper cone swept round the rim gathers the web as it passes, and
// the cloud on it grows as the cube root of what it holds, so it is soon big
// and then fills slowly. A cloud takes one to five sugars, a scoop at a time,
// so the threads change colour every few seconds and the cloud takes each new
// one on in a band: its oldest floss shows at the bottom and the newest at the
// top, twisted round in soft patches.
//
// The motion. A cloud is finished in about twenty seconds. It is held up over
// the bowl and turned in the light while the next cone goes down, then handed
// to the person at the front of the queue, who carries it off over their head
// while the rest move up, or bagged and hung in a gap on the rail. People walk
// up to the cart now and then and wait their turn, and one who has waited a
// little while with no cloud coming buys a bag off the rail instead. Each
// cloud is a little different in size, shape and place, and each takes its
// own sugars in its own order.
//
// The device twin, cotton-candy.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds, the stall's own randomness comes from one xorshift generator seeded by one 32-bit draw, and every draw is taken in the same order on both sides.

const W = 64, H = 128, NPX = W * H;
const TICK = 16667; // the machine runs 60 ticks a second
const NB = 64; // bins of floss round the bowl
const NL = 12; // layers a cloud keeps the colour of
const NR = 4; // places for a bag on the rail
const NFW = 12; // flyaways
const NQ = 4; // people waiting
const SLOT = [31, 12, 51, 22]; // where they stand, the next served in the middle
// hair or hat, and coat
const HR = [40, 14, 128, 150, 30, 172], HG = [26, 12, 96, 30, 50, 164], HB = [18, 14, 44, 30, 120, 156];
const CR = [26, 24, 52, 36, 60], CG = [30, 40, 22, 36, 46], CB = [48, 30, 28, 40, 24];
const BX = 32, BY = 98, RX = 29, RY = 8; // the bowl's rim
const HY = 96; // the head's middle
const FY0 = 88, FY1 = 108; // the rows the bowl's front can cover
const TARGET = 400000; // a full cloud, Q8
const CLIP = 106; // nothing drawn above the bowl reaches below this row
// the sugars: pink, blue, vanilla, lavender, lemon, mint
const SR = [255, 95, 246, 186, 250, 104], SG = [112, 166, 240, 126, 222, 230], SB = [186, 255, 232, 255, 86, 170];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash32(x) {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}
// two 64 x 64 noise tiles that wrap: fine for fibres, coarse for lumps
function tile(seed, passes) {
  let a = new Int32Array(4096), b = new Int32Array(4096);
  for (let i = 0; i < 4096; i++) a[i] = hash32((Math.imul(i, 0x9e3779b1) + seed) >>> 0) >>> 24;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      let s = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += a[((y + j) & 63) * 64 + ((x + i) & 63)];
      b[y * 64 + x] = idiv(s, 9);
    }
    const t = a; a = b; b = t;
  }
  let lo = 255, hi = 0;
  for (let i = 0; i < 4096; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; }
  const out = new Uint8Array(4096);
  for (let i = 0; i < 4096; i++) out[i] = idiv((a[i] - lo) * 255, hi > lo ? hi - lo : 1);
  return out;
}
const NF = tile(17, 1), NC = tile(91, 5), NX = tile(53, 18);
// where each column meets the rim: its angle on the front half, and the rim's
// height there in Q4, for the back and the front
const RA = new Int32Array(W), RH = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const want = idiv((2 * x + 1 - 2 * BX) * 8192, RX);
  let best = 0, bd = 1 << 30;
  for (let a = 0; a <= 512; a++) { const d = cosq(a) - want, ad = d < 0 ? -d : d; if (ad < bd) { bd = ad; best = a; } }
  RA[x] = want > 16384 || want < -16384 ? -1 : best;
  RH[x] = (RY * sinq(best)) >> 10;
}

// the cube root of i / 256, Q8: a cloud's size goes as the cube root of what it holds
const CB3 = new Int32Array(257);
for (let i = 0; i <= 256; i++) { let r = 0; while ((r + 1) * (r + 1) * (r + 1) <= i * 65536) r++; CB3[i] = r; }

function newState() {
  return {
    init: 0, acc: 0, tick: 0, rng: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    head: 0, ringRot: 0,
    f: new Int32Array(NB), fc: new Uint8Array(NB), // floss on the wall, Q8, and the sugar it came from
    tr: 0, tg: 0, tb: 0, // the threads' colour, Q8
    pal: new Int32Array(6), np: 3, cur: 0, scoopT: 0, pi: 0,
    ph: 0, pt: 0, al: 0, m: 0, tgt: TARGET, ox: 0, or: 8, sh: 0, sw: 1000, hx: 32, hy: 56, psh: 0, phx: 32, phy: 56, cx: 0, cy: 0, lift: 0, seedX: 0, seedY: 0,
    hist: new Uint8Array(NL), nh: 0,
    pon: 0, pgo: 0, pt2: 0, px: 0, py: 0, pR: 0, pspin: 0, pnh: 1, psx: 0, psy: 0, phist: new Uint8Array(NL),
    rk: new Uint8Array(NR * NL), rn: new Int32Array(NR), rs: new Int32Array(NR), pslot: 0, pbag: 0, qw: 0,
    qn: 0, qx: new Int32Array(NQ + 1), qr: new Int32Array(NQ + 1), qh: new Int32Array(NQ + 1), qc: new Int32Array(NQ + 1), qk: new Int32Array(NQ + 1), lv: 0,
    wx: new Int32Array(NFW), wy: new Int32Array(NFW), wv: new Int32Array(NFW), wl: new Int32Array(NFW), wc: new Uint8Array(NFW),
    AR: new Int32Array(6), AG: new Int32Array(6), AB: new Int32Array(6), opq: 256, // the sugars as the air leaves them
    BG: null, FMA: null, FMC: null, DB: null, CB: null, DF: null, CF: null, I: null, FB: null,
  };
}

function xr(s) {
  let x = s.rng;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  s.rng = x;
  return x;
}
const xri = (s, n) => ((xr(s) >>> 16) * n) >>> 16;

// the painted stall, the cart and the bowl, which never change
function buildStatic(s) {
  const BG = new Uint8Array(NPX * 3), FMA = new Uint8Array(W * (FY1 - FY0)), FMC = new Uint8Array(W * (FY1 - FY0) * 3);
  const BK = [8, 34, 6, 60, 26, 18, 53, 26, 7, 18, 34, 58, 41, 54, 5, 46, 18, 50, 13, 66, 5, 16, 40, 30, 57, 60, 6, 52, 36, 12, 27, 44, 4, 26, 26, 56];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = (y * W + x) * 3;
    let r = 6 + (y >> 4), g = 4 + (y >> 5), b = 16 + idiv(y, 10);
    for (let k = 0; k < 36; k += 6) {
      const dx = x - BK[k], dy = y - BK[k + 1], rr = BK[k + 2] * BK[k + 2], d2 = dx * dx + dy * dy;
      if (d2 < rr) { const a = idiv((rr - d2) * 256, rr); r += (BK[k + 3] * a) >> 8; g += (BK[k + 4] * a) >> 8; b += (BK[k + 5] * a) >> 8; }
    }
    // the awning: red and cream stripes ending in scallops, lit from below
    const sx = 2 * (x & 7) - 7, edge = 8 + idiv(49 - sx * sx, 14);
    if (y < edge) {
      const red = ((x >> 3) & 1) === 0, sh = 120 + y * 12;
      r = red ? (150 * sh) >> 8 : (196 * sh) >> 8; g = red ? (26 * sh) >> 8 : (172 * sh) >> 8; b = red ? (36 * sh) >> 8 : (140 * sh) >> 8;
    } else if (y === edge) { r >>= 1; g >>= 1; b >>= 1; }
    // the cart: a counter and a striped front
    if (y >= 106) {
      if (y < 108) { r = 150; g = 146; b = 150; }
      else {
        const red = (((x + 2) / 6) | 0) % 2 === 0, sh = 256 - (y - 108) * 5;
        r = red ? (170 * sh) >> 8 : (200 * sh) >> 8; g = red ? (28 * sh) >> 8 : (188 * sh) >> 8; b = red ? (40 * sh) >> 8 : (170 * sh) >> 8;
      }
    }
    // inside the bowl: steel, the far wall lit, a warm glow round the head
    const ex = 2 * x + 1 - 2 * BX, ey = 2 * y + 1 - 2 * BY;
    const e = idiv(ex * ex * 4096, 4 * RX * RX) + idiv(ey * ey * 4096, 4 * RY * RY);
    if (e < 4096) {
      const back = ey < 0 ? idiv(-ey * 40, 2 * RY) : 0;
      r = 20 + back; g = 21 + back; b = 26 + back;
      const hx = x - BX, hy = (y - HY) * 3, hd = hx * hx + hy * hy;
      if (hd < 200) { const a = idiv((200 - hd) * 256, 200); r += (50 * a) >> 8; g += (16 * a) >> 8; }
    }
    if (e >= 3500 && e < 4700 && ey < 0) { r = 120; g = 124; b = 134; }
    BG[p] = r > 255 ? 255 : r; BG[p + 1] = g > 255 ? 255 : g; BG[p + 2] = b > 255 ? 255 : b;
    // the bowl's front: its rim and the steel wall under it, drawn over everything
    if (y >= FY0 && y < FY1) {
      const q = (y - FY0) * W + x;
      let a = 0, cr = 0, cg = 0, cb = 0;
      if (e >= 3500 && e < 4700 && ey >= 0) { a = 255; cr = 200; cg = 204; cb = 214; }
      else if (ey >= 0 && e >= 4700) {
        const half = 29 - ((y - BY) * 3 >> 3);
        const dx = x - BX;
        if (dx >= -half && dx < half && y < 106) {
          const hl = dx + 9, sh = 150 - (hl < 0 ? -hl : hl) * 5;
          const v = sh < 50 ? 50 : sh;
          a = 255; cr = v; cg = v + 4; cb = v + 12;
        }
      }
      FMA[q] = a; FMC[q * 3] = cr; FMC[q * 3 + 1] = cg; FMC[q * 3 + 2] = cb;
    }
  }
  s.BG = BG; s.FMA = FMA; s.FMC = FMC;
}

// a new palette for the next cloud: one to five sugars in a random order
function newPalette(s) {
  const n = 1 + xri(s, 5);
  for (let i = 0; i < 6; i++) s.pal[i] = i;
  for (let i = 5; i > 0; i--) { const j = xri(s, i + 1); const t = s.pal[i]; s.pal[i] = s.pal[j]; s.pal[j] = t; }
  s.np = n > 5 ? 5 : n;
  s.pi = 0;
  s.cur = s.pal[0];
  s.scoopT = 150 + xri(s, 150);
}

function newCloud(s) {
  s.ph = 0; s.pt = 0; s.m = 0; s.nh = 0; s.lift = 0;
  s.al = xri(s, 1024) << 8;
  s.seedX = xri(s, 64); s.seedY = xri(s, 64);
  s.tgt = TARGET - xri(s, (TARGET * 9) >> 5);
  // each order a little different: where round the bowl, how far out, what shape, how fast, where it is shown
  s.ox = xri(s, 13) - 6; s.or = 6 + xri(s, 7); s.sh = xri(s, 101) - 50; s.sw = 800 + xri(s, 400);
  s.hx = 22 + xri(s, 21); s.hy = 52 + xri(s, 9);
  newPalette(s);
}

// the cloud just made goes into its bag in the gap on the rail
function fill(s) {
  const r = s.pslot;
  s.rn[r] = s.pnh;
  s.rs[r] = (s.psx << 6) | s.psy;
  for (let i = 0; i < NL; i++) s.rk[r * NL + i] = s.phist[i];
  s.pon = 0;
}
// the one at the front takes what is held out and walks off; the rest move up
function handOver(s) {
  const L = NQ;
  s.qx[L] = s.qx[0]; s.qr[L] = s.qr[0]; s.qh[L] = s.qh[0]; s.qc[L] = s.qc[0]; s.qk[L] = s.qk[0];
  s.lv = s.qx[0] < (BX << 8) ? -1 : 1;
  for (let i = 0; i < NQ - 1; i++) { s.qx[i] = s.qx[i + 1]; s.qr[i] = s.qr[i + 1]; s.qh[i] = s.qh[i + 1]; s.qc[i] = s.qc[i + 1]; s.qk[i] = s.qk[i + 1]; }
  s.qn--;
  s.pgo = 2; s.pt2 = 0;
}
const bagX = (r) => 8 + r * 16;

function tick(s) {
  s.tick++;
  // the head turns; the threads come off it in the current sugar
  s.head = (s.head + 9) & 0x3ffff;
  s.ringRot = (s.ringRot + 546) & 0x3ffff;
  const c = s.cur;
  s.tr += ((SR[c] << 8) - s.tr) >> 5; s.tg += ((SG[c] << 8) - s.tg) >> 5; s.tb += ((SB[c] << 8) - s.tb) >> 5;
  // a new scoop of sugar every few seconds
  if (--s.scoopT <= 0) {
    s.pi = s.np > 1 ? (s.pi + 1 + xri(s, s.np - 1)) % s.np : 0;
    s.cur = s.pal[s.pi];
    s.scoopT = 150 + xri(s, 200);
  }
  // floss settles on the wall all round, unevenly where the head's wind drifts it
  for (let b = 0; b < NB; b++) {
    const w = 3 + ((sinq((b << 4) * 3 + (s.tick >> 2)) + 16384) >> 13);
    const f = s.f[b] + w;
    if (w > 0 && f > 0) s.fc[b] = xri(s, f) < w * 4 ? c : s.fc[b];
    s.f[b] = f > 4800 ? 4800 : f;
  }
  // the cone
  s.pt++;
  const rimY = (al) => (BY << 8) + ((RY * sinq(al >> 8)) >> 6);
  const R = cloudR(s);
  if (s.ph === 0) {
    // a bare cone comes down to the rim
    const tx = ((BX + s.ox) << 8) + ((s.or * cosq(s.al >> 8)) >> 6), ty = rimY(s.al) - 1024;
    s.cx += (tx - s.cx) >> 3; s.cy += (ty - s.cy) >> 3;
    if (s.pt > 60) { s.ph = 1; s.pt = 0; }
  } else if (s.ph === 1) {
    // swept round the rim, it gathers the floss it passes
    const sweep = s.sw + ((s.k3 * 600) >> 8);
    s.al = (s.al - sweep - ((sinq((s.pt * 5) & 1023) * 500) >> 14)) & 0x3ffff;
    const bi = ((((s.al >> 8) - (s.ringRot >> 8)) & 1023) >> 4);
    for (let j = -3; j <= 3; j++) {
      const k = (bi + j) & 63;
      const take = (s.f[k] * (j === 0 ? 24 : 12)) >> 8;
      s.f[k] -= take;
      s.m += take;
      // each twelfth of a cloud keeps the sugar it was made of
      const nh = idiv((s.m >> 4) * NL, s.tgt >> 4);
      while (s.nh < NL && s.nh <= nh) s.hist[s.nh++] = s.fc[k];
    }
    if (s.k3 > 0) s.lift = ((s.m >> 12) * s.k3) >> 8;
    const tx = ((BX + s.ox) << 8) + ((s.or * cosq(s.al >> 8)) >> 6);
    const ty = rimY(s.al) - R - (s.lift << 4);
    s.cx += (tx - s.cx) >> 3; s.cy += (ty - s.cy) >> 3;
    if (s.m >= s.tgt || s.pt > 2400) {
      // done: it is held up to be seen, and the next cone goes down
      if (s.pon) { if (s.pgo === 1) fill(s); else s.pon = 0; }
      s.pon = 1; s.pt2 = 0; s.pgo = 0; s.pbag = 0; s.px = s.cx; s.py = s.cy; s.pR = R; s.pspin = 0; s.pnh = s.nh < 1 ? 1 : s.nh;
      s.psx = s.seedX; s.psy = s.seedY; s.psh = s.sh; s.phx = s.hx; s.phy = s.hy;
      for (let i = 0; i < NL; i++) s.phist[i] = s.hist[i];
      newCloud(s);
      s.cx = ((BX + s.ox) << 8) + ((s.or * cosq(s.al >> 8)) >> 6); s.cy = -4096;
    }
  }
  // bags on the rail, and the most the seller keeps there
  let bags = 0, gap = -1;
  for (let r = NR - 1; r >= 0; r--) { if (s.rn[r]) bags++; else gap = r; }
  const keep = s.k2 >> 8;
  // the cloud just made: turned in the light over the bowl until the next is
  // more than half made, then handed over and carried off, bagged and hung in
  // a gap on the rail, or put down behind the counter
  if (s.pon) {
    s.pt2++;
    if (s.pgo === 0) {
      s.px += ((s.phx << 8) - s.px) >> 4; s.py += ((s.phy << 8) - s.py) >> 4;
      s.pspin += 6;
      if (s.pt2 > 150 && s.m * 20 > s.tgt * 12) {
        if (s.qn > 0 && (bags >= keep || xri(s, 2) > 0)) handOver(s);
        else if (bags < keep) { s.pgo = 1; s.pt2 = 0; s.pslot = gap; }
        else { s.pgo = 3; s.pt2 = 0; }
      }
    } else if (s.pgo === 1) {
      s.px += ((bagX(s.pslot) << 8) - s.px) >> 3; s.py += ((31 << 8) - s.py) >> 3; s.pR += (1984 - s.pR) >> 3;
      if (s.pt2 >= 70) fill(s);
    } else if (s.pgo === 3) {
      s.py += 40 + s.pt2 * 4;
      if (s.py > (CLIP + 40) << 8) s.pon = 0;
    } else {
      // carried off over the head of the one who bought it
      s.qx[NQ] += s.lv * (90 + s.pt2 * 2);
      s.px += (s.qx[NQ] - s.px) >> 3; s.py += (((s.qh[NQ] - 26) << 8) - s.py) >> 3;
      if (s.qx[NQ] < -(40 << 8) || s.qx[NQ] > (W + 40) << 8) { s.pon = 0; s.lv = 0; }
    }
  }
  // people come up to the cart now and then and wait their turn
  if (s.qn < NQ && xri(s, 10000) < 12) {
    const i = s.qn++;
    s.qx[i] = xri(s, 2) ? -(12 << 8) : (W + 12) << 8;
    s.qr[i] = 5 + xri(s, 4); s.qh[i] = 104 + xri(s, 12); s.qc[i] = xri(s, 6); s.qk[i] = xri(s, 5);
  }
  for (let i = 0; i < s.qn; i++) s.qx[i] += ((SLOT[i] << 8) - s.qx[i]) >> 5;
  // one who has waited a while with nothing held out buys a bag off the rail
  if (!s.pon && s.qn > 0 && bags > 0 && s.qx[0] > ((SLOT[0] - 2) << 8) && s.qx[0] < ((SLOT[0] + 2) << 8)) {
    if (++s.qw > 360) {
      let r = xri(s, NR);
      while (!s.rn[r]) r = (r + 1) & (NR - 1);
      s.pon = 1; s.pbag = 1; s.pspin = 0; s.pR = 1984;
      s.px = bagX(r) << 8; s.py = 31 << 8;
      s.pnh = s.rn[r]; s.psx = s.rs[r] >> 6; s.psy = s.rs[r] & 63;
      for (let i = 0; i < NL; i++) s.phist[i] = s.rk[r * NL + i];
      s.rn[r] = 0;
      s.qw = 0;
      handOver(s);
    }
  } else s.qw = 0;
  // flyaways: dry floss lifts off the rim and floats up
  const dry = 40 - ((s.k4 * 40) >> 8);
  if (xri(s, 1000) < dry) {
    for (let k = 0; k < NFW; k++) if (s.wl[k] <= 0) {
      const a = xri(s, 512) + 512;
      s.wx[k] = (BX << 8) + ((RX * cosq(a)) >> 6);
      s.wy[k] = (BY << 8) + ((RY * sinq(a)) >> 6) - 1024;
      s.wv[k] = 40 + xri(s, 60); s.wl[k] = 200 + xri(s, 200); s.wc[k] = s.fc[xri(s, 64)];
      break;
    }
  }
  for (let k = 0; k < NFW; k++) if (s.wl[k] > 0) {
    s.wl[k]--;
    s.wy[k] -= s.wv[k];
    s.wx[k] += sinq(((s.wl[k] * 7) + k * 100) & 1023) >> 9;
  }
}

// the cloud's radius, Q8: it grows with what it has gathered, fluffier for
// finer floss, smaller in damp air
function cloudR(s) {
  const loft = 256 + ((s.k1 * 80) >> 8) - (s.k4 > 0 ? (s.k4 * 60) >> 8 : 0);
  let i = idiv(s.m * 16, TARGET >> 4);
  i = i > 256 ? 256 : i;
  return (((6144 * CB3[i]) >> 8) * loft) >> 8;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rng = (rnd32() | 1) >>> 0;
    buildStatic(s);
    s.DB = new Uint8Array(NPX); s.CB = new Uint8Array(NPX); s.DF = new Uint8Array(NPX); s.CF = new Uint8Array(NPX);
    s.I = new Uint8Array(NPX); s.FB = new Uint8Array(NPX * 3);
    s.head = xri(s, 0x3ffff);
    for (let r = 0; r < NR; r++) {
      newPalette(s);
      s.rn[r] = r < s.k2 >> 8 ? NL : 0;
      s.rs[r] = xri(s, 4096);
      for (let i = 0; i < NL; i++) s.rk[r * NL + i] = s.pal[(i * s.np) / NL | 0];
    }
    newCloud(s);
    s.qn = 2;
    for (let i = 0; i < 2; i++) { s.qx[i] = SLOT[i] << 8; s.qr[i] = 5 + xri(s, 4); s.qh[i] = 104 + xri(s, 12); s.qc[i] = xri(s, 6); s.qk[i] = xri(s, 5); }
    for (let b = 0; b < NB; b++) { s.f[b] = 600 + xri(s, 1400); s.fc[b] = s.pal[xri(s, s.np)]; }
    // a cloud half made when the panel opens
    s.ph = 1;
    s.m = (TARGET >> 1) + xri(s, TARGET >> 2);
    for (s.nh = 0; s.nh < idiv(s.m * NL, TARGET) + 1 && s.nh < NL; s.nh++) s.hist[s.nh] = s.pal[(s.nh * s.np / NL) | 0];
    s.cx = ((BX + s.ox) << 8) + ((s.or * cosq(s.al >> 8)) >> 6);
    s.cy = (BY << 8) - cloudR(s);
    s.tr = SR[s.cur] << 8; s.tg = SG[s.cur] << 8; s.tb = SB[s.cur] << 8;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// one cloud of floss: centre (cx, cy) Q8, half-width and half-height Q8,
// its layers' sugars, lumps from the coarse tile at its own offset
function cloud(s, cx, cy, rx, ry, hist, nh, ox, oy, lump, tw, spin, gloss) {
  if (rx < 512 || ry < 512) return;
  const FB = s.FB;
  let x0 = ((cx - rx) >> 8) - 3, x1 = ((cx + rx) >> 8) + 3, y0 = ((cy - ry) >> 8) - 3, y1 = ((cy + ry) >> 8) + 3;
  if (x0 < 0) x0 = 0; if (x1 > W - 1) x1 = W - 1; if (y0 < 0) y0 = 0; if (y1 > CLIP - 1) y1 = CLIP - 1;
  const iu = idiv(4096 * 4096, rx), iv = idiv(4096 * 4096, ry);
  const soft = idiv(8192 * 700, rx < ry ? rx : ry);
  const cxi = cx >> 8, cyi = cy >> 8;
  for (let y = y0; y <= y1; y++) {
    const v = ((y * 256 + 128 - cy) * iv) >> 12;
    const vv = (v * v) >> 12;
    for (let x = x0; x <= x1; x++) {
      const u = ((x * 256 + 128 - cx) * iu) >> 12;
      const tx = (x - cxi + ox) & 63, ty = (y - cyi + oy) & 63;
      const nx = NX[ty * 64 + tx] - 128, nc = NC[ty * 64 + tx] - 128, nf = NF[ty * 64 + ((tx + (spin >> 4)) & 63)] - 128;
      const e = ((u * u) >> 12) + vv - ((nx * lump) >> 7) - nc * 2 - nf * 4;
      if (e >= 4096) continue;
      let a = idiv((4096 - e) * 256, soft);
      a = ((a > 255 ? 255 : a) * s.opq) >> 8;
      // which layer shows here: the oldest at the bottom, twisted round, in soft patches
      const pq = (((v + 4096) * nh) >> 5) + ((u * tw) >> 12) + nc * 4 + nf + spin;
      const li = pq >> 8, fr = pq & 255;
      const l0 = nh - 1 - (((li % nh) + nh) % nh), l1 = nh - 1 - ((((li + 1) % nh) + nh) % nh);
      const k0 = hist[l0], k1 = hist[l1];
      const w1 = fr > 160 ? (fr - 160) * 8 / 3 | 0 : 0;
      // each lump lit from the upper left, darker in the folds between
      const gx = NX[ty * 64 + ((tx + 3) & 63)] - NX[ty * 64 + ((tx - 3) & 63)];
      const gy = NX[((ty + 3) & 63) * 64 + tx] - NX[((ty - 3) & 63) * 64 + tx];
      let lit = 190 - ((u * 36) >> 12) - ((v * 50) >> 12) + ((nf * 30) >> 7) + ((nc * 16) >> 7) + ((nx * 30) >> 7) - ((gx + gy) >> 1);
      // fibres wound round by the cone: long sideways, thin up and down
      lit += ((NF[((ty * 3) & 63) * 64 + (((tx >> 2) + (spin >> 5)) & 63)] - 128) * 70) >> 7;
      if (gloss > 0) { const gu = u + 1400, gv = v + 1800, g2 = ((gu * gu) >> 12) + ((gv * gv) >> 12); if (g2 < 160) lit += ((160 - g2) * gloss) >> 9; }
      lit = lit < 40 ? 40 : lit > 300 ? 300 : lit;
      const AR = s.AR, AG = s.AG, AB = s.AB;
      const cr = AR[k0] + (((AR[k1] - AR[k0]) * w1) >> 8), cg = AG[k0] + (((AG[k1] - AG[k0]) * w1) >> 8), cb = AB[k0] + (((AB[k1] - AB[k0]) * w1) >> 8);
      // where it is lit hardest the floss goes white
      const wt = lit > 236 ? (lit - 236) * 2 : 0;
      let r = ((cr * lit) >> 8) + (((255 - cr) * wt) >> 8), g = ((cg * lit) >> 8) + (((255 - cg) * wt) >> 8), b = ((cb * lit) >> 8) + (((255 - cb) * wt) >> 8);
      r = r > 255 ? 255 : r; g = g > 255 ? 255 : g; b = b > 255 ? 255 : b;
      const q = (y * W + x) * 3;
      FB[q] += ((r - FB[q]) * a) >> 8; FB[q + 1] += ((g - FB[q + 1]) * a) >> 8; FB[q + 2] += ((b - FB[q + 2]) * a) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const FB = s.FB, BG = s.BG, DB = s.DB, CB = s.CB, DF = s.DF, CF = s.CF, I = s.I;
  DB.fill(0); DF.fill(0); I.fill(0);
  // the air: dry floss stays fine and scatters the light pale; damp floss
  // takes up water, collapses into deeper colour and lets the light through
  {
    const pale = s.k4 < 0 ? (-s.k4 * 150) >> 8 : 0, deep = s.k4 > 0 ? (s.k4 * 140) >> 8 : 0;
    s.opq = 256 - (s.k4 > 0 ? (s.k4 * 90) >> 8 : 0);
    for (let c = 0; c < 6; c++) {
      const r = SR[c], g = SG[c], b = SB[c], grey = ((r + g + b) * 85) >> 8;
      const r2 = r + (((255 - r) * pale) >> 8) + (((r - grey) * deep) >> 8), g2 = g + (((255 - g) * pale) >> 8) + (((g - grey) * deep) >> 8), b2 = b + (((255 - b) * pale) >> 8) + (((b - grey) * deep) >> 8);
      s.AR[c] = r2 < 0 ? 0 : r2 > 255 ? 255 : r2; s.AG[c] = g2 < 0 ? 0 : g2 > 255 ? 255 : g2; s.AB[c] = b2 < 0 ? 0 : b2 > 255 ? 255 : b2;
    }
  }
  // the floss on the wall: a soft bank along the back rim and another along
  // the front, as high as the floss on the ring there, kept where it is densest
  const loft = 256 + ((s.k1 * 90) >> 8) - ((s.k4 * 70) >> 8);
  const rot = s.ringRot >> 8;
  for (let x = 0; x < W; x++) {
    const a0 = RA[x];
    if (a0 < 0) continue;
    for (let side = 0; side < 2; side++) {
      const a = side === 0 ? (1024 - a0) & 1023 : a0;
      const rel = (a - rot) & 1023, b0 = rel >> 4, b1 = (b0 + 1) & 63, fr = rel & 15;
      const f = s.f[b0] + (((s.f[b1] - s.f[b0]) * fr) >> 4);
      let h = ((f >> 3) * loft) >> 8; // Q4 LEDs
      h = h > 240 ? 240 : h;
      const D = side ? DF : DB, C = side ? CF : CB;
      const yb = side ? (BY * 16 + RH[x]) >> 4 : (BY * 16 - RH[x]) >> 4;
      const top = yb - (h >> 4) - 2;
      for (let y = top < 0 ? 0 : top; y <= yb; y++) {
        const up = (yb - y) * 16;
        const w = up >= h + 32 ? 0 : 255 - idiv(up * 255, h + 32);
        const p = y * W + x;
        if (w > D[p]) { D[p] = w; C[p] = s.fc[fr < 8 ? b0 : b1]; }
      }
    }
  }
  // the threads: spiral arms from the head to the wall, thin and bright
  const nh = 3 + ((s.k1 + 256) * 6 >> 9);
  const step = idiv(1024 * 256, nh);
  for (let k = 0; k < nh; k++) {
    const base = (s.head >> 8) + ((k * step) >> 8);
    let px = BX * 256, py = HY * 256;
    for (let j = 1; j <= 8; j++) {
      const ang = (base - j * 38) & 1023;
      const rho = 1024 + j * 800;
      const qx = BX * 256 + ((rho * cosq(ang)) >> 14), qy = HY * 256 + idiv(((rho * sinq(ang)) >> 14) * RY, RX);
      const a = 190 - j * 16 - ((s.k1 + 256) >> 3);
      if (j < 4 || (hash32((k << 8) + j + (s.tick >> 2)) & 255) > ((s.k1 + 256) >> 2)) line(s, px, py, qx, qy, a);
      px = qx; py = qy;
    }
  }
  // the wall's floss behind, the threads, the floss in front, over the painted stall
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, q = p * 3;
      let r = BG[q], g = BG[q + 1], b = BG[q + 2];
      let d = DB[p];
      if (d) {
        const k = CB[p], n = NC[((y + (s.tick >> 2)) & 63) * 64 + (x & 63)] + (NF[(y & 63) * 64 + ((x + (s.tick >> 3)) & 63)] >> 2);
        let a = (d * (n * 2 - 140)) >> 9;
        a = a < 0 ? 0 : a > 220 ? 220 : a;
        r += (((s.AR[k] * 220 >> 8) - r) * a) >> 8; g += (((s.AG[k] * 220 >> 8) - g) * a) >> 8; b += (((s.AB[k] * 220 >> 8) - b) * a) >> 8;
      }
      const t = I[p];
      if (t) {
        r += (((s.tr >> 9) + 128) * t) >> 8; g += (((s.tg >> 9) + 128) * t) >> 8; b += (((s.tb >> 9) + 128) * t) >> 8;
      }
      d = DF[p];
      if (d) {
        const k = CF[p], n = NC[((y + (s.tick >> 2)) & 63) * 64 + ((x + 21) & 63)] + (NF[(y & 63) * 64 + ((x + 7 + (s.tick >> 3)) & 63)] >> 2);
        let a = (d * (n * 2 - 160)) >> 9;
        a = a < 0 ? 0 : a > 200 ? 200 : a;
        r += (((s.AR[k] * 240 >> 8) - r) * a) >> 8; g += (((s.AG[k] * 240 >> 8) - g) * a) >> 8; b += (((s.AB[k] * 240 >> 8) - b) * a) >> 8;
      }
      FB[q] = r > 255 ? 255 : r; FB[q + 1] = g > 255 ? 255 : g; FB[q + 2] = b > 255 ? 255 : b;
    }
  }
  // the head: a turning drum with its heater glowing through the slots
  for (let y = HY - 4; y <= HY + 1; y++) for (let x = BX - 4; x <= BX + 4; x++) {
    const q = (y * W + x) * 3;
    if (y === HY - 4) { FB[q] = 180; FB[q + 1] = 184; FB[q + 2] = 192; continue; }
    const slot = ((x * 64 + (s.head >> 6)) >> 6) & 3;
    const glow = slot === 0 ? 255 : 120;
    FB[q] = glow; FB[q + 1] = (glow * 90) >> 8; FB[q + 2] = (glow * 20) >> 8;
  }
  // the bags on the rail
  for (let x = 0; x < W; x++) { const q = (14 * W + x) * 3; FB[q] = 90; FB[q + 1] = 84; FB[q + 2] = 80; }
  for (let r = 0; r < NR; r++) {
    if (s.rn[r] === 0) continue;
    const bx = bagX(r);
    cloud(s, bx << 8, 31 << 8, 1792, 3072, s.rk.subarray(r * NL, r * NL + NL), s.rn[r], s.rs[r] >> 6, s.rs[r] & 63, 900, 400, 0, 0);
    // the bag: a clear sleeve with a shine down one side, a printed card and a tie
    for (let y = 19; y <= 44; y++) for (let x = bx - 7; x <= bx + 7; x++) {
      const edge = x === bx - 7 || x === bx + 7 || y === 44;
      const shine = x === bx - 5 && y > 22 && y < 38;
      const q = (y * W + x) * 3, a = edge ? 70 : shine ? 60 : 20;
      FB[q] += ((205 - FB[q]) * a) >> 8; FB[q + 1] += ((215 - FB[q + 1]) * a) >> 8; FB[q + 2] += ((235 - FB[q + 2]) * a) >> 8;
    }
    for (let y = 15; y <= 18; y++) for (let x = bx - 4; x <= bx + 4; x++) {
      const q = (y * W + x) * 3, st = y === 16;
      FB[q] = st ? 236 : 196; FB[q + 1] = st ? 226 : 40; FB[q + 2] = st ? 200 : 54;
    }
    for (let x = bx - 1; x <= bx + 1; x++) { const q = (19 * W + x) * 3; FB[q] = 222; FB[q + 1] = 180; FB[q + 2] = 60; }
  }
  // the cone, then its cloud over it
  {
    const R = cloudR(s);
    const tall = 256 + (s.k3 > 0 ? (s.k3 * 150) >> 8 : (s.k3 * 60) >> 8) + s.sh;
    const wide = 256 - (s.k3 > 0 ? (s.k3 * 60) >> 8 : (s.k3 * 70) >> 8) - (s.sh >> 1);
    const ptall = tall - s.sh + s.psh, pwide = wide + (s.sh >> 1) - (s.psh >> 1);
    const rx = (R * wide) >> 8, ry = (R * tall) >> 8;
    const tipY = (s.cy >> 8) + ((ry * 3) >> 10), topY = tipY - 48;
    for (let y = topY < 0 ? 0 : topY; y <= tipY && y < CLIP; y++) {
      const x = (s.cx >> 8) + ((tipY - y) >> 3);
      const wdt = (tipY - y) > 20 ? 1 : 0;
      for (let dx = 0; dx <= wdt; dx++) { const xx = x + dx; if (xx < 0 || xx >= W) continue; const q = (y * W + xx) * 3; FB[q] = 232; FB[q + 1] = 226; FB[q + 2] = 210; }
    }
    const lump = 700 - ((s.k3 < 0 ? s.k3 : 0) * 500 >> 8) - ((s.k4 * 300) >> 8);
    cloud(s, s.cx, s.cy, rx, ry, s.hist, s.nh < 1 ? 1 : s.nh, s.seedX, s.seedY, lump, 900 + s.k3 * 4, 0, s.k4 > 0 ? s.k4 : 0);
    // the cloud just made, held the right way up on its cone, or a bag
    if (s.pon) {
      const bagged = s.pgo === 1 || s.pbag;
      const prx = bagged ? (s.pR * 232) >> 8 : (s.pR * pwide) >> 8, pry = bagged ? (s.pR * 396) >> 8 : (s.pR * ptall) >> 8;
      const px = s.px >> 8, y0 = (s.py + ((pry * 3) >> 2)) >> 8;
      if (!bagged) for (let y = y0; y < y0 + 14 && y < CLIP; y++) for (let dx = 0; dx < 2; dx++) {
        const x = px + dx;
        if (x < 0 || x >= W || y < 0) continue;
        const q = (y * W + x) * 3; FB[q] = 232; FB[q + 1] = 226; FB[q + 2] = 210;
      }
      cloud(s, s.px, s.py, prx, pry, s.phist, s.pnh, s.psx, s.psy, lump, 900 + s.k3 * 4, s.pspin, s.k4 > 0 ? s.k4 : 0);
    }
  }
  // flyaways
  for (let k = 0; k < NFW; k++) if (s.wl[k] > 0) {
    const x = s.wx[k] >> 8, y = s.wy[k] >> 8, c = s.wc[k];
    const a = s.wl[k] > 128 ? 160 : (s.wl[k] * 160) >> 7;
    for (let dy = 0; dy < 3; dy++) {
      const yy = y + dy, xx = x + (dy === 1 ? 1 : 0);
      if (xx < 0 || xx >= W || yy < 0 || yy >= CLIP) continue;
      const q = (yy * W + xx) * 3, aa = dy === 0 ? a : a >> 1;
      FB[q] += ((s.AR[c] - FB[q]) * aa) >> 8; FB[q + 1] += ((s.AG[c] - FB[q + 1]) * aa) >> 8; FB[q + 2] += ((s.AB[c] - FB[q + 2]) * aa) >> 8;
    }
  }
  // the bowl's front over everything
  for (let y = FY0; y < FY1; y++) for (let x = 0; x < W; x++) {
    const i = (y - FY0) * W + x, a = s.FMA[i];
    if (!a) continue;
    const q = (y * W + x) * 3;
    FB[q] = s.FMC[i * 3]; FB[q + 1] = s.FMC[i * 3 + 1]; FB[q + 2] = s.FMC[i * 3 + 2];
  }
  // the people waiting, and the one walking off: dark backs against the cart, hair lit from the stall
  for (let i = 0; i <= NQ; i++) {
    if (i < NQ ? i >= s.qn : s.lv === 0) continue;
    person(s, s.qx[i] >> 8, s.qh[i], s.qr[i], s.qc[i], s.qk[i]);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}

// a thread: one LED wide with a soft edge, kept where it is brightest
function line(s, x0, y0, x1, y1, a) {
  const I = s.I;
  const dx = x1 - x0, dy = y1 - y0;
  const n = ((dx < 0 ? -dx : dx) > (dy < 0 ? -dy : dy) ? (dx < 0 ? -dx : dx) : (dy < 0 ? -dy : dy)) >> 7;
  const steps = n < 1 ? 1 : n;
  for (let i = 0; i <= steps; i++) {
    const x = (x0 + idiv(dx * i, steps)) >> 8, y = (y0 + idiv(dy * i, steps)) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const p = y * W + x;
    if (a > I[p]) I[p] = a;
  }
}

// someone from behind: a head and shoulders, the hair's top edge lit
function person(s, cx, hy, r, hc, cc) {
  const FB = s.FB, r2 = r * r;
  for (let y = hy - r; y < H; y++) {
    if (y < 0) continue;
    const dy = y - hy;
    const sh = dy > r - 2 ? r + 3 + ((dy - r + 2) >> 1) : 0;
    const hw = sh > r * 2 + 2 ? r * 2 + 2 : sh;
    for (let x = cx - hw - r; x <= cx + hw + r; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x - cx, d2 = dx * dx + dy * dy;
      const q = (y * W + x) * 3;
      if (d2 <= r2) {
        const rim = dy < 0 && d2 > r2 - 2 * r ? 80 : 0;
        const r0 = HR[hc] + rim, g0 = HG[hc] + ((rim * 3) >> 2), b0 = HB[hc] + (rim >> 1);
        FB[q] = r0 > 255 ? 255 : r0; FB[q + 1] = g0 > 255 ? 255 : g0; FB[q + 2] = b0 > 255 ? 255 : b0;
      } else if (sh > 0 && dx >= -hw && dx <= hw) {
        const rim = (dx === -hw || dx === hw) ? 24 : 0;
        FB[q] = CR[cc] + rim; FB[q + 1] = CG[cc] + rim; FB[q + 2] = CB[cc] + rim;
      }
    }
  }
}
