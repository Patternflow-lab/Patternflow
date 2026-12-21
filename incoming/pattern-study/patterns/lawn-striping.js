// ===== Patternflow pattern =====
// Title:   Lawn Striping
// Family:  lawnstripe
// Idea:    Grass looks pale where it leans away from you and dark where it leans toward you, so a mower going up and down a lawn and laying each strip over the way it drives paints stripes with nothing but the grass itself, the next mowing crossing them weaves checks or diamonds, the strip just cut shows paler for a minute, gusts ripple silver across the nap, clouds flatten the sheen as they pass, and the blades slowly stand back up so every pattern fades under the next.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: lawn striping as groundsmen cut it, the light and dark bands of turf bent toward and away from the eye by a mower's roller; original, pattern round 540
// Round:   540
// ===============================
// @matrix 64x128
// @knobs Plan=-1..1, Stripes=0..4, Roller=-1..1, Clip=-1..1
//
// Knob 1: Plan. How each mowing crosses the last. At -1 it goes along the same line the other way round, half a stripe over, so the stripes swap light for dark; on the way to the opening the angle opens through a diagonal that cuts diamonds; at the opening, 0, it crosses at right angles and weaves checks; toward 1 the mower snakes, so the stripes come out as waves crossing waves.
// Knob 2: Stripes. How many stripes span the lawn's width: four, six, eight at the opening, eleven, sixteen.
// Knob 3: Roller. How hard the roller lays the grass. At -1 a light roller tips the blades only a little, so stripes are faint and the last few mowings show through each other as a plaid; at the opening the newest mowing leads and the last one still shows as checks; at 1 a heavy roller lays every strip flat and the newest stripes cover everything before them.
// Knob 4: Clip. How long the grass is left. At -1 it is cut short: the stripes are faint and crisp, the fresh cut shows straw-pale stems and the gusts hardly ruffle it; at 1 it is left long, so the stripes are bold with soft edges, it grows in tufts that each lean their own way and the gusts roll big silver waves across.
//
// The lawn. Each LED keeps the way its grass leans, a vector that is zero when the blades stand up. The light comes from the far side, so a blade leaning away shows its glossy face and one leaning toward you shows the dark side of its neighbours; the shade is the lean dotted with that direction, and the direction wanders slowly over minutes, so a stripe that was bold can fade while the cross stripes come up. The mower lays its strip toward the way it drives as it passes, without being seen; the grass it has just cut is paler and yellower for about a minute, the cut tips and the clippings, so the strips it has done this mowing stand out from the rest. It takes a minute or so to do the lawn, waits, and starts the next mowing at the angle the plan gives. The blades stand back up over five or six minutes. Cat's paws, little gusts with ripples running through them, cross every few seconds; now and then a squall runs a broad silver wave over the whole lawn. Three clouds drift over at a time and dull the sheen where their shadows lie, so some part of the lawn is nearly always in shade.
//
// The device twin, lawn-striping.h, draws the same frames: every number below is an integer, the tables are built from integers at load, the clocks count microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, N = W * H;
const SW = [4096, 2731, 2048, 1489, 1024]; // a stripe's width, Q8 LED: 4, 6, 8, 11, 16 across 64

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

// a soft bump: 256 at the middle, 0 at the rim, by (d / r)^2 in Q8
const BUMP = new Int32Array(257);
for (let u = 0; u <= 256; u++) BUMP[u] = ((256 - u) * (256 - u)) >> 8;

