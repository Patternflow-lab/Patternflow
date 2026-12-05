// ===== Patternflow pattern =====
// Title:   Wimshurst
// Family:  wimshurst
// Idea:    Two counter-rotating discs of foil sectors grow amber and ice-blue charge out of a trace, two combs pour it into a pair of glass jars, and when the jars differ enough a violet-white spark snaps across the brass gap, the build-up begins again and now and then runs the other way round.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Wimshurst influence machine (James Wimshurst, 1880s, years from memory); the sector charge model and the drawing original, pattern round 351
// Round:   351
// ===============================
// @matrix 64x128
// @knobs Sectors=8..24, Crossbar=-45..45, Gap=9..30, Jars=0..1
//
// Knob 1: Sectors. How many foil sectors each disc carries, 8 at the opening and up to 24. Eight gives broad wedges that pass charge on slowly; at 24 a brush meets a fresh sector every 0.08 s and the disc is a ring of slats. Changing it empties the discs, and the build-up starts again from a trace.
// Knob 2: Crossbar. The angle in degrees that both neutraliser bars are swung from the symmetric position, -45 to 45 and 2 at the opening. The bars cross as an X 40 degrees wide and the charged halves of the discs are split along them, so turning it swings the lobes round the disc. Towards either end the combs pick up less from the lobes and the sparks slow down, to about a minute apart at 45 with the longest gap and the biggest jars.
// Knob 3: Gap. The length of the spark gap between the brass balls in LED, 9 at the opening and up to 30. A short gap breaks down at a tenth of the corona cap, snaps about every 0.8 s with a small straight spark, and leaves about two fifths of the charge on the discs. A long gap needs nearly a third of the cap, waits around 11 s with the biggest jars, then throws a long arc with up to three forks that blacks the discs out.
// Knob 4: Jars. The capacity of the two Leyden jars, 0 to 1 and 0.06 at the opening, which is 26 units at 0 and 190 at 1 on a ladder of eight steps, each about 30 percent above the last. A small pair fills in a fraction of a second, so sparks follow one another every 0.8 s while the discs stay lit; a large pair takes over 10 s to fill, the discs sit near half their charge cap the whole time, and each spark carries the energy of a full jar.
//
// The picture. The discs stand in the upper half, centred on LED (32, 34), a ring of foil 17 LED deep and 57 LED across. The front disc's sectors glow amber where positive and ice-blue where negative, as bright as the charge on that sector, and the back disc shows through the gaps at 47 percent, turning the other way. Two thin lines cross at the centre, the front bar bright and the rear one fainter, with a small glow at each end where a brush sits and charge is moving. A short comb stands at each side of the rim and lights with the charge it collects. Below, a glass jar 10 LED wide at each edge fills from the floor in the colour of its charge, a brass wire runs from each jar to a brass ball on row 84, and the gap between the balls is where the spark appears: a jagged white line of 16 segments with a violet halo that decays over about 0.4 s and strikes a second time 0.1 s later. A faint violet corona stands on the balls as the voltage nears breakdown. No frame and no table.
//
// The model. N sectors a disc, each holding a whole-number charge capped near 880; the cap wanders between 760 and 1000 on two slow clocks. The front disc turns at 0.50 turn a second and the back disc the other way at 0.43, each on a speed that surges by about a tenth on clocks of 47, 83, 61 and 109 s, so the discs never keep one phase. A bar joins the two sectors under its brushes: they pool their charge and split it again, shifted by 2.2 times the difference of the two sectors of the other disc that face them, so a trace on one disc is answered with the opposite sign on the other, and each loop of two answers multiplies it by about 4.8 before leakage (1/64 a step) and the cap. The bars stand 70 degrees either side of the comb axis, so the charge settles into two lobes split along them, and the left comb takes one sign from both discs and the right comb the other. A comb moves a quarter of the gap between its sector's charge and its jar's potential each step. Sectors hand a share of their difference to both neighbours, 1/36 at 8 sectors and 1/10 from 15 up, which flattens any alternating pattern. The gap breaks down when the two jars differ by 0.10 to 0.31 of the cap, set by the gap length, times a draw from 0.8 to 1.2. A spark leaves each jar 0 to 15 percent of its charge, takes the discs down to a share that falls as the energy (capacity times gap squared) rises, locks the gap for 0.43 to 0.93 s, and one time in five turns what is left the other way round. Traces of 40 to 179 units fall on random sectors about eight times a second, which is all the seed a stalled machine gets.
//
// Device twin: wimshurst.h draws the same frames, to the LED. Everything is whole numbers on a quarter-table sine, a 256 step palette and a table of the LED in the discs with their angle and radius; the model steps 1/61 s, every random number is one 32-bit draw, and the clocks count microseconds.

