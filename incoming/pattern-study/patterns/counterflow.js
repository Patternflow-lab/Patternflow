// ===== Patternflow pattern =====
// Title:   Counterflow
// Family:  counterflow
// Idea:    Two crowds walk through each other along a long hall, and because everyone steps aside from whoever comes straight at them they sort themselves into lanes going each way, lanes that widen, merge and break; now and then a train lets a wall of walkers in at one end, or a small party cuts across, and the lanes have to find each other again.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 516; lane formation in pedestrian counterflow, from the social force model of Dirk Helbing and Péter Molnár (1995)
// Round:   516
// ===============================
// @matrix 64x128
// @knobs Crossing=-1..1, Crowd=0..4, Hurry=-1..1, Pillars=0..4
//
// Knob 1: Crossing. The angle between the two crowds. At the opening they walk head on up and down the hall and sort into lanes; turned either way the second crowd comes in slantwise and the lanes tilt into diagonal stripes; at the ends the crowds cross at right angles.
// Knob 2: Crowd. How many walk. At 0 a few dozen pass freely without meeting; at the opening a few hundred keep to lanes; at 4 the hall is packed and the lanes crawl.
// Knob 3: Hurry. How they walk. At -1 they stroll, slow and wandering, and the lanes come loose; at the opening they walk to work; at 1 they rush in long streaks and jam wherever the way narrows.
// Knob 4: Pillars. Columns in the hall. At the opening there are none; turned up, two to eight pillars stand in a staggered colonnade and the lanes part round them and close in their lee.

const W = 64;
const H = 128;
const WQ = W << 8; // the hall in Q8, 256 to an LED
const HQ = H << 8;
const STEP = 20; // ms a step
const MAXN = 640; // walkers in the pool
const PREFILL = 700; // steps run before the first frame, 14 s
const R = 820; // reach of the push between two walkers, Q8 (3.2 LEDs)
const PR = 900; // a pillar's radius, Q8
const PREACH = 1280; // how near a walker comes to a pillar's centre before it is pushed, Q8 (5 LEDs)

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// the push between two walkers, (R - d) / d in Q8, by d^2 in sixteenths of an LED^2
const FT = new Int32Array(512);
for (let n = 0; n < 512; n++) {
  // d in Q8 from d^2 = n / 16 LED^2: an integer root of n * 4096
  const t = n * 4096 + 2048;
  let r = 0;
  while ((r + 1) * (r + 1) <= t) r++;
  const d = r < 96 ? 96 : r;
  FT[n] = d >= R ? 0 : Math.floor(((R - d) * 256) / d);
}

// the push of a pillar, (PREACH - d) / d in Q8, by d^2 in sixteenths of an LED^2
const PT = new Int32Array(400);
for (let n = 0; n < 400; n++) {
  const t = n * 4096 + 2048;
  let r = 0;
  while ((r + 1) * (r + 1) <= t) r++;
  const d = r < 128 ? 128 : r;
  PT[n] = d >= PREACH ? 0 : Math.floor(((PREACH - d) * 256) / d);
}

// trail colours by intensity, ten bits a channel: warm for the crowd walking up, cool for the one walking down,
// rose for a party crossing
function ramp(stops) {
  const out = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let k = 0;
    while (k < stops.length - 2 && i > stops[k + 1][0]) k++;
    const a = stops[k];
    const b = stops[k + 1];
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0] || 1));
    const ch = (c) => {
      let v = a[c] + ((((b[c] - a[c]) * f) / 256) | 0);
      if (v < 0) v = 0;
      if (v > 255) v = 255;
      return v;
    };
    out[i] = ch(1) | (ch(2) << 10) | (ch(3) << 20);
  }
  return out;
}
const PA = ramp([
  [0, 0, 0, 0],
  [24, 40, 4, 0],
  [90, 150, 34, 0],
  [170, 235, 110, 12],
  [255, 255, 206, 120],
]);
const PB = ramp([
  [0, 0, 0, 0],
  [24, 0, 8, 40],
  [90, 0, 70, 170],
  [170, 40, 170, 250],
  [255, 170, 236, 255],
]);
const PC = ramp([
  [0, 0, 0, 0],
  [24, 36, 0, 22],
  [90, 160, 16, 90],
  [170, 245, 90, 170],
  [255, 255, 214, 236],
]);

