// ===== Patternflow pattern =====
// Title:   Pinwheel Field
// Family:  gustfield
// Idea:    A slope planted row behind row with toy pinwheels shows the wind no one can see, because a pinwheel turns only while a gust is on it: every gust comes down the slope toward you as a patch where the petals blur into discs of mixed colour, and behind it the pinwheels coast down one by one until their petals stand sharp again, while a lull leaves the whole field still.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 563; the eye's blending of a fast-turning wheel of colours into one colour (Maxwell's colour top), and the gusts and lulls of a surface wind seen as patches travelling with the mean wind
// Round:   563
// ===============================
// @matrix 64x128
// @knobs Gust=-1..1, Rows=0..4, Bearing=-1..1, Petals=-1..1
//
// Knob 1: Gust. What the wind does. At -1 a steady breeze just strong enough to turn every pinwheel slowly, so the whole field turns together with its petals sharp; at the opening separate gusts come down the slope every few seconds and spin the pinwheels they cross; at 1 squalls, wide strong gusts that blur a third of the field at once between long lulls.
// Knob 2: Rows. How many rows are planted on the slope: three, four, five, six or eight, so a few big pinwheels stand close or a field of them runs back to the ridge.
// Knob 3: Bearing. How freely the pinwheels turn on their pins. At -1 stiff, they need a strong gust and stop the moment it has gone, so a gust is a sharp patch; at the opening they coast for a few seconds; at 1 they turn at a breath and coast so long that every gust leaves a wake of slowing discs behind it.
// Knob 4: Petals. How many petals each pinwheel has: two, four, six or eight. Two petals blur into a disc only when they turn fast; eight mix at once into a pale disc.
//
// The picture. A grassy slope at evening rises to a ridge near the top, with the sun low beyond it, and pinwheels on sticks stand on it in rows, big near the bottom and small toward the ridge. Each is two colours of thin film lit from behind, every other petal one colour, with a darker double layer where the petal folds over and a bright rim. Turning, a pinwheel smears into a disc that mixes its two colours, solid near the pin and thinning toward the tips, and the faster it turns the more even the disc. The grass shows the gust too, paler where it is pressed over.
//
// The motion. Gusts come over the ridge and down the slope with the mean wind, swelling as they near, and every pinwheel under one spins up within a moment; when the gust has passed it coasts down at the rate its bearing allows. Cloud shadows slide down the slope more slowly and dim what they cover. Now and then the wind drops for a while and the whole field stands still, and now and then a squall line comes down across the whole width. It opens with a gust already on the near rows.
//
// The device twin, pinwheel-field.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // 30 ticks a second
const WARM = 240; // ticks run before the first frame
const HZ = 20; // the ridge's mean row
const NEARY = 108; // the hub row of the nearest pinwheels
const YFAR = 34; // the hub row of the farthest
const NB = 32, NRB = 16, NL = 14; // petal table: bins across a petal, radius bins, blur levels
const BW = [0, 1, 2, 3, 4, 6, 8, 11, 16, 22, 30, 40, 52, 64]; // each blur level's window, in 32nds of a petal
const NPW = 72; // pinwheel slots
const NG = 10; // gust slots
const NCL = 2; // cloud shadows
const ROWS = [3, 4, 5, 6, 8];
// each row's radius in 1/16 LED for each Rows, shrinking by about three quarters a row back
const ROWR = [256, 196, 150, 0, 0, 0, 0, 0, 256, 193, 146, 110, 0, 0, 0, 0, 256, 191, 143, 107, 80, 0, 0, 0, 256, 191, 143, 107, 80, 60, 0, 0, 256, 193, 146, 110, 83, 63, 48, 36];
const RNEAR = 256; // the nearest row's radius, 16 LEDs in 1/16
const SPACE = 680; // the planting distance across a row, in 1/16 LED at the nearest row
const PET = [2, 4, 6, 8];
const NCOL = [2, 2, 3, 4]; // how many colours the petals take turns in, for each Petals
const GW = 9, GH = 17; // the coarse grid the grass and the light are worked on, one node every 8 LEDs
// thin film lit from behind: vermilion, saffron, lime, teal, cobalt, magenta, cream
const PR = [255, 255, 150, 20, 50, 235, 255];
const PG = [64, 170, 225, 200, 100, 46, 238];
const PB = [36, 20, 40, 170, 255, 165, 180];
const NPAL = 7;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

