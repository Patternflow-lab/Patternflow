// ===== Patternflow pattern =====
// Title:   Hammered
// Family:  hammered
// Idea:    A strip of copper comes slowly up the panel under a hammer, and wherever a boss rises to the hammer's line the smith sinks it, blow after blow in courses round the boss, each blow leaving a little dish that catches the window at its own angle, so the flat sheet coming up below leaves as a row of glittering domes; the hammer's shadow falls down and to the right of each blow, and when the metal has work-hardened a torch sweeps the sheet, the oxide film runs through its colours and is pickled back to pink.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: raising and repousse, the coppersmith's work of sinking a sheet in courses of overlapping blows and annealing it when it work-hardens; the matcap, a sphere's reflection looked up by surface slope; original, pattern round 526
// Round:   526
// ===============================
// @matrix 64x128
// @knobs Peen=-1..1, Bosses=0..4, Anneal=-1..1, Polish=-1..1
//
// Knob 1: Peen. The hammer's face. At -1 a cross peen whose long narrow strokes run along the radius and rib each boss like a shell; at the opening a round face that leaves dishes about three LEDs across; at 1 a broad planishing face whose shallow dishes smooth the boss into a bright dome.
// Knob 2: Bosses. How many bosses the strip carries and how big they are: one wide boss down the middle at 0, two at 1, three in two staggered columns at the opening, a close double column of small ones at 4. The strip comes up a little faster when they are few and large.
// Knob 3: Anneal. How long the metal takes to harden before the torch comes. At -1 about 330 blows, a minute and a half of hammering, and the last of them sink only shallow dishes; at the opening about 250, a little over a minute; at 1 under a hundred, so the torch comes round about every 35 seconds and burns hotter, and the film runs further into its blues and golds.
// Knob 4: Polish. The copper's finish. At -1 satin, a matte skin that spreads the window's light over every slope, so the bosses show only as soft shading; at the opening mostly bright; at 1 a mirror where every dish holds a sharp piece of the window and its glazing bars.

const W = 64;
const H = 128;
const N = W * H;
const N1 = N + W; // the strip keeps one row under the panel
const NB = 12; // bosses over the panel at most
const NWARP = 8; // broad bumps the strip carries from the mill
const MC = 64; // matcap cells a side
// by the Bosses knob: the radius (Q4), the spacing along the strip (Q4),
// the distance of the two columns from the edge when there are two, and how
// fast the strip comes up (Q4 a second)
const RBASE = [440, 350, 290, 250, 200];
const SPACE = [1600, 1024, 640, 512, 352];
const COLX = [512, 512, 307, 300, 280];
const FEED = [14, 13, 11, 10, 9];
const WY = 1600; // the hammer's line across the panel, Q4
const WSP = 640; // the mill's bumps along the strip, Q4
const TILT = 10 * 256; // how far the sheet leans towards the hammer, slope Q8
// the hammer's handle runs from the head down and to the right, Q14, for
// HLEN (Q4 LED), HINV across its half width of 22
const HUX = 7373;
const HUY = 14632;
const HLEN = 416;
const HDY = (HUY * HLEN) >> 14; // how far down the panel the handle runs
const HINV = Math.floor(16777216 / (22 * 22));

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = (x + 1) >>> 1;
  while (y < x) {
    x = y;
    y = (x + Math.floor(n / x)) >>> 1;
  }
  return x;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// a boss's dome against r^2 / R^2 in Q8: (1 - u)^2, Q12
const DOME = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const u = 256 - i;
  DOME[i] = (u * u) >> 4;
}

