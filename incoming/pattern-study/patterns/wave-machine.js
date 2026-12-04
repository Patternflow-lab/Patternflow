// ===== Patternflow pattern =====
// Title:   Wave Machine
// Family:  wavemachine
// Idea:    A row of 42 horizontal rods, each clamped at its middle to one long vertical wire and free to twist about it, is seen from the front as a ribbon of bars whose lengths and end beads ripple as a hand at the top keeps twisting the first rod, so waves of twist run down the wire, and with weight on the rods they become a chain of pendulums in which a full turn travels as a kink that bounces off the bottom and meets the next.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Shive wave machine (John N. Shive, Bell Telephone Laboratories, 1959, year from memory) and the sine-Gordon chain of pendulums; the hand, the sponge and the drawing original, pattern round 344
// Round:   344
// ===============================
// @matrix 64x128
// @knobs Wring=2..9.4, Weight=0..12, Medium=0..1, Reflect=0..1
//
// Knob 1: Wring. How hard the hand twists the top rod. Every 1.5 to 8 s the hand takes the rod Wring radians to one side or the other, holds it 0.6 to 1.4 s and lets it back, the rod following within about a second. At the opening 2 the rods near the top turn past a quarter turn, so a twist runs down as a bead on the wire. At 3.1 the hand gives a half turn, at 6.3 a whole turn, and at 9.4, the top, three half turns, which sets the rods spinning in a front ten rods wide and, with weight on them, leaves kinks behind. The hand's tremble grows with it, so a turn of the knob shows at once and not at the next step.
// Knob 2: Weight. How much each rod wants to hang straight, the pull of a pendulum: its small swing has a pace of the square root of Weight in radians a second. At 0 the chain is a plain torsion wave: a twist runs down at the same pace and the rods may wind round again and again. At the opening 2 the pull is soft and a twist leaves a tail of 6 or 7 rods under the hand. Turned up, one turn of a rod stays a kink only 3 rods wide at 12 that runs down the chain without spreading, two kinks bounce or pass, and a kink and the antikink that follows it can ring as a pair.
// Knob 3: Medium. The rods grow heavier down the chain. At 0, the opening, all are alike and a wave keeps its pace of 9.5 rods a second. Turned up, the rods below the 22nd get up to ten times the inertia (the change takes 8 rods), so the wave slows to a third of its pace there and crowds into short waves, and part of it turns back at the change: the ripples from above and the ones coming back meet in a standing pattern, and the lower half moves less, in smaller and shorter waves.
// Knob 4: Reflect. What the bottom of the chain does. At 0 the last 11 rods are a sponge, with friction growing to 4 a second and no weight, and everything that reaches it dies, kinks too; at 0.06, the opening, a little still comes back. At 1 there is no sponge and the last rod is free: a wave comes back in step, and a kink that reaches the end turns round and runs back up as the antikink, the end of the chain left a full turn further round each time, so what the hand sends keeps ringing between the hand and the bottom.
//
// The picture. 42 rods stand one above another on 3 LEDs each, every one a bar 2 LEDs thick, the upper row lit and the lower in shade, clamped at the middle to a dim wire 2 LEDs wide down the panel. A rod turned by theta from the plane of the panel shows as a bar of half-length 29 cos(theta) LEDs with one end towards you and one away, so the bar shortens as it turns, shrinks to a point at a quarter turn and grows again with its ends swapped. The end towards you is a bead 4.5 LEDs across and warm, coral at the top of the ribbon and amber lower down; the end away is a smaller deep violet bead; the bar is silver blue, drifting to teal-grey in the middle and lavender at the bottom, and runs into the colour of the end it leans to. Far halves and beads are painted first and near ones over them, so a rod at a quarter turn is one coral bead on the wire, and the edge of the ribbon is a string of beads, coral and amber on the near side and violet on the far side, that trades sides as the twist goes by.
//
// The motion. Each rod follows theta'' = c^2 (theta above + theta below - 2 theta) / inertia - weight sin(theta) / inertia - friction theta', stepped 120 times a second, with c at 9.5 rods a second, friction 0.14 a second everywhere and the angles never wrapped. The hand is a spring on the first rod that follows its target with no overshoot, and on top of the steps the first rod trembles in three waves 52, 20 and 12.6 rods long, of about 0.5, 1 and 0.6 radians, each at the pace that lets a wave of its length run down the chain whatever the weight; that tremble is what keeps the machine moving between steps. The chain is run for 8 s before the first frame, so the waves are already out. The hand's random numbers are 32-bit draws, an interval and a side for each step.
//
// The device twin, wave-machine.h, draws the same frames: the state is 42 angles and speeds in single precision stepped in the same order as here (Math.fround on every operation), the sine is a 1024-step table read with one interpolation, the picture is integer arithmetic on sprite and colour tables built at load, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const N = 42;
const PITCH = 3;
const STEP_US = 8333;
const PRE_STEPS = 960;
const F = Math.fround;