// atan over the first octant by ratio small / large in Q8, in 4096ths of a turn
const AT = new Int32Array(257);
for (let r = 0; r <= 256; r++) AT[r] = (512 * r + ((178 * r * (256 - r)) >> 8)) >> 8;
function ang(dx, dy) {
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? AT[idiv(ay * 256, ax)] : 1024 - AT[idiv(ax * 256, ay)];
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = 4096 - a;
  return a & 4095;
}
function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
const hsh = (a, b) => {
  let h = Math.imul(a ^ 0x2545f491, 0x9e3779b1) ^ b;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

// e^(-q/32) in Q8 for q 0..255: e^(-q/1024) in Q24 from 1 - x + x^2/2 - x^3/6, squared five times
const EXT = new Int32Array(256);
for (let q = 0; q < 256; q++) {
  let v = 16777216 - q * 16384 + 8 * q * q - idiv(q * q * q, 384);
  for (let k = 0; k < 5; k++) v = Math.floor((v * v) / 16777216);
  EXT[q] = v >> 16;
}
// the angle of every offset up to 32 LEDs from a pin, in 4096ths of a turn
const ANG = new Int32Array(65 * 65);
for (let dy = -32; dy <= 32; dy++) for (let dx = -32; dx <= 32; dx++) ANG[(dy + 32) * 65 + dx + 32] = ang(dx, dy);
// radius bin from (r / R)^2 in Q8
const SQB = new Int32Array(256);
for (let q = 0; q < 256; q++) SQB[q] = isqrt(q * 256) >> 4;
// the blur level for a smear of n bins
const LVB = new Int32Array(65);
for (let n = 0; n <= 64; n++) { let l = 0; while (l < NL - 1 && BW[l + 1] <= n) l++; LVB[n] = l; }

// The petal across 32 bins of its own angle and 16 of the radius: how much of an LED it covers, and that
// times its shade, smeared over each blur level's window; a window of up to two petals reaches into the
// petal before and the one after, and TP and TN keep how much of the shade came from each. One set for
// each Petals: two petals are slender blades, four and six the folded square's petals, eight plump ones.
const NT = NL * NRB * NB;
const TC = new Uint8Array(4 * NT), TS = new Uint8Array(4 * NT), TP = new Uint8Array(4 * NT), TN = new Uint8Array(4 * NT);
for (let si = 0; si < 4; si++) {
  const c0 = new Int32Array(NRB * NB), s0 = new Int32Array(NRB * NB);
  for (let rb = 0; rb < NRB; rb++) {
    for (let b = 0; b < NB; b++) {
      let cov = 0, shd = 0;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const r = rb * 64 + i * 16 + 8; // radius in Q10 of R
          const u = b * 32 + j * 8 + 4; // place along the petal in Q10, 0 at the notch and 1024 at the tip
          // the petal's edge: 0.24 R at the notch, rising to R at the tip, late for a blade, a little bowed
          // for a folded petal and early for a plump one
          const v = 1024 - u;
          const pf = si === 0 ? (u * u) >> 10 : si === 3 ? 1024 - ((v * v) >> 10) : (u * (1434 - ((410 * u) >> 10))) >> 10;
          const e = 246 + ((778 * pf) >> 10);
          if (r < e || r < 150) {
            cov++;
            // the fold: a double layer of film, darker, then a bright crease, then the single layer
            let sh = u < 380 ? 120 + ((u * 60) >> 9) : u < 430 ? 250 : 214;
            if (e - r < 70 && r >= 150) sh += 34; // the rim, where the film's edge catches the sun
            if (r < 150) sh = 150; // the middle, where the petals overlap round the pin
            shd += sh > 255 ? 255 : sh;
          }
        }
      }
      c0[rb * NB + b] = (cov * 255 + 8) >> 4;
      s0[rb * NB + b] = (shd * 16 + 8) >> 8;
    }
  }
  // running sums over three petals, the one before, this one and the one after
  const pc = new Int32Array(3 * NB + 1), ps = new Int32Array(3 * NB + 1);
  for (let rb = 0; rb < NRB; rb++) {
    for (let i = 0; i < 3 * NB; i++) {
      pc[i + 1] = pc[i] + c0[rb * NB + (i & (NB - 1))];
      ps[i + 1] = ps[i] + s0[rb * NB + (i & (NB - 1))];
    }
    for (let l = 0; l < NL; l++) {
      const w = BW[l] + 1;
      for (let b = 0; b < NB; b++) {
        const lo = b - (BW[l] >> 1) + NB, hi = lo + w; // the window, centred, in the three petals' run
        const t = si * NT + (l * NRB + rb) * NB + b;
        TC[t] = idiv(pc[hi] - pc[lo], w);
        TS[t] = idiv(ps[hi] - ps[lo], w);
        TP[t] = lo < NB ? idiv(ps[hi < NB ? hi : NB] - ps[lo], w) : 0;
        TN[t] = hi > 2 * NB ? idiv(ps[hi] - ps[lo > 2 * NB ? lo : 2 * NB], w) : 0;
      }
    }
  }
}

