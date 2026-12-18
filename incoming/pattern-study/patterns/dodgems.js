// ===== Patternflow pattern =====
// Title:   Dodgems
// Family:  dodgem
// Idea:    Bumper cars chase and dodge across a steel floor under a live ceiling, and every bump passes its push to the car it hits and spins it by however far off centre it was struck, so knots of cars jam, hold and burst apart until the power drops and the floor coasts still for the next riders.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 590
// Round:   590
// ===============================
// @matrix 64x128
// @knobs Ram=-1..1, Cars=0..4, Slick=-1..1, Skill=-1..1
//
// Knob 1: Ram. What the riders want. At -1 every rider dodges: the cars run one way round the floor in a ring and swerve or brake for whoever is ahead, so they brush past and hardly touch. At the opening some chase and some dodge. At 1 every rider picks a car and goes for it, so they meet head on and pile into knots in the middle.
// Knob 2: Cars. How many cars are on the floor: 6, 10, 14 at the opening, 19 or 24.
// Knob 3: Slick. How the floor holds the wheels. At -1 the cars grip and go where they point, and a bump stops a car almost where it was hit. At the opening they slide a little. At 1 the steel is wet and glossy with the ceiling's lamps, a car hit on the side spins away across it, and a car that brakes coasts on.
// Knob 4: Skill. How well the riders drive. At -1 everyone is a beginner: they turn the wheel the wrong way, spin on the spot and sit pressed into the rail with the pedal down. At the opening one in six is a beginner. At 1 everyone drives cleanly, backs out of a jam at once and lines up their hits.
//
// The floor. Seen from straight above at night: steel plates inside a black rubber rail, a fascia of
// bulbs round the edge, and the ceiling's lamps shining back off the steel. Every car is a fibreglass
// tub in a ring of black rubber with a rider in the seat and a pole at the back that runs up to the
// live ceiling, and the pole's shoe sparks blue where it runs along the mesh.
//
// A bump. The cars are rigid bodies, each felt as two circles along its length. Where two touch, the
// push along the line between them is shared by an impulse that keeps eight tenths of the speed they
// met at, and the same impulse acting off the car's centre turns it, so a car struck on its nose or
// tail spins and one struck square goes straight back. The rail gives back half.
//
// The riders. A dodger runs round the floor one way and steers off whoever is in front of it. A
// rammer picks a car, aims where it is going and picks another after a hit or a few seconds. A
// beginner wanders, turns the wheel too far and too late and now and then sits spinning. Anyone held
// still with the pedal down backs out after a while: a good driver at once, a beginner after seconds.
//
// The session. The power is on for 40 to 70 seconds and the fascia's bulbs chase. Then it drops: the
// sparks stop, the cars coast to a halt where they are, the riders climb out one by one and new ones
// climb in, a few cars stay empty, and three flashes of the bulbs start the next session.
//
// The device twin, dodgems.h, draws the same frames: every number is an integer, the sine table is
// Bhaskara's approximation built from integers, the one square root is a bitwise integer one, and the
// random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NMAX = 24;
const NCARS = [6, 10, 14, 19, 24];
const WARM = 600; // ticks run before the first frame
// the floor inside the rubber rail, in LEDs: x 4..59, y 4..123
const FX0 = 4, FX1 = 60, FY0 = 4, FY1 = 124;
// a car felt as two circles, 1.95 LEDs either side of its middle, 3.67 LEDs across, in 1/4096 LED
const CD = 7963, CR = 15040;
// where a circle's centre may go: the floor less a radius, with corners rounded 4 LEDs
const KX0 = (FX0 << 12) + CR + 16384, KX1 = (FX1 << 12) - CR - 16384;
const KY0 = (FY0 << 12) + CR + 16384, KY1 = (FY1 << 12) - CR - 16384;
const KR = 16384;
// a turn is 1 << 24; at full lock a car turns 0.55 of a turn a second
const MAXW = 153791;
const TQ = 9000; // how fast the steering can change the turn, a tick
// the dodgers' lanes: round the line x = 32, y 38..90, 10 to 23 LEDs out

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
const sinA = (a) => SN[(a >> 12) & 4095];
const cosA = (a) => SN[((a >> 12) + 1024) & 4095];

function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// a value at a knob from its three settings, at -1, 0 and 1
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

// the cars' paint, and the riders' hair
const PAINT = [
  [214, 28, 30], [236, 182, 18], [16, 178, 196], [218, 218, 208],
  [34, 190, 64], [240, 104, 16], [40, 84, 228], [232, 70, 150],
];
const HAIR = [[46, 30, 18], [20, 16, 14], [150, 108, 48], [96, 54, 26], [120, 118, 112]];
// the coat that would vanish against each paint, which a rider in that car does not wear
const CLASH = [1, 7, -1, 2, 3, 4, 0, -1];
const COAT = [[40, 60, 150], [150, 40, 40], [210, 210, 200], [30, 110, 60], [140, 90, 40], [90, 40, 120], [20, 20, 24], [200, 140, 30]];