const W = 64;
const H = 128;
const STEP_US = 16384; // one model step, 1/61 s
const MAXSTEP = 6;
const PRE_STEPS = 856; // 14 s of history before the first frame
const NMAX = 24;
const CX = 32, CY = 34; // disc centre, LED
const RIN8 = 92, ROUT8 = 228; // foil band, Q3 LED: 11.5 to 28.5
const LO = 11141, HI = 65536 - 11141; // foil edges inside a sector, of 65536
const GAM = 12743; // each bar's angle from the comb axis at the symmetric position, 70 degrees
const SY0 = 62; // the spark's rows start here
const SH = H - SY0;
const YG = 84; // the gap's row
const BALL8 = 666; // brass ball radius, Q8 LED (2.6)
const JY0 = 88, JY1 = 121; // jar glass rows
const JXL = 3, JXR = 51, JW = 10; // jar glass columns

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 1024 steps a turn, built from a quarter table so the twin can carry the same numbers
const QS = new Int32Array(257);
for (let i = 0; i <= 256; i++) QS[i] = Math.round(Math.sin((i * Math.PI) / 512) * 16384);
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8, j = i & 255;
  SIN[i] = q === 0 ? QS[j] : q === 1 ? QS[256 - j] : q === 2 ? -QS[j] : -QS[256 - j];
}

// jar capacity from the Jars knob: eight steps of a geometric ladder
const CAPS = [26, 34, 46, 62, 82, 104, 130, 160, 190, 190];

// palette by charge: index 128 is none, up is positive amber, down is negative ice-blue
const PAL = new Uint8Array(256 * 3);
{
  const AM = [[34, 24, 18, 0], [112, 64, 10, 60], [255, 160, 24, 165], [255, 212, 100, 232], [255, 240, 196, 255]];
  const BL = [[24, 30, 46, 0], [14, 60, 130, 70], [40, 150, 255, 170], [140, 215, 255, 235], [225, 245, 255, 255]];
  const ramp = (st, b, c) => {
    for (let s = 1; s < st.length; s++)
      if (b <= st[s][3]) return st[s - 1][c] + (((st[s][c] - st[s - 1][c]) * (b - st[s - 1][3])) / (st[s][3] - st[s - 1][3]) | 0);
    return st[st.length - 1][c];
  };
  for (let i = 0; i < 256; i++) {
    const k = i >= 128 ? i - 128 : 128 - i;
    const b = (k * (254 - k) * 255 / 16129) | 0; // 1 - (1 - v)^2 of v = k/127
    const st = i >= 128 ? AM : BL;
    for (let c = 0; c < 3; c++) PAL[i * 3 + c] = k === 0 ? [26, 30, 40][c] : ramp(st, b, c);
  }
}

// the discs' LED: where they are, their angle in 65536 a turn from the centre, their radius in eighths and the radial cover
const DISC_N = (() => {
  let n = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - CX, dy = y + 0.5 - CY;
      const r8 = Math.floor(Math.sqrt(dx * dx + dy * dy) * 8 + 0.5);
      if (r8 > RIN8 - 8 && r8 < ROUT8 + 8) n++;
    }
  return n;
})();
const DISC_IDX = new Uint16Array(DISC_N);
const DISC_ANG = new Uint16Array(DISC_N);
const DISC_R8 = new Uint8Array(DISC_N);
const DISC_RA = new Uint8Array(DISC_N);
{
  let n = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - CX, dy = y + 0.5 - CY;
      const r8 = Math.floor(Math.sqrt(dx * dx + dy * dy) * 8 + 0.5);
      if (r8 > RIN8 - 8 && r8 < ROUT8 + 8) {
        DISC_IDX[n] = y * W + x;
        DISC_ANG[n] = Math.floor((Math.atan2(dy, dx) / (2 * Math.PI)) * 65536 + 0.5) & 65535;
        DISC_R8[n] = r8;
        DISC_RA[n] = clampi((r8 - (RIN8 - 8)) * 16, 0, 255) * clampi((ROUT8 + 8 - r8) * 16, 0, 255) >> 8;
        n++;
      }
    }
}

// a soft falloff over a 7 by 7 patch, by squared distance
const HB = new Int32Array(19);
for (let d = 0; d < 19; d++) HB[d] = Math.max(0, 255 - 21 * d);