function newState() {
  return {
    init: 0, dfar: 1000, rfar: 80, acc: 0, now: 0, k1: 0, k2: 512, k3: 0, k4: 15, lrows: -1, lpet: -1,
    n: 0, P: 4, nc: 2, si: 1, ER: new Int32Array(10), EG: new Int32Array(10), EB: new Int32Array(10), CR: new Int32Array(4), CG: new Int32Array(4), CB: new Int32Array(4),
    px: new Int32Array(NPW), py: new Int32Array(NPW), pr: new Int32Array(NPW), pk: new Int32Array(NPW),
    pd: new Int32Array(NPW), pX: new Int32Array(NPW), cs: new Int32Array(NPW * 4),
    ph: new Int32Array(NPW), om: new Int32Array(NPW), fr: new Int32Array(NPW), hz: new Int32Array(NPW), stk: new Int32Array(NPW),
    gon: new Int32Array(NG), gd: new Int32Array(NG), gX: new Int32Array(NG), gvx: new Int32Array(NG), gv: new Int32Array(NG),
    ga: new Int32Array(NG), gix: new Int32Array(NG), gid: new Int32Array(NG), gxw: new Int32Array(NG), gdw: new Int32Array(NG), gage: new Int32Array(NG),
    cd: new Int32Array(NCL), cX: new Int32Array(NCL), cix: new Int32Array(NCL), cid: new Int32Array(NCL), cxw: new Int32Array(NCL), cdw: new Int32Array(NCL), cdk: new Int32Array(NCL),
    nX: new Int32Array(GW * GH), nD: new Int32Array(GW * GH), nU: new Int32Array(GW * GH), nL: new Int32Array(GW * GH),
    ridge: new Int32Array(W), gnd: new Uint8Array(NPX * 3), UR: new Int32Array(GW), LR: new Int32Array(GW),
    gustT: 0, lullT: 0, lull: 0, squallT: 0, base: 0,
    fb: new Uint8Array(NPX * 3),
  };
}

// The slope's coarse grid: each node's place in the field, its lateral world position and depth.
// The slope rises toward the ridge, so a row's height on the panel goes with its radius in a straight line
// from the nearest row to the farthest, and the grass between the rows takes its depth from the same line.
function grid(s) {
  const rf = s.rfar;
  for (let j = 0; j < GH; j++) {
    for (let i = 0; i < GW; i++) {
      const k = j * GW + i;
      let R = rf + idiv((j * 8 - YFAR) * (RNEAR - rf), NEARY - YFAR);
      if (R < 12) R = 12;
      const d = idiv(65536, R);
      s.nD[k] = d;
      s.nX[k] = idiv((i * 8 - 32) * d, 16);
    }
  }
}
// The ridge, the grass's grain, and the sky, which nothing ever covers, so it is drawn once into the frame.
function ground(s) {
  for (let x = 0; x < W; x++) s.ridge[x] = HZ + ((sinq(x * 9 + 100) * 2) >> 14) + ((sinq(x * 23 + 400) * 1) >> 14);
  // the grass's own colour, hazy at the ridge and dark at your feet, with a grain
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dep = y - s.ridge[x];
      if (dep < 0) continue;
      const i = (y * W + x) * 3;
      const f = dep >= 90 ? 256 : (dep * 2913) >> 10;
      const tex = (hsh(y * W + x, 77) >>> 28) - 7;
      s.gnd[i] = 56 - ((f * 40) >> 8) + tex;
      s.gnd[i + 1] = 50 - ((f * 20) >> 8) + tex;
      s.gnd[i + 2] = 38 - ((f * 26) >> 8) + (tex >> 1);
    }
  }
  // deep violet overhead to a warm haze at the ridge, with the low sun's glow beyond it
  const fb = s.fb, sx = 20, sy = HZ - 3;
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < s.ridge[x]; y++) {
      const i = (y * W + x) * 3;
      const f = idiv(y * 256, HZ + 2);
      let r = 40 + ((170 * f) >> 8), g = 26 + ((96 * f) >> 8), b = 66 + ((10 * f) >> 8);
      const dx = x - sx, dy = y - sy;
      const q = (dx * dx + 3 * dy * dy) >> 2;
      const gl = q < 255 ? EXT[q] : 0;
      r += (gl * 70) >> 8; g += (gl * 60) >> 8; b += (gl * 30) >> 8;
      fb[i] = r > 255 ? 255 : r; fb[i + 1] = g > 255 ? 255 : g; fb[i + 2] = b > 255 ? 255 : b;
    }
  }
}