let rs = 1;
const rnd = () => {
  let x = rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rs = x >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const sinA = (a) => SIN[(a >> 6) & 1023]; // a in 65536 a turn
const cosA = (a) => SIN[((a >> 6) + 256) & 1023];

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 2048,
    k3s: 0,
    k4s: 0,
    X: new Int32Array(MAXN), // where each walker is, Q8
    Y: new Int32Array(MAXN),
    VX: new Int32Array(MAXN), // how it moves, Q8 a step
    VY: new Int32Array(MAXN),
    V0: new Int32Array(MAXN), // its own walking pace, Q8 a step
    SD: new Int32Array(MAXN), // the side it prefers to pass on, -1 or 1
    G: new Uint8Array(MAXN), // 0 walks up, 1 walks down or slantwise, 2 crosses
    ST: new Uint8Array(MAXN), // 0 out, 1 walking, 2 a passenger who leaves at the far end, 3 leaving now
    AL: new Int32Array(MAXN), // how much it shows, fading in and out
    SFX: new Int32Array(MAXN), // the push and the sidestep, worked out every other step
    SFY: new Int32Array(MAXN),
    CS: new Int16Array(513), // where each 4 by 4 cell starts in the sorted lists
    CP: new Int16Array(512),
    OX: new Int32Array(MAXN), // the walkers sorted by cell: where they are and which crowd
    OY: new Int32Array(MAXN),
    CL: new Int16Array(MAXN), // each walker's cell
    NG: new Int32Array(512), // how many of each crowd stand in each cell, a byte a crowd
    TR: new Int32Array(W * H), // trails, a byte a crowd: walking up, walking down, crossing
    PILL: new Uint8Array(W * H), // the pillars as they are drawn, 0 floor
    pc: -1, // pillars standing
    PX: new Int32Array(8),
    PY: new Int32Array(8),
    nact: 0, // walkers out, of every kind
    nb: 0, // walkers of the two crowds
    na: 0, // of those, walking up
    // the slow drift of which way more people walk
    mix: 0,
    // trains and crossing parties
    tclock: 0,
    tleft: 0,
    tg: 0,
    tedge: 0,
    cclock: 0,
    cleft: 0,
    cdir: 1,
    cy: 0,
    rr: 0, // round robin for walkers sent home when the crowd thins
  };
}

// the colonnade: c pillars staggered down the hall
function placePillars(st, c) {
  st.pc = c;
  for (let j = 0; j < 8; j++) {
    st.PX[j] = ((j & 1 ? 45 : 19) << 8) + 128;
    st.PY[j] = c ? Math.floor(((2 * j + 1) * HQ) / (2 * c)) : 0;
  }
  const P = st.PILL;
  P.fill(0);
  for (let j = 0; j < c; j++) {
    const cx = st.PX[j] >> 4; // Q4
    const cy = st.PY[j] >> 4;
    for (let y = (cy >> 4) - 5; y <= (cy >> 4) + 5; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = (cx >> 4) - 5; x <= (cx >> 4) + 5; x++) {
        if (x < 0 || x >= W) continue;
        const dx = (x << 4) + 8 - cx;
        const dy = (y << 4) + 8 - cy;
        const d2 = dx * dx + dy * dy; // Q8 of LED^2
        // a soft round edge: 255 inside, falling to 0 over the last LED and a half
        const r2 = (PR >> 4) * (PR >> 4);
        if (d2 >= r2 + 1600) continue;
        let v = d2 <= r2 - 1200 ? 255 : Math.floor(((r2 + 1600 - d2) * 255) / 2800);
        if (v > 255) v = 255;
        // the top of the column, lit from the upper left and in shadow on the lower right
        let l = 128 - ((((dx + dy) * 72) / 56) | 0);
        if (l < 24) l = 24;
        if (l > 230) l = 230;
        v = (v * l) >> 8;
        if (v > P[y * W + x]) P[y * W + x] = v;
      }
    }
  }
}