function newState() {
  return {
    ready: false, acc: 0,
    N: 0,
    QA: new Int32Array(NMAX), QB: new Int32Array(NMAX), TA: new Int32Array(NMAX), TB: new Int32Array(NMAX),
    JL: 0, JR: 0,
    oA: 0x2f3a1c55, oB: 0x9c41e7a3, dA: 0, dB: 0,
    // clocks: speed surges, cap, gain
    cs1: 0x1b873593, cs2: 0x5bd1e995, cs3: 0x85ebca6b, cs4: 0xc2b2ae35,
    // knobs as whole numbers
    dq: 0, gq: 0, cap: 11,
    // dynamic
    g: 563, qm: 1000, jit: 256, lock: 0, flash: 0,
    flow: new Int32Array(6), // brush activity
    // the spark
    live: 0, restrike: -1,
    px: new Int32Array(17), py: new Int32Array(17),
    nb: 0, bx: new Int32Array(9), by: new Int32Array(9),
    core: new Uint8Array(W * SH), halo: new Uint8Array(W * SH),
    fb: new Uint8Array(W * H * 3),
    vthr: 1,
  };
}

// ---- the model ----

// a neutraliser bar over disc Q, whose sectors turn with phase ph in direction dir (+1 or -1), facing the sectors of Qo
function bar(st, Q, ph, dir, Qo, pho, diro, e1, e2, k) {
  const N = st.N;
  const p1 = ((e1 - dir * ph) & 65535) * N, p2 = ((e2 - dir * ph) & 65535) * N;
  const u1 = p1 & 65535, u2 = p2 & 65535;
  if (u1 < LO || u1 >= HI || u2 < LO || u2 >= HI) return; // a brush off the foil
  const i1 = p1 >>> 16, i2 = p2 >>> 16;
  const j1 = (((e1 - diro * pho) & 65535) * N) >>> 16, j2 = (((e2 - diro * pho) & 65535) * N) >>> 16;
  const S = Q[i1] + Q[i2];
  const D = Qo[j1] - Qo[j2];
  const T1 = ((S * 256 - st.g * D) / 512) | 0;
  const d1 = ((T1 - Q[i1]) / 2) | 0;
  Q[i1] += d1;
  Q[i2] -= d1;
  const a = Math.abs(d1);
  if (a > st.flow[k]) st.flow[k] = a;
}

// a comb at angle e takes from disc Q's sector, to jar charge J
function comb(st, Q, ph, dir, e, J) {
  const N = st.N, C = st.cap;
  const p = ((e - dir * ph) & 65535) * N;
  const u = p & 65535;
  if (u < LO || u >= HI) return J;
  const i = p >>> 16;
  const t = ((Q[i] * C - J) / (4 * C)) | 0;
  Q[i] -= t;
  return J + t;
}

// each sector gives a share of the difference to its two neighbours round the ring, from Q into T
function creep(Q, T, N, dv) {
  for (let i = 0; i < N; i++) {
    const l = Q[i === 0 ? N - 1 : i - 1], r = Q[i === N - 1 ? 0 : i + 1];
    T[i] = Q[i] + (((l + r - 2 * Q[i]) / dv) | 0);
  }
}

function fire(st) {
  const N = st.N, C = st.cap;
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32();
  st.jit = 205 + (((r1 >>> 24) * 102) >> 8);
  // the jars keep a few percent, the discs keep less the more energy the spark carried
  const resJ = (r2 >>> 24) * 38 >> 8;
  st.JL = ((st.JL * resJ) / 256) | 0;
  st.JR = ((st.JR * resJ) / 256) | 0;
  const en = (C * st.gq * st.gq) >> 12; // capacity times gap squared
  let keep = (250 * 120) / (120 + en) | 0;
  keep = (keep * (160 + ((r3 >>> 24) >> 1))) >> 8; // a spread of 0.62 to 1.12
  const flip = ((r3 >>> 8) & 255) < 52 ? -1 : 1;
  for (let i = 0; i < N; i++) {
    st.QA[i] = ((st.QA[i] * keep * flip) / 256) | 0;
    st.QB[i] = ((st.QB[i] * keep * flip) / 256) | 0;
  }
  st.lock = 26 + ((r1 >>> 8) & 31);
  st.flash = 255;
  // the path: a ball surface each side, sixteen segments, displaced by halves
  const gap = st.gq; // Q4 LED
  const x0 = (32 * 16) - (gap >> 1), x1 = (32 * 16) + (gap >> 1), yc = YG * 16 + 8;
  st.px[0] = x0; st.py[0] = yc;
  st.px[16] = x1; st.py[16] = yc;
  const A0 = (gap * 66) >> 8; // Q4 LED
  const mid = (a, b, c, amp) => {
    const r = rnd32();
    const v = r >>> 16, m = (((v & 32767) + 16384) * amp / 49152) | 0; // a third to the whole of amp
    st.px[b] = ((st.px[a] + st.px[c]) >> 1) + ((((r & 65535) - 32768) * (amp >> 1)) >> 15);
    st.py[b] = ((st.py[a] + st.py[c]) >> 1) + (v & 32768 ? m : -m);
  };
  let amp = A0;
  for (let span = 8; span >= 1; span >>= 1) {
    for (let a = 0; a < 16; a += span * 2) mid(a, a + span, a + span * 2, amp);
    amp = (amp * 5) >> 3;
  }
  // forks
  const nb = gap >= 27 * 16 ? 3 : gap >= 22 * 16 ? 2 : gap >= 15 * 16 ? 1 : 0;
  st.nb = nb;
  for (let b = 0; b < nb; b++) {
    const r = rnd32();
    const k = 1 + (r & 255) % 15;
    const up = (r >>> 8) & 1 ? -1 : 1;
    const len = 56 + (((r >>> 9) & 63) << 1); // Q4, 3.5 to 7.5 LED
    const sx = ((r >>> 16) & 255) - 128; // sideways drift, Q4
    st.bx[b * 3] = st.px[k];
    st.by[b * 3] = st.py[k];
    st.bx[b * 3 + 1] = st.px[k] + (sx >> 1) + (((r >>> 24) - 128) >> 1);
    st.by[b * 3 + 1] = st.py[k] + up * (len >> 1);
    st.bx[b * 3 + 2] = st.bx[b * 3 + 1] + sx + (((r >>> 20) & 15) - 8) * 6;
    st.by[b * 3 + 2] = st.by[b * 3 + 1] + up * (len >> 1) + 8;
  }
  strike(st, 256);
  st.restrike = 6;
  st.live = 1;
}