// Plants the rows: evenly spaced in depth from the nearest row to the farthest, so they crowd toward the ridge.
function plant(s) {
  const ri = s.k2 >> 8 > 4 ? 4 : s.k2 >> 8;
  const nr = ROWS[ri];
  const rfar = ROWR[ri * 8 + nr - 1];
  const dfar = idiv(RNEAR * 256, rfar); // depth of the farthest row, 256 at the nearest
  let n = 0;
  for (let r = 0; r < nr && n < NPW; r++) {
    const R = ROWR[ri * 8 + r];
    const d = idiv(RNEAR * 256, R);
    const sp = idiv(SPACE * R, RNEAR * 16); // planting distance on screen, LEDs
    const off = rndi(sp > 0 ? sp : 1);
    const yr = YFAR + idiv((NEARY - YFAR) * (R - rfar), RNEAR - rfar);
    for (let x = -off - (R >> 4); x < W + (R >> 4) && n < NPW; x += sp) {
      const jx = rndi(sp >> 1) - (sp >> 2);
      const jy = rndi(((R >> 4) >> 2) + 1) - ((R >> 4) >> 3);
      s.px[n] = x + jx;
      s.py[n] = yr + jy;
      s.pr[n] = R;
      s.pk[n] = idiv(16777216, R * R);
      s.pd[n] = d;
      s.pX[n] = idiv((s.px[n] - 32) * d, 16);
      // four different colours, of which the petals use two, three or four
      let used = 0;
      for (let c = 0; c < 4; c++) {
        let m = rndi(NPAL - c), col = 0;
        for (;;) {
          if (!(used & (1 << col))) { if (m === 0) break; m--; }
          col++;
        }
        used |= 1 << col;
        s.cs[n * 4 + c] = col;
      }
      s.ph[n] = rnd32() >>> 16;
      s.om[n] = 0;
      s.fr[n] = 200 + rndi(112); // each one's own stiffness, 0.8 to 1.2 of the field's
      s.hz[n] = idiv((d - 256) * 140, dfar - 256); // haze toward the ridge
      s.stk[n] = (R * 30) >> 8; // stick length, LEDs
      // one whose pin is more than two fifths of its radius off the panel would show only petal tips, so it is not kept
      const edge = idiv((R >> 4) * 2, 5);
      if (s.px[n] >= -edge && s.px[n] <= W - 1 + edge) n++;
    }
  }
  s.n = n;
  s.dfar = dfar;
  s.rfar = rfar;
  grid(s);
}

// A gust comes over the ridge: a patch of wind in the field's own coordinates that travels toward you.
function gust(s, squall) {
  let g = 0;
  while (g < NG && s.gon[g]) g++;
  if (g === NG) return;
  const k1 = s.k1;
  s.gon[g] = 1;
  s.gd[g] = s.dfar + 300 + rndi(500);
  const wide = squall ? 2400 + rndi(800) : 320 + rndi(360) + ((k1 > 0 ? k1 : 0) * 500 >> 8);
  s.gX[g] = rndi(2400) - 1200;
  s.gvx[g] = rndi(9) - 4;
  s.gv[g] = 10 + rndi(8) + (k1 > 0 ? (k1 * 8) >> 8 : 0);
  s.ga[g] = (squall ? 900 : 420 + rndi(380)) + (k1 * 160 >> 8);
  s.gix[g] = idiv(1 << 25, wide * wide);
  s.gxw[g] = wide * 3;
  const deep = squall ? 220 : 160 + rndi(200);
  s.gid[g] = idiv(1 << 25, deep * deep);
  s.gdw[g] = deep * 3;
  s.gage[g] = 0;
}