// ---------------------------------------------------------------- the chain
const DT = F(0.008333);
const C2 = F(90);
const G0 = F(0.14);
const GS = F(4);
const SPONGE = 11;
const HAND_W2 = F(12.25);
const HAND_2W = F(7);
const MED_GAIN = F(9);
const INV_TURN = F(162.97466);
const KWAVE1 = F(0.314);
const KWAVE2 = F(0.5);
const KWAVE3 = F(0.12);
const CK1SQ = F(C2 * F(KWAVE1 * KWAVE1));
const CK2SQ = F(C2 * F(KWAVE2 * KWAVE2));
const CK3SQ = F(C2 * F(KWAVE3 * KWAVE3));
const PHASE_RATE = F(5.696e6);

// sine in Q14, 1024 steps a turn, read as a float table with one more step so a read can interpolate
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
const SINF = new Float32Array(1025);
for (let i = 0; i < 1025; i++) SINF[i] = SIN[i & 1023] / 16384;

// where each rod stands in the medium and in the sponge
const MEDP = new Float32Array(N);
const SPQ = new Float32Array(N);
for (let i = 0; i < N; i++) {
  let t = (i - 14) * 32;
  t = t < 0 ? 0 : t > 256 ? 256 : t;
  MEDP[i] = ((t * t * (768 - 2 * t)) >> 16) / 256;
  let q = i - (N - SPONGE) + 1;
  q = q < 0 ? 0 : q;
  SPQ[i] = F((q * q) / (SPONGE * SPONGE));
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    th: new Float32Array(N),
    om: new Float32Array(N),
    c2: new Float32Array(N),
    wv: new Float32Array(N),
    gm: new Float32Array(N),
    hA: 0, hV: 0,
    sgn: 0, rel: 0, wring: 2,
    ev: 400000,
    acc: 0,
    p1: 0x2545f491, p2: 0x6c8e9cf5, p3: 0x3b9aca07, inc1: 0, inc2: 0, inc3: 0, a1: 0, a2: 0, a3: 0,
    ready: false,
    fb: new Uint8Array(W * H * 3),
    hq: new Int32Array(N), dd: new Int32Array(N), nr: new Uint8Array(N),
  };
}

function sinInterp(a) {
  const fl = Math.floor(a);
  const fr = F(a - fl);
  const s0 = SINF[fl & 1023], s1 = SINF[(fl & 1023) + 1];
  return F(s0 + F(F(s1 - s0) * fr));
}

function event(st) {
  const r1 = rnd32(), r2 = rnd32();
  st.ev = 1500000 + Math.floor(((r1 >>> 16) * 6500000) / 65536);
  st.rel = 600000 + Math.floor(((r1 & 65535) * 800000) / 65536);
  st.sgn = r2 >>> 31 ? 1 : -1;
}