// draw the stored path into the spark layers at strength a of 256
function strike(st, a) {
  for (let s = 0; s < 16; s++) seg(st, st.px[s], st.py[s], st.px[s + 1], st.py[s + 1], a, 24);
  for (let b = 0; b < st.nb; b++) {
    const o = b * 3;
    seg(st, st.bx[o], st.by[o], st.bx[o + 1], st.by[o + 1], (a * 190) >> 8, 26);
    seg(st, st.bx[o + 1], st.by[o + 1], st.bx[o + 2], st.by[o + 2], (a * 140) >> 8, 20);
  }
  // the ball tips flash
  tip(st, st.px[0], st.py[0], a);
  tip(st, st.px[16], st.py[16], a);
}

function tip(st, x16, y16, a) {
  const cx = x16 >> 4, cy = y16 >> 4;
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || x >= W || y < SY0 || y >= H) continue;
      const v = (HB[dx * dx + dy * dy] * a) >> 9;
      const i = (y - SY0) * W + x;
      st.halo[i] = Math.min(255, st.halo[i] + v);
    }
}

function seg(st, x0, y0, x1, y1, a, ha) {
  const ax = x1 - x0, ay = y1 - y0;
  const n = (Math.max(Math.abs(ax), Math.abs(ay)) >> 3) + 1; // a sample every half LED
  for (let s = 0; s <= n; s++) {
    const x = x0 + ((ax * s) / n | 0), y = y0 + ((ay * s) / n | 0);
    // core: a bilinear splat, keep the brightest
    const tx = x - 8, ty = y - 8;
    const xi = tx >> 4, yi = ty >> 4, fx = tx & 15, fy = ty & 15;
    for (let k = 0; k < 4; k++) {
      const px = xi + (k & 1), py = yi + (k >> 1);
      if (px < 0 || px >= W || py < SY0 || py >= H) continue;
      const w = Math.min(255, ((k & 1 ? fx : 16 - fx) * (k >> 1 ? fy : 16 - fy) * a) >> 8);
      const i = (py - SY0) * W + px;
      if (w > st.core[i]) st.core[i] = w;
    }
    // halo: a soft blob every other sample
    if (!(s & 1)) {
      const cx = x >> 4, cy = y >> 4;
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const px = cx + dx, py = cy + dy;
          if (px < 0 || px >= W || py < SY0 || py >= H) continue;
          const v = (HB[dx * dx + dy * dy] * ha) >> 8;
          if (v === 0) continue;
          const i = (py - SY0) * W + px;
          st.halo[i] = Math.min(255, st.halo[i] + ((v * a) >> 8));
        }
    }
  }
}

