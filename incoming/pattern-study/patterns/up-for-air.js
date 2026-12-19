// ===== Patternflow pattern =====
// Title:   Up for Air
// Family:  fizzlift
// Idea:    Raisins dropped in a glass of soda water grow bubbles on their wrinkles until the bubbles lift them, roll over at the top where the bubbles burst and sink again, so each raisin rides up and down on its own clock, the clocks slow as the soda goes flat, and a fresh pour sets the whole glass dancing.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the dancing-raisins kitchen experiment; carbon dioxide bubbles nucleating on rough surfaces and growing by diffusion; the tea-leaf paradox of a stirred cup (Einstein 1926); original, pattern round 608
// Round:   608
// ===============================
// @matrix 64x128
// @knobs Fizz=-1..1, Raisins=0..4, Wrinkle=-1..1, Stir=-1..1
//
// Knob 1: Fizz. How much gas the soda holds. At -1 it is nearly flat: the raisins lie on the bottom, a few slow bubble trains rise from the glass and a raisin lifts only now and then; in the middle they ride up and down out of step; at 1 the soda is freshly opened, foam stands on the top and the raisins race up and drop back almost as soon as they arrive.
// Knob 2: Raisins. How many raisins are in the glass, from three to twenty-four. Turning it up drops new ones in from the rim; turning it down takes the last ones out.
// Knob 3: Wrinkle. How wrinkled the raisins are. At -1 they are plump and smooth as grapes, glow red where the light box shines through them, cast pale shadows, carry three large bubbles each and go up in jerks; at 1 they are shrunken, dark and deeply wrinkled, cast deep shadows and are furred with a dozen small bubbles that let go on the way up and stream behind them.
// Knob 4: Stir. A spoon's turn. Near the middle the soda stands still; toward either end it spins one way or the other, the surface sinks into a silver funnel, bubbles gather on the axis and the raisins on the bottom drift into the middle, the way tea leaves do.
//
// The glass stands on a light box in a dark room, so the soda is lit from below and dims toward the
// top, the glass walls carry the light up to the rim, and the raisins are dark against it with their
// lower edges glowing where the light comes through their skins.
//
// A raisin. Each raisin is a wrinkled ellipse with a dozen places on its skin where a bubble can
// start. A started bubble grows by the gas in the soda, fast while it is small and slower as it grows,
// and lets go when it is larger than the wrinkle can hold. The bubbles' volume against the raisin's
// weight lifts or sinks it, and because the bubbles are not spread evenly the lift also turns it. At
// the top the bubbles that reach the air burst, the ones left below turn the raisin over, those burst
// too, and the raisin sinks. Raisins push each other apart and the walls hold them in.
//
// The soda. Its gas runs down over a couple of minutes, so the dance slows as it goes flat, and every
// two to four minutes a pour from above refills it: a stream drives bubbles deep, a foam head stands
// and falls, and the raisins near the stream are pushed down. Nine places on the glass's bottom and
// walls let trains of bubbles go that grow as they rise and add to a thin foam where they burst. A
// place runs dry after eight to thirty seconds and another starts somewhere else a few seconds later.
//
// The device twin, up-for-air.h, draws the same frames: every number is an integer, the sine is a table
// from Bhaskara's approximation, the square root is exact, and the random generator is a xorshift
// seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NR = 24; // raisin slots
const NS = 12; // bubble places on a raisin's skin
const NB = 400; // free bubbles
const NG = 9; // bubble places on the glass
const AXIS = 32 << 8; // the glass's axis, Q8 screen x
const RG = 24 << 8; // the glass's inner radius, Q8
const RG2 = RG * RG;
const YS0 = 26 << 8; // the surface at rest, Q8
const YB = 113 << 8; // the inside of the bottom, Q8
const RIM = 8; // the rim's row
const BOX = 121; // the light box's first row
const OMAX = 620; // the spin at Stir 1, Q16 turns a tick (about half a turn a second)
const COUNTS = [3, 6, 10, 16, 24];
const SIZE = [300, 256, 216]; // a raisin's size by Wrinkle, Q8

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

// the value of a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

// floor(sqrt(n)) for n up to 2^31
function isqrt(n) {
  let y = Math.floor(Math.sqrt(n));
  while (y * y > n) y--;
  while ((y + 1) * (y + 1) <= n) y++;
  return y;
}

// a fixed generator for the tables, the same on the board
let trs = 0x9e3779b9;
function trnd() {
  let x = trs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  trs = x >>> 0;
  return trs;
}