function substep(st) {
  const th = st.th, om = st.om, c2 = st.c2, wv = st.wv, gm = st.gm;
  st.p1 = (st.p1 + st.inc1) >>> 0;
  st.p2 = (st.p2 + st.inc2) >>> 0;
  st.p3 = (st.p3 + st.inc3) >>> 0;
  st.ev -= STEP_US;
  if (st.ev <= 0) event(st);

  // the hand: a spring on the first rod, critically damped, steered to the step it is on, and the tremble added straight on
  const tr = F(F(F(st.a1 * SINF[st.p1 >>> 22]) + F(st.a2 * SINF[st.p2 >>> 22])) + F(st.a3 * SINF[st.p3 >>> 22]));
  if (st.rel > 0) {
    st.rel -= STEP_US;
    if (st.rel <= 0) st.sgn = 0;
  }
  const target = F(st.sgn * st.wring);
  const hacc = F(F(HAND_W2 * F(target - st.hA)) - F(HAND_2W * st.hV));
  st.hV = F(st.hV + F(DT * hacc));
  st.hA = F(st.hA + F(DT * st.hV));

  for (let i = 1; i < N; i++) {
    const a = th[i - 1], b = th[i], c = i < N - 1 ? th[i + 1] : b;
    const lap = F(F(a + c) - F(2 * b));
    const x = F(b * INV_TURN);
    const sn = sinInterp(x);
    let acc = F(c2[i] * lap);
    acc = F(acc - F(wv[i] * sn));
    acc = F(acc - F(gm[i] * om[i]));
    om[i] = F(om[i] + F(DT * acc));
  }
  for (let i = 1; i < N; i++) th[i] = F(th[i] + F(DT * om[i]));
  th[0] = F(st.hA + tr);
  om[0] = st.hV;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [2, 2, 0, 0.06];
  const wring = F(kv[0] < 2 ? 2 : kv[0] > 9.4 ? 9.4 : kv[0]);
  const weight = F(kv[1] < 0 ? 0 : kv[1] > 12 ? 12 : kv[1]);
  const medium = F(kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2]);
  const reflect = F(kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3]);

  st.wring = wring;
  st.a1 = F(0.95 + F(0.03 * wring));
  st.a2 = F(0.6 * st.a1);
  st.a3 = F(0.5 * st.a1);
  // the tremble runs at the pace that lets a wave of its length pass the weight
  st.inc1 = Math.floor(F(PHASE_RATE * F(Math.sqrt(F(weight + CK1SQ))))) >>> 0;
  st.inc2 = Math.floor(F(PHASE_RATE * F(Math.sqrt(F(weight + CK2SQ))))) >>> 0;
  st.inc3 = Math.floor(F(PHASE_RATE * F(Math.sqrt(F(weight + CK3SQ))))) >>> 0;

  const soft = F(1 - reflect);
  for (let i = 0; i < N; i++) {
    const inv = F(1 / F(1 + F(F(MED_GAIN * medium) * MEDP[i])));
    st.c2[i] = F(C2 * inv);
    st.wv[i] = F(F(weight * inv) * F(1 - F(soft * SPQ[i])));
    st.gm[i] = F(G0 + F(F(GS * soft) * SPQ[i]));
  }

  if (!st.ready) {
    st.ready = true;
    for (let s = 0; s < PRE_STEPS; s++) substep(st);
  }

  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= STEP_US && steps < 8) {
    substep(st);
    st.acc -= STEP_US;
    steps++;
  }
  if (st.acc > STEP_US) st.acc = STEP_US;
}

// ---------------------------------------------------------------- the picture
const lerp8 = (a, b, t) => a + (((b - a) * t) >> 8);
// control colours down the ribbon, top, middle, bottom
const SILVER = [[128, 158, 214], [124, 170, 208], [158, 148, 216]];
const NEAR = [[255, 100, 78], [255, 168, 56], [255, 206, 104]];
const FAR = [[96, 40, 196], [62, 58, 206], [138, 42, 176]];
const MID = [[170, 170, 214], [176, 200, 200], [200, 176, 214]];
const ramp3 = (T, t256) => {
  // t256 0..255 across the ribbon
  const a = t256 < 128 ? 0 : 1;
  const u = a === 0 ? t256 * 2 : (t256 - 128) * 2;
  return [lerp8(T[a][0], T[a + 1][0], u), lerp8(T[a][1], T[a + 1][1], u), lerp8(T[a][2], T[a + 1][2], u)];
};
const CS = [], CN = [], CF = [], CM = [];
for (let i = 0; i < N; i++) {
  const t = Math.min(255, Math.floor((i * 256) / (N - 1)));
  CS.push(ramp3(SILVER, t));
  CN.push(ramp3(NEAR, t));
  CF.push(ramp3(FAR, t));
  CM.push(ramp3(MID, t));
}
const WIRE = [36, 46, 88];
const BG = [];
for (let y = 0; y < H; y++) {
  const e = 128 - Math.abs(2 * y - 127);
  BG.push([3 + ((e * 2) >> 7), 4 + ((e * 3) >> 7), 11 + ((e * 8) >> 7)]);
}