function step(st) {
  // clocks
  st.cs1 = (st.cs1 + Math.imul(STEP_US, 91)) >>> 0; // 47 s
  st.cs2 = (st.cs2 + Math.imul(STEP_US, 52)) >>> 0; // 83 s
  st.cs3 = (st.cs3 + Math.imul(STEP_US, 70)) >>> 0; // 61 s
  st.cs4 = (st.cs4 + Math.imul(STEP_US, 39)) >>> 0; // 109 s
  const wA = 256 + ((SIN[st.cs1 >>> 22] * 18) >> 14) + ((SIN[st.cs2 >>> 22] * 12) >> 14);
  const wB = 256 + ((SIN[st.cs3 >>> 22] * 16) >> 14) + ((SIN[st.cs4 >>> 22] * 14) >> 14);
  st.dA = ((((STEP_US * 2147) >> 4) * wA) >> 4) >>> 0;
  st.dB = ((((STEP_US * 1847) >> 4) * wB) >> 4) >>> 0;
  st.oA = (st.oA + st.dA) >>> 0;
  st.oB = (st.oB + st.dB) >>> 0;
  st.qm = 880 + ((SIN[(st.cs2 >>> 22 ^ 0x155) & 1023] * 70) >> 14) + ((SIN[(st.cs4 >>> 22 ^ 0x2aa) & 1023] * 50) >> 14);
  st.g = 563 + ((SIN[(st.cs3 >>> 22 ^ 0x0f0) & 1023] * 50) >> 14);

  const N = st.N, pa = st.oA >>> 16, pb = st.oB >>> 16;
  const dq = st.dq;
  const F1 = (GAM + dq) & 65535, F2 = (F1 + 32768) & 65535;
  const R1 = (32768 - GAM + dq) & 65535, R2 = (R1 + 32768) & 65535;

  // the traces: a chance charge on some sector
  const r = rnd32();
  if ((r & 7) === 0) {
    const r2 = rnd32();
    const s = ((r2 >>> 4) & 4095) % N;
    const amp = 40 + (r2 >>> 16) % 140;
    const v = (r2 >>> 1) & 1 ? amp : -amp;
    if (r2 & 1) st.QA[s] += v;
    else st.QB[s] += v;
  }

  // the neutraliser bars: the front one joins two sectors of disc A, the rear one two of disc B
  bar(st, st.QA, pa, 1, st.QB, pb, -1, F1, F2, 0);
  bar(st, st.QB, pb, -1, st.QA, pa, 1, R1, R2, 2);

  // the combs, on the axis: right at 0, left at half a turn
  st.JR = comb(st, st.QA, pa, 1, 0, st.JR);
  st.JR = comb(st, st.QB, pb, -1, 0, st.JR);
  st.JL = comb(st, st.QA, pa, 1, 32768, st.JL);
  st.JL = comb(st, st.QB, pb, -1, 32768, st.JL);

  // charge creeps across the glass between neighbouring sectors: the fewer the sectors, the slower
  const dv = Math.max(10, ((16 * 144) / (N * N)) | 0);
  creep(st.QA, st.TA, N, dv);
  creep(st.QB, st.TB, N, dv);

  // leakage and the corona cap
  const qm = st.qm;
  for (let i = 0; i < N; i++) {
    let a = st.TA[i], b = st.TB[i];
    a -= (a / 64) | 0;
    b -= (b / 64) | 0;
    st.QA[i] = a > qm ? qm : a < -qm ? -qm : a;
    st.QB[i] = b > qm ? qm : b < -qm ? -qm : b;
  }
  for (let k = 0; k < 6; k++) st.flow[k] -= st.flow[k] >> 3;

  st.flash -= st.flash >> 3;

  // the spark fades
  if (st.live) {
    if (st.restrike >= 0 && --st.restrike === 0) strike(st, 150);
    let any = 0;
    const core = st.core, halo = st.halo;
    for (let i = 0; i < W * SH; i++) {
      const c = core[i], h = halo[i];
      if (c | h) {
        core[i] = (c * 196) >> 8;
        halo[i] = (h * 232) >> 8;
        any = 1;
      }
    }
    if (!any && st.restrike < 0) st.live = 0;
  }
  // the gap
  if (st.lock > 0) st.lock--;
  else {
    const V = st.JR - st.JL;
    const c = 416 + (((st.gq - 144) * 40) >> 4); // 0.10 of the cap at 9 LED, 0.31 at 30
    const vb = ((((st.qm * c) >> 12)) * st.jit) >> 8;
    st.vthr = vb * st.cap;
    if (Math.abs(V) >= st.vthr) fire(st);
  }
}