function cloud(s, c, far) {
  s.cd[c] = far ? s.dfar + 900 + rndi(800) : 200 + rndi(s.dfar + 800);
  s.cX[c] = rndi(1600) - 800;
  const wide = 500 + rndi(500), deep = 500 + rndi(500);
  s.cix[c] = idiv(1 << 25, wide * wide);
  s.cid[c] = idiv(1 << 25, deep * deep);
  s.cxw[c] = wide * 3;
  s.cdw[c] = deep * 3;
  s.cdk[c] = 50 + rndi(50);
}

// how strong a patch is at a point: q from the scaled offsets, through the exponential table;
// past three widths it is nothing, which the table says too, so that is a shortcut and not a cut
function patch(dx, dd, ix, id, xw, dw) {
  const ax = dx < 0 ? -dx : dx, ad = dd < 0 ? -dd : dd;
  if (ax >= xw || ad >= dw) return 0;
  const q = ((((ax * ax) >> 6) * ix) >> 14) + ((((ad * ad) >> 6) * id) >> 14);
  return q >= 255 ? 0 : EXT[q];
}

function tick(s) {
  s.now++;
  const k1 = s.k1, k3 = s.k3;
  // the mean wind: at -1 a steady breeze above the pins' starting point, at 1 a weak one between squalls
  const sw = (sinq(idiv((s.now % 2797) * 1024, 2797)) * 20 + sinq(idiv((s.now % 1291) * 1024, 1291)) * 12) >> 14;
  s.base = (k1 < 0 ? 90 + ((-k1 * 210) >> 8) : 90 - ((k1 * 50) >> 8)) + sw;
  if (s.lull > 0) { s.lull--; s.base = (s.base * 90) >> 8; }
  // gusts arrive at an uneven pace, more often and bigger toward squalls, rarely in a steady breeze
  if (--s.gustT <= 0) {
    if (s.lull === 0) gust(s, 0);
    const mean = k1 < 0 ? 90 + ((-k1 * 200) >> 8) : 90 - ((k1 * 30) >> 8);
    s.gustT = (mean >> 1) + rndi(mean);
  }
  if (--s.lullT <= 0) { s.lull = 240 + rndi(360); s.lullT = 1800 + rndi(2700); }
  if (--s.squallT <= 0) { gust(s, 1); s.squallT = (k1 > 0 ? 1500 - ((k1 * 900) >> 8) : 2400) + rndi(2400); }
  for (let g = 0; g < NG; g++) {
    if (!s.gon[g]) continue;
    s.gage[g]++;
    // a gust travels toward you at its own speed, a little faster as it nears
    s.gd[g] -= s.gv[g] + (s.gd[g] < 800 ? 2 : 0);
    s.gX[g] += s.gvx[g];
    if (s.gd[g] < -200) s.gon[g] = 0;
  }
  for (let c = 0; c < NCL; c++) {
    s.cd[c] -= 3;
    if (s.cd[c] < -900) cloud(s, c, 1);
  }
  // wind and light at the grid's nodes, for the grass and the shade
  for (let k = 0; k < GW * GH; k++) {
    let u = 0;
    for (let g = 0; g < NG; g++) {
      if (!s.gon[g]) continue;
      const e = patch(s.nX[k] - s.gX[g], s.nD[k] - s.gd[g], s.gix[g], s.gid[g], s.gxw[g], s.gdw[g]);
      if (e) u += (s.ga[g] * e) >> 8;
    }
    // the breeze runs over the grass in waves down the slope, even when no gust is near
    const rp = (s.base * (sinq((s.nD[k] * 2 + (s.now & 1023) * 9) & 1023) + sinq((s.nX[k] + s.nD[k] + (s.now & 1023) * 5) & 1023))) >> 13;
    s.nU[k] = u + (rp > 0 ? rp : 0);
    let lt = 256;
    for (let c = 0; c < NCL; c++) {
      const e = patch(s.nX[k] - s.cX[c], s.nD[k] - s.cd[c], s.cix[c], s.cid[c], s.cxw[c], s.cdw[c]);
      if (e) lt -= (s.cdk[c] * e) >> 8;
    }
    s.nL[k] = lt < 150 ? 150 : lt;
  }
  // every pinwheel spins up toward the speed its wind gives it, and coasts down at its bearing's rate
  const thr = 150 - ((k3 * 130) >> 8); // the wind it takes to start a pinwheel
  const gain = 22 + ((k3 * 10) >> 8); // how fast that wind turns it
  const grip = 40 + ((k3 * 20) >> 8); // the share of the way to that speed it spins up each tick, in 256ths
  const keep = k3 < 0 ? 238 + ((k3 * 38) >> 8) : 238 + ((k3 * 16) >> 8); // the share of its spin a coasting pinwheel keeps each tick
  const drag = k3 < 0 ? 60 - ((k3 * 190) >> 8) : 60 - ((k3 * 56) >> 8); // the dry friction it loses besides
  for (let p = 0; p < s.n; p++) {
    let u = s.base;
    for (let g = 0; g < NG; g++) {
      if (!s.gon[g]) continue;
      const e = patch(s.pX[p] - s.gX[g], s.pd[p] - s.gd[g], s.gix[g], s.gid[g], s.gxw[g], s.gdw[g]);
      if (e) u += (s.ga[g] * e) >> 8;
    }
    const t = ((u - thr) * s.fr[p]) >> 8;
    const target = t > 0 ? t * gain : 0;
    let om = s.om[p];
    if (target > om) om += ((target - om) * grip) >> 8;
    else {
      om = (om * keep) >> 8;
      om = om > drag ? om - drag : 0;
      if (om < target) om = target;
    }
    s.om[p] = om;
    s.ph[p] = (s.ph[p] + om) & 65535;
  }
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
  const pi = s.k4 < -154 ? 0 : s.k4 < 102 ? 1 : s.k4 < 205 ? 2 : 3;
  s.P = PET[pi];
  s.nc = NCOL[pi];
  s.si = pi;
  if (!s.init) {
    s.init = 1;
    ground(s);
    s.lrows = s.k2 >> 8;
    plant(s);
    for (let c = 0; c < NCL; c++) cloud(s, c, 0);
    s.gustT = 10;
    s.lullT = 2400 + rndi(1800);
    s.squallT = 1200 + rndi(1800);
    for (let t = 0; t < WARM; t++) tick(s);
    // the opening: a gust already on the near rows
    gust(s, 0);
    for (let g = NG - 1; g >= 0; g--) if (s.gon[g] && s.gage[g] === 0) { s.gd[g] = 1420; s.gv[g] = 12; s.gX[g] = 0; s.ga[g] = 720; s.gix[g] = idiv(1 << 25, 700 * 700); s.gxw[g] = 2100; break; }
    for (let t = 0; t < 20; t++) tick(s);
  }
  if (s.k2 >> 8 !== s.lrows) { s.lrows = s.k2 >> 8; plant(s); }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const fb = s.fb, ridge = s.ridge, gnd = s.gnd, nU = s.nU, nL = s.nL, UR = s.UR, LR = s.LR;
  // the grass, paler where a gust presses it over, darker under cloud
  for (let y = HZ - 3; y < H; y++) {
    const gy = y >> 3, fy = y & 7;
    for (let j = 0; j < GW; j++) {
      const k = gy * GW + j;
      UR[j] = nU[k] + (((nU[k + GW] - nU[k]) * fy) >> 3);
      LR[j] = nL[k] + (((nL[k + GW] - nL[k]) * fy) >> 3);
    }
    for (let x = 0; x < W; x++) {
      const ry = ridge[x];
      if (y < ry) continue;
      const i = (y * W + x) * 3;
      const gx = x >> 3, fx = x & 7;
      const u = UR[gx] + (((UR[gx + 1] - UR[gx]) * fx) >> 3), lt = LR[gx] + (((LR[gx + 1] - LR[gx]) * fx) >> 3);
      const sheen = u > 600 ? 60 : (u * 205) >> 11;
      fb[i] = ((gnd[i] + sheen) * lt) >> 8;
      fb[i + 1] = ((gnd[i + 1] + ((sheen * 7) >> 3)) * lt) >> 8;
      fb[i + 2] = ((gnd[i + 2] + ((sheen * 3) >> 3)) * lt) >> 8;
    }
  }
  // the pinwheels, from the ridge down so the near ones stand in front
  const P = s.P, nc = s.nc, ER = s.ER, EG = s.EG, EB = s.EB, CR = s.CR, CG = s.CG, CB = s.CB;
  for (let p = s.n - 1; p >= 0; p--) {
    const cx = s.px[p], cy = s.py[p], R = s.pr[p] >> 4;
    // light at the pin from the grid, and haze toward the ridge
    const gx = cx < 0 ? 0 : cx > 63 ? 7 : cx >> 3, gy = cy >> 3;
    const lt = nL[gy * GW + gx];
    const hz = s.hz[p];
    // its colours, hazed and lit; turning faster than its colours take to come round once, they mix toward their mean
    const blur = (s.om[p] * P) >> 11;
    const cyc = nc * NB; // bins in one round of its colours
    const mf = nc === 2 || blur <= 2 * NB ? 0 : blur >= cyc ? 256 : idiv((blur - 2 * NB) * 256, cyc - 2 * NB);
    let mr = 0, mg = 0, mb = 0;
    for (let c = 0; c < nc; c++) {
      const col = s.cs[p * 4 + c];
      const r = (((PR[col] * (256 - hz) + 150 * hz) >> 8) * lt) >> 8;
      const g = (((PG[col] * (256 - hz) + 110 * hz) >> 8) * lt) >> 8;
      const b = (((PB[col] * (256 - hz) + 90 * hz) >> 8) * lt) >> 8;
      CR[c] = r; CG[c] = g; CB[c] = b;
      mr += r; mg += g; mb += b;
    }
    mr = idiv(mr, nc); mg = idiv(mg, nc); mb = idiv(mb, nc);
    // petal j's colour sits at j + 1, with the last petal's before it and the first's after it
    for (let j = 0; j <= P + 1; j++) {
      const c = (j + P - 1) % nc;
      ER[j] = (CR[c] * (256 - mf) + mr * mf) >> 8;
      EG[j] = (CG[c] * (256 - mf) + mg * mf) >> 8;
      EB[j] = (CB[c] * (256 - mf) + mb * mf) >> 8;
    }
    // the stick, from below the pin down to the grass
    const sl = s.stk[p];
    const sw = R >= 12 ? 2 : 1;
    for (let y = cy + 1; y <= cy + sl && y < H; y++) {
      for (let w = 0; w < sw; w++) {
        const x = cx + w;
        if (x < 0 || x >= W) continue;
        const i = (y * W + x) * 3;
        fb[i] = (130 * lt) >> 8; fb[i + 1] = (100 * lt) >> 8; fb[i + 2] = (64 * lt) >> 8;
      }
    }
    const base = s.si * NT + LVB[blur > 64 ? 64 : blur] * NRB * NB;
    const ph = s.ph[p] >> 4;
    const k = s.pk[p];
    const lim = idiv(65536, k); // the radius squared, in LEDs
    const y0 = cy - R - 1 < 0 ? 0 : cy - R - 1, y1 = cy + R + 1 > H - 1 ? H - 1 : cy + R + 1;
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const m = lim - dy * dy;
      if (m < 0) continue;
      const hw = isqrt(m) + 1; // the row's half width, and one over
      const x0 = cx - hw < 0 ? 0 : cx - hw, x1 = cx + hw > W - 1 ? W - 1 : cx + hw;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const q = ((dx * dx + dy * dy) * k) >> 8;
        if (q >= 256) continue;
        const a = ANG[(dy + 32) * 65 + dx + 32];
        const v = ((a - ph) & 4095) * P; // the angle in petals, 4096 to a petal
        const t = base + SQB[q] * NB + ((v >> 7) & 31);
        const c = TC[t];
        if (c === 0) continue;
        const j = v >> 12, tp = TP[t], tn = TN[t], tc = TS[t] - tp - tn, ic = 256 - c;
        const i = (y * W + x) * 3;
        const r = (ER[j] * tp + ER[j + 1] * tc + ER[j + 2] * tn + fb[i] * ic) >> 8;
        const g = (EG[j] * tp + EG[j + 1] * tc + EG[j + 2] * tn + fb[i + 1] * ic) >> 8;
        const b = (EB[j] * tp + EB[j + 1] * tc + EB[j + 2] * tn + fb[i + 2] * ic) >> 8;
        fb[i] = r > 255 ? 255 : r; fb[i + 1] = g > 255 ? 255 : g; fb[i + 2] = b > 255 ? 255 : b;
      }
    }
    // the pin
    if (R >= 5 && cx >= 0 && cx < W) {
      const i = (cy * W + cx) * 3;
      fb[i] = 230; fb[i + 1] = 222; fb[i + 2] = 200;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, fb[i], fb[i + 1], fb[i + 2]);
    }
  }
}