// the bead: a sphere lit from the upper left with a soft rim and a faint halo, at four quarter LED offsets;
// the end towards you is a little larger (radius 2.25) than the end away (1.85)
const SPR_W = 9;
const SPR_H = 8;
const SPR_N = 4 * SPR_H * SPR_W;
const SPR_A = new Uint8Array(2 * SPR_N);
const SPR_L = new Uint8Array(2 * SPR_N);
const SPR_S = new Uint8Array(2 * SPR_N);
{
  let lx = -0.5, ly = -0.6, lz = 0.62;
  const ln = Math.sqrt(lx * lx + ly * ly + lz * lz);
  lx /= ln; ly /= ln; lz /= ln;
  let hx = lx, hy = ly, hz = lz + 1;
  const hn = Math.sqrt(hx * hx + hy * hy + hz * hz);
  hx /= hn; hy /= hn; hz /= hn;
  for (let kind = 0; kind < 2; kind++) {
    const R = kind === 0 ? 1.85 : 2.25;
    for (let ph = 0; ph < 4; ph++)
      for (let jy = 0; jy < SPR_H; jy++)
        for (let jx = 0; jx < SPR_W; jx++) {
          const dx = jx - 3.5 - ph / 4, dy = jy - 3.5;
          const r = Math.sqrt(dx * dx + dy * dy);
          const body = Math.max(0, Math.min(1, (R + 0.5 - r) / 1.0));
          const halo = 0.3 * Math.pow(Math.max(0, 1 - (r - (R - 0.5)) / 2.0), 2);
          const a = Math.max(body, halo);
          let lum = 0.5, sp = 0;
          if (r < R + 0.3) {
            const rr = Math.min(r / R, 0.98);
            const nz = Math.sqrt(1 - rr * rr);
            const nx = dx / R, ny = dy / R;
            const diff = Math.max(0, nx * lx + ny * ly + nz * lz);
            lum = 0.4 + 0.75 * diff;
            sp = 0.85 * Math.pow(Math.max(0, nx * hx + ny * hy + nz * hz), 18);
          }
          const o = kind * SPR_N + (ph * SPR_H + jy) * SPR_W + jx;
          SPR_A[o] = Math.min(255, Math.round(a * 255));
          SPR_L[o] = Math.min(255, Math.round(lum * 255));
          SPR_S[o] = Math.min(255, Math.round(sp * 255));
        }
  }
}
// reciprocal for the colour run along a half bar
const RECIP = new Int32Array(130);
for (let i = 1; i < 130; i++) RECIP[i] = Math.floor((255 * 256) / i);

function bead(fb, i, xq, col, kind) {
  const b = xq >> 2, ph = xq & 3;
  for (let jy = 0; jy < SPR_H; jy++) {
    const y = PITCH * i - 2 + jy;
    if (y < 0 || y >= H) continue;
    for (let jx = 0; jx < SPR_W; jx++) {
      const x = b - 4 + jx;
      if (x < 0 || x >= W) continue;
      const o = kind * SPR_N + (ph * SPR_H + jy) * SPR_W + jx;
      const a = SPR_A[o];
      if (a === 0) continue;
      const l = SPR_L[o], s = SPR_S[o];
      const p = (y * W + x) * 3;
      for (let c = 0; c < 3; c++) {
        let v = ((col[c] * l) >> 8) + s;
        v = v > 255 ? 255 : v;
        fb[p + c] += ((v - fb[p + c]) * a) >> 8;
      }
    }
  }
}