// the room the sheet reflects, by the direction a ray leaves the sheet, Q12
// each: a window up and to the left with a cross of glazing bars, a strip
// lamp on the right, a pale ceiling, and the bench below and the wall on the
// right, both lit dimly by the window
function clamp01(v) {
  return v < 0 ? 0 : v > 4096 ? 4096 : v;
}
function soft(d, half, edge) {
  // 4096 inside a box's half width, falling to 0 over edge
  const a = d < 0 ? -d : d;
  return clamp01((((half - a) * 4096) / edge) | 0);
}
function envAt(rx, ry, rz, out) {
  // the room's light falls off steeply away from up and to the left
  let amb = 170 - ((rx * 540 + ry * 620) >> 12);
  if (amb < 6) amb = 6;
  if (amb > 1100) amb = 1100;
  let r = amb;
  let g = (amb * 232) >> 8;
  let b = (amb * 206) >> 8;
  // the bench low in the room, lit by the window, a warm brown that the
  // slopes turned away from the window still see
  let bench = clamp01((((ry - 200) * 4096) / 2000) | 0);
  // and the wall on the right, a little dimmer
  const wall = (clamp01((((rx - 300) * 4096) / 1800) | 0) * 140) >> 8;
  if (wall > bench) bench = wall;
  r += (bench * 80) >> 12;
  g += (bench * 80 * 180) >> 20;
  b += (bench * 80 * 120) >> 20;
  if (rz > 0) {
    // the window up to the left, with a cross of glazing bars
    const wx = soft(rx + 1900, 700, 220);
    const wy = soft(ry + 2150, 700, 220);
    let w = (wx * wy) >> 12;
    if (w > 0) {
      const bx = soft(rx + 1900, 55, 55);
      const by = soft(ry + 2150, 55, 55);
      const bar = bx > by ? bx : by;
      w = (w * (4096 - ((bar * 3) >> 2))) >> 12;
      r += (w * 1500) >> 12;
      g += (w * 1520) >> 12;
      b += (w * 1560) >> 12;
    }
    // the strip lamp on the right
    const sx = soft(rx - 2300, 150, 160);
    const sy = soft(ry + 300, 2400, 500);
    const s = (sx * sy) >> 12;
    r += (s * 1300) >> 12;
    g += (s * 1150) >> 12;
    b += (s * 900) >> 12;
  }
  out[0] = r;
  out[1] = g;
  out[2] = b;
}

// the two matcaps, sharp and satin, RGB by slope, built once
const MS = new Uint8Array(MC * MC * 3);
const MB = new Uint8Array(MC * MC * 3);
// copper, Q8: what it reflects of each channel looking straight in
const CU = [256, 150, 112];
// the eye's curve, linear light (Q? up to 2047) to 0..255
const TONE = new Uint8Array(2048);
for (let i = 0; i < 2048; i++) {
  const v = Math.floor((350 * i) / (i + 330));
  TONE[i] = v > 255 ? 255 : v;
}
{
  const lin = new Int32Array(MC * MC * 3);
  const e = [0, 0, 0];
  for (let iy = 0; iy < MC; iy++) {
    for (let ix = 0; ix < MC; ix++) {
      // slopes from -63/64 to 63/64
      const sx = ix * 2 - 63;
      const sy = iy * 2 - 63;
      const S = sx * sx + sy * sy; // g^2 in 1/4096
      const den = 4096 + S;
      const rx = -Math.floor((sx * 524288) / den);
      const ry = -Math.floor((sy * 524288) / den);
      const rz = Math.floor(((4096 - S) * 4096) / den);
      envAt(rx, ry, rz, e);
      // Schlick's grazing term from n.z^2 = 4096 / den: (1 - nz^2)^2
      const nz2 = Math.floor((4096 * 4096) / den);
      const gz = ((4096 - nz2) * (4096 - nz2)) >> 12;
      const p = (iy * MC + ix) * 3;
      for (let c = 0; c < 3; c++) {
        const t = CU[c] + (((256 - CU[c]) * gz) >> 12);
        const v = (e[c] * t) >> 8;
        lin[p + c] = v > 4095 ? 4095 : v;
      }
    }
  }
  for (let i = 0; i < MC * MC * 3; i++) {
    const v = lin[i] > 2047 ? 2047 : lin[i];
    MS[i] = TONE[v];
  }
  // satin: the same room blurred, a box of 63 cells twice, nearly the whole room
  const tmp = new Int32Array(MC * MC * 3);
  const src = new Int32Array(lin);
  for (let pass = 0; pass < 2; pass++) {
    for (let iy = 0; iy < MC; iy++)
      for (let ix = 0; ix < MC; ix++)
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let k = -31; k <= 31; k++) {
            let jx = ix + k;
            if (jx < 0) jx = 0;
            if (jx > MC - 1) jx = MC - 1;
            s += src[(iy * MC + jx) * 3 + c];
          }
          tmp[(iy * MC + ix) * 3 + c] = (s / 63) | 0;
        }
    for (let iy = 0; iy < MC; iy++)
      for (let ix = 0; ix < MC; ix++)
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let k = -31; k <= 31; k++) {
            let jy = iy + k;
            if (jy < 0) jy = 0;
            if (jy > MC - 1) jy = MC - 1;
            s += tmp[(jy * MC + ix) * 3 + c];
          }
          src[(iy * MC + ix) * 3 + c] = (s / 63) | 0;
        }
  }
  for (let i = 0; i < MC * MC * 3; i++) {
    const v = src[i] > 2047 ? 2047 : src[i];
    MB[i] = TONE[v];
  }
}