// the raisins' wrinkles: 64 x 64 noise blurred twice, 0..255
const TEX = new Uint8Array(64 * 64);
{
  const a = new Int32Array(64 * 64), b = new Int32Array(64 * 64);
  for (let i = 0; i < 4096; i++) a[i] = trnd() >>> 24;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += a[((y + dy) & 63) * 64 + ((x + dx) & 63)];
        b[y * 64 + x] = sum;
      }
    let lo = 1 << 30, hi = 0;
    for (let i = 0; i < 4096; i++) {
      if (b[i] < lo) lo = b[i];
      if (b[i] > hi) hi = b[i];
    }
    for (let i = 0; i < 4096; i++) a[i] = Math.floor(((b[i] - lo) * 255) / (hi - lo));
  }
  for (let i = 0; i < 4096; i++) TEX[i] = a[i];
}

// how fast a bubble on a skin grows by its radius (Q12 >> 8), Q8: quickly while small
const GR = new Int32Array(64);
for (let i = 0; i < 64; i++) GR[i] = Math.floor(600 / (i + 12));

// the light in the soda by row, Q8: brightest just above the light box
const LY = new Int32Array(H);
{
  let v = 4096;
  for (let y = BOX - 1; y >= 0; y--) {
    LY[y] = v >> 4;
    v = Math.floor((v * 4050) / 4096);
  }
  for (let y = BOX; y < H; y++) LY[y] = 256;
}
// the light pool across the columns, Q8, and the surface ellipse's half height per column, Q8
const COLF = new Int32Array(W), EX = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const dx = (x << 8) + 128 - AXIS;
  const d = dx < 0 ? -dx : dx;
  COLF[x] = 256 - Math.floor(((d >> 4) * (d >> 4) * 90) / ((RG >> 4) * (RG >> 4)));
  if (COLF[x] < 120) COLF[x] = 120;
  EX[x] = d < RG ? isqrt(RG2 - dx * dx) >> 3 : 0;
}
// the glass walls carry the light up from the box, Q8 by row
const WL = new Int32Array(H);
{
  let v = 4096;
  for (let y = BOX - 1; y >= 0; y--) {
    WL[y] = 40 + ((v * 190) >> 16);
    v = Math.floor((v * 3880) / 4096);
  }
}

// a raisin's shadow up the soda by rows above it, Q8: the light scattered round it fills it in
const SHD = new Int32Array(64);
{
  let v = 256 << 8;
  for (let k = 0; k < 64; k++) {
    SHD[k] = v >> 8;
    v = Math.floor((v * 61) / 64);
  }
}

// the soda's colour in full light, and the raisins' skins
const SODA = [70, 196, 186];
const SKIN = [
  [46, 10, 34], // dark raisin
  [120, 62, 14], // golden raisin
];
const RIMC = [
  [170, 32, 52],
  [255, 150, 40],
];