function retune(st, kv) {
  const N = clampi(Math.floor(kv[0] + 0.5), 6, NMAX);
  const deg = kv[1] < -45 ? -45 : kv[1] > 45 ? 45 : kv[1];
  const gap = kv[2] < 9 ? 9 : kv[2] > 30 ? 30 : kv[2];
  const jars = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.dq = Math.floor(deg * 182.0444 + 0.5);
  st.gq = Math.floor(gap * 16 + 0.5);
  const ju = Math.floor(jars * 8 * 256);
  const ji = ju >> 8, jf = ju & 255;
  st.cap = CAPS[ji] + (((CAPS[ji + 1] - CAPS[ji]) * jf) >> 8);
  if (N !== st.N) {
    st.N = N;
    st.QA.fill(0);
    st.QB.fill(0);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [8, 2, 9, 0.06];
  retune(st, kv);
  if (!st.ready) {
    st.ready = true;
    for (let i = 0; i < PRE_STEPS; i++) step(st);
  }
  st.acc += Math.round(dt * 1e6);
  let n = 0;
  while (st.acc >= STEP_US && n < MAXSTEP) {
    st.acc -= STEP_US;
    step(st);
    n++;
  }
  if (st.acc >= STEP_US) st.acc = 0;
}

// ---- the picture ----

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  fb.fill(0);
  const N = st.N;
  const frac = Math.min(255, (st.acc * 256) / STEP_US) | 0;
  const pa = ((st.oA + (st.dA >> 8) * frac) >>> 16) & 65535;
  const pb = ((st.oB + (st.dB >> 8) * frac) >>> 16) & 65535;

  // each sector's colour this frame
  const ca = new Int32Array(NMAX * 3), cb = new Int32Array(NMAX * 3);
  for (let i = 0; i < N; i++) {
    const ia = 128 + clampi((st.QA[i] * 130) >> 10, -127, 127);
    const ib = 128 + clampi((st.QB[i] * 130) >> 10, -127, 127);
    for (let c = 0; c < 3; c++) {
      ca[i * 3 + c] = PAL[ia * 3 + c];
      cb[i * 3 + c] = (PAL[ib * 3 + c] * 120) >> 8;
    }
  }

  // arc scale: LED along a sector's width, per unit of 65536, times r8
  const K = ((51472 + (N >> 1)) / N) | 0;
  for (let e = 0; e < DISC_N; e++) {
    const ang = DISC_ANG[e], r8 = DISC_R8[e], ra = DISC_RA[e];
    const pA = ((ang - pa) & 65535) * N, pB = ((ang + pb) & 65535) * N;
    const uA = pA & 65535, uB = pB & 65535;
    let duA = uA - LO < HI - uA ? uA - LO : HI - uA;
    let duB = uB - LO < HI - uB ? uB - LO : HI - uB;
    const dA = (((duA * r8) >> 7) * K) >> 17, dB = (((duB * r8) >> 7) * K) >> 17;
    const aA = (clampi(dA + 128, 0, 255) * ra) >> 8;
    const aB = (clampi(dB + 128, 0, 255) * ra) >> 8;
    const iA = (pA >>> 16) * 3, iB = (pB >>> 16) * 3;
    const p = DISC_IDX[e] * 3;
    const back = (aB * (255 - aA)) >> 8;
    fb[p] = (ca[iA] * aA + cb[iB] * back) >> 8;
    fb[p + 1] = (ca[iA + 1] * aA + cb[iB + 1] * back) >> 8;
    fb[p + 2] = (ca[iA + 2] * aA + cb[iB + 2] * back) >> 8;
  }

  // the neutraliser bars: front bright, rear fainter
  const dq = st.dq;
  const F1 = (GAM + dq) & 65535, R1 = (32768 - GAM + dq) & 65535;
  line(fb, F1, 200, 212, 235, 150);
  line(fb, R1, 128, 136, 160, 110);
  // the brushes: where charge is moving, a glow at the end of each bar
  const ends = [F1, (F1 + 32768) & 65535, R1, (R1 + 32768) & 65535];
  for (let k = 0; k < 4; k++) {
    const idx = ends[k] >> 6;
    const bx = CX * 256 + ((SIN[(idx + 256) & 1023] * 27 * 256) >> 14), by = CY * 256 + ((SIN[idx] * 27 * 256) >> 14);
    const amt = Math.min(255, 50 + ((st.flow[k & 2] * 3) >> 2));
    glow(fb, bx, by, 3 * 256 + 128, 255, 214, 160, amt);
  }
  // the hub
  glow(fb, CX * 256, CY * 256, 2 * 256 + 128, 220, 200, 160, 150);
  // the combs on the rim, at the right and the left
  const jl = (st.JL / st.cap) | 0, jr = (st.JR / st.cap) | 0;
  for (let s = 0; s < 2; s++) {
    const x = s ? 1 : 62;
    const pot = s ? jl : jr;
    const k = 128 + clampi((pot * 130) >> 10, -127, 127);
    const cr = PAL[k * 3], cg = PAL[k * 3 + 1], cb = PAL[k * 3 + 2];
    for (let dy = -3; dy <= 3; dy++) {
      const p = ((CY + dy) * W + x) * 3;
      fb[p] = 70 + (cr >> 1); fb[p + 1] = 76 + (cg >> 1); fb[p + 2] = 92 + (cb >> 1);
      if ((dy & 1) === 0) {
        const q = p + (s ? 3 : -3);
        fb[q] = 120 + (cr >> 1); fb[q + 1] = 126 + (cg >> 1); fb[q + 2] = 140 + (cb >> 1);
      }
    }
    glow(fb, (x + 0.5) * 256, CY * 256 + 128, 4 * 256, cr, cg, cb, Math.min(255, ((Math.abs(pot) * 255) / 500) | 0));
  }

  // below: the jars, the rods, the brass balls and the gap
  const half = st.vthr >> 1;
  const fL = half > 0 ? Math.min(256, (Math.abs(st.JL) * 256) / half | 0) : 0;
  const fR = half > 0 ? Math.min(256, (Math.abs(st.JR) * 256) / half | 0) : 0;
  jar(fb, JXL, st.JL, fL, st.flash);
  jar(fb, JXR, st.JR, fR, st.flash);
  const tipL = 8192 - st.gq * 8, tipR = 8192 + st.gq * 8; // the ball surfaces facing the gap, Q8
  const bxL = tipL - BALL8, bxR = tipR + BALL8;
  const byc = YG * 256 + 128;
  rod(fb, JXL + 4, bxL >> 8, st.flash);
  rod(fb, JXR + 4, bxR >> 8, st.flash);
  ball(fb, bxL, byc, st.flash);
  ball(fb, bxR, byc, st.flash);
  // corona on the balls as the voltage nears breakdown, a flash as it breaks
  const ratio = st.vthr > 0 ? Math.min(256, (Math.abs(st.JR - st.JL) * 256) / st.vthr | 0) : 0;
  if (ratio > 150) {
    const c = ((ratio - 150) * (ratio - 150)) >> 6;
    glow(fb, tipL, byc, 4 * 256, 150, 80, 255, Math.min(255, c));
    glow(fb, tipR, byc, 4 * 256, 150, 80, 255, Math.min(255, c));
  }
  if (st.flash > 8) {
    glow(fb, tipL, byc, 4 * 256, 170, 120, 255, st.flash >> 2);
    glow(fb, tipR, byc, 4 * 256, 170, 120, 255, st.flash >> 2);
  }
  // the spark itself
  if (st.live) {
    for (let y = SY0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y - SY0) * W + x;
        const c = st.core[i], h = st.halo[i];
        if ((c | h) === 0) continue;
        const p = (y * W + x) * 3;
        const r = fb[p] + ((150 * h) >> 8) + ((255 * c) >> 8);
        const g = fb[p + 1] + ((70 * h) >> 8) + ((248 * c) >> 8);
        const b = fb[p + 2] + ((255 * h) >> 8) + ((255 * c) >> 8);
        fb[p] = r > 255 ? 255 : r;
        fb[p + 1] = g > 255 ? 255 : g;
        fb[p + 2] = b > 255 ? 255 : b;
      }
  }

  let o = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
}

