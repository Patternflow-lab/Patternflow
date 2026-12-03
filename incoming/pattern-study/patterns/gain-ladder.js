// ===== Patternflow pattern =====
// Title:   Gain Ladder
// Family:  pidcontrol
// Idea:    Sixty-four identical feedback loops stand side by side, one to a column, chasing one shared setpoint through the same choppy sea with a proportional gain that climbs from left to right, and each draws its own error as a waterfall, so every setpoint step leaves a fan of responses: slow tinted creeps on the left, quick dark settling in the middle, ringing fringes and saturated swings on the right.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: three-term (PID) control, from automatic ship steering (Nicolas Minorsky, "Directional stability of automatically steered bodies", 1922, from memory) and the tuning rules of John Ziegler and Nathaniel Nichols (1942, from memory); the ladder of gains, the waterfall and the drawing original, pattern round 336
// Round:   336
// ===============================
// @matrix 64x128
// @knobs Integral=0..1, Damping=0..4, Lag=0..1, Order=0..1
//
// Knob 1: Integral. How much integral action the sixty-four controllers share, squared so the low end has room: none at 0, the opening, up to 0.08 of the error added to the command every row at 1. Without it a loop comes to rest short of the setpoint: the left column gets only a third of the way there, column 11 (gain 0.5, a loop gain of 1 on this plant) half way, column 27 (gain 1.5) three quarters, so the left side of the panel stays tinted in the colour of the last step until the next one. Turning it up wipes the tint out: the left columns, where integral action outweighs the gain, swing past the setpoint and back in slow waves (about 13 s a cycle at 0.5, 6 s at 1, longer than most holds, so the next move usually catches them mid swing), so the left of the panel turns into broad alternating bands, and after a large step the right columns overshoot further because the integral has filled while the actuator was at its limit.
// Knob 2: Damping. The derivative term, read off the measured output rather than the error, so a setpoint step does not kick it: 0 to 9.6 rows of derivative time, 2.4 rows for each unit of the knob. At 0 the middle columns overshoot and ring in a fan of dark swirls; at 2, the opening, they settle in about one swing; at 4 every response slows (the left column's time constant grows from 1.3 s at 0 to 2.3 s), so the curved front each step leaves bends further across the panel, and the stability edge moves left from column 40 to column 34, because a derivative this strong starts to feed on the loop's own delay and the stripes on the right crowd closer, 16 rows a cycle instead of 19.
// Knob 3: Lag. Dead time in the plant, from none at 0, the opening, to 20 rows (1.3 s, a sixth of the panel) at 1. The stability edge walks left as it grows: at the opening the loops run away from column 40 on (24 columns, where the gain passes 3.4 and the loop gain 6.8), at 0.1 from column 36, at 0.25 from 32, at 0.5 from 28 and at 1 from 23, where nearly two thirds of the panel swings from limit to limit in pale saturated waves about 70 rows a cycle, so the panel is a few large tilted blocks.
// Knob 4: Order. How many lags the plant has, continuously: at 0 a single lag of 1.6 s with two tiny ones of half a row, so every column approaches the setpoint on a clean exponential; turning it up grows the second and third lag together, squared, to 10 rows (0.67 s) each at 1, so 0.06, the opening, is still close to a single lag. With more order the responses start late and S-shaped, the middle columns overshoot, the edge moves from column 40 to 36 and the stripes on the right widen from 19 rows a cycle to 60, into large round lobes.
//
// The picture. The panel is a waterfall: the newest row is at the bottom and the history climbs up and off the top at 15 rows a second, so the panel holds 8.5 s. Each of the 64 columns is one loop, and its LED in a row shows that loop's error at that moment: deep teal through cyan where the output is under the setpoint, crimson through orange to amber where it is over, and a dark slate where it sits on it. Where the actuator is clamped the colour is washed towards white, in seven steps by how far past the limit the controller asks, so a saturated loop draws pale bands. Each LED mixes its loop's error and pallor 1:4:6:4:1 with the two loops on each side, because a loop at the gain where its swings start to hit both limits falls out of step with its neighbours and would draw a 1 LED seam. A setpoint step crosses the whole panel at once and the columns answer it at their own pace, so the step leaves a curved front: the left columns hold a tinted tail, the right ones snap to the new level, and past the stability edge they never settle but beat in pale chevrons. Load pulses push all the outputs at once and leave a smaller fan of their own, and the sea under everything keeps the tinted fields rippling in horizontal bands.
//
// The loops. The plant is a lag of 24 rows (1.6 s) with two more lags behind it and a dead time in front, and its gain is 2. The controller reads the output once a row and its command reaches the plant 5 rows later (the sensor and the computer, 0.33 s), plus the dead time Lag adds; the plant is integrated in four sub-steps a row. Each controller adds a proportional term (the gain of its column, 0.25 at the left edge, 16 at the right, 6.8 per cent more each column), an integral term and a derivative term (the measured output's change per row, smoothed over 1.5 rows), and clamps the sum to plus or minus 1.5. While it is clamped the integral stops growing in the direction that would push it further. All sixty-four see the same setpoint, the same load and the same sea.
//
// The setpoint. It moves every 1.6 to 4.8 s, so the panel holds up to five moves: most often a jump to a new level between -0.8 and 0.8 (at least 0.3 away), sometimes a small step of 0.06 to 0.2, and one time in six a straight ramp to the new level over 2 to 6 s, which the next move can cut short. Every 5 to 20 s a load pulse of 0.15 to 0.4 either way pushes on the plant input for 0.4 to 1.6 s. Under both runs the sea: every row one random draw between -1 and 1, smoothed through two lags of 3.2 rows and tripled, so the push on the plant input wanders by about 0.5 (at most about 2) and turns over in about half a second. That is too quick for any of the loops to cancel. It leaves an error of about 0.3 in every column, least in the middle, and keeps the ringing loops past the edge from falling into one step, so a quiet stretch of the setpoint does not draw the picture it drew the last time. 20 s of loops run before the first frame, so the opening is a full panel of history.
//
// The device twin, gain-ladder.h, draws the same frames: every signal is a 32-bit integer in units of 2^-24, gains are 2^-16, products are taken in 64 bits on the board and in exact doubles here and floored the same way, the ladder of gains is built by repeated integer multiplication, the rows are counted in microseconds, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const SUB = 4; // plant sub-steps a row
const ROW_US = 66667; // one row, 1/15 s
const PRIME = 300; // rows run before the first frame, 20 s
const RING = 64; // past commands kept per column, in rows
const U_MAX = 25165824; // the actuator limit, 1.5
const A1 = 683; // a sub-step over the main lag of 24 rows, Q16
const CD_SUB = 20; // the controller's own delay, 5 rows, in sub-steps
const LAG_SUB = 80; // most dead time Lag adds, 20 rows, in sub-steps
const TAU_MIN8 = 128; // the small lags at Order 0, 0.5 row, Q8
const TAU_MAX8 = 2560; // the small lags at Order 1, 10 rows, Q8
const AF = 43691; // derivative smoothing, 1/1.5 rows, Q16
const KI_MAX = 5243; // integral gain a row at Integral 1, 0.08, Q16
const KD_STEP = 2458; // derivative time per 1/64 of Damping, 2.4/64 rows, Q16
const LMAX = 13421773; // the setpoint stays within 0.8
const SEA_B = 20480; // the sea's two smoothing lags, 3.2 rows each, Q16
const SEA_A = 196608; // the sea's strength, 3, Q16