function newState() {
  const st = {
    init: 0, rs: 1, acc: 0, T: 0,
    rv: 0, ni: 2, sv: 0, kv: 0, n: 14, svb: 999,
    X: new Int32Array(NMAX), Y: new Int32Array(NMAX), VX: new Int32Array(NMAX), VY: new Int32Array(NMAX),
    A: new Int32Array(NMAX), WA: new Int32Array(NMAX),
    COL: new Int32Array(NMAX), HR: new Int32Array(NMAX), CO: new Int32Array(NMAX), U1: new Int32Array(NMAX), U2: new Int32Array(NMAX),
    EMP: new Int32Array(NMAX), TGT: new Int32Array(NMAX), TT: new Int32Array(NMAX),
    STALL: new Int32Array(NMAX), REV: new Int32Array(NMAX), RS: new Int32Array(NMAX), ESC: new Int32Array(NMAX), LN: new Int32Array(NMAX),
    WX: new Int32Array(NMAX), WY: new Int32Array(NMAX), PAN: new Int32Array(NMAX), PS: new Int32Array(NMAX),
    SPK: new Int32Array(NMAX), SPX: new Int32Array(NMAX), SPY: new Int32Array(NMAX),
    HIT: new Int32Array(NMAX), THR: new Int32Array(NMAX),
    // flashes where two cars met hard
    FXq: new Int32Array(16), FYq: new Int32Array(16), FT: new Int32Array(16), fi: 0,
    on: 1, sess: 0, go: 0, chase: 0, offl: 0,
    FL: new Uint8Array(W * H * 3),
  };
  return st;
}

// a car standing somewhere clear of the others
function place(s, i) {
  for (let k = 0; k < 40; k++) {
    const x = KX0 + rndi(s, (KX1 - KX0) >> 8) * 256;
    const y = KY0 + rndi(s, (KY1 - KY0) >> 8) * 256;
    let ok = 1;
    for (let j = 0; j < i; j++) {
      const dx = (x - s.X[j]) >> 8, dy = (y - s.Y[j]) >> 8;
      if (dx * dx + dy * dy < 172 * 172) {
        ok = 0;
        break;
      }
    }
    s.X[i] = x;
    s.Y[i] = y;
    if (ok) break;
  }
  s.A[i] = rndi(s, 65536) << 8;
  s.VX[i] = 0;
  s.VY[i] = 0;
  s.WA[i] = 0;
}

// new riders: who sits in each car, and the two numbers that decide what kind of driver they are
function riders(s) {
  for (let i = 0; i < NMAX; i++) {
    s.U1[i] = rndi(s, 256);
    s.U2[i] = rndi(s, 256);
    s.EMP[i] = rndi(s, 256) < 22 ? 1 : 0;
    s.HR[i] = rndi(s, 5);
    s.CO[i] = rndi(s, 8);
    if (s.CO[i] === CLASH[s.COL[i]]) s.CO[i] = (s.CO[i] + 3) & 7;
    s.TGT[i] = -1;
    s.TT[i] = 0;
    s.STALL[i] = 0;
    s.REV[i] = 0;
    s.ESC[i] = 0;
    s.PAN[i] = 0;
    s.WX[i] = 10 + rndi(s, 44);
    s.WY[i] = 10 + rndi(s, 108);
    s.RS[i] = rndi(s, 2) ? 1 : -1;
    s.LN[i] = (10 + rndi(s, 14)) * 16;
  }
}

// 0 empty, 1 dodger, 2 rammer, 3 beginner, by the knobs
function kind(s, i) {
  if (s.EMP[i]) return 0;
  if (s.U1[i] < at3([256, 42, 0], s.kv)) return 3;
  return s.U2[i] < at3([0, 120, 256], s.rv) ? 2 : 1;
}

// steer toward a direction: the wheel, -256..256, from the sine of the angle off and which side it is
function steerTo(s, i, dx, dy, gain) {
  const c = cosA(s.A[i]), sn = sinA(s.A[i]);
  const m = isqrt(dx * dx + dy * dy);
  if (m === 0) return 0;
  const cr = ((c * dy - sn * dx) / m) | 0; // Q14 sine of the angle off
  const dt = c * dx + sn * dy;
  if (dt < 0) return cr < 0 ? -256 : 256;
  let st = (cr * gain) >> 14;
  return st > 256 ? 256 : st < -256 ? -256 : st;
}