// a bar is two rows, the upper lit and the lower in shade
function half(fb, i, right, hq, c0, c1) {
  const hcol = hq >> 2;
  const rc = RECIP[hq < 1 ? 1 : hq];
  const yA = PITCH * i + 1, yB = yA + 1;
  for (let n = 0; n <= hcol; n++) {
    const x = right ? 32 + n : 31 - n;
    if (x < 0 || x >= W) continue;
    const dq = 4 * n + 2;
    const u = dq >= hq ? 255 : (dq * rc) >> 8;
    const r = lerp8(c0[0], c1[0], u), g = lerp8(c0[1], c1[1], u), bl = lerp8(c0[2], c1[2], u);
    let p = (yA * W + x) * 3;
    fb[p] = r; fb[p + 1] = g; fb[p + 2] = bl;
    p += W * 3;
    fb[p] = (r * 150) >> 8; fb[p + 1] = (g * 150) >> 8; fb[p + 2] = (bl * 150) >> 8;
  }
}

function drawScene(st) {
  const fb = st.fb, th = st.th;
  for (let y = 0; y < H; y++) {
    const g = BG[y];
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      if (x === 31 || x === 32) {
        fb[p] = WIRE[0]; fb[p + 1] = WIRE[1]; fb[p + 2] = WIRE[2];
      } else {
        fb[p] = g[0]; fb[p + 1] = g[1]; fb[p + 2] = g[2];
      }
    }
  }
  const hq = st.hq, dd = st.dd, nr = st.nr;
  for (let i = 0; i < N; i++) {
    const a = F(th[i] * INV_TURN);
    const fl = Math.floor(a);
    const fr = F(a - fl);
    const i0 = fl & 1023, i1 = (fl + 256) & 1023;
    const sn = F(SINF[i0] + F(F(SINF[i0 + 1] - SINF[i0]) * fr));
    const cs = F(SINF[i1] + F(F(SINF[i1 + 1] - SINF[i1]) * fr));
    const ca = cs < 0 ? -cs : cs, sa = sn < 0 ? -sn : sn;
    hq[i] = Math.floor(F(F(ca * 116) + 0.5));
    dd[i] = Math.floor(F(F(sa * 255) + 0.5));
    nr[i] = (sn >= 0) === (cs >= 0) ? 1 : 0;
  }
  // far halves and far beads first, then the near ones over them
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const near = pass === 1;
      const right = near ? nr[i] === 1 : nr[i] === 0;
      const d = dd[i], dn = d * 3 > 255 ? 255 : (d * 3) >> 0;
      let end, bc;
      if (near) {
        end = [lerp8(CS[i][0], CN[i][0], (d * 5) >> 4), lerp8(CS[i][1], CN[i][1], (d * 5) >> 4), lerp8(CS[i][2], CN[i][2], (d * 5) >> 4)];
        bc = [lerp8(CM[i][0], CN[i][0], dn), lerp8(CM[i][1], CN[i][1], dn), lerp8(CM[i][2], CN[i][2], dn)];
      } else {
        const sc = [(CS[i][0] * 160) >> 8, (CS[i][1] * 160) >> 8, (CS[i][2] * 170) >> 8];
        end = [lerp8(sc[0], CF[i][0], (d * 5) >> 4), lerp8(sc[1], CF[i][1], (d * 5) >> 4), lerp8(sc[2], CF[i][2], (d * 5) >> 4)];
        bc = [lerp8(CM[i][0], CF[i][0], dn), lerp8(CM[i][1], CF[i][1], dn), lerp8(CM[i][2], CF[i][2], dn)];
      }
      const c0 = near ? CS[i] : [(CS[i][0] * 200) >> 8, (CS[i][1] * 200) >> 8, (CS[i][2] * 210) >> 8];
      half(fb, i, right, hq[i], c0, end);
      const xq = 128 + (right ? hq[i] : -hq[i]);
      bead(fb, i, xq, bc, pass);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  drawScene(st);
  const fb = st.fb;
  let o = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
}