// the ladder: gain 0.25 at the left, 6.8 per cent more each column, 16 at the right, Q16
const KP = new Int32Array(W);
KP[0] = 16384;
for (let c = 1; c < W; c++) KP[c] = Math.floor((KP[c - 1] * 70008) / 65536);

// error magnitude, 1/1024 to 1.0, to a colour step 0..63: two parts straight, one part square root
const MAG = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const n = Math.floor((3969 * i) / 1023);
  let s = 0;
  while ((s + 1) * (s + 1) <= n) s++;
  MAG[i] = Math.floor((2 * Math.floor((63 * i) / 1023) + s + 1) / 3);
}

// a cell's colour: bits 7..9 how hard the actuator is driven past its limit, bits 0..6 the error step + 64
const COL = new Uint8Array(1024 * 3);
{
  const SLATE = [9, 11, 15];
  const UNDER = [[0, 46, 58], [0, 150, 158], [100, 238, 232]];
  const OVER = [[92, 12, 30], [226, 70, 24], [255, 178, 50]];
  const PALE_U = [200, 255, 250], PALE_O = [255, 238, 200];
  const AT = [0, 20, 42, 63];
  for (let idx = 0; idx < 1024; idx++) {
    const pale = idx >> 7;
    const q = (idx & 127) - 64;
    const m = q < 0 ? -q : q;
    const ramp = q < 0 ? UNDER : OVER;
    let k = 0;
    while (k < 2 && m > AT[k + 1]) k++;
    const lo = k === 0 ? SLATE : ramp[k - 1], hi = ramp[k];
    const t = Math.floor(((m - AT[k]) * 256) / (AT[k + 1] - AT[k]));
    for (let c = 0; c < 3; c++) {
      let v = lo[c] + (((hi[c] - lo[c]) * t) >> 8);
      const p = q < 0 ? PALE_U[c] : PALE_O[c];
      v += ((p - v) * pale * 18) >> 8;
      COL[idx * 3 + c] = v;
    }
  }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// a draw scaled to 0..n-1
const pick = (n) => Math.floor((rnd32() * n) / 4294967296);
// a times b over 2^16, floored; exact in doubles, a 64-bit product on the board
const mulq = (a, b) => Math.floor((a * b) / 65536);

function newState() {
  return {
    primed: false, acc: 0, row: 0, head: 0,
    // setpoint and load
    r: 0, from: 0, to: 0, rampLen: 0, rampPos: 0, next: 0, load: 0, loadNext: 0, loadLeft: 0,
    // knobs as integers
    ki: 0, kd: 0, delay: CD_SUB, a2: 32768,
    // the sea: a random push every row through two short lags
    w1: 0, w2: 0,
    // loops
    x1: new Int32Array(W), x2: new Int32Array(W), x3: new Int32Array(W),
    integ: new Int32Array(W), yp: new Int32Array(W), df: new Int32Array(W),
    ring: new Int16Array(W * RING),
    ey: new Int32Array(W), cl: new Uint8Array(W),
    wf: new Uint16Array(W * H).fill(64),
  };
}

// a new level from r: a jump of 0.3 to 1.2 or a small step of 0.06 to 0.2, turned back at the bounds
function level(r, small) {
  const up = rnd32() >>> 31;
  const size = small ? 1006633 + pick(2348810) : 5033165 + pick(15099494);
  let v = up ? r + size : r - size;
  if (v > LMAX || v < -LMAX) v = up ? r - size : r + size;
  return v > LMAX ? LMAX : v < -LMAX ? -LMAX : v;
}

// the setpoint and the load for the coming row
function drive(st) {
  if (--st.next <= 0) {
    const kind = rnd32() >>> 24;
    st.from = st.r;
    st.to = level(st.r, kind >= 40 && kind < 104);
    st.rampLen = kind < 40 ? 30 + pick(61) : 0;
    st.rampPos = 0;
    if (!st.rampLen) st.r = st.to;
    st.next = 24 + pick(49);
  }
  if (st.rampLen) {
    st.rampPos++;
    st.r = st.from + mulq(st.to - st.from, Math.floor((st.rampPos * 65536) / st.rampLen));
    if (st.rampPos >= st.rampLen) st.rampLen = 0;
  }
  if (st.loadLeft > 0) {
    if (--st.loadLeft === 0) st.load = 0;
  } else if (--st.loadNext <= 0) {
    const up = rnd32() >>> 31;
    const amp = 2516582 + pick(4194304);
    st.load = up ? amp : -amp;
    st.loadLeft = 6 + pick(19);
    st.loadNext = 75 + pick(226);
  }
}

// one row: every controller reads its output and acts, then the plants run four sub-steps
function step(st) {
  drive(st);
  // the sea: one draw between -1 and 1, smoothed twice, pushing on every plant's input with the load
  const x = (rnd32() >>> 7) - 16777216;
  st.w1 += mulq(x - st.w1, SEA_B);
  st.w2 += mulq(st.w1 - st.w2, SEA_B);
  const r = st.r, load = st.load + mulq(st.w2, SEA_A), ki = st.ki, kd = st.kd, a2 = st.a2, delay = st.delay;
  const n = st.row, slot = n & (RING - 1), base = st.head * W;
  const { x1, x2, x3, integ, yp, df, ring, wf, ey, cl } = st;
  for (let c = 0; c < W; c++) {
    const y = x3[c];
    const e = r - y;
    df[c] += mulq(y - yp[c] - df[c], AF);
    yp[c] = y;
    let u = mulq(KP[c], e) + integ[c] - mulq(kd, df[c]);
    let clip = 0;
    // how far past the limit the command asks, in eighths of 1.0, up to 7
    let over = 0;
    if (u > U_MAX) {
      over = (u - U_MAX) >> 21;
      u = U_MAX;
      clip = 1;
    } else if (u < -U_MAX) {
      over = (-U_MAX - u) >> 21;
      u = -U_MAX;
      clip = -1;
    }
    if (!(clip > 0 && e > 0) && !(clip < 0 && e < 0)) {
      let i = integ[c] + mulq(ki, e);
      integ[c] = i > U_MAX ? U_MAX : i < -U_MAX ? -U_MAX : i;
    }
    ring[c * RING + slot] = u >> 10;

    // the error, under the setpoint negative
    ey[c] = y - r;
    cl[c] = clip ? (over > 6 ? 7 : over + 1) : 0;

    let p1 = x1[c], p2 = x2[c], p3 = x3[c];
    const rb = c * RING;
    for (let s = 0; s < SUB; s++) {
      const src = ((n * SUB + s - delay) >> 2) & (RING - 1);
      const v = ring[rb + src] * 1024 + load;
      p1 += mulq(2 * v - p1, A1);
      p2 += mulq(p1 - p2, a2);
      p3 += mulq(p2 - p3, a2);
    }
    x1[c] = p1;
    x2[c] = p2;
    x3[c] = p3;
  }
  // the row: each loop's error and its pallor mixed 1:4:6:4:1 with two neighbours on each
  // side, so a loop that falls out of step with its neighbours cannot draw a 1 LED line
  for (let c = 0; c < W; c++) {
    const a = c > 0 ? c - 1 : 0, b = c < W - 1 ? c + 1 : W - 1;
    const aa = c > 1 ? c - 2 : 0, bb = c < W - 2 ? c + 2 : W - 1;
    const e = (ey[aa] + 4 * ey[a] + 6 * ey[c] + 4 * ey[b] + ey[bb]) >> 4;
    let ae = (e < 0 ? -e : e) >> 14;
    ae = ae > 1023 ? 1023 : ae;
    const m = MAG[ae];
    const pale = (cl[aa] + 4 * cl[a] + 6 * cl[c] + 4 * cl[b] + cl[bb] + 8) >> 4;
    wf[base + c] = (pale << 7) | (e < 0 ? 64 - m : 64 + m);
  }
  st.row = n + 1;
  st.head = (st.head + 1) & (H - 1);
}

const knobQ = (v, lo, hi, q) => {
  const k = Math.floor((v < lo ? lo : v > hi ? hi : v) * q + 0.5);
  return k;
};

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const iq = knobQ(kv[0], 0, 1, 256);
  const dq = knobQ(kv[1], 0, 4, 64);
  const lq = knobQ(kv[2], 0, 1, 256);
  const oq = knobQ(kv[3], 0, 1, 256);
  st.ki = (iq * iq * KI_MAX) >> 16;
  st.kd = dq * KD_STEP;
  st.delay = CD_SUB + ((lq * LAG_SUB) >> 8);
  st.a2 = Math.floor(4194304 / (TAU_MIN8 + ((oq * oq * (TAU_MAX8 - TAU_MIN8)) >> 16)));

  if (!st.primed) {
    st.primed = true;
    st.r = level(0, false);
    st.next = 24 + pick(49);
    st.loadNext = 75 + pick(226);
    for (let i = 0; i < PRIME; i++) step(st);
  }

  let us = Math.round(dt * 1e6);
  us = us > 400000 ? 400000 : us;
  st.acc += us;
  while (st.acc >= ROW_US) {
    st.acc -= ROW_US;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const wf = st.wf, head = st.head;
  for (let y = 0; y < H; y++) {
    const base = ((head + y) & (H - 1)) * W;
    for (let x = 0; x < W; x++) {
      const k = wf[base + x] * 3;
      display.setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
    }
  }
}