// the oxide film's colour against its thickness, Q8 of the bare metal's
// light: dulling brown, red, purple, blue, silver, gold, rose, green
const FILMK = [
  256, 256, 256, 205, 175, 160, 165, 120, 110, 150, 70, 120, 95, 70, 185, 90, 130, 240, 190, 200, 230, 245, 215, 120,
  255, 140, 140, 175, 120, 200, 120, 210, 160,
];
const FILM = new Int32Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const q = i * 10; // 11 stops over 0..2550
  let s = (q / 256) | 0;
  if (s > 9) s = 9;
  const f = q - s * 256;
  for (let c = 0; c < 3; c++) {
    const a = FILMK[s * 3 + c];
    const b2 = FILMK[s * 3 + 3 + c];
    FILM[i * 3 + c] = a + (((b2 - a) * f) >> 8);
  }
}
// the heat's own glow: dull red to orange
const GLOW = new Int32Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const v = i < 70 ? 0 : i - 70;
  GLOW[i * 3] = (v * v) >> 7;
  GLOW[i * 3 + 1] = (v * v * v) >> 16;
  GLOW[i * 3 + 2] = (v * v * v * v) >> 26;
}
// a fresh dish is bright: how much, Q8, by age in 32 ms ticks
const FRESH = new Int32Array(64);
for (let i = 0; i < 64; i++) FRESH[i] = ((63 - i) * (63 - i) * 110) >> 12;

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    k1s: 0,
    k2s: 8192,
    k3s: 0,
    k4s: 0,
    clk: 0, // 32 ms ticks
    sub: 0,
    // the strip in rows 0..H: row H is the one just under the panel
    T: new Int16Array(N1), // height of the dishes and the mill's bumps, Q6 LED
    HS: new Int16Array(N), // the surface drawn, Q8: the strip between rows plus the bosses
    ST: new Uint16Array(N1), // the tick each LED was last struck
    O: new Uint8Array(N1), // oxide film
    Q: new Uint8Array(N1), // heat
    MCB: new Uint32Array(MC * MC), // the matcap at this polish, r | g << 8 | b << 16
    RT: new Uint16Array(H + 1), // the tick each row was last struck
    RL: new Uint8Array(H + 1), // and the columns its fresh blows reached
    RR: new Uint8Array(H + 1),
    pol: -99999,
    PROF: new Int32Array(257), // the hammer face against r^2 / a^2, Q8
    peen: -99999,
    seed: 0, // the strip's plan
    S: 0, // how far the strip has come up, Q4 LED; row 0 starts at S >> 4
    facc: 0,
    // the bosses over the panel now: index along the strip, centre and
    // radius Q4 in the strip's rows, height Q6
    nb: 0,
    bk: new Int32Array(NB),
    bx: new Int32Array(NB),
    by: new Int32Array(NB),
    br: new Int32Array(NB),
    binv: new Int32Array(NB),
    bh: new Int32Array(NB),
    // the mill's bumps over the panel now
    nw: 0,
    wx: new Int32Array(NWARP),
    wy: new Int32Array(NWARP),
    winv: new Int32Array(NWARP),
    wh: new Int32Array(NWARP),
    ck: -1, // the boss being worked, by its index along the strip
    rho: 0, // the course's radius, Q4
    th: 0, // round the course, 65536 a turn
    lap: 0, // how far round the course, 65536 a turn
    next: 0, // ms to the next blow
    run: 0, // blows left before the smith shifts his grip
    hard: 0, // work hardening, Q12
    anneal: 0, // ms of torch left, 0 when none
    alen: 0,
    ax: 0,
    ay: 0,
    ap: 0,
    heat: 0, // set while the heat or the film still needs ticking
    pickle: 0, // ms the film stands before the pickle takes it
    film: 0, // 0 none, 1 standing, 2 in the pickle
    // the sheet's tilt on the stake, in slope units Q8: where it leans now,
    // where it is going, and how far round the smith has turned it
    phi: 0,
    tlx: 0,
    tly: 0,
    tgx: 0,
    tgy: 0,
    // the hammer: where it last struck, where it will strike next (Q4, the
    // strip's rows), and the ms between the two
    px: 512,
    py: 1184,
    hx: 512,
    hy: 1184,
    gap: 1,
  };
}

function interp3(lo, mid, hi, k) {
  // k from -4096 to 4096
  if (k < 0) return mid + (((mid - lo) * k) >> 12);
  return mid + (((hi - mid) * k) >> 12);
}

function mix(a) {
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d) >>> 0;
  a = Math.imul(a ^ (a >>> 15), 0x846ca68b) >>> 0;
  return (a ^ (a >>> 16)) >>> 0;
}

// the hammer face: a ball's dish, or a planishing face that is flat across
// its middle and turns up only at the rim
function buildProf(st) {
  const k = st.k1s > 0 ? st.k1s : 0;
  for (let i = 0; i <= 256; i++) {
    const ball = i;
    let flat = i < 150 ? 0 : (((i - 150) * (i - 150)) / 44) | 0;
    if (flat > 256) flat = 256;
    st.PROF[i] = ball + (((flat - ball) * k) >> 12);
  }
  st.peen = st.k1s;
}