// additive soft disc: centre (cx8, cy8) and radius r8 in Q8 LED, colour, strength amt of 256
function glow(fb, cx8, cy8, r8, cr, cg, cb, amt) {
  if (amt <= 0) return;
  const r2 = (r8 * r8) >> 8;
  const iv = ((1 << 24) / r2) | 0;
  const x0 = Math.max(0, (cx8 - r8) >> 8), x1 = Math.min(W - 1, (cx8 + r8) >> 8);
  const y0 = Math.max(0, (cy8 - r8) >> 8), y1 = Math.min(H - 1, (cy8 + r8) >> 8);
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy8;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - cx8;
      const d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const u = 256 - ((d2 * iv) >> 16);
      const a = (((u * u) >> 8) * amt) >> 8;
      const p = (y * W + x) * 3;
      const r = fb[p] + ((cr * a) >> 8), g = fb[p + 1] + ((cg * a) >> 8), b = fb[p + 2] + ((cb * a) >> 8);
      fb[p] = r > 255 ? 255 : r;
      fb[p + 1] = g > 255 ? 255 : g;
      fb[p + 2] = b > 255 ? 255 : b;
    }
  }
}

// a thin line through the disc centre at angle ang (65536 a turn), a bilinear splat every half LED
function line(fb, ang, cr, cg, cb, amt) {
  const idx = ang >> 6;
  const c = SIN[(idx + 256) & 1023], s = SIN[idx];
  for (let t = -62; t <= 62; t++) {
    // t in half LED, Q8 position
    const x8 = CX * 256 + ((c * t * 128) >> 14) - 128, y8 = CY * 256 + ((s * t * 128) >> 14) - 128;
    const xi = x8 >> 8, yi = y8 >> 8, fx = x8 & 255, fy = y8 & 255;
    for (let k = 0; k < 4; k++) {
      const px = xi + (k & 1), py = yi + (k >> 1);
      if (px < 0 || px >= W || py < 0 || py >= H) continue;
      const w = (((k & 1 ? fx : 256 - fx) * (k >> 1 ? fy : 256 - fy)) >> 8) * amt >> 9;
      const p = (py * W + px) * 3;
      const r = fb[p] + ((cr * w) >> 8), g = fb[p + 1] + ((cg * w) >> 8), b = fb[p + 2] + ((cb * w) >> 8);
      fb[p] = r > 255 ? 255 : r;
      fb[p + 1] = g > 255 ? 255 : g;
      fb[p + 2] = b > 255 ? 255 : b;
    }
  }
}