// each blade's own lean, a 64 x 64 tile of hashed pairs, -128..127
// blades in tufts: a hash for each LED, summed over the 3 x 3 around it, so
// long grass leans in clumps a few LEDs across instead of grain by grain
const JX = new Int8Array(64 * 64), JY = new Int8Array(64 * 64);
const tuft = (x, y) => {
  let h = (Math.imul(x & 63, 374761393) + Math.imul(y & 63, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return h ^ (h >>> 16);
};
for (let y = 0; y < 64; y++)
  for (let x = 0; x < 64; x++) {
    let sx = 0, sy = 0;
    for (let v = -1; v <= 1; v++)
      for (let u = -1; u <= 1; u++) {
        const h = tuft(x + u, y + v);
        sx += (h & 255) - 128;
        sy += ((h >> 8) & 255) - 128;
      }
    sx = (sx * 5) >> 4;
    sy = (sy * 5) >> 4;
    JX[y * 64 + x] = sx < -128 ? -128 : sx > 127 ? 127 : sx;
    JY[y * 64 + x] = sy < -128 ? -128 : sy > 127 ? 127 : sy;
  }

// colour by sheen (128 steps, dark side to glossy face, 64 for grass standing up) and by sunlight
// (16 steps, under cloud to full sun). The panel raises saturation by 1.62, so the greens are
// mixed toward their own grey first.
const PAL = new Uint8Array(16 * 128 * 3);
{
  const KI = [0, 40, 64, 96, 127];
  const K = [
    [8, 30, 14],
    [26, 70, 28],
    [50, 102, 36],
    [100, 148, 56],
    [178, 206, 120],
  ];
  for (let l = 0; l < 16; l++) {
    const sun = 140 + ((l * 116) / 15 | 0); // under cloud the lawn is darker
    const cool = 15 - l; // and a little bluer
    for (let i = 0; i < 128; i++) {
      let k = 0;
      while (k < 3 && i >= KI[k + 1]) k++;
      const a = K[k], b = K[k + 1];
      const f = (((i - KI[k]) * 256) / (KI[k + 1] - KI[k])) | 0;
      const c = [0, 0, 0];
      for (let j = 0; j < 3; j++) c[j] = (((a[j] + (((b[j] - a[j]) * f) >> 8)) * sun) >> 8);
      c[2] += cool;
      c[0] -= cool >> 1;
      const yl = (77 * c[0] + 150 * c[1] + 29 * c[2]) >> 8;
      for (let j = 0; j < 3; j++) {
        const v = yl + (((c[j] - yl) * 170) >> 8);
        PAL[(l * 128 + i) * 3 + j] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  }
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

function newState() {
  return {
    LX: new Int16Array(N), // how far and which way each LED's grass leans, Q12
    LY: new Int16Array(N),
    FR: new Uint8Array(N), // how lately each LED's grass was cut, 255 just now
    init: 0,
    urem: 0, // microseconds not yet counted as a millisecond
    c1: 0, c2: 0, // the light's two slow clocks, ms
    dacc: 0, // microseconds toward the next quarter second of standing up
    // the mower
    mow: 0, wait: 0, th: 0, dx: 0, dy: 0, nx: 0, ny: 0,
    u0: 0, sw: 2048, nsw: 0, k: 0, dir0: 1, vlo: 0, vhi: 0, h: 0, hrem: 0, turn: 0,
    amp: 0, wph: 0, plan0: 0, li0: 2,
    // the wind, the gust and the squall
    wa: 0,
    gOn: 0, gNext: 2000, gx0: 0, gy0: 0, gdx: 0, gdy: 0, gsp: 0, gp: 0, grem: 0, gr: 10, glife: 0, gage: 0, gamp: 0, gcp: 0,
    sOn: 0, sNext: 60000, sdx: 0, sdy: 0, sp: 0, srem: 0, s0: 0, s1: 0,
    // clouds: two, each a soft blob drifting downwind
    cx: [0, 0, 0], cy: [0, 0, 0], cdx: [0, 0, 0], cdy: [0, 0, 0], cp: [0, 0, 0], crem: [0, 0, 0], crx: [30, 30, 30], cry: [40, 40, 40], cd: [0, 0, 0], cx0: [0, 0, 0], cy0: [0, 0, 0], clen: [0, 0, 0],
    // knobs
    k1: 0, li: 2, k3: 0, k4: 15,
  };
}

// the spread of the panel along a direction (Q14 unit vector), Q8 LED
function spread(ax, ay) {
  let lo = 0, hi = 0;
  const cs = [[0, 0], [W * 256, 0], [0, H * 256], [W * 256, H * 256]];
  for (let i = 0; i < 4; i++) {
    const p = (cs[i][0] * ax + cs[i][1] * ay) >> 14;
    if (i === 0 || p < lo) lo = p;
    if (i === 0 || p > hi) hi = p;
  }
  return [lo, hi];
}

function startMow(s, first) {
  let step;
  if (first) step = 0;
  else if (s.k1 <= 0) step = 256 + ((-s.k1 * 256) >> 8); // 180 degrees at -1, 90 at the opening
  else step = 256;
  s.th = (s.th + step + rndi(11) - 5) & 1023;
  s.dx = cosq(s.th); s.dy = sinq(s.th);
  s.nx = -s.dy; s.ny = s.dx;
  s.sw = SW[s.li];
  s.amp = s.k1 > 0 ? (s.k1 * ((s.sw * 115) >> 8)) >> 8 : 0; // the snake's sway, Q8 LED
  s.wph = rndi(1024);
  const [ulo, uhi] = spread(s.nx, s.ny);
  const [vlo, vhi] = spread(s.dx, s.dy);
  s.u0 = ulo - s.amp - 640 - rndi(s.sw);
  s.nsw = ((uhi + s.amp + 640 - s.u0) / s.sw | 0) + 1;
  s.vlo = vlo - 640; s.vhi = vhi + 640;
  s.k = 0; s.h = s.vlo; s.hrem = 0; s.turn = 0;
  s.dir0 = rndi(2) ? 1 : -1;
  s.mow = 1;
  s.plan0 = s.k1; s.li0 = s.li;
}

// lay the grass the mower passed over between local positions h0 and h1 of pass k
function lay(s, h0, h1) {
  const LX = s.LX, LY = s.LY, FR = s.FR;
  const dir = (s.k & 1) ? -s.dir0 : s.dir0;
  const vsum = s.vlo + s.vhi;
  const u0 = s.u0 + s.k * s.sw, sw = s.sw;
  const soft = 96 + (((s.k4 + 256) * 512) >> 9); // grass left long hangs over the next strip
  const isoft = ((4096 << 8) / soft) | 0;
  const a = s.k3 <= 0 ? 614 + (((s.k3 + 256) * 1106) >> 8) : 1720 + ((s.k3 * 2048) >> 8); // the roller: how far toward flat one pass lays it, Q12
  const tx = (dir * s.dx) >> 2, ty = (dir * s.dy) >> 2;
  const vr0 = dir > 0 ? h0 : vsum - h1, vr1 = dir > 0 ? h1 : vsum - h0;
  const ua = u0 - s.amp - soft, ub = u0 + sw + s.amp + soft;
  // the box the strip piece covers
  let xlo = 1 << 30, xhi = -(1 << 30), ylo = 1 << 30, yhi = -(1 << 30);
  const us = [ua, ub], vs = [vr0, vr1];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const X = (us[i] * s.nx + vs[j] * s.dx) >> 14, Y = (us[i] * s.ny + vs[j] * s.dy) >> 14;
    if (X < xlo) xlo = X;
    if (X > xhi) xhi = X;
    if (Y < ylo) ylo = Y;
    if (Y > yhi) yhi = Y;
  }
  let x0 = (xlo >> 8) - 1, x1 = (xhi >> 8) + 1, y0 = (ylo >> 8) - 1, y1 = (yhi >> 8) + 1;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const Y = y * 256 + 128;
    for (let x = x0; x <= x1; x++) {
      const X = x * 256 + 128;
      const v = (X * s.dx + Y * s.dy) >> 14;
      const vl = dir > 0 ? v : vsum - v;
      if (vl < h0 || vl >= h1) continue;
      let u = (X * s.nx + Y * s.ny) >> 14;
      if (s.amp) u -= (s.amp * sinq((v >> 4) + s.wph)) >> 14;
      const uu = u - u0;
      let tap;
      if (uu < 0) {
        if (uu <= -soft) continue;
        tap = ((soft + uu) * isoft) >> 8;
      } else if (uu >= sw) {
        if (uu >= sw + soft) continue;
        tap = ((sw + soft - uu) * isoft) >> 8;
      } else tap = 4096;
      const w = (a * tap) >> 12;
      const i = y * W + x;
      LX[i] += ((tx - LX[i]) * w) >> 12;
      LY[i] += ((ty - LY[i]) * w) >> 12;
      const f = (tap * 255) >> 12;
      if (f > FR[i]) FR[i] = f;
    }
  }
}

function standUp(s) {
  const LX = s.LX, LY = s.LY, FR = s.FR;
  for (let i = 0; i < N; i++) {
    const f = FR[i];
    if (f) FR[i] = (f * 255) >> 8; // one step a quarter second, gone in about a minute
    let v = LX[i];
    if (v > 0) LX[i] = (v * 4093) >> 12;
    else if (v < 0) LX[i] = -((-v * 4093) >> 12);
    v = LY[i];
    if (v > 0) LY[i] = (v * 4093) >> 12;
    else if (v < 0) LY[i] = -((-v * 4093) >> 12);
  }
}

function spawnGust(s) {
  const a = (s.wa + rndi(161) - 80) & 1023;
  s.gdx = cosq(a); s.gdy = sinq(a);
  s.gr = 9 + rndi(12);
  s.gsp = 26 + rndi(16); // LED a second
  const tx = (8 + rndi(48)) * 256, ty = (12 + rndi(104)) * 256;
  const back = 36 * 256;
  s.gx0 = tx - ((back * s.gdx) >> 14);
  s.gy0 = ty - ((back * s.gdy) >> 14);
  s.gp = 0; s.grem = 0; s.gcp = rndi(2048);
  s.glife = ((72 * 1000) / s.gsp) | 0; // ms to run 72 LED
  s.gage = 0;
  s.gamp = 2400 + rndi(1200);
  s.gOn = 1;
}

function spawnSquall(s) {
  s.wa = (s.wa + rndi(129) - 64) & 1023;
  s.sdx = cosq(s.wa); s.sdy = sinq(s.wa);
  const [lo, hi] = spread(s.sdx, s.sdy);
  s.s0 = lo - 24 * 256; s.s1 = hi + 24 * 256;
  s.sp = s.s0; s.srem = 0;
  s.sOn = 1;
}

function spawnCloud(s, c, anywhere) {
  const a = (s.wa + rndi(97) - 48) & 1023;
  s.cdx[c] = cosq(a); s.cdy[c] = sinq(a);
  s.crx[c] = 22 + rndi(26);
  s.cry[c] = 30 + rndi(40);
  s.cd[c] = 90 + rndi(110);
  const [lo, hi] = spread(s.cdx[c], s.cdy[c]);
  const rr = (s.crx[c] > s.cry[c] ? s.crx[c] : s.cry[c]) * 256;
  // start upwind of the panel, somewhere across it
  const q = rndi(W * 256), r = rndi(H * 256);
  const back = ((q * s.cdx[c] + r * s.cdy[c]) >> 14) - lo + rr;
  s.cx0[c] = q - ((back * s.cdx[c]) >> 14);
  s.cy0[c] = r - ((back * s.cdy[c]) >> 14);
  s.clen[c] = hi - lo + 2 * rr;
  s.cp[c] = anywhere ? rndi(s.clen[c] >> 1) : 0;
  s.crem[c] = 0;
}

function step(s, us) {
  // milliseconds
  s.urem += us;
  const ms = (s.urem / 1000) | 0;
  s.urem -= ms * 1000;
  s.c1 = (s.c1 + ms) % 293000;
  s.c2 = (s.c2 + ms) % 431000;

  // the blades stand back up, a quarter second at a time
  s.dacc += us;
  while (s.dacc >= 250000) {
    s.dacc -= 250000;
    standUp(s);
  }

  // the mower
  const changed = s.li !== s.li0 || s.k1 - s.plan0 > 40 || s.plan0 - s.k1 > 40;
  if (s.mow) {
    if (s.turn > 0) {
      s.turn -= us;
      if (s.turn <= 0) {
        s.turn = 0;
        if (s.k >= s.nsw || changed) {
          s.mow = 0;
          s.wait = changed ? 400000 : 3000000 + rndi(6000) * 1000;
        }
      }
    } else {
      const acc = s.hrem + us * ((403 * 2048 / s.sw) | 0);
      const h0 = s.h;
      s.h += acc >> 16;
      s.hrem = acc & 65535;
      lay(s, h0, s.h);
      if (s.h >= s.vhi) {
        s.k++;
        s.h = s.vlo;
        s.hrem = 0;
        s.turn = 600000;
      }
    }
  } else {
    s.wait -= us;
    if (s.wait <= 0 || (changed && s.wait > 400000)) startMow(s, 0);
  }

  // cat's paws
  if (s.gOn) {
    const acc = s.grem + s.gsp * 256 * ms;
    const d = (acc / 1000) | 0;
    s.grem = acc - d * 1000;
    s.gp += d;
    s.gcp += (d * 3) >> 1; // the ripples run a little faster than the paw
    s.gage += ms;
    if (s.gage >= s.glife) s.gOn = 0;
  } else {
    s.gNext -= ms;
    if (s.gNext <= 0) {
      spawnGust(s);
      s.gNext = 2500 + rndi(6500);
    }
  }

  // the squall
  if (s.sOn) {
    const acc = s.srem + 34 * 256 * ms;
    const d = (acc / 1000) | 0;
    s.srem = acc - d * 1000;
    s.sp += d;
    if (s.sp > s.s1) s.sOn = 0;
  } else {
    s.sNext -= ms;
    if (s.sNext <= 0) {
      spawnSquall(s);
      s.sNext = 110000 + rndi(110000);
    }
  }

  // clouds
  for (let c = 0; c < 3; c++) {
    const acc = s.crem[c] + 3 * 256 * ms;
    const d = (acc / 1000) | 0;
    s.crem[c] = acc - d * 1000;
    s.cp[c] += d;
    if (s.cp[c] > s.clen[c]) spawnCloud(s, c, 0);
    s.cx[c] = s.cx0[c] + ((s.cp[c] * s.cdx[c]) >> 14);
    s.cy[c] = s.cy0[c] + ((s.cp[c] * s.cdy[c]) >> 14);
  }
}

function start(s) {
  // an unmown lawn, rumpled every which way
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      s.LX[i] = (sinq(x * 23 + y * 9) * 3 + sinq(y * 31 - x * 17 + 300) * 2) >> 6;
      s.LY[i] = (sinq(x * 13 - y * 21 + 500) * 3 + sinq(x * 41 + y * 7) * 2) >> 6;
    }
  s.wa = rndi(1024);
  s.th = rndi(4) * 256;
  s.gNext = 800 + rndi(2000);
  s.sNext = 50000 + rndi(90000);
  spawnCloud(s, 0, 1);
  spawnCloud(s, 1, 1);
  spawnCloud(s, 2, 1);
  startMow(s, 1);
  // open on a lawn already mown once and being mown again
  for (let i = 0; i < 1000; i++) step(s, 100000);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v) => (v < -1 ? -256 : v > 1 ? 256 : Math.floor(v * 256));
  s.k1 = cl(kv[0]);
  s.k3 = cl(kv[2]);
  s.k4 = cl(kv[3]);
  let li = Math.floor(kv[1] + 0.5);
  s.li = li < 0 ? 0 : li > 4 ? 4 : li;
  if (!s.init) {
    s.init = 1;
    s.li0 = s.li;
    s.plan0 = s.k1;
    start(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(s, us);
}

// grass cut in the last minute is paler and yellower: the cut tips, the
// clippings and, the closer the cut, the pale stems under the leaves. Added on
// top of the palette, by freshness in 64 steps.
const FTR = new Uint8Array(64), FTG = new Uint8Array(64), FTB = new Uint8Array(64);
// the palette row for a cloud's shade: sixteen levels of sun
const ROWT = new Int32Array(256);
for (let c = 0; c < 256; c++) ROWT[c] = ((256 - c) >> 4 > 15 ? 15 : (256 - c) >> 4) * 128;
const PX = new Int32Array(3 * W), PY = new Int32Array(3 * H), GS = new Int32Array(256);

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const LX = s.LX, LY = s.LY, FR = s.FR;
  const k4 = s.k4;
  // where the light comes from: the far side of the lawn, wandering over minutes
  const phi = 832 + ((sinq(((s.c1 * 1024) / 293000) | 0) * 96 + sinq((((s.c2 * 1024) / 431000) | 0) + 300) * 64) >> 14);
  const Lx = cosq(phi), Ly = sinq(phi);
  const gclip = 330 + (((k4 + 256) * 270) >> 9); // long grass shows its lean more
  const jit = 1 + (((k4 + 256) * 6) >> 9); // and every tuft leans its own way more
  const gk = 128 + ((k4 + 256) >> 1); // and the gusts move it more
  const ts = 96 + (((256 - k4) * 160) >> 9); // a short cut shows its stems
  for (let k = 0; k < 64; k++) {
    FTR[k] = (k * 40 * ts) >> 14;
    FTG[k] = (k * 42 * ts) >> 14;
    FTB[k] = (k * 10 * ts) >> 14;
  }

  // how much of the lean shows, by how deep the cloud's shadow is
  for (let c = 0; c < 256; c++) GS[c] = (gclip * (96 + (((256 - c) * 160) >> 8))) >> 8;
  const gs0 = GS[0];
  // clouds, as a soft blob each, separable in x and y
  for (let c = 0; c < 3; c++) {
    const irx = (65536 / (s.crx[c] * s.crx[c])) | 0, iry = (65536 / (s.cry[c] * s.cry[c])) | 0;
    const rx16 = s.crx[c] * 16, ry16 = s.cry[c] * 16;
    for (let x = 0; x < W; x++) {
      let d = (x * 256 + 128 - s.cx[c]) >> 4;
      if (d < 0) d = -d;
      const u = d < rx16 ? (d * d * irx) >> 16 : 256;
      PX[c * W + x] = u < 256 ? (BUMP[u] * s.cd[c]) >> 8 : 0;
    }
    for (let y = 0; y < H; y++) {
      let d = (y * 256 + 128 - s.cy[c]) >> 4;
      if (d < 0) d = -d;
      const u = d < ry16 ? (d * d * iry) >> 16 : 256;
      PY[c * H + y] = u < 256 ? BUMP[u] : 0;
    }
  }

  // the cat's paw
  let gx = 0, gy = 0, gr16 = 0, igr = 0, genv = 0, gxa = W, gxb = -1, gya = H, gyb = -1, ga = 0;
  if (s.gOn) {
    gx = s.gx0 + ((s.gp * s.gdx) >> 14);
    gy = s.gy0 + ((s.gp * s.gdy) >> 14);
    gr16 = s.gr * 16;
    igr = (65536 / (s.gr * s.gr)) | 0;
    const q = (s.gage * 256 / s.glife) | 0;
    genv = q < 64 ? q * 4 : q > 160 ? ((256 - q) * 8) / 3 | 0 : 256;
    if (genv < 0) genv = 0;
    ga = (((s.gamp * gk) >> 8) * genv) >> 8;
    gxa = (gx >> 8) - s.gr - 1; gxb = (gx >> 8) + s.gr + 1;
    gya = (gy >> 8) - s.gr - 1; gyb = (gy >> 8) + s.gr + 1;
  }
  const gspan = gxb >= gxa ? gxb - gxa : 0;
  // the squall's band
  let sa = 0, sp = 0, sdx = 0, sdy = 0;
  if (s.sOn) {
    sa = (2600 * gk) >> 8;
    sp = s.sp; sdx = s.sdx; sdy = s.sdy;
  }

  for (let y = 0; y < H; y++) {
    const Y = y * 256 + 128;
    const py0 = PY[y], py1 = PY[H + y], py2 = PY[2 * H + y];
    const cloudy = (py0 | py1 | py2) !== 0;
    const ga0 = y >= gya && y <= gyb ? gxa : 1 << 20; // the paw's box on this row, if any
    const jr = (y & 63) * 64;
    let g = gs0, row = 15 * 128; // a row no cloud reaches is in full sun
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      // the lean, and a blade's own
      let lx = LX[i] + JX[jr + x] * jit, ly = LY[i] + JY[jr + x] * jit;
      if ((x - ga0) >>> 0 <= gspan) {
        const ddx = (x * 256 + 128 - gx) >> 4, ddy = (Y - gy) >> 4;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 < gr16 * gr16) {
          const u = (d2 * igr) >> 16;
          if (u < 256) {
            const pr = (((x * 256 + 128) * s.gdx + Y * s.gdy) >> 14) - s.gcp;
            const cr = (sinq(pr >> 1) + 16384) >> 7; // ripples eight LED apart
            const add = (((ga * BUMP[u]) >> 8) * ((cr * cr) >> 8)) >> 8;
            lx += (add * s.gdx) >> 14;
            ly += (add * s.gdy) >> 14;
          }
        }
      }
      if (sa) {
        const rel = ((((x * 256 + 128) * sdx + Y * sdy) >> 14) - sp) >> 4; // Q4 LED, behind the front is negative
        if (rel > -480 && rel < 96) {
          const e = rel < 0 ? BUMP[(rel * rel * 73) >> 16] : BUMP[(rel * rel * 7282) >> 18];
          const cr = (sinq(rel * 6) + 16384) >> 7;
          const add = (((sa * e) >> 8) * (96 + ((cr * 160) >> 8))) >> 8;
          lx += (add * sdx) >> 14;
          ly += (add * sdy) >> 14;
        }
      }
      // the sheen: the lean along the light
      let sh = (lx * Lx + ly * Ly) >> 14;
      // sunlight left between the clouds, once for each two LEDs: a shadow
      // is tens of LEDs across
      if (cloudy && (x & 1) === 0) {
        let cl = (PX[x] * py0 + PX[W + x] * py1 + PX[2 * W + x] * py2) >> 8;
        if (cl > 255) cl = 255;
        g = GS[cl];
        row = ROWT[cl];
      }
      sh = (sh * g) >> 8;
      let si = (sh + 4096) >> 6;
      si = si < 0 ? 0 : si > 127 ? 127 : si;
      const o = (row + si) * 3;
      const fk = FR[i] >> 2;
      display.setPixel(x, y, PAL[o] + FTR[fk], PAL[o + 1] + FTG[fk], PAL[o + 2] + FTB[fk]);
    }
  }
}