function buildPolish(st) {
  // -1 satin, 1 a mirror
  // the satin only takes over in the knob's lower half
  const u = 256 - ((st.k4s + 4096) >> 5);
  const w = 256 - ((u * u) >> 8); // 0..256
  for (let i = 0; i < MC * MC; i++) {
    const j = i * 3;
    const r = (MB[j] * (256 - w) + MS[j] * w) >> 8;
    const g = (MB[j + 1] * (256 - w) + MS[j + 1] * w) >> 8;
    const b = (MB[j + 2] * (256 - w) + MS[j + 2] * w) >> 8;
    st.MCB[i] = r | (g << 8) | (b << 16);
  }
  st.pol = st.k4s;
}

// how high the mill's bumps leave the strip at x, y (Q4, its rows), Q6
function warpAt(st, x, y) {
  let h = 0;
  for (let i = 0; i < st.nw; i++) {
    const dx = x - st.wx[i];
    const dy = y - st.wy[i];
    const n = ((dx * dx + dy * dy) * st.winv[i]) >> 16;
    if (n < 256) h += (st.wh[i] * DOME[n]) >> 12;
  }
  return h;
}

function countIndex(st) {
  let k = st.k2s >> 12;
  if (k > 4) k = 4;
  if (k < 0) k = 0;
  return k;
}

// what lies over the panel now: the bosses and the mill's bumps, each from
// its index along the strip, so the plan holds while the strip moves and a
// turn of the knob lays it again
function place(st) {
  const base = (st.S >> 4) << 4; // the strip's position of row 0, Q4
  const ci = countIndex(st);
  const sp = SPACE[ci];
  const k0 = Math.floor((st.S - 600) / sp);
  const k1 = Math.floor((st.S + (H << 4) + 600) / sp);
  let n = 0;
  for (let k = k0; k <= k1 && n < NB; k++) {
    const h = mix((st.seed + Math.imul(k, 0x9e3779b9)) >>> 0);
    const R = Math.floor((RBASE[ci] * (870 + ((h >>> 2) % 261))) / 1000);
    let x;
    if (ci < 2) x = 392 + ((h >>> 8) % 241);
    else x = ((k & 1) ? 1024 - COLX[ci] : COLX[ci]) - 80 + ((h >>> 8) % 161);
    const y = k * sp + (sp >> 2) + ((h >>> 16) % ((sp >> 1) + 1)); // along the strip
    const py = y - st.S; // on the panel
    if (py + R < -16 || py - R > (H << 4) + 16) continue;
    st.bk[n] = k;
    st.bx[n] = x;
    st.by[n] = y - base;
    st.br[n] = R;
    st.binv[n] = Math.floor(16777216 / (R * R));
    // risen by how far it has come past the hammer: flat below, full above
    const top = (R * (12 + ((h >>> 24) % 13))) >> 4;
    const y0 = WY + (sp >> 1);
    const y1 = WY - (sp >> 1) - 160;
    let u = py >= y0 ? 0 : py <= y1 ? 256 : Math.floor(((y0 - py) * 256) / (y0 - y1));
    u = (u * u * (768 - 2 * u)) >> 16;
    st.bh[n] = (top * u) >> 8;
    n++;
  }
  st.nb = n;
  let m = 0;
  const j0 = Math.floor((st.S - 1600) / WSP);
  const j1 = Math.floor((st.S + (H << 4) + 800) / WSP);
  for (let j = j0; j <= j1 && m < NWARP; j++) {
    const h = mix((st.seed ^ 0x5bd1e995) + Math.imul(j, 0x7f4a7c15) >>> 0);
    const R = 400 + (h % 400);
    st.wx[m] = (h >>> 10) % 1024;
    st.wy[m] = j * WSP + ((h >>> 20) % WSP) - base;
    st.winv[m] = Math.floor(16777216 / (R * R));
    st.wh[m] = ((h >>> 4) % 193) - 96;
    m++;
  }
  st.nw = m;
}

function slotOf(st, k) {
  for (let i = 0; i < st.nb; i++) if (st.bk[i] === k) return i;
  return -1;
}