const SHADE = [150, 200, 235, 255, 255, 235, 200, 150];
// a glass jar at column x0 filled to f of 256 with charge J
function jar(fb, x0, J, f, flash) {
  const hin = JY1 - JY0 - 1;
  const hh = f * hin; // Q8 rows
  const sgn = J >= 0 ? 1 : -1;
  for (let y = JY0; y <= JY1; y++) {
    const ri = JY1 - 1 - y; // rows up from the floor
    for (let x = x0; x < x0 + JW; x++) {
      const wall = x === x0 || x === x0 + JW - 1 || y === JY1;
      if ((y === JY1) && (x === x0 || x === x0 + JW - 1)) continue;
      const p = (y * W + x) * 3;
      let r = 0, g = 0, b = 0;
      if (wall) {
        r = 34; g = 50; b = 70;
      } else {
        const cov = clampi(hh - ri * 256, 0, 256);
        if (cov > 0) {
          const v = 40 + (((ri * 87) / hin) | 0);
          const k = 128 + sgn * clampi(v, 0, 127);
          const sh = SHADE[x - x0 - 1];
          r = (PAL[k * 3] * sh * cov) >> 16;
          g = (PAL[k * 3 + 1] * sh * cov) >> 16;
          b = (PAL[k * 3 + 2] * sh * cov) >> 16;
          if (cov < 256 || (ri + 1) * 256 > hh) {
            // the surface
            r += (90 * cov) >> 8; g += (90 * cov) >> 8; b += (90 * cov) >> 8;
          }
        }
      }
      if (flash > 4) {
        r += (flash * 150) >> 10; g += (flash * 110) >> 10; b += (flash * 255) >> 10;
      }
      fb[p] = r > 255 ? 255 : r;
      fb[p + 1] = g > 255 ? 255 : g;
      fb[p + 2] = b > 255 ? 255 : b;
    }
  }
}

// the brass wire from a jar's knob up to the gap's row and along it to a ball
function rod(fb, xk, xb, flash) {
  const lo = Math.min(xk, xb), hi = Math.max(xk, xb);
  for (let y = YG; y < JY0; y++) put(fb, xk, y, 84, 60, 22, flash);
  for (let x = lo; x <= hi; x++) put(fb, x, YG, 84, 60, 22, flash);
}

function put(fb, x, y, r, g, b, flash) {
  const p = (y * W + x) * 3;
  r += (flash * 150) >> 9; g += (flash * 110) >> 9; b += (flash * 255) >> 9;
  fb[p] = Math.min(255, fb[p] + r);
  fb[p + 1] = Math.min(255, fb[p + 1] + g);
  fb[p + 2] = Math.min(255, fb[p + 2] + b);
}

// a brass ball of radius 2.6 LED, lit from the upper left
function ball(fb, cx8, cy8, flash) {
  const r8 = BALL8;
  const r2 = (r8 * r8) >> 8;
  const iv = ((128 << 16) / r8) | 0;
  const x0 = Math.max(0, (cx8 - r8 - 256) >> 8), x1 = Math.min(W - 1, (cx8 + r8 + 256) >> 8);
  const y0 = Math.max(0, (cy8 - r8 - 256) >> 8), y1 = Math.min(H - 1, (cy8 + r8 + 256) >> 8);
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy8;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - cx8;
      const d2 = (dx * dx + dy * dy) >> 8;
      const cov = clampi((((r2 - d2) * iv) >> 16) + 128, 0, 256);
      if (cov === 0) continue;
      const q = ((-(3 * dx + 4 * dy)) * 51) / r8 | 0;
      const sh = clampi(175 + ((q * 85) >> 8), 70, 300);
      let r = (215 * sh) >> 8, g = (160 * sh) >> 8, b = (70 * sh) >> 8;
      if (q > 170) { const sp = (q - 170) >> 1; r += sp; g += sp; b += sp; }
      r = (r * cov) >> 8; g = (g * cov) >> 8; b = (b * cov) >> 8;
      r += (flash * 150) >> 9; g += (flash * 110) >> 9; b += (flash * 255) >> 9;
      const p = (y * W + x) * 3;
      fb[p] = Math.min(255, fb[p] + r);
      fb[p + 1] = Math.min(255, fb[p + 1] + g);
      fb[p + 2] = Math.min(255, fb[p + 2] + b);
    }
  }
}