// a walker starts at (x, y), Q8, in crowd g
function spawn(st, i, x, y, g, kind) {
  st.X[i] = x;
  st.Y[i] = y;
  st.VX[i] = 0;
  st.VY[i] = 0;
  st.G[i] = g;
  st.ST[i] = kind;
  st.AL[i] = 0;
  st.V0[i] = 46 + (rnd() % 20);
  st.SD[i] = rnd() & 1 ? 1 : -1;
}

function freeSlot(st) {
  for (let i = 0; i < MAXN; i++) if (st.ST[i] === 0) return i;
  return -1;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  // the opening crowd already stands in lanes of random widths, and the prefill loosens them
  let x0 = 0;
  let g = rnd() & 1;
  let n = 0;
  while (x0 < W && n < 300) {
    const wd = 3 + (rnd() % 7);
    const cnt = Math.floor((wd * 300) / W);
    for (let k = 0; k < cnt && n < 300; k++) {
      const sx = ((x0 << 8) + (rnd() % (wd << 8))) % WQ;
      const sy = rnd() % HQ;
      spawn(st, n, sx, sy, g, 1);
      st.AL[n] = 255;
      n++;
    }
    x0 += wd;
    g ^= 1;
  }
  st.tclock = 600 + (rnd() % 900);
  st.cclock = 1200 + (rnd() % 1500);
  st.built = true;
}

// which way crowd 1 walks, Q12, for the crossing angle
function dirB(st) {
  const a = st.k1s * 4; // a quarter turn at either end
  return [sinA(a) >> 2, cosA(a) >> 2];
}