// the boss nearest the hammer's line, the one the smith works
function pick(st) {
  const base = (st.S >> 4) << 4;
  let best = -1;
  let bd = 1 << 30;
  for (let i = 0; i < st.nb; i++) {
    let d = st.by[i] + base - st.S - WY;
    if (d < 0) d = -d;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

// where the next blow will land, before its jitter
function aim(st) {
  const i = slotOf(st, st.ck);
  if (i < 0) return;
  const th = st.th;
  st.hx = st.bx[i] + ((st.rho * SIN[((th >> 6) + 256) & 1023]) >> 14);
  st.hy = st.by[i] + ((st.rho * SIN[(th >> 6) & 1023]) >> 14);
}

function reset(st) {
  st.S = 65536;
  st.facc = 0;
  st.seed = rnd();
  st.O.fill(0);
  st.Q.fill(0);
  st.ST.fill((st.clk - 4000) & 0xffff);
  st.RT.fill((st.clk - 4000) & 0xffff);
  place(st);
  for (let y = 0; y <= H; y++)
    for (let x = 0; x < W; x++) st.T[y * W + x] = warpAt(st, (x << 4) + 8, (y << 4) + 8);
  st.ck = -1;
  st.rho = 24;
  st.lap = 0;
  st.th = rnd() & 0xffff;
  st.hard = 0;
  st.anneal = 0;
  st.heat = 0;
  st.pickle = 0;
  st.film = 0;
}

// the strip comes up a row: everything moves with it, and a row of flat
// metal comes in under the panel
function shiftRow(st) {
  st.T.copyWithin(0, W, N1);
  st.ST.copyWithin(0, W, N1);
  st.O.copyWithin(0, W, N1);
  st.Q.copyWithin(0, W, N1);
  st.RT.copyWithin(0, 1, H + 1);
  st.RL.copyWithin(0, 1, H + 1);
  st.RR.copyWithin(0, 1, H + 1);
  st.px -= 16;
  st.py -= 16;
  st.hx -= 16;
  st.hy -= 16;
  place(st);
  const old = (st.clk - 4000) & 0xffff;
  st.RT[H] = old;
  for (let x = 0; x < W; x++) {
    const p = H * W + x;
    st.T[p] = warpAt(st, (x << 4) + 8, (H << 4) + 8);
    st.ST[p] = old;
    st.O[p] = 0;
    st.Q[p] = 0;
  }
}

// one blow at x, y (Q4), the face lined up with ca, sa (Q14)
function strike(st, x, y, ca, sa) {
  const soft1 = 4096 - ((st.hard * 5) >> 3); // hard metal takes a shallower dish
  const aL = interp3(80, 50, 86, st.k1s); // half length along the radius, Q4
  const aW = interp3(28, 50, 86, st.k1s); // half width across, Q4
  let dep = interp3(40, 50, 26, st.k1s); // Q6
  dep = (dep * soft1) >> 12;
  dep = (dep * (220 + (rnd() % 72))) >> 8;
  const invL = Math.floor(16777216 / (aL * aL));
  const invW = Math.floor(16777216 / (aW * aW));
  const ext = ((aL > aW ? aL : aW) >> 4) + 1;
  const cxl = x >> 4;
  const cyl = y >> 4;
  for (let yy = cyl - ext; yy <= cyl + ext; yy++) {
    if (yy < 0 || yy > H) continue;
    const dy = (yy << 4) + 8 - y;
    for (let xx = cxl - ext; xx <= cxl + ext; xx++) {
      if (xx < 0 || xx >= W) continue;
      const dx = (xx << 4) + 8 - x;
      const u = (dx * ca + dy * sa) >> 14;
      const v = (dy * ca - dx * sa) >> 14;
      const n = ((u * u * invL) >> 16) + ((v * v * invW) >> 16);
      if (n >= 256) continue;
      const p = yy * W + xx;
      const cap = warpAt(st, (xx << 4) + 8, (yy << 4) + 8) - dep + ((dep * st.PROF[n]) >> 8);
      if (cap < st.T[p]) {
        st.T[p] = cap;
        st.ST[p] = st.clk & 0xffff;
        const tk = st.clk & 0xffff;
        if (((tk - st.RT[yy]) & 0xffff) >= 64) {
          st.RL[yy] = xx;
          st.RR[yy] = xx;
        } else if (xx < st.RL[yy]) st.RL[yy] = xx;
        else if (xx > st.RR[yy]) st.RR[yy] = xx;
        st.RT[yy] = tk;
      }
    }
  }
  // the metal hardens with every blow
  st.hard += 12;
  if (st.hard > 4096) st.hard = 4096;
}

// the next blow on the course round the boss being worked
function blow(st) {
  let i = slotOf(st, st.ck);
  if (i < 0) {
    i = pick(st);
    if (i < 0) return;
    st.ck = st.bk[i];
    st.rho = 24;
    st.lap = 0;
  }
  const R = st.br[i];
  const aW = interp3(28, 50, 86, st.k1s);
  const aL = interp3(80, 50, 86, st.k1s);
  const sp = (aW * 9) >> 3; // spacing along the course, Q4
  const th = st.th;
  const ca = SIN[((th >> 6) + 256) & 1023];
  const sa = SIN[(th >> 6) & 1023];
  const jx = (rnd() % 25) - 12;
  const jy = (rnd() % 25) - 12;
  const x = st.bx[i] + ((st.rho * ca) >> 14) + jx;
  const y = st.by[i] + ((st.rho * sa) >> 14) + jy;
  strike(st, x, y, ca, sa);
  // round the course, then out to the next one
  const rr = st.rho < 24 ? 24 : st.rho;
  st.th = (st.th + Math.floor((sp * 10430) / rr)) & 0xffff;
  st.lap += Math.floor((sp * 10430) / rr);
  if (st.lap >= 65536) {
    st.lap = 0;
    st.rho += (aL * 9) >> 3;
    if (st.rho > R) {
      // a pass done: again from the middle, on whichever boss is at the
      // hammer now
      st.rho = 24;
      const j = pick(st);
      if (j >= 0 && st.bk[j] !== st.ck) {
        st.ck = st.bk[j];
        st.next += 900 + (rnd() % 600);
      }
    }
  }
}

function startAnneal(st) {
  const k = st.k3s;
  st.alen = interp3(5000, 7000, 9000, k);
  st.anneal = st.alen;
  st.ap = rnd() & 0xffff;
  st.heat = 1;
}

// the torch's place along its zigzag, Q4
function torchAt(st, t) {
  // t from 0 to alen: down the sheet in a zigzag of three swings
  const f = Math.floor((t * 65536) / st.alen);
  st.ay = 80 + ((f * 1888) >> 16);
  const ph = ((f * 3) >> 6) + st.ap; // three swings, 1024 a turn
  st.ax = 512 + ((SIN[ph & 1023] * 420) >> 14);
}

function tick(st) {
  // every 32 ms: heat, film and pickle
  st.clk = (st.clk + 1) & 0xffff;
  // the smith turns the work on the stake as he goes, so the room's light
  // wanders round the bosses; under the torch it lies flat
  st.phi = (st.phi + 123) & 0xffff;
  if (st.anneal > 0) {
    st.tgx = 0;
    st.tgy = 0;
  } else {
    st.tgx = (SIN[((st.phi >> 6) + 256) & 1023] * TILT) >> 14;
    st.tgy = (SIN[(st.phi >> 6) & 1023] * TILT) >> 14;
  }
  st.tlx += (st.tgx - st.tlx) >> 4;
  st.tly += (st.tgy - st.tly) >> 4;
  if (!st.heat) return;
  const T = st.Q;
  const O = st.O;
  let any = 0;
  if (st.anneal > 0) {
    torchAt(st, st.alen - st.anneal);
    const tx = st.ax;
    const ty = st.ay;
    const amp = interp3(150, 210, 255, st.k3s);
    const y0 = (ty >> 4) - 11;
    const y1 = (ty >> 4) + 11;
    for (let y = y0 < 0 ? 0 : y0; y <= (y1 > H ? H : y1); y++) {
      const dy = (y << 4) + 8 - ty;
      for (let x = 0; x < W; x++) {
        const dx = (x << 4) + 8 - tx;
        const n = ((dx * dx + dy * dy) * 2) >> 9; // over 11 LEDs: 256 at the edge
        if (n >= 256) continue;
        const add = (amp * DOME[n]) >> 14;
        const p = y * W + x;
        const v = T[p] + add;
        T[p] = v > 255 ? 255 : v;
      }
    }
    any = 1;
  }
  for (let p = 0; p < N1; p++) {
    const q = T[p];
    if (q) {
      if (q > 110) {
        const o = O[p] + ((q - 110) >> 4);
        O[p] = o > 255 ? 255 : o;
      }
      T[p] = q - ((q + 15) >> 4);
      any = 1;
    }
  }
  if (st.film === 2) {
    // the pickle eats the film back a step every tick
    let left = 0;
    for (let p = 0; p < N1; p++)
      if (O[p]) {
        O[p]--;
        left = 1;
      }
    if (left) any = 1;
    else st.film = 0;
  }
  if (!any) {
    if (st.film === 0) st.heat = 0;
  }
}

function step(st, ms) {
  // the hammer face and the finish follow the knobs
  if (st.k1s !== st.peen) buildProf(st);
  if (st.k4s !== st.pol) buildPolish(st);
  st.sub += ms;
  while (st.sub >= 32) {
    st.sub -= 32;
    tick(st);
  }
  if (st.anneal > 0) {
    st.anneal -= ms;
    if (st.anneal <= 0) {
      st.anneal = 0;
      st.hard = 0;
      st.pickle = 2500 + (rnd() % 2000);
      st.film = 1;
      st.next = 2200;
      st.gap = 2200;
    }
    place(st);
    return;
  }
  if (st.film === 1) {
    // the film stands a moment, then the pickle takes it
    st.pickle -= ms;
    if (st.pickle <= 0) {
      st.pickle = 0;
      st.film = 2;
    }
  }
  // the strip comes up through the work
  st.facc += ms * FEED[countIndex(st)];
  while (st.facc >= 1000) {
    st.facc -= 1000;
    st.S++;
    if ((st.S & 15) === 0) shiftRow(st);
  }
  place(st);
  st.next -= ms;
  while (st.next <= 0 && st.anneal === 0) {
    blow(st);
    st.run--;
    if (st.run <= 0) {
      st.run = 6 + (rnd() % 10);
      st.next += 500 + (rnd() % 600);
    } else st.next += 180 + (rnd() % 60);
    st.gap = st.next > 1 ? st.next : 1;
    st.px = st.hx;
    st.py = st.hy;
    aim(st);
    // hardened: anneal before going on
    const lim = interp3(4000, 3000, 1100, st.k3s);
    if (st.hard >= lim) startAnneal(st);
  }
}

function prefill(st) {
  // the sheet has been worked a while, and the panel opens just after a
  // pickle, with a long run of blows ahead before the next anneal
  for (let k = 0; k < 2200; k++) step(st, 100);
  for (let k = 0; k < 1500 && st.anneal === 0; k++) step(st, 100);
  for (let k = 0; k < 600 && st.heat; k++) step(st, 100);
  st.filled = true;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.built = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 100) ms = 100;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    buildProf(st);
    buildPolish(st);
    reset(st);
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  if (ms > 0) step(st, ms);
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const HS = st.HS;
  const T = st.T;
  const fr = st.S & 15; // how far between rows the strip stands
  // the surface, Q8: the strip between its rows
  for (let p = 0; p < N; p++) HS[p] = (T[p] << 2) + (((T[p + W] - T[p]) * fr) >> 2);
  // the bosses
  for (let i = 0; i < st.nb; i++) {
    const h = st.bh[i];
    if (h <= 0) continue;
    const R = st.br[i];
    const cy = st.by[i] - fr;
    const cx = st.bx[i];
    let y0 = (cy - R) >> 4;
    let y1 = (cy + R) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    let x0 = (cx - R) >> 4;
    let x1 = (cx + R) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const inv = st.binv[i];
    for (let y = y0; y <= y1; y++) {
      const dy = (y << 4) + 8 - cy;
      const dy2 = dy * dy;
      for (let x = x0; x <= x1; x++) {
        const dx = (x << 4) + 8 - cx;
        const n = ((dx * dx + dy2) * inv) >> 16;
        if (n < 256) HS[y * W + x] += (h * DOME[n]) >> 10;
      }
    }
  }
  const M = st.MCB;
  const RT = st.RT;
  const RL = st.RL;
  const RR = st.RR;
  const clk = st.clk;
  const ST = st.ST;
  const O = st.O;
  const Q = st.Q;
  const heat = st.heat;
  const ox = st.tlx >> 6;
  const oy = st.tly >> 6;
  // the hammer's shadow: the window is up to the left, so it falls down to
  // the right of the head by the head's height, and lands on the blow
  let sx0 = 1;
  let sx1 = 0;
  let sy0 = 1;
  let sy1 = 0;
  let scx = 0;
  let scy = 0;
  let sinv = 0;
  let sdark = 0;
  let srad = 0;
  if (st.anneal === 0) {
    const b = st.next < 0 ? 0 : st.next;
    const a = st.gap - b;
    let d = b;
    if (a >= 0 && a < d) d = a;
    // it rests on the metal for a moment either side of the blow, then lifts
    const hgt = d < 35 ? 0 : d > 80 ? 45 : d - 35;
    const s8 = a <= 0 ? 0 : a >= st.gap ? 256 : Math.floor((a * 256) / st.gap);
    const off = Math.floor((hgt * 40) / 45);
    scx = st.px + (((st.hx - st.px) * s8) >> 8) + off;
    scy = st.py + (((st.hy - st.py) * s8) >> 8) + off - fr;
    const rad = 80 + Math.floor((hgt * 24) / 45);
    sinv = Math.floor(16777216 / (rad * rad));
    sdark = 210 - Math.floor((hgt * 90) / 45);
    srad = rad;
    // the head, and the handle running down to the smith's hand
    sx0 = (scx - rad) >> 4;
    sx1 = (scx + ((HUX * HLEN) >> 14) + rad) >> 4;
    sy0 = (scy - rad) >> 4;
    sy1 = (scy + ((HUY * HLEN) >> 14) + rad) >> 4;
  }
  for (let y = 0; y < H; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < H - 1 ? y + 1 : H - 1;
    const qr = y + (fr >> 3); // the strip's row nearest these LEDs
    // only the stretch a fresh blow, the heat or the shadow touches needs more than the matcap
    let lo = W;
    let hi = -1;
    if (heat) {
      lo = 0;
      hi = W - 1;
    } else {
      if (((clk - RT[qr]) & 0xffff) < 64) {
        lo = RL[qr];
        hi = RR[qr];
      }
      if (y >= sy0 && y <= sy1) {
        // the head's circle and the handle's band where they cross this row
        const dy = (y << 4) + 8 - scy;
        let a = W;
        let b = -1;
        if (dy > -srad - 2 && dy < srad + 2) {
          a = (scx - srad - 16) >> 4;
          b = (scx + srad) >> 4;
        }
        if (dy > -40 && dy < HDY + 40) {
          const xl = scx + (dy >> 1);
          if ((xl - 56) >> 4 < a) a = (xl - 56) >> 4;
          if ((xl + 40) >> 4 > b) b = (xl + 40) >> 4;
        }
        if (a < lo) lo = a;
        if (b > hi) hi = b;
      }
    }
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const xm = x > 0 ? p - 1 : p;
      const xp = x < W - 1 ? p + 1 : p;
      // the slope picks a place in the matcap, read between its cells
      const cx = 8192 + ((HS[xp] - HS[xm] + ox) << 4);
      const cy = 8192 + ((HS[yp * W + x] - HS[ym * W + x] + oy) << 4);
      let ix = cx >> 8;
      let fx = cx & 255;
      if (ix < 0) {
        ix = 0;
        fx = 0;
      } else if (ix > 62) {
        ix = 62;
        fx = 256;
      }
      let iy = cy >> 8;
      let fy = cy & 255;
      if (iy < 0) {
        iy = 0;
        fy = 0;
      } else if (iy > 62) {
        iy = 62;
        fy = 256;
      }
      // four corners weighted at once: red and blue share a word, green has its own
      const m = iy * MC + ix;
      const c0 = M[m];
      const c1 = M[m + 1];
      const c2 = M[m + MC];
      const c3 = M[m + MC + 1];
      const w3 = (fx * fy) >> 8;
      const w1 = fx - w3;
      const w2 = fy - w3;
      const w0 = 256 - fx - fy + w3;
      const rb = (((c0 & 0xff00ff) * w0 + (c1 & 0xff00ff) * w1 + (c2 & 0xff00ff) * w2 + (c3 & 0xff00ff) * w3) >>> 8) & 0xff00ff;
      const gg = (((c0 & 0xff00) * w0 + (c1 & 0xff00) * w1 + (c2 & 0xff00) * w2 + (c3 & 0xff00) * w3) >>> 8) & 0xff00;
      let r = rb & 255;
      let g = gg >> 8;
      let b = rb >> 16;
      if (x < lo || x > hi) {
        display.setPixel(x, y, r, g, b);
        continue;
      }
      const q = qr * W + x;
      const age = (clk - ST[q]) & 0xffff;
      if (age < 64) {
        const f = 256 + FRESH[age];
        r = (r * f) >> 8;
        g = (g * f) >> 8;
        b = (b * f) >> 8;
      }
      if (heat) {
        const o = O[q];
        if (o) {
          r = (r * FILM[o * 3]) >> 8;
          g = (g * FILM[o * 3 + 1]) >> 8;
          b = (b * FILM[o * 3 + 2]) >> 8;
        }
        const t = Q[q];
        if (t > 70) {
          r += GLOW[t * 3];
          g += GLOW[t * 3 + 1];
          b += GLOW[t * 3 + 2];
        }
      }
      if (x >= sx0 && x <= sx1 && y >= sy0 && y <= sy1) {
        const dx = (x << 4) + 8 - scx;
        const dy = (y << 4) + 8 - scy;
        let n = ((dx * dx + dy * dy) * sinv) >> 16;
        const along = (dx * HUX + dy * HUY) >> 14;
        if (along > 0 && along < HLEN) {
          // the handle: narrow, by its distance across
          const across = (dx * HUY - dy * HUX) >> 14;
          if (across > -22 && across < 22) {
            const nh = (across * across * HINV) >> 16;
            if (nh < n) n = nh;
          }
        }
        if (n < 256) {
          const sh = n < 128 ? 4096 : ((256 - n) * (256 - n)) >> 2;
          const f = 256 - ((sdark * sh) >> 12);
          r = (r * f) >> 8;
          g = (g * f) >> 8;
          b = (b * f) >> 8;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