function newState() {
  return {
    init: 0,
    rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    n: 0,
    X: new Int32Array(NR), Z: new Int32Array(NR), Y: new Int32Array(NR),
    VX: new Int32Array(NR), VZ: new Int32Array(NR), VY: new Int32Array(NR),
    A: new Int32Array(NR), VA: new Int32Array(NR),
    AX: new Int32Array(NR), AY: new Int32Array(NR), M: new Int32Array(NR), KD: new Int32Array(NR),
    ON: new Int32Array(NR), BOT: new Int32Array(NR), TT: new Int32Array(NR), GQ: new Int32Array(NR), TOX: new Int32Array(NR), TOY: new Int32Array(NR),
    SA: new Int32Array(NR * NS), SR: new Int32Array(NR * NS),
    nb: 0,
    BX: new Int32Array(NB), BZ: new Int32Array(NB), BY: new Int32Array(NB), BR: new Int32Array(NB), BV: new Int32Array(NB),
    GX: new Int32Array(NG), GZ: new Int32Array(NG), GY: new Int32Array(NG), GP: new Int32Array(NG), GF: new Int32Array(NG), GO: new Int32Array(NG), GT: new Int32Array(NG),
    FH: new Int32Array(W), SP: new Int32Array(W),
    C: 52000, om: 0, dp: 0,
    pour: 0, pourx: 0, pnext: 0,
    t: 0, acc: 0,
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
// division toward zero, as C's integer division, so damping has no lean either way
const tdiv = (a, b) => Math.trunc(a / b);

// a random place in the glass's disc, at most rmax from the axis, Q8
function inDisc(s, rmax, out) {
  for (;;) {
    const x = rndi(s, 2 * rmax + 1) - rmax, z = rndi(s, 2 * rmax + 1) - rmax;
    if (x * x + z * z <= rmax * rmax) {
      out[0] = x;
      out[1] = z;
      return;
    }
  }
}
const P2 = [0, 0];

function seedRaisins(s) {
  for (let i = 0; i < NR; i++) {
    s.AX[i] = 900 + rndi(s, 360);
    s.AY[i] = 600 + rndi(s, 200);
    s.M[i] = (((s.AX[i] * s.AY[i]) >> 8) * 60) >> 8;
    s.KD[i] = rndi(s, 10) < 3 ? 1 : 0;
    s.GQ[i] = 130 + rndi(s, 260); // how fast its skin gathers gas, Q8
    s.TOX[i] = rndi(s, 64);
    s.TOY[i] = rndi(s, 64);
    s.A[i] = rnd(s) & 65535;
    for (let k = 0; k < NS; k++) {
      s.SA[i * NS + k] = rnd(s) & 65535;
      s.SR[i * NS + k] = 0;
    }
    inDisc(s, RG - 1536, P2);
    s.X[i] = P2[0];
    s.Z[i] = P2[1];
    s.Y[i] = YB - s.AY[i];
    s.ON[i] = 0;
  }
  for (let g = 0; g < NG; g++) {
    placeSite(s, g);
    s.GP[g] = rnd(s) & 65535;
    s.GO[g] = 1;
    s.GT[g] = 240 + rndi(s, 1800);
  }
}

// a place on the glass where bubbles start: four on the bottom, the rest on the wall
function placeSite(s, g) {
  if (g < 4) {
    inDisc(s, RG - 512, P2);
    s.GX[g] = P2[0];
    s.GZ[g] = P2[1];
    s.GY[g] = YB - 64;
  } else {
    const a = rnd(s) & 65535;
    s.GX[g] = (cosQ(a) * (RG - 96)) >> 14;
    s.GZ[g] = (sinQ(a) * (RG - 96)) >> 14;
    s.GY[g] = YS0 + 2560 + rndi(s, YB - YS0 - 4096);
  }
  s.GF[g] = 300 + rndi(s, 400);
}

// the surface's height at a squared distance from the axis (Q8 squared), Q8
const surfAt = (s, r2) => YS0 + (s.dp >> 1) - Math.floor((s.dp * (r2 >> 8)) / (RG2 >> 8));

function addBubble(s, x, z, y, r, v) {
  if (s.nb >= NB) return;
  const b = s.nb++;
  s.BX[b] = x;
  s.BZ[b] = z;
  s.BY[b] = y;
  s.BR[b] = r;
  s.BV[b] = v;
}

// the column a point at screen x (Q8) falls in, inside the glass
function colOf(x) {
  let c = (AXIS + x) >> 8;
  return c < 8 ? 8 : c > 55 ? 55 : c;
}

function tick(s) {
  s.t++;
  const fz = at3([40, 256, 660], s.k1);
  const g = ((s.C >> 4) * fz) >> 12; // the gas's drive, Q8
  const nsAct = at3([3, 7, 12], s.k3);
  const RD = at3([6000, 4600, 3600], s.k3); // the size a bubble lets go at, Q12
  const nuc = at3([70, 256, 560], s.k3);
  const shed = at3([0, 3, 14], s.k3), shedv = at3([0, 1, 3], s.k3); // how readily a full bubble is shaken off, of 4096 a tick
  const sz = at3(SIZE, s.k3); // smooth raisins are plump, wrinkled ones shrunken, Q8
  // the spoon: the soda's spin follows the knob over a second or so
  const omT = (s.k4 * OMAX) >> 8;
  s.om += tdiv(omT - s.om, 64);
  let dp = (s.om * s.om) >> 7;
  if (dp > 3584) dp = 3584;
  s.dp = dp;
  const f2 = (s.om * s.om) >> 11; // the pull toward the axis, Q16 of the radius a tick
  const cO = cosQ(s.om), sO = sinQ(s.om);
  const rom = (s.om * 3) >> 2;
  const cR = cosQ(rom), sR = sinQ(rom);

  // the gas runs down; a pour refills it
  s.C -= (s.C * 7) >> 16;
  if (s.pour > 0) {
    s.pour--;
    s.C += (65536 - s.C) >> 5;
    if (s.pour === 0) s.pnext = 6000 + rndi(s, 7200);
  } else if (--s.pnext <= 0) {
    s.pour = 150 + rndi(s, 90);
    s.pourx = (rndi(s, 32) - 16) << 8;
  }

  // the raisins the knob asks for: new ones drop in from the rim, extra ones are taken out
  const want = COUNTS[Math.min(4, Math.max(0, (s.k2 + 128) >> 8))];
  while (s.n < want) {
    const i = s.n++;
    inDisc(s, 2560, P2);
    s.X[i] = P2[0];
    s.Z[i] = P2[1];
    s.Y[i] = (RIM << 8) - 512;
    s.VX[i] = 0;
    s.VZ[i] = 0;
    s.VY[i] = 0;
    s.VA[i] = 0;
    s.BOT[i] = 0;
    s.ON[i] = 2;
    for (let k = 0; k < NS; k++) s.SR[i * NS + k] = 0;
  }
  while (s.n > want) s.ON[--s.n] = 0;

  // the glass's bubble trains: a place runs out of trapped gas and goes quiet, then another starts
  for (let q = 0; q < NG; q++) {
    if (--s.GT[q] <= 0) {
      if (s.GO[q]) {
        s.GO[q] = 0;
        s.GT[q] = 240 + rndi(s, 960);
      } else {
        placeSite(s, q);
        s.GO[q] = 1;
        s.GT[q] = 480 + rndi(s, 1320);
      }
    }
    if (!s.GO[q]) continue;
    s.GP[q] += (g * s.GF[q]) >> 4;
    if (s.GP[q] >= 65536) {
      s.GP[q] -= 65536;
      addBubble(s, s.GX[q], s.GZ[q], s.GY[q], 500 + rndi(s, 200), 4);
    }
  }
  // the pour: a stream from above drives bubbles down and pushes the foam up
  if (s.pour > 0) {
    for (let k = 0; k < 3; k++) {
      const y = YS0 + 256 + rndi(s, 6144 + (s.pour << 5));
      addBubble(s, s.pourx + rndi(s, 1025) - 512, rndi(s, 1537) - 768, y, 600 + rndi(s, 2400), 0);
    }
    // the stream whips up a head across the glass, thickest where it lands
    const c = colOf(s.pourx);
    for (let d = -12; d <= 12; d++) {
      const cc = c + d;
      if (cc >= 8 && cc < 56) s.FH[cc] += 24 - (d < 0 ? -d : d);
    }
    s.SP[c] = 255;
  }

  // free bubbles: rise, grow, turn with the soda and gather on the axis
  let w = 0;
  for (let b = 0; b < s.nb; b++) {
    let x = s.BX[b], z = s.BZ[b];
    if (s.om !== 0) {
      const nx = (x * cO - z * sO + 8192) >> 14, nz = (x * sO + z * cO + 8192) >> 14;
      x = nx - tdiv(nx * f2, 65536);
      z = nz - tdiv(nz * f2, 65536);
    }
    let r = s.BR[b] + ((g * 3) >> 8);
    if (r > 6000) r = 6000;
    const vt = 56 + ((r * 6) >> 8);
    let v = s.BV[b];
    v += (vt - v) >> 3;
    const y = s.BY[b] - v;
    const r2 = x * x + z * z;
    if (y <= surfAt(s, r2)) {
      // it bursts into the foam
      const c = colOf(x);
      s.FH[c] += ((r >> 6) * (r >> 6)) >> 6;
      if (r > 2600) s.SP[c] = 200;
      continue;
    }
    s.BX[w] = x;
    s.BZ[w] = z;
    s.BY[w] = y;
    s.BR[w] = r;
    s.BV[w] = v;
    w++;
  }
  s.nb = w;

  // raisins
  for (let i = 0; i < s.n; i++) {
    if (s.ON[i] === 2) {
      // falling from the rim through the air
      s.VY[i] += 24;
      s.Y[i] += s.VY[i];
      const ys = surfAt(s, s.X[i] * s.X[i] + s.Z[i] * s.Z[i]);
      if (s.Y[i] >= ys) {
        s.ON[i] = 1;
        s.VY[i] >>= 2;
        const c = colOf(s.X[i]);
        s.FH[c] += 200;
        s.SP[c] = 255;
        for (let k = 0; k < 6; k++) addBubble(s, s.X[i] + rndi(s, 1025) - 512, s.Z[i], s.Y[i] + rndi(s, 1024), 900 + rndi(s, 1800), 0);
      }
      continue;
    }
    const ax = (s.AX[i] * sz) >> 8, ay = (s.AY[i] * sz) >> 8;
    const ca = cosQ(s.A[i]), sa = sinQ(s.A[i]);
    const r2 = s.X[i] * s.X[i] + s.Z[i] * s.Z[i];
    const ys = surfAt(s, r2);
    const atTop = s.Y[i] - ay <= ys + 64;
    // a raisin that has just left the top starts no new bubbles until it lands or a while passes
    if (atTop) s.TT[i] = 0;
    else if (s.TT[i] < 100000) s.TT[i]++;
    const vyi = s.VY[i] < 0 ? -s.VY[i] : s.VY[i];
    const fresh = s.BOT[i] || (s.TT[i] > 240 && (s.VY[i] < 0 || vyi < 6));
    let V = 0, tq = 0;
    for (let k = 0; k < NS; k++) {
      const o = i * NS + k;
      let r = s.SR[o];
      if (k >= nsAct) {
        s.SR[o] = 0;
        continue;
      }
      const ex = (cosQ(s.SA[o]) * ax) >> 14, ey = (sinQ(s.SA[o]) * ay) >> 14;
      const wx = (ex * ca - ey * sa) >> 14, wy = (ex * sa + ey * ca) >> 14;
      if (r === 0) {
        if (fresh && rndi(s, 65536) < ((((g * s.GQ[i]) >> 8) * nuc) >> 6)) r = 300;
      } else {
        if (fresh) r += (((g * s.GQ[i]) >> 8) * GR[r >> 8]) >> 8;
        if (atTop && wy < (ay >> 2) && rndi(s, 6) === 0) {
          // it reaches the air and bursts
          const c = colOf(s.X[i] + wx);
          s.SP[c] = 160 + (r >> 6);
          s.FH[c] += r >> 6;
          r = 0;
        } else if (r >= RD) {
          // as large as the wrinkle lets it grow; moving through the soda shakes some off
          r = RD;
          const vy = s.VY[i] < 0 ? -s.VY[i] : s.VY[i];
          if (rndi(s, 4096) < (atTop ? 40 + shed * 4 : shed + ((vy * shedv) >> 2))) {
            addBubble(s, s.X[i] + wx, s.Z[i], s.Y[i] + wy, r, vy);
            r = 0;
          }
        }
      }
      s.SR[o] = r;
      if (r > 0) {
        const q = r >> 4;
        const vol = (((q * q) >> 8) * q) >> 8;
        V += vol;
        tq += (vol * wx) >> 8;
      }
    }
    // lift against weight, and the turn the lopsided lift gives
    let F = V - s.M[i];
    F = F < -600 ? -600 : F > 600 ? 600 : F;
    s.VY[i] += (-F * 3) >> 8;
    s.VY[i] -= tdiv(s.VY[i], 16);
    s.VA[i] -= (tq * 9) >> 10;
    // at the top the raisin rolls over, bringing its lower bubbles up into the air
    if (atTop) {
      s.VA[i] += s.VA[i] >= 0 ? 120 : -120;
      if (s.VA[i] > 900) s.VA[i] = 900;
      if (s.VA[i] < -900) s.VA[i] = -900;
    }
    s.VA[i] -= tdiv(s.VA[i], s.BOT[i] ? 4 : 16);
    s.A[i] = (s.A[i] + s.VA[i]) & 65535;
    // a slow wander, and the soda's turn
    s.VX[i] += rndi(s, 9) - 4;
    s.VZ[i] += rndi(s, 9) - 4;
    s.VX[i] -= tdiv(s.VX[i], s.BOT[i] ? 4 : 16);
    s.VZ[i] -= tdiv(s.VZ[i], s.BOT[i] ? 4 : 16);
    let x = s.X[i] + tdiv(s.VX[i], 2), z = s.Z[i] + tdiv(s.VZ[i], 2);
    if (s.om !== 0) {
      const nx = (x * cR - z * sR + 8192) >> 14, nz = (x * sR + z * cR + 8192) >> 14;
      x = nx;
      z = nz;
      // on the bottom the spin's undertow carries them to the middle
      if (s.BOT[i]) {
        x -= tdiv(x * f2, 65536);
        z -= tdiv(z * f2, 65536);
      }
    }
    // the pour pushes the ones near the stream down
    if (s.pour > 0) {
      const d = x - s.pourx;
      if (d > -1536 && d < 1536 && s.Y[i] < YS0 + 7680) s.VY[i] += 5;
    }
    let y = s.Y[i] + s.VY[i];
    // the walls
    const rmax = RG - ((ax * 3) >> 2);
    const rr = x * x + z * z;
    if (rr > rmax * rmax) {
      const d = isqrt(rr) + 1;
      x = Math.trunc((x * rmax) / d);
      z = Math.trunc((z * rmax) / d);
    }
    // the bottom and the surface
    s.BOT[i] = 0;
    if (y >= YB - ay) {
      y = YB - ay;
      if (s.VY[i] > 0) s.VY[i] = 0;
      s.BOT[i] = 1;
    }
    const ys2 = surfAt(s, x * x + z * z);
    const top = ys2 - (F > 0 ? ay >> 2 : 0) + ay;
    if (y < top) {
      y = top;
      if (s.VY[i] < 0) s.VY[i] = 0;
    }
    s.X[i] = x;
    s.Z[i] = z;
    s.Y[i] = y;
  }
  // raisins push each other apart
  for (let i = 0; i < s.n; i++) {
    if (s.ON[i] !== 1) continue;
    const ri = (((s.AX[i] + s.AY[i]) >> 1) * sz) >> 8;
    for (let j = i + 1; j < s.n; j++) {
      if (s.ON[j] !== 1) continue;
      const rr = ri + ((((s.AX[j] + s.AY[j]) >> 1) * sz) >> 8);
      const dx = s.X[j] - s.X[i], dy = s.Y[j] - s.Y[i], dz = s.Z[j] - s.Z[i];
      if (dx > rr || dx < -rr || dy > rr || dy < -rr || dz > rr || dz < -rr) continue;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= rr * rr) continue;
      const d = isqrt(d2) + 1;
      const push = (rr - d) >> 1;
      const px = Math.trunc((dx * push) / d), py = Math.trunc((dy * push) / d), pz = Math.trunc((dz * push) / d);
      s.X[i] -= px;
      s.Z[i] -= pz;
      s.X[j] += px;
      s.Z[j] += pz;
      if (!s.BOT[i]) s.Y[i] -= py;
      if (!s.BOT[j]) s.Y[j] += py;
      const rv = s.VY[j] - s.VY[i];
      if ((rv > 0) !== (dy > 0)) {
        s.VY[i] += rv >> 2;
        s.VY[j] -= rv >> 2;
      }
    }
  }
  // the foam settles and spreads, the sparkles fade
  for (let c = 8; c < 56; c++) {
    let f = s.FH[c];
    f -= (f >> 8) + (f > 0 ? 1 : 0);
    s.FH[c] = f < 0 ? 0 : f > 2048 ? 2048 : f;
    s.SP[c] -= s.SP[c] >> 3;
  }
  for (let c = 9; c < 55; c++) {
    const d = (s.FH[c - 1] + s.FH[c + 1] - 2 * s.FH[c]) >> 3;
    s.FH[c] += d;
  }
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
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    seedRaisins(s);
    s.n = COUNTS[Math.min(4, Math.max(0, (s.k2 + 128) >> 8))];
    for (let i = 0; i < s.n; i++) s.ON[i] = 1;
    s.pnext = 1800 + rndi(s, 6000);
    // the glass has been standing a while when the panel opens
    for (let t = 0; t < 1200; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the frame: colour sums and, per LED, the depth of the nearest raisin there
const FR = new Int32Array(W * H), FG = new Int32Array(W * H), FB = new Int32Array(W * H);
const ZB = new Int8Array(W * H);
const SH = new Int32Array(W * H); // the raisins' shadows in the soda, Q8
const ORD = new Int32Array(NR);

function splat(x, y, z, c, cr, cg, cb) {
  // a soft bead at a Q8 point: its light split over the four LEDs round it
  const px = x - 128, py = y - 128;
  const x0 = px >> 8, y0 = py >> 8, fx = px & 255, fy = py & 255;
  const zq = z >> 8;
  for (let k = 0; k < 4; k++) {
    const xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const o = yy * W + xx;
    if (ZB[o] > zq) continue;
    const wx = k & 1 ? fx : 256 - fx, wy = k >> 1 ? fy : 256 - fy;
    const wgt = (((wx * wy) >> 8) * c) >> 8;
    FR[o] += (cr * wgt) >> 8;
    FG[o] += (cg * wgt) >> 8;
    FB[o] += (cb * wgt) >> 8;
  }
}

// a bubble by its size (r Q12): a bright bead, and round one wider than an LED a ring of four
function bead(x, y, z, r, c, cr, cg, cb) {
  splat(x, y, z, c, cr, cg, cb);
  const rr = r >> 4;
  if (rr < 160) return;
  const o = (rr * 3) >> 2, c2 = c >> 1;
  splat(x - o, y, z, c2, cr, cg, cb);
  splat(x + o, y, z, c2, cr, cg, cb);
  splat(x, y - o, z, c2, cr, cg, cb);
  splat(x, y + o, z, c2, cr, cg, cb);
}

export function draw(display, params) {
  const s = params.st;
  const ysr = YS0 - (s.dp >> 1); // the surface at the glass's wall
  const sz = at3(SIZE, s.k3);
  // each raisin shades the soda above it from the light box, a plump one less
  const sk = at3([80, 150, 210], s.k3);
  SH.fill(0);
  for (let i = 0; i < s.n; i++) {
    if (!s.ON[i]) continue;
    const axs = ((s.AX[i] * sz) >> 8) + 128;
    const cx = AXIS + s.X[i], cy = s.Y[i] + (s.Z[i] >> 3);
    const yc = cy >> 8;
    for (let x = (cx - axs) >> 8; x <= (cx + axs) >> 8; x++) {
      if (x < 8 || x > 55) continue;
      const q = Math.trunc((((x << 8) + 128 - cx) * 256) / axs);
      if (q <= -256 || q >= 256) continue;
      const wc = ((256 - ((q * q) >> 8)) * sk) >> 8;
      for (let k = 0; k < 64 && yc - k >= 0; k++) SH[(yc - k) * W + x] += (wc * SHD[k]) >> 8;
    }
  }
  // the room, the light box, the glass and the soda
  for (let y = 0; y < H; y++) {
    const yq = (y << 8) + 128;
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      ZB[o] = -128;
      let r = 2, gg = 3, b = 5;
      if (y >= BOX) {
        const f = COLF[x];
        if (y === BOX) {
          r = (200 * f) >> 8;
          gg = (240 * f) >> 8;
          b = (250 * f) >> 8;
        } else {
          r = (110 * f) >> 8;
          gg = (190 * f) >> 8;
          b = (205 * f) >> 8;
        }
      } else if (x === 6 || x === 7 || x === 56 || x === 57) {
        if (y >= RIM) {
          const l = x === 6 || x === 57 ? WL[y] : (WL[y] * 180) >> 8;
          r = (100 * l) >> 8;
          gg = (190 * l) >> 8;
          b = (200 * l) >> 8;
        }
      } else if (x > 7 && x < 56) {
        const e = EX[x];
        const lc = (LY[y] * COLF[x]) >> 8;
        if (yq >= YB + e) {
          // the glass's thick base, lit through
          const ring = yq < YB + e + 384 ? 60 : 0;
          r = ((120 + ring) * COLF[x]) >> 8;
          gg = ((210 + ring) * COLF[x]) >> 8;
          b = ((215 + ring) * COLF[x]) >> 8;
        } else if (yq >= ysr + e) {
          const sh = SH[o] > 210 ? 210 : SH[o];
          const ls = (lc * (256 - sh)) >> 8;
          r = 3 + ((SODA[0] * ls) >> 8);
          gg = 4 + ((SODA[1] * ls) >> 8);
          b = 6 + ((SODA[2] * ls) >> 8);
        } else if (yq >= ysr - e) {
          // the surface seen from a little above, lit from beneath
          const l = 60 + ((lc * 3) >> 1);
          r = (SODA[0] * l) >> 8;
          gg = (SODA[1] * l) >> 8;
          b = (SODA[2] * l) >> 8;
        } else {
          r = 2;
          gg = 4;
          b = 6;
        }
        // the rim catches the light the glass carries up
        const dr = yq - (RIM << 8);
        if ((dr >= e - 160 && dr < e + 96) || (dr >= -e - 96 && dr < -e + 160)) {
          r += 50;
          gg += 90;
          b += 96;
        }
      }
      FR[o] = r;
      FG[o] = gg;
      FB[o] = b;
    }
  }
  // the funnel the spin draws down in the middle, seen through the soda
  if (s.dp > 256) {
    for (let x = 8; x < 56; x++) {
      const dx = (x << 8) + 128 - AXIS;
      const yf = YS0 + (s.dp >> 1) - Math.floor((s.dp * ((dx * dx) >> 8)) / (RG2 >> 8));
      for (let y = ysr >> 8; y < H && (y << 8) < yf + 256; y++) {
        const yq = (y << 8) + 128;
        if (yq < ysr + EX[x]) continue;
        const o = y * W + x;
        if (yq > yf - 256) {
          FR[o] += 70;
          FG[o] += 90;
          FB[o] += 95;
        } else {
          FR[o] = (FR[o] * 3) >> 2;
          FG[o] = (FG[o] * 3) >> 2;
          FB[o] = (FB[o] * 3) >> 2;
        }
      }
    }
  }
  // foam on the surface, and the bursts in it
  for (let x = 8; x < 56; x++) {
    const fh = s.FH[x];
    const top = ysr - EX[x] - fh;
    const bot = ysr + EX[x];
    for (let y = top >> 8; y <= bot >> 8; y++) {
      if (y < 0) continue;
      const yq = (y << 8) + 128;
      if (yq < top || yq > bot) continue;
      const o = y * W + x;
      // thin foam lets the surface show through
      const th = fh > 512 ? 256 : fh >> 1;
      const t = TEX[((y * 3 + (s.t >> 3)) & 63) * 64 + ((x * 5) & 63)];
      const l = (th * (150 + (t >> 1))) >> 8;
      FR[o] += (200 * l) >> 8;
      FG[o] += (225 * l) >> 8;
      FB[o] += (220 * l) >> 8;
    }
    if (s.SP[x] > 8) {
      const o = ((ysr + EX[x] - 128) >> 8) * W + x;
      FR[o] += s.SP[x] >> 1;
      FG[o] += s.SP[x] >> 1;
      FB[o] += s.SP[x] >> 1;
    }
  }
  // the pour's stream
  if (s.pour > 0) {
    const sx = AXIS + s.pourx + ((sinQ((s.t & 65535) * 1500) * 180) >> 14);
    for (let y = 0; (y << 8) < ysr; y++) {
      for (let k = -2; k <= 2; k++) {
        const x = (sx >> 8) + k;
        const d = ((x << 8) + 128 - sx) >> 4;
        const wgt = 256 - ((d * d) >> 4);
        if (wgt <= 0 || x < 0 || x >= W) continue;
        const t = TEX[((y + s.t * 3) & 63) * 64 + (x & 63)];
        const l = (wgt * (120 + (t >> 1))) >> 8;
        const o = y * W + x;
        FR[o] += (150 * l) >> 8;
        FG[o] += (225 * l) >> 8;
        FB[o] += (235 * l) >> 8;
      }
    }
  }
  // the raisins, far ones first
  const wa = at3([12, 64, 140], s.k3), ta = at3([60, 128, 190], s.k3); // how deep the wrinkles cut the edge and the skin
  const tr = at3([150, 40, 0], s.k3); // how much light a plump skin lets through from below
  let m = 0;
  for (let i = 0; i < s.n; i++) {
    if (!s.ON[i]) continue;
    let j = m++;
    while (j > 0 && s.Z[ORD[j - 1]] > s.Z[i]) {
      ORD[j] = ORD[j - 1];
      j--;
    }
    ORD[j] = i;
  }
  for (let q = 0; q < m; q++) {
    const i = ORD[q];
    const ax = (s.AX[i] * sz) >> 8, ay = (s.AY[i] * sz) >> 8;
    const cx = AXIS + s.X[i], cy = s.Y[i] + (s.Z[i] >> 3);
    const ca = cosQ(s.A[i]), sa = sinQ(s.A[i]);
    const iax = Math.floor(4194304 / ax), iay = Math.floor(4194304 / ay);
    const zq = s.Z[i] >> 8;
    const kd = s.KD[i];
    const fog = (RG - s.Z[i]) >> 8; // LEDs of soda in front of it, 0..48
    const x0 = (cx - ax - 256) >> 8, x1 = (cx + ax + 256) >> 8;
    const y0 = (cy - ax - 256) >> 8, y1 = (cy + ax + 256) >> 8;
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= H) continue;
      const dy = (y << 8) + 128 - cy;
      for (let x = x0; x <= x1; x++) {
        if (x < 8 || x > 55) continue;
        const dx = (x << 8) + 128 - cx;
        const lx = (dx * ca + dy * sa) >> 14, ly = (dy * ca - dx * sa) >> 14;
        const nx = (lx * iax) >> 14, ny = (ly * iay) >> 14;
        const u = (nx * nx + ny * ny) >> 8;
        if (u > 360) continue;
        const t = TEX[(((ly >> 8) + s.TOY[i]) & 63) * 64 + (((lx >> 8) + s.TOX[i]) & 63)];
        if (u >= 256 + (((t - 128) * wa) >> 8)) continue;
        const o = y * W + x;
        // the skin by its wrinkles, lit from below: the lower edge glows through
        const sh = 278 - ta + ((t * ta) >> 8);
        let down = 128 + ((dy * (iay >> 1)) >> 14);
        down = down < 0 ? 0 : down > 256 ? 256 : down;
        let rim = u > 110 ? ((u - 110) * down) >> 6 : 0;
        rim += (tr * down) >> 8;
        if (rim > 256) rim = 256;
        let r = (SKIN[kd][0] * sh) >> 8, gg = (SKIN[kd][1] * sh) >> 8, b = (SKIN[kd][2] * sh) >> 8;
        r += (RIMC[kd][0] * rim) >> 8;
        gg += (RIMC[kd][1] * rim) >> 8;
        b += (RIMC[kd][2] * rim) >> 8;
        // seen through the soda in front of it
        r += ((FR[o] - r) * fog) >> 7;
        gg += ((FG[o] - gg) * fog) >> 7;
        b += ((FB[o] - b) * fog) >> 7;
        FR[o] = r;
        FG[o] = gg;
        FB[o] = b;
        ZB[o] = zq;
      }
    }
    // its bubbles, bright beads on the skin
    for (let k = 0; k < NS; k++) {
      const r = s.SR[i * NS + k];
      if (r === 0) continue;
      const o = i * NS + k;
      const ex = (cosQ(s.SA[o]) * (ax + (r >> 4))) >> 14, ey = (sinQ(s.SA[o]) * (ay + (r >> 4))) >> 14;
      const wx = (ex * ca - ey * sa) >> 14, wy = (ex * sa + ey * ca) >> 14;
      let c = 120 + (r >> 5);
      if (c > 255) c = 255;
      bead(cx + wx, cy + wy, s.Z[i] + 256, r, c, 200, 245, 240);
    }
  }
  // the free bubbles, brighter low in the glass where the light is
  for (let b = 0; b < s.nb; b++) {
    const sx = AXIS + s.BX[b], sy = s.BY[b] + (s.BZ[b] >> 3);
    const row = sy >> 8;
    const l = row >= 0 && row < H ? LY[row] : 0;
    let c = (((s.BR[b] >> 4) + 110) * (110 + (l >> 1))) >> 8;
    if (c > 255) c = 255;
    bead(sx, sy, s.BZ[b], s.BR[b], c, 170, 235, 230);
  }
  for (let o = 0; o < W * H; o++) {
    const r = FR[o], g = FG[o], b = FB[o];
    display.setPixel(o & 63, o >> 6, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
  }
}