function drive(s, i) {
  const k = kind(s, i);
  s.THR[i] = 0;
  if (k === 0 || !s.on) return 0;
  const kv = s.kv;
  const c = cosA(s.A[i]), sn = sinA(s.A[i]);
  const vf = (s.VX[i] * c + s.VY[i] * sn) >> 14;
  // held still with the pedal down: back out after a while
  if (s.REV[i] > 0) {
    s.THR[i] = -1;
    if (--s.REV[i] === 0) s.ESC[i] = k === 2 ? 70 + rndi(s, 80) : 40 + rndi(s, 50);
    return 256 * s.RS[i];
  }
  // then out of the knot on a curve the other way before taking up the drive again: a rammer
  // nearly straight, for a long run at the next one
  if (s.ESC[i] > 0) {
    s.ESC[i]--;
    s.THR[i] = 1;
    return (k === 2 ? -40 : -150) * s.RS[i];
  }
  const pat = k === 3 ? 70 + (s.U2[i] >> 1) : at3([150, 50, 14], kv);
  if (vf < 160) {
    if (++s.STALL[i] > pat) {
      s.STALL[i] = 0;
      s.REV[i] = 30 + rndi(s, 40);
      s.RS[i] = rndi(s, 2) ? 1 : -1;
      // and tries another way round: a dodger another lane, a rammer another car
      s.LN[i] = (10 + rndi(s, 14)) * 16;
      s.TGT[i] = -1;
    }
  } else if (s.STALL[i] > 0) s.STALL[i] -= 2;
  s.THR[i] = 1;
  const ix = s.X[i] >> 8, iy = s.Y[i] >> 8; // Q4
  let st = 0;
  if (k === 2) {
    // a rammer: aim where the target is going
    let t = s.TGT[i];
    if (--s.TT[i] <= 0 || t < 0 || t >= s.n || t === i) {
      // of three, the one with the best run-up: nearest to 28 LEDs away
      let best = -1, bd = 1 << 30;
      for (let q = 0; q < 3; q++) {
        const j = rndi(s, s.n);
        // a car stuck in a knot is no fun to hit, and one too near gives no run-up
        if (j === i || s.STALL[j] > 20 || s.REV[j] > 0) continue;
        const dx = (s.X[j] >> 8) - ix, dy = (s.Y[j] >> 8) - iy;
        if (dx * dx + dy * dy < 65536) continue;
        let d = dx * dx + dy * dy - 200704;
        if (d < 0) d = -d;
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      t = s.TGT[i] = best;
      s.TT[i] = 150 + rndi(s, 300);
    }
    if (t < 0) return 0;
    const dx = ((s.X[t] + s.VX[t] * 24) >> 8) - ix, dy = ((s.Y[t] + s.VY[t] * 24) >> 8) - iy;
    st = steerTo(s, i, dx, dy, at3([500, 800, 1100], kv));
  } else if (k === 1) {
    // a dodger: one way round the ring, off whoever is ahead
    let qy = iy;
    if (qy < 38 * 16) qy = 38 * 16;
    if (qy > 90 * 16) qy = 90 * 16;
    const rx = ix - 32 * 16, ry = iy - qy;
    const rm = isqrt(rx * rx + ry * ry) + 1;
    let dx = ((-ry * 256) / rm) | 0, dy = ((rx * 256) / rm) | 0;
    const off = s.LN[i] - rm; // Q4, how far inside the rider's lane
    dx += ((rx * off) / rm) | 0;
    dy += ((ry * off) / rm) | 0;
    let brake = 0;
    for (let j = 0; j < s.n; j++) {
      if (j === i) continue;
      const ox = (s.X[j] >> 8) - ix, oy = (s.Y[j] >> 8) - iy;
      if (ox > 224 || ox < -224 || oy > 224 || oy < -224) continue;
      const ahead = (ox * c + oy * sn) >> 14;
      if (ahead <= 0) continue;
      const d2 = ox * ox + oy * oy;
      if (d2 >= 50176) continue; // 14 LEDs
      const d = isqrt(d2) + 1;
      const side = (oy * c - ox * sn) >> 14;
      // a car standing still is gone round wide, one moving is followed or braked for
      const vj = (s.VX[j] < 0 ? -s.VX[j] : s.VX[j]) + (s.VY[j] < 0 ? -s.VY[j] : s.VY[j]);
      const still = vj < 100;
      const push = ((224 - d) * at3([300, 200, 140], kv)) >> (still ? 7 : 8);
      // swerve to the side the other car is not on
      const sg = side > 0 ? -1 : 1;
      dx += (-sn * sg * push) >> 14;
      dy += (c * sg * push) >> 14;
      if (!still && d < 120 && side < 48 && side > -48) brake = 1;
    }
    if (brake && s.U1[i] > 150) s.THR[i] = 0;
    st = steerTo(s, i, dx, dy, at3([600, 900, 1200], kv));
  } else {
    // a beginner: wanders, steers late and too far, and now and then spins on the spot
    if (s.PAN[i] > 0) {
      s.PAN[i]--;
      return 256 * s.PS[i];
    }
    if (rndi(s, 900) === 0) {
      s.PAN[i] = 60 + rndi(s, 150);
      s.PS[i] = rndi(s, 2) ? 1 : -1;
    }
    // it makes for some spot on the floor, and another once there or after a few seconds
    const wx = (s.WX[i] << 4) - ix, wy = (s.WY[i] << 4) - iy;
    if (--s.TT[i] <= 0 || wx * wx + wy * wy < 4096) {
      s.WX[i] = 10 + rndi(s, 44);
      s.WY[i] = 10 + rndi(s, 108);
      s.TT[i] = 180 + rndi(s, 300);
    }
    st = steerTo(s, i, (s.WX[i] << 4) - ix, (s.WY[i] << 4) - iy, 3000);
    if (rndi(s, 256) < 4) s.THR[i] = 0;
  }
  return st;
}

function wall(s, i, px, py, cx, cy) {
  // a circle's centre against the rounded floor
  let qx = px < KX0 ? KX0 : px > KX1 ? KX1 : px;
  let qy = py < KY0 ? KY0 : py > KY1 ? KY1 : py;
  const dx = (px - qx) >> 4, dy = (py - qy) >> 4; // Q8
  if (dx === 0 && dy === 0) return;
  const d = isqrt(dx * dx + dy * dy);
  const lim = KR >> 4;
  if (d <= lim) return;
  const nx = (-dx * 4096 / d) | 0, ny = (-dy * 4096 / d) | 0; // inward, Q12
  const pen = (d - lim) << 4; // Q12
  s.X[i] += (nx * pen) >> 12;
  s.Y[i] += (ny * pen) >> 12;
  const vn = (s.VX[i] * nx + s.VY[i] * ny) >> 12;
  if (vn >= 0) return;
  const J = (-vn * 384) >> 8;
  const jx = (J * nx) >> 12, jy = (J * ny) >> 12;
  s.VX[i] += jx;
  s.VY[i] += jy;
  // the rail meets the circle a radius out from its centre
  const rx = (cx - s.X[i] - ((nx * CR) >> 12)) >> 4, ry = (cy - s.Y[i] - ((ny * CR) >> 12)) >> 4;
  s.WA[i] += ((-(rx * jy - ry * jx)) * 60) >> 8;
}

function tick(s) {
  s.T++;
  const n = s.n;
  // the session
  if (--s.sess <= 0) {
    if (s.on) {
      s.on = 0;
      s.sess = s.offl = 420 + rndi(s, 240);
    } else {
      s.on = 1;
      s.sess = 2400 + rndi(s, 1800);
      s.go = 48;
    }
  }
  // halfway through the break the last of the old riders is out and the new ones are at the gate
  if (!s.on && s.sess === s.offl >> 1) riders(s);
  if (s.go > 0) s.go--;
  if (s.on && s.T % 6 === 0) s.chase = (s.chase + 1) % 3;
  const G = at3([110, 44, 7], s.sv); // grip across the car, of 256 a tick
  const GW = at3([30, 12, 3], s.sv); // how fast a spin dies, of 256 a tick
  const DRAG = at3([6, 3, 1], s.sv); // rolling, of 1024 a tick
  for (let i = 0; i < n; i++) {
    const wheel = drive(s, i);
    const c = cosA(s.A[i]), sn = sinA(s.A[i]);
    // the pedal pushes along the car
    const th = s.THR[i] === 1 ? 16 : s.THR[i] === -1 ? -10 : 0;
    let vf = (s.VX[i] * c + s.VY[i] * sn) >> 14;
    let vs = (-s.VX[i] * sn + s.VY[i] * c) >> 14;
    vf += th - ((vf * (DRAG + (s.THR[i] ? 14 : 0))) >> 10);
    vs -= (vs * G) >> 8;
    s.VX[i] = (vf * c - vs * sn) >> 14;
    s.VY[i] = (vf * sn + vs * c) >> 14;
    // the wheel turns the car, as far as the steering can against a spin
    let w = s.WA[i];
    w -= (w * GW) >> 8;
    if (s.THR[i] !== 0 || wheel !== 0) {
      const want = (wheel * MAXW) >> 8;
      let dw = want - w;
      if (dw > TQ) dw = TQ;
      if (dw < -TQ) dw = -TQ;
      w += dw;
    }
    s.WA[i] = w;
    s.A[i] = (s.A[i] + w) & 16777215;
    s.X[i] += s.VX[i];
    s.Y[i] += s.VY[i];
    // sparks off the pole's shoe
    if (s.SPK[i] > 0) s.SPK[i]--;
    else if (s.on && s.THR[i] !== 0 && rndi(s, 256) < 5) {
      s.SPK[i] = 5 + rndi(s, 6);
      s.SPX[i] = rndi(s, 3) - 1;
      s.SPY[i] = rndi(s, 3) - 1;
    }
    if (s.HIT[i] > 0) s.HIT[i]--;
  }
  // the cars against each other: two circles each
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const ddx = (s.X[j] - s.X[i]) >> 8, ddy = (s.Y[j] - s.Y[i]) >> 8; // Q4
      if (ddx > 192 || ddx < -192 || ddy > 192 || ddy < -192) continue;
      for (let a = 0; a < 2; a++) {
        const ca = cosA(s.A[i]), sa = sinA(s.A[i]);
        const sgA = a ? 1 : -1;
        const ax = s.X[i] + sgA * ((ca * CD) >> 14), ay = s.Y[i] + sgA * ((sa * CD) >> 14);
        for (let b = 0; b < 2; b++) {
          const cb = cosA(s.A[j]), sb = sinA(s.A[j]);
          const sgB = b ? 1 : -1;
          const bx = s.X[j] + sgB * ((cb * CD) >> 14), by = s.Y[j] + sgB * ((sb * CD) >> 14);
          const dx = (bx - ax) >> 4, dy = (by - ay) >> 4; // Q8
          const lim = (2 * CR) >> 4;
          if (dx > lim || dx < -lim || dy > lim || dy < -lim) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= lim * lim) continue;
          const d = isqrt(d2);
          let nx, ny;
          if (d === 0) {
            nx = 4096;
            ny = 0;
          } else {
            nx = (dx * 4096 / d) | 0;
            ny = (dy * 4096 / d) | 0;
          }
          const pen = ((lim - d) << 4) >> 1; // Q12, each moves half
          s.X[i] -= (nx * pen) >> 12;
          s.Y[i] -= (ny * pen) >> 12;
          s.X[j] += (nx * pen) >> 12;
          s.Y[j] += (ny * pen) >> 12;
          // a rammer backs off from whatever it ran into, and looks for the next car once it has
          // got its own
          if (s.REV[i] === 0 && s.on && kind(s, i) === 2) {
            if (s.TGT[i] === j) s.TGT[i] = -1;
            s.REV[i] = 14 + rndi(s, 20);
          }
          if (s.REV[j] === 0 && s.on && kind(s, j) === 2) {
            if (s.TGT[j] === i) s.TGT[j] = -1;
            s.REV[j] = 14 + rndi(s, 20);
          }
          const vn = ((s.VX[j] - s.VX[i]) * nx + (s.VY[j] - s.VY[i]) * ny) >> 12;
          if (vn >= 0) continue;
          const J = (-vn * 230) >> 8; // (1 + 0.8) / 2
          const jx = (J * nx) >> 12, jy = (J * ny) >> 12;
          s.VX[i] -= jx;
          s.VY[i] -= jy;
          s.VX[j] += jx;
          s.VY[j] += jy;
          // the contact is a radius along the line from each circle; the push off each centre turns it
          const px = ax + ((nx * CR) >> 12), py = ay + ((ny * CR) >> 12);
          const rix = (px - s.X[i]) >> 4, riy = (py - s.Y[i]) >> 4;
          const rjx = (px - s.X[j]) >> 4, rjy = (py - s.Y[j]) >> 4;
          s.WA[i] += ((-(rix * jy - riy * jx)) * 80) >> 8;
          s.WA[j] += ((rjx * jy - rjy * jx) * 80) >> 8;
          if (-vn > 260) {
            const f = s.fi;
            s.fi = (s.fi + 1) & 15;
            s.FXq[f] = px >> 8;
            s.FYq[f] = py >> 8;
            s.FT[f] = 10 + (-vn > 700 ? 6 : 0);
            s.HIT[i] = s.HIT[j] = 8;
            // the jolt lifts both poles' shoes off the mesh for a moment, and they arc
            if (s.on && !s.EMP[i]) {
              s.SPK[i] = 6 + rndi(s, 5);
              s.SPX[i] = rndi(s, 3) - 1;
              s.SPY[i] = rndi(s, 3) - 1;
            }
            if (s.on && !s.EMP[j]) {
              s.SPK[j] = 6 + rndi(s, 5);
              s.SPX[j] = rndi(s, 3) - 1;
              s.SPY[j] = rndi(s, 3) - 1;
            }
          }
        }
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const ca = cosA(s.A[i]), sa = sinA(s.A[i]);
    for (let a = 0; a < 2; a++) {
      const sg = a ? 1 : -1;
      const px = s.X[i] + sg * ((ca * CD) >> 14), py = s.Y[i] + sg * ((sa * CD) >> 14);
      wall(s, i, px, py, px, py);
    }
  }
  for (let f = 0; f < 16; f++) if (s.FT[f] > 0) s.FT[f]--;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.rv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.sv = cl(kv[2], -256, 256);
  s.kv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.ni = ni;
    s.n = NCARS[ni];
    // the paint: every eight cars in a row carry all eight colours
    const PERM = [0, 1, 2, 3, 4, 5, 6, 7];
    for (let i = 7; i > 0; i--) {
      const j = rndi(s, i + 1);
      const t = PERM[i];
      PERM[i] = PERM[j];
      PERM[j] = t;
    }
    for (let i = 0; i < NMAX; i++) {
      place(s, i);
      s.COL[i] = PERM[(i + (i >> 3)) & 7];
    }
    riders(s);
    s.on = 1;
    s.sess = 1500 + rndi(s, 1200);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (ni !== s.ni) {
    // cars come on at a clear spot or leave the floor
    const n = NCARS[ni];
    for (let i = s.n; i < n; i++) place(s, i);
    s.ni = ni;
    s.n = n;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----
// the canopy's lamps, seen in the steel: where each is, its colour and how bright, of 256
const LAMPS = [
  11, 10, 0, 256, 30, 17, 1, 200, 51, 9, 2, 230, 18, 33, 3, 180, 44, 30, 0, 256, 8, 52, 1, 220,
  33, 48, 2, 190, 55, 55, 0, 240, 21, 70, 0, 256, 46, 75, 3, 200, 10, 92, 2, 210, 36, 90, 1, 240,
  56, 99, 0, 200, 24, 110, 3, 230, 47, 117, 0, 256, 6, 120, 1, 180,
];
// warm white, amber, rose and blue
const LAMPC = [[255, 214, 168], [255, 160, 60], [255, 110, 140], [110, 160, 255]];

function buildFloor(s) {
  const FL = s.FL;
  const gl = s.sv; // gloss with Slick
  // matte steel spreads a lamp wide and dim, wet steel gives it back small and sharp
  const amp = at3([16, 60, 255], gl); // a lamp's reflection at its brightest
  const rad = at3([120, 30, 9], gl); // its spread, in LEDs squared
  // a lamp's light by the square of the distance, out to twice its spread, where it comes to 0
  const KL = new Int32Array(481);
  for (let d2 = 0; d2 <= rad * 4; d2++) KL[d2] = (((amp * rad) / (rad + d2 * 2)) | 0) - ((amp / 9) | 0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      let r, g, b;
      if (x < 2 || x > 61 || y < 2 || y > 125) {
        // the fascia: deep red paint with a gilt line
        const ln = x === 1 || x === 62 || y === 1 || y === 126;
        r = ln ? 70 : 40;
        g = ln ? 46 : 8;
        b = ln ? 16 : 12;
      } else if (x < FX0 || x >= FX1 || y < FY0 || y >= FY1) {
        // the rubber rail, its top catching the light
        const top = x === 3 || x === 60 || y === 3 || y === 124;
        r = top ? 30 : 14;
        g = top ? 30 : 14;
        b = top ? 34 : 17;
      } else {
        // steel plates in courses of 14, each course set over by 7
        const course = ((y - FY0) / 14) | 0;
        const px = x - FX0 + (course & 1) * 7;
        const plate = ((px / 14) | 0) + course * 5;
        const seam = (y - FY0) % 14 === 0 || px % 14 === 0;
        const tone = ((Math.imul(plate, 0x9e3779b1) >>> 28) & 7) - 3;
        r = 13 + (tone >> 1);
        g = 17 + (tone >> 1);
        b = 25 + (tone >> 1);
        if (seam) {
          r = (r * 5) >> 3;
          g = (g * 5) >> 3;
          b = (b * 5) >> 3;
        }
        // the lamps in the steel
        for (let l = 0; l < 64; l += 4) {
          const dx = x - LAMPS[l], dy = y - LAMPS[l + 1];
          const d2 = dx * dx + dy * dy;
          if (d2 > rad * 4) continue;
          const k = KL[d2] * LAMPS[l + 3];
          const lc = LAMPC[LAMPS[l + 2]];
          r += (k * lc[0]) >> 16;
          g += (k * lc[1]) >> 16;
          b += (k * lc[2]) >> 16;
        }
      }
      FL[p] = r > 255 ? 255 : r;
      FL[p + 1] = g > 255 ? 255 : g;
      FL[p + 2] = b > 255 ? 255 : b;
    }
  }
}

// what goes to the panel, a soft knee from 176 up
const TM = new Uint8Array(1024);
for (let v = 0; v < 1024; v++) TM[v] = v < 176 ? v : 176 + (((v - 176) * 79) / (v - 176 + 79) | 0);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  if (s.svb !== s.sv) {
    s.svb = s.sv;
    buildFloor(s);
  }
  const FL = s.FL, n = s.n;
  const R = new Int32Array(W), G = new Int32Array(W), B = new Int32Array(W);
  // the bulbs: chasing in threes while the power is on, three flashes to start a session, a steady glow between
  const blvl = (k) => {
    if (s.go > 0) return ((s.go >> 3) & 1) ? 0 : 255;
    if (!s.on) return 120;
    return (k + s.chase) % 3 === 0 ? 255 : 70;
  };
  // each car's turn, and the box round its shadow and round its body, once a frame
  const CC = new Int32Array(n), SS = new Int32Array(n), BXS = new Int32Array(n), BYS = new Int32Array(n);
  const BXC = new Int32Array(n), BYC = new Int32Array(n);
  // the rows each car's shadow and body reach, and where its pole stands
  const YS0 = new Int32Array(n), YS1 = new Int32Array(n), YC0 = new Int32Array(n), YC1 = new Int32Array(n);
  const PBX = new Int32Array(n), PBY = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const c = (CC[i] = cosA(s.A[i])), sn = (SS[i] = sinA(s.A[i]));
    // a turned ellipse reaches sqrt(a²cos² + b²sin²) across and sqrt(a²sin² + b²cos²) down
    let p = (1512 * c) >> 14, q = (1058 * sn) >> 14;
    BXS[i] = isqrt(p * p + q * q) + 64;
    p = (1512 * sn) >> 14;
    q = (1058 * c) >> 14;
    BYS[i] = isqrt(p * p + q * q) + 64;
    p = (1393 * c) >> 14;
    q = (972 * sn) >> 14;
    BXC[i] = isqrt(p * p + q * q) + 64;
    p = (1393 * sn) >> 14;
    q = (972 * c) >> 14;
    BYC[i] = isqrt(p * p + q * q) + 64;
    const cy = s.Y[i] >> 4;
    YS0[i] = (cy + 330 - BYS[i] + 127) >> 8;
    YS1[i] = (cy + 330 + BYS[i] - 128) >> 8;
    YC0[i] = (cy - BYC[i] + 127) >> 8;
    YC1[i] = (cy + BYC[i] - 128) >> 8;
    PBX[i] = (s.X[i] >> 12) - ((c * 3) >> 14);
    PBY[i] = (s.Y[i] >> 12) - ((sn * 3) >> 14);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0, p = y * W * 3; x < W; x++, p += 3) {
      R[x] = FL[p];
      G[x] = FL[p + 1];
      B[x] = FL[p + 2];
    }
    // the bulbs' light on the rail and the steel near it
    if (y < 5 || y > 122) {
      const yy = y < 8 ? 1 : 126;
      for (let x = 0; x < W; x++) {
        // the nearest bulb along the end
        let bx = x - 6 + 2;
        bx = bx < 0 ? 0 : bx > 52 + 2 ? 52 + 2 : bx;
        const k = bx >> 2, cx = 6 + (k << 2);
        const d = (x - cx) * (x - cx) + (y - yy) * (y - yy);
        if (d < 10) {
          const l = (blvl((yy === 1 ? 31 : 76) + k) * (10 - d)) >> 4;
          R[x] += (l * 255) >> 8;
          G[x] += (l * 196) >> 8;
          B[x] += (l * 120) >> 8;
        }
      }
    }
    {
      let k = (y - 3 + 2) >> 2;
      k = k < 0 ? 0 : k > 30 ? 30 : k;
      const cy = 3 + (k << 2);
      for (let side = 0; side < 2; side++) {
        const xx = side ? 62 : 1;
        const lv = blvl((side ? 45 : 0) + k);
        for (let o = 0; o < 4; o++) {
          const x = side ? 62 - o : 1 + o;
          const d = (x - xx) * (x - xx) + (y - cy) * (y - cy);
          if (d >= 10) continue;
          const l = (lv * (10 - d)) >> 4;
          R[x] += (l * 255) >> 8;
          G[x] += (l * 196) >> 8;
          B[x] += (l * 120) >> 8;
        }
      }
    }
    // the cars' shadows, then the cars
    const yq = (y << 8) + 128; // the LED's middle, Q8
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        if (pass ? y < YC0[i] || y > YC1[i] : y < YS0[i] || y > YS1[i]) continue;
        const cx = s.X[i] >> 4, cy = s.Y[i] >> 4; // Q8
        const ox = pass ? 0 : 230, oy = pass ? 0 : 330; // the shadow falls down and right
        const ccy = cy + oy;
        const bx = pass ? BXC[i] : BXS[i];
        const c = CC[i], sn = SS[i];
        const ccx = cx + ox;
        let x0 = (ccx - bx) >> 8;
        let x1 = (ccx + bx) >> 8;
        if (x0 < 0) x0 = 0;
        if (x1 > W - 1) x1 = W - 1;
        const dy = yq - ccy;
        // where the LED is along the car and across it, stepped along the row
        let U = ((x0 << 8) + 128 - ccx) * c + dy * sn;
        let V = -((x0 << 8) + 128 - ccx) * sn + dy * c;
        const dU = c << 8, dV = -(sn << 8);
        // in the break the riders climb out one by one, and the next ones in, in the second half
        let em = s.EMP[i];
        if (!s.on && !em) {
          const half = s.offl >> 1, el = s.offl - s.sess;
          const at = 40 + ((s.U2[i] * (half - 80)) >> 8);
          em = el < half ? (el > at ? 1 : 0) : el < half + at ? 1 : 0;
        }
        const col = PAINT[s.COL[i]], hr = HAIR[s.HR[i]];
        for (let x = x0; x <= x1; x++, U += dU, V += dV) {
          const u = U >> 16; // Q6, along the car
          const v = V >> 16; // Q6, across it
          const e = (u * u * 35 + v * v * 72) >> 14; // 256 at the body's edge, 5.4 by 3.8 LEDs
          if (pass === 0) {
            // a soft shadow a little larger than the car
            const es = (e * 215) >> 8;
            if (es >= 256) continue;
            const dk = es < 160 ? 120 : ((256 - es) * 5) >> 2;
            R[x] -= (R[x] * dk) >> 8;
            G[x] -= (G[x] * dk) >> 8;
            B[x] -= (B[x] * dk) >> 8;
            continue;
          }
          if (e >= 256) continue;
          const al = e < 224 ? 256 : (256 - e) << 3;
          let r, g, b;
          const dx = (x << 8) + 128 - ccx;
          if (e > 150) {
            // the rubber bumper, rounded, lit toward its upper left
            let lit = -(dx + dy) >> 4;
            lit = lit < 0 ? 0 : lit > 60 ? 60 : lit;
            r = 20 + lit;
            g = 20 + lit;
            b = 24 + lit;
          } else {
            // the paint, brighter toward the middle
            const sh = 256 - ((e * 96) >> 8);
            r = (col[0] * sh) >> 8;
            g = (col[1] * sh) >> 8;
            b = (col[2] * sh) >> 8;
            // the tub's inside and the rider in it
            if (u < 11 && u > -205 && v < 140 && v > -140) {
              const hu = u + 76;
              const hd = hu * hu + v * v;
              if (!em && hd < 65 * 65) {
                r = (hr[0] * 300) >> 8;
                g = (hr[1] * 300) >> 8;
                b = (hr[2] * 300) >> 8;
              } else if (!em && hd < 127 * 127 && u > -162) {
                const co = COAT[s.CO[i]];
                r = (co[0] * 200) >> 8;
                g = (co[1] * 200) >> 8;
                b = (co[2] * 200) >> 8;
              } else {
                r = (r * 90) >> 8;
                g = (g * 90) >> 8;
                b = (b * 90) >> 8;
              }
            } else {
              // the ceiling's light off the fibreglass, from above and to the left
              const hx = dx + 324, hy = dy + 367;
              const hd = (hx * hx + hy * hy) >> 8;
              if (hd < 1400) {
                const k = ((1400 - hd) * 7) >> 6;
                r += k;
                g += k;
                b += k;
              }
            }
          }
          R[x] += ((r - R[x]) * al) >> 8;
          G[x] += ((g - G[x]) * al) >> 8;
          B[x] += ((b - B[x]) * al) >> 8;
        }
      }
    }
    // the pole's lamp and its sparks
    for (let i = 0; i < n; i++) {
      const by = PBY[i];
      if (y < by - 2 || y > by + 2) continue;
      if (s.EMP[i] && !s.SPK[i]) continue;
      const bx = PBX[i];
      if (by === y && bx >= 0 && bx < W) {
        R[bx] += 120;
        G[bx] += 96;
        B[bx] += 60;
      }
      const sk = s.SPK[i];
      if (sk > 0) {
        const sx = bx + s.SPX[i], sy = by + s.SPY[i];
        const dy = y - sy;
        if (dy >= -1 && dy <= 1) {
          const lv = 40 + sk * 26;
          for (let dx = -1; dx <= 1; dx++) {
            const x = sx + dx;
            if (x < 0 || x >= W) continue;
            const core = dx === 0 && dy === 0;
            const l = core ? lv * 2 : (dx === 0 || dy === 0) ? lv >> 1 : lv >> 3;
            R[x] += (l * 150) >> 8;
            G[x] += (l * 190) >> 8;
            B[x] += l;
          }
        }
      }
    }
    // a hard bump flashes white where the rubber met
    for (let f = 0; f < 16; f++) {
      const ft = s.FT[f];
      if (!ft) continue;
      const fx = s.FXq[f] >> 4, fy = s.FYq[f] >> 4;
      const dy = y - fy;
      if (dy < -2 || dy > 2) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const x = fx + dx;
        if (x < 0 || x >= W) continue;
        const d = dx * dx + dy * dy;
        if (d > 5) continue;
        const l = ((6 - d) * ft * 9) >> 2;
        R[x] += l;
        G[x] += l;
        B[x] += (l * 220) >> 8;
      }
    }
    for (let x = 0; x < W; x++) {
      let r = R[x], g = G[x], b = B[x];
      // nothing here takes a level below 0: a shadow takes a share and a car is mixed in
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      display.setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
}