function step(st) {
  st.now++;
  const now = st.now;
  const X = st.X;
  const Y = st.Y;
  const VX = st.VX;
  const VY = st.VY;
  const V0 = st.V0;
  const G = st.G;
  const ST = st.ST;
  const AL = st.AL;
  const SD = st.SD;
  const SFX = st.SFX;
  const SFY = st.SFY;
  const CS = st.CS;
  const CP = st.CP;
  const OX = st.OX;
  const OY = st.OY;
  const CL = st.CL;
  const pc = (st.k4s * 2 + 512) >> 10; // 0..8 pillars
  if (pc !== st.pc) placePillars(st, pc > 8 ? 8 : pc);
  const [bx, by] = dirB(st);
  // pace: from a stroll at 0.6 to a rush at 1.7, Q8
  const k3 = st.k3s;
  const pace = 256 + ((k3 * (k3 > 0 ? 180 : 100)) >> 12);
  const wander = 2 + ((4096 - k3) >> 8); // the size of each step's sway
  // how many walk: 60 to 440
  const want = 60 + ((st.k2s * 380) >> 12);
  // a packed hall works out its pushes every third step instead of every other
  const per = st.nact > 400 ? 4 : 3;
  // which way more of them walk drifts on two slow swells that never line up, Q8 of a half
  const mix = (sinA(Math.imul(now, 27) & 0x7ffffff) * 26 + sinA((Math.imul(now, 17) + 21000) & 0x7ffffff) * 18) >> 14;
  st.mix = mix;
  // each crowd's heading, and the six places ahead of a walker of that crowd where it looks:
  // four and nine LEDs ahead, each straight on and one cell to either side
  const EXG = [0, bx, st.cdir * 4096];
  const EYG = [-4096, by, 0];
  // but it meets the other crowd along the difference of the two headings, so that is the way it
  // looks and the line it steps off: straight on when they walk head on, half the angle off its own
  // heading when they cross; the party crossing the hall looks where it goes
  const ha = (st.k1s * 4) >> 1;
  const RXG = [sinA(32768 + ha) >> 2, sinA(ha) >> 2, st.cdir * 4096];
  const RYG = [cosA(32768 + ha) >> 2, cosA(ha) >> 2, 0];
  const LOOK = new Int32Array(36);
  for (let g = 0; g < 3; g++) {
    const ex = RXG[g];
    const ey = RYG[g];
    for (let d = 0; d < 2; d++) {
      const far = d ? 9 * 256 : 4 * 256;
      for (let l = 0; l < 3; l++) {
        const lat = (l - 1) * 1024;
        const k = g * 12 + d * 6 + l * 2;
        LOOK[k] = (ex * far + -ey * lat) >> 12;
        LOOK[k + 1] = (ey * far + ex * lat) >> 12;
      }
    }
  }

  // the walkers sorted into cells of 4 by 4 LEDs, and counted by crowd
  const NG = st.NG;
  CS.fill(0);
  NG.fill(0);
  for (let i = 0; i < MAXN; i++) {
    if (ST[i] === 0) continue;
    const c = ((Y[i] >> 10) << 4) | (X[i] >> 10);
    CL[i] = c;
    CS[c + 1]++;
    NG[c] += 1 << (G[i] << 3);
  }
  for (let c = 0; c < 512; c++) {
    CS[c + 1] += CS[c];
    CP[c] = CS[c];
  }
  for (let i = 0; i < MAXN; i++) {
    if (ST[i] === 0) continue;
    const k = CP[CL[i]]++;
    OX[k] = X[i];
    OY[k] = Y[i];
  }

  // forces
  for (let i = 0; i < MAXN; i++) {
    if (ST[i] === 0) continue;
    const g = G[i];
    const ex = EXG[g];
    const ey = EYG[g];
    const v0 = (V0[i] * pace) >> 8;
    let fx = ((((ex * v0) >> 12) - VX[i]) * 30) >> 8;
    let fy = ((((ey * v0) >> 12) - VY[i]) * 30) >> 8;
    const xi = X[i];
    const yi = Y[i];
    if ((i + now) % per === 0) {
      // the push from whoever is too close
      let px = 0;
      let py = 0;
      const cx = xi >> 10;
      const cy = yi >> 10;
      for (let oy = -1; oy <= 1; oy++) {
        const ry = ((cy + oy) & 31) << 4;
        // the three cells of a row lie side by side in the sorted lists, or in two runs where the row wraps
        for (let run = 0; run < 2; run++) {
          let k0;
          let k1;
          if (cx === 0) {
            k0 = run ? CS[ry | 15] : CS[ry];
            k1 = run ? CS[ry + 16] : CS[ry + 2];
          } else if (cx === 15) {
            k0 = run ? CS[ry] : CS[ry + 14];
            k1 = run ? CS[ry + 1] : CS[ry + 16];
          } else {
            if (run) break;
            k0 = CS[ry + cx - 1];
            k1 = CS[ry + cx + 2];
          }
          for (let k = k0; k < k1; k++) {
            const dx = ((xi - OX[k] + 8192) & 16383) - 8192;
            const dy = ((yi - OY[k] + 16384) & 32767) - 16384;
            let n = (dx * dx + dy * dy) >> 12; // d^2 in sixteenths of an LED^2
            if (n > 511) n = 511;
            // a push straight apart (nothing from itself, where dx and dy are 0, nor from R on)
            const f = FT[n];
            px += dx * f;
            py += dy * f;
          }
        }
      }
      // and where it is going: it looks at six cells ahead, and each scores the walkers coming the other way
      // or across twice against it and its own crowd once for it
      const sh = g << 3;
      const lk = g * 12;
      let sc0 = 0; // left and right, the near cell counting double
      let sc2 = 0;
      let oc = 0; // those coming at it straight ahead
      for (let d = 0; d < 2; d++) {
        const wgt = 2 - d;
        for (let l = 0; l < 3; l++) {
          const k = lk + d * 6 + l * 2;
          const sx = (xi + LOOK[k]) & (WQ - 1);
          const sy = (yi + LOOK[k + 1]) & (HQ - 1);
          const p = NG[((sy >> 10) << 4) | (sx >> 10)];
          const same = (p >> sh) & 255;
          const opp = (p & 255) + ((p >> 8) & 255) + (p >> 16) - same;
          const v = (3 * opp - same) * wgt;
          if (l === 0) sc0 += v;
          else if (l === 1) oc += opp * wgt;
          else sc2 += v;
        }
      }
      // step to the better side; met head on with nothing to choose, step to the side it prefers
      let side = (sc0 - sc2) * 48;
      if (oc) side += (sc0 > sc2 ? 1 : sc0 < sc2 ? -1 : SD[i]) * oc * 48;
      if (side > 4096) side = 4096;
      else if (side < -4096) side = -4096;
      // the sidestep is across the line it meets the others along
      SFX[i] = (px >> 12) + ((-RYG[g] * side) >> 18);
      SFY[i] = (py >> 12) + ((RXG[g] * side) >> 18);
    }
    fx += SFX[i];
    fy += SFY[i];
    // pillars push out
    for (let p = 0; p < st.pc; p++) {
      const dx = xi - st.PX[p];
      const dy = yi - st.PY[p];
      if (dx >= PREACH || dx <= -PREACH || dy >= PREACH || dy <= -PREACH) continue;
      const n = (dx * dx + dy * dy) >> 12;
      if (n < 400) {
        const f = PT[n];
        fx += (dx * f) >> 10;
        fy += (dy * f) >> 10;
        // and turn it round the side it is already on
        const lat = (dx * -ey + dy * ex) >> 12;
        const s = lat >= 0 ? 6 : -6;
        fx += (-ey * s) >> 12;
        fy += (ex * s) >> 12;
      }
    }
    // a sway
    fx += (rnd() % (2 * wander + 1)) - wander;
    fy += (rnd() % (2 * wander + 1)) - wander;
    let vx = VX[i] + fx;
    let vy = VY[i] + fy;
    const lim = (v0 * 7) >> 2;
    const m = (vx < 0 ? -vx : vx) + (vy < 0 ? -vy : vy);
    if (m > lim) {
      vx = ((vx * lim) / m) | 0;
      vy = ((vy * lim) / m) | 0;
    }
    VX[i] = vx;
    VY[i] = vy;
  }

  // walk, and pass through the gates at the two ends
  let nb = 0;
  let na = 0;
  let nact = 0;
  for (let i = 0; i < MAXN; i++) {
    const s = ST[i];
    if (s === 0) continue;
    nact++;
    let x = X[i] + VX[i];
    let y = Y[i] + VY[i];
    let gate = 0;
    if (x < 0) {
      x += WQ;
      gate = 2;
    } else if (x >= WQ) {
      x -= WQ;
      gate = 2;
    }
    if (y < 0) {
      y += HQ;
      gate = 1;
    } else if (y >= HQ) {
      y -= HQ;
      gate = 1;
    }
    X[i] = x;
    Y[i] = y;
    if (s === 3) {
      AL[i] -= 26;
      if (AL[i] <= 0) {
        AL[i] = 0;
        ST[i] = 0;
      }
      continue;
    }
    if (AL[i] < 255) AL[i] = AL[i] + 20 > 255 ? 255 : AL[i] + 20;
    if (gate && s === 2) {
      // a passenger leaves at the far end
      ST[i] = 0;
      AL[i] = 0;
      continue;
    }
    if (gate === 1 && G[i] !== 2) {
      // someone goes out and someone else comes in: which way they walk follows the drift
      const up = G[i] === 0 ? 1 : 0;
      const p = 128 + (up ? -mix : mix);
      if ((rnd() & 255) < p) {
        G[i] = up ? 1 : 0;
        // they come in at the end this one left by, walking back, through any of the doors along it,
        // already at their own pace and lighting up as they come, so the end of the hall does not glow
        Y[i] = y < HQ >> 1 ? HQ - 256 - (y & 255) : 256 + (y & 255);
        X[i] = rnd() % WQ;
        const v0 = (V0[i] * pace) >> 8;
        VX[i] = (EXG[G[i]] * v0) >> 12;
        VY[i] = (EYG[G[i]] * v0) >> 12;
        AL[i] = 0;
      }
    }
    if (ST[i] === 1) {
      nb++;
      if (G[i] === 0) na++;
    }
  }
  st.nb = nb;
  st.na = na;
  st.nact = nact;

  // the crowd grows by people walking in at the ends, and thins by people going home
  if (nb < want) {
    for (let k = 0; k < 2 && nb < want; k++) {
      const i = freeSlot(st);
      if (i < 0) break;
      const up = (rnd() & 255) < 128 + mix ? 1 : 0;
      const sx = rnd() % WQ;
      const sy = rnd() & 255;
      spawn(st, i, sx, up ? HQ - 256 - sy : 256 + sy, up ? 0 : 1, 1);
      nb++;
    }
  } else if (nb > want + 4) {
    for (let k = 0; k < 3; k++) {
      st.rr = (st.rr + 1) % MAXN;
      const i = st.rr;
      if (ST[i] === 1 && G[i] !== 2) ST[i] = 3;
    }
  }

  // a train: for two or three seconds a wall of passengers walks in at one end
  st.tclock--;
  if (st.tclock <= 0 && st.tleft === 0) {
    st.tleft = 110 + (rnd() % 50);
    st.tg = rnd() & 1;
    st.tclock = 1100 + (rnd() % 1300);
  }
  if (st.tleft > 0) {
    st.tleft--;
    const batch = st.tleft & 1 ? 2 : 1;
    for (let k = 0; k < batch; k++) {
      const i = freeSlot(st);
      if (i < 0) break;
      const sx = rnd() % WQ;
      const sy = rnd() % HQ;
      const se = rnd() & 511;
      if (st.tg === 0) spawn(st, i, sx, HQ - 128 - se, 0, 2);
      // the second crowd's end: the top, or the side it comes in from when it walks slantwise
      else if (by >= (bx < 0 ? -bx : bx)) spawn(st, i, sx, 128 + se, 1, 2);
      else spawn(st, i, bx > 0 ? 128 + se : WQ - 128 - se, sy, 1, 2);
      st.V0[i] += 6;
    }
  }

  // a small party cuts across the hall
  st.cclock--;
  if (st.cclock <= 0 && st.cleft === 0) {
    st.cleft = 16 + (rnd() % 9);
    st.cdir = rnd() & 1 ? 1 : -1;
    st.cy = (12 << 8) + (rnd() % (HQ - (24 << 8)));
    st.cclock = 1100 + (rnd() % 1300);
  }
  // they come in bunched, two at a time, so the hall sees a party and not a few strays
  if (st.cleft > 0 && (now & 1) === 0) {
    for (let k = 0; k < 2 && st.cleft > 0; k++) {
      st.cleft--;
      const i = freeSlot(st);
      if (i < 0) break;
      const sy = st.cy + (rnd() % 1536) - 768;
      const sx = rnd() & 511;
      spawn(st, i, st.cdir > 0 ? 64 + sx : WQ - 64 - sx, sy, 2, 2);
      st.V0[i] = 52 + (rnd() % 10);
    }
  }

  // trails fade, and each walker lays down its light
  const TR = st.TR;
  if ((now & 1) === 0) {
    // every other step each trail keeps 228 of 256, two bytes at a time
    for (let i = 0; i < W * H; i++) {
      const p = TR[i];
      const lo = (Math.imul(p & 0x00ff00ff, 228) >>> 8) & 0x00ff00ff;
      const hi = (((p >> 8) & 255) * 228) >> 8;
      TR[i] = lo | (hi << 8);
    }
  }
  for (let i = 0; i < MAXN; i++) {
    if (ST[i] === 0) continue;
    const a = AL[i] >> 1;
    const sh = G[i] << 3;
    const x0 = (X[i] - 128) >> 8;
    const y0 = (Y[i] - 128) >> 8;
    for (let oy = 0; oy < 2; oy++) {
      const yy = (y0 + oy + H) & 127;
      for (let ox = 0; ox < 2; ox++) {
        const k = (yy << 6) | ((x0 + ox + W) & 63);
        const p = TR[k];
        const v = ((p >> sh) & 255) + a;
        TR[k] = (p & ~(255 << sh)) | ((v > 255 ? 255 : v) << sh);
      }
    }
  }
}

function prefill(st) {
  for (let i = 0; i < PREFILL; i++) step(st);
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 4 ? 4 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 1024);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const TR = st.TR;
  const PILL = st.PILL;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y << 6) | x;
      const t = TR[i];
      const s = PA[t & 255] + PB[(t >> 8) & 255] + PC[t >> 16];
      let r = s & 1023;
      let g = (s >> 10) & 1023;
      let bl = s >> 20;
      const p = PILL[i];
      if (p) {
        // a pale stone column; a walker brushing past still shows over it
        const sr = (p * 160) >> 8;
        const sg = (p * 150) >> 8;
        const sb = (p * 156) >> 8;
        if (sr > r) r = sr;
        if (sg > g) g = sg;
        if (sb > bl) bl = sb;
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
      display.setPixel(x, y, r, g, bl);
    }
  }
}
