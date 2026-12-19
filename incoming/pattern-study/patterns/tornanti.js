// ===== Patternflow pattern =====
// Title:   Tornanti
// Family:  tornanti
// Idea:    Cars climb and come down a mountain road that zigzags up a forested slope in hairpin bends, and at every bend each car's headlights swing right round across the trees and the rock while the road behind goes dark again, slow lorries gather queues behind them, and drivers dip their beams for the cars coming down.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the stacked hairpin bends, tornanti, of the Alpine pass roads, watched at night from across the valley; original, pattern round 617
// Round:   617
// ===============================
// @matrix 64x128
// @knobs Hour=-1..1, Bends=0..4, Convoy=-1..1, Highbeam=-1..1
//
// Knob 1: Hour. At -1 just after sunset: the sky still orange over the ridge, the slope green in
// the dusk, the cars small coloured shapes with their lamps on. In the middle the blue hour, the
// slope dim and the beams the brightest thing on it. At 1 the dead of night: the slope is black
// except where a beam falls, and the road shows only by its reflector posts and its traffic.
// Knob 2: Bends. How many times the road turns back on itself: two hairpins at 0, four in the
// middle, six at 4, the legs between them shorter and steeper the more there are.
// Knob 3: Convoy. At -1 no lorries and drivers who keep their distance; at 1 one vehicle in three
// is a lorry crawling up or down with amber lamps and the cars bunch up behind it with nowhere to pass.
// Knob 4: Highbeam. At -1 every car on dipped beams, a short pool of light ahead of it; at 1 long
// high beams that light the slope far ahead and swing across half the panel at a bend, dipped
// for a moment whenever a car comes the other way.
//
// The panel is the slope seen from across the valley: a ridge against the sky at the top, alpine
// meadow and scree under it, and spruce forest down to the valley floor. The road comes in at the
// bottom left and climbs it in legs joined by hairpins, each with a stone parapet and white
// reflector posts round its outside, and leaves over the shoulder at the top. A house stands below
// each leg but the last, with a lamp in its yard; windows and lamps go on and off. Cars come up from
// the valley and down from the pass at
// their own pace, brake into every bend with their tail lamps brightening and pull out of it, and
// queue behind whatever is slower, since there is nowhere to pass. Each car throws a cone of light
// from its lamps along the way it is facing, warm from halogen lamps and bluish from LED ones, and
// the cone lights the road, the trees and the rock it falls on; at a hairpin the car turns half
// round, so its cone sweeps across the slope above.
//
// The device twin, tornanti.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's in integers and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const PRE = 1800; // ticks the road runs before the panel opens: a minute
const NN = 720; // nodes on the road at most, one an LED apart
const NCAR = 16; // vehicles on the road at most
const NWIN = 16; // windows at most
const NYD = 8; // yard lamps at most
const YTOP = 20; // the row the road leaves at, over the shoulder
const YBOT = 124; // the row it comes in at, from the valley
const DPW = 1476935; // the traffic's swell: a turn in 97 seconds

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const c8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const abs = (v) => (v < 0 ? -v : v);
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Hour
const A_AMR = [150, 84, 7], A_AMG = [132, 96, 9], A_AMB = [150, 156, 22]; // the light on the slope, of 256
const A_STR = [70, 16, 3], A_STG = [80, 24, 5], A_STB = [160, 72, 18]; // the sky at the top
const A_SHR = [255, 104, 18], A_SHG = [150, 72, 22], A_SHB = [90, 124, 50]; // and over the ridge
const A_BOD = [256, 90, 20]; // how much of a car's paint shows
// Convoy
const A_TRK = [0, 26, 86]; // lorries, of 256 vehicles
const A_GAP = [4096, 2816, 1792]; // the gap a driver keeps, Q8 LEDs
const A_SPB = [120, 70, 34], A_SPV = [220, 190, 100]; // ticks between vehicles coming on: at least, and the spread
// Highbeam
const A_RH = [10, 30, 56]; // a high beam's reach, LEDs
const A_SPR = [60, 100, 150]; // how wide it opens, of 256 a LED out
const A_BI = [640, 820, 1000]; // and its light
const RLO = 10; // a dipped beam's reach
const BC = [255, 214, 150]; // a halogen lamp's light, of 255 a channel
const BL = [206, 226, 255]; // and an LED lamp's
const LEDS = 96; // LED lamps, of 256 cars

// sine, Q14, 1024 steps a turn: Bhaskara I's approximation, in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const p = i * (512 - i);
  const v = Math.floor((65536 * p) / (327680 - p));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
function isqrt(v) {
  let r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a fixed generator for the textures, the same as the device's
let trs = 0x2545f491;
function trnd() {
  let x = trs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  trs = x >>> 0;
  return trs;
}
// eased steps between lattice points eight LEDs apart
const SS8 = new Int32Array(8);
for (let i = 0; i < 8; i++) SS8[i] = (i * i * (24 - 2 * i) * 256) >> 9;
// a 64 by 64 tile of value noise on an 8 by 8 lattice
const NT = new Uint8Array(4096);
{
  const L = new Int32Array(64);
  for (let i = 0; i < 64; i++) L[i] = trnd() & 255;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const cx = x >> 3, cy = y >> 3, fx = SS8[x & 7], fy = SS8[y & 7];
      const a = L[cy * 8 + cx], b = L[cy * 8 + ((cx + 1) & 7)];
      const c = L[((cy + 1) & 7) * 8 + cx], d = L[((cy + 1) & 7) * 8 + ((cx + 1) & 7)];
      const t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
      NT[y * 64 + x] = t + (((u - t) * fy) >> 8);
    }
}
// a beam's light along its length and across it, by the fraction of 256
const FALL = new Int32Array(257), EDGE = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const u = 256 - i;
  FALL[i] = i < 24 ? 96 + i * 6 : (u * u) >> 8 > 240 ? 240 : (u * u) >> 8;
  EDGE[i] = 256 - ((i * i) >> 8);
}
// the colours a car can be
const PAINT = [[150, 26, 22], [210, 206, 196], [36, 62, 140], [120, 124, 130], [30, 30, 34], [190, 150, 40]];

function newState() {
  return {
    init: 0, acc: 0, rs: 1, tc: 0, legs: 0, nn: 0, dp: 0, nw: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    // the road: where each node is (Q8), the way it runs and the outside of it (of 256), and how
    // sharp the bend is there or ahead (of 256)
    PX: new Int32Array(NN), PY: new Int32Array(NN), UX: new Int32Array(NN), UY: new Int32Array(NN),
    OX: new Int32Array(NN), OY: new Int32Array(NN), BN: new Int32Array(NN),
    // the vehicles: on the road, which way (0 up, 1 down), where (Q8 nodes), speed and the speed
    // the driver wants (Q8 nodes a tick), a lorry, its paint, the brake lamps and the dip (of 256)
    CA: new Int32Array(NCAR), CL: new Int32Array(NCAR), CS: new Int32Array(NCAR), CV: new Int32Array(NCAR),
    CW: new Int32Array(NCAR), CT: new Int32Array(NCAR), CP: new Int32Array(NCAR), CB: new Int32Array(NCAR),
    CD: new Int32Array(NCAR), CK: new Int32Array(NCAR), // and the lamps: 0 halogen, 1 LED
    SP: new Int32Array(2), // the count to the next vehicle up and down, Q8 ticks
    // the windows: where, lit or not, how lit (of 256)
    WX: new Int32Array(NWIN), WY: new Int32Array(NWIN), WT: new Int32Array(NWIN), WL: new Int32Array(NWIN),
    // the yard lamps beside the houses: where, on or not, how lit (of 256)
    YX: new Int32Array(NYD), YY: new Int32Array(NYD), YT: new Int32Array(NYD), YL: new Int32Array(NYD), ny: 0,
    RG: new Int32Array(W), // the ridge: the first row of the slope in each column
    ALB: new Uint8Array(N * 3), // what each LED is made of
    KIND: new Uint8Array(N), // 0 the slope, 1 the road, 2 a reflector post, 3 the sky
    LB: new Uint16Array(N), LC: new Uint16Array(N), // the halogen and the LED light this frame
    FB: new Int32Array(N * 3),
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

function node(s, x, y, ux, uy, ox, oy, b) {
  const i = s.nn;
  if (i >= NN) return;
  s.PX[i] = x;
  s.PY[i] = y;
  s.UX[i] = ux;
  s.UY[i] = uy;
  s.OX[i] = ox;
  s.OY[i] = oy;
  s.BN[i] = b;
  s.nn = i + 1;
}

// the road: legs that climb across the slope, joined by half turns at the sides
function road(s, L) {
  s.nn = 0;
  const dq = tdiv((YBOT - YTOP) * 256, L);
  const rq = (dq * 92) >> 8, gq = dq - 2 * rq;
  const xl = rq + 3 * 256, xr = 60 * 256 - rq;
  let y = YBOT * 256;
  for (let leg = 0; leg < L; leg++) {
    const right = (leg & 1) === 0, last = leg === L - 1;
    const x0 = leg === 0 ? -2 * 256 : right ? xl : xr;
    const x1 = last ? (right ? 66 * 256 : -2 * 256) : right ? xr : xl;
    const y1 = last ? YTOP * 256 : y - gq;
    const dx = x1 - x0, dy = y1 - y;
    const len = isqrt(dx * dx + dy * dy);
    const m = (len + 255) >> 8;
    const ux = tdiv(dx * 256, len), uy = tdiv(dy * 256, len);
    let ox = -uy, oy = ux;
    if (oy < 0) (ox = -ox), (oy = -oy);
    for (let k = 0; k < m; k++) node(s, x0 + tdiv(dx * k, m), y + tdiv(dy * k, m), ux, uy, ox, oy, 0);
    if (last) break;
    const cx = x1, cy = y1 - rq;
    const st = ((rq * 804) >> 16) + 1;
    for (let k = 0; k < st; k++) {
      const a = tdiv(k * 512, st);
      const sa = SIN[a], ca = SIN[(a + 256) & 1023];
      if (right) node(s, cx + ((rq * sa) >> 14), cy + ((rq * ca) >> 14), ca >> 6, -(sa >> 6), sa >> 6, ca >> 6, sa >> 6);
      else node(s, cx - ((rq * sa) >> 14), cy + ((rq * ca) >> 14), -(ca >> 6), -(sa >> 6), -(sa >> 6), ca >> 6, sa >> 6);
    }
    y = y1 - 2 * rq;
  }
  // drivers slow for a bend from 28 LEDs before it
  const n = s.nn;
  for (let i = 1; i < n; i++) if (s.BN[i - 1] - 9 > s.BN[i]) s.BN[i] = s.BN[i - 1] - 9;
  for (let i = n - 2; i >= 0; i--) if (s.BN[i + 1] - 9 > s.BN[i]) s.BN[i] = s.BN[i + 1] - 9;
}

function paint(s, x, y, r, g, b, k) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = y * W + x;
  if (s.KIND[p] === 3) return;
  s.ALB[p * 3] = r;
  s.ALB[p * 3 + 1] = g;
  s.ALB[p * 3 + 2] = b;
  s.KIND[p] = k;
}

// the slope, the road on it and the houses, for this many legs
function scene(s, L) {
  trs = 0x6c8e9cf5;
  const exitRight = ((L - 1) & 1) === 0;
  for (let x = 0; x < W; x++) {
    let r = 8 + ((NT[3 * 64 + x] * 7) >> 8) + ((NT[40 * 64 + ((x * 2) & 63)] * 3) >> 8);
    const d = exitRight ? 63 - x : x;
    if (d < 18) r += ((18 - d) * 5) >> 4;
    s.RG[x] = r;
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3;
      if (y < s.RG[x]) {
        s.KIND[p] = 3;
        s.ALB[o] = s.ALB[o + 1] = s.ALB[o + 2] = 0;
        continue;
      }
      s.KIND[p] = 0;
      const n = NT[(y & 63) * 64 + x], f = NT[((y * 2) & 63) * 64 + ((x * 2 + 17) & 63)];
      // meadow and scree high up, forest floor lower down
      const alt = y - s.RG[x];
      let r, g, b;
      if (alt < 3) (r = 70), (g = 66), (b = 60);
      else if (n + 160 - alt * 3 > 220 && f > 150) {
        const k = 190 + ((f - 128) >> 1);
        r = (120 * k) >> 8;
        g = (114 * k) >> 8;
        b = (106 * k) >> 8;
      } else if (n + 120 - alt * 2 > 150) {
        const k = 180 + ((f - 128) >> 1);
        r = (80 * k) >> 8;
        g = (94 * k) >> 8;
        b = (48 * k) >> 8;
      } else {
        const k = 170 + ((f - 128) >> 2);
        r = (22 * k) >> 8;
        g = (34 * k) >> 8;
        b = (22 * k) >> 8;
      }
      s.ALB[o] = c8(r);
      s.ALB[o + 1] = c8(g);
      s.ALB[o + 2] = c8(b);
    }
  // spruces, thicker lower down: a narrow triangle, lit on the left
  for (let t = 0; t < 1400; t++) {
    const x = trnd() % W, y = (trnd() % (H - 6)) + 4, h = 3 + (trnd() & 1), q = trnd() & 255;
    if (y < s.RG[x] + 2) continue;
    const alt = y - s.RG[x];
    if (q > alt * 6 - 30) continue;
    for (let r = 0; r < h; r++) {
      const hw = (r + 1) >> 1;
      for (let dx = -hw; dx <= hw; dx++) {
        if (dx < 0) paint(s, x + dx, y + r - h, 72, 116, 60, 0);
        else if (dx === 0) paint(s, x, y + r - h, 46, 84, 44, 0);
        else paint(s, x + dx, y + r - h, 28, 52, 30, 0);
      }
    }
  }
  road(s, L);
  const n = s.nn;
  // the asphalt, a dashed middle line, the parapets and the posts
  for (let i = 0; i < n; i++) {
    const px = s.PX[i], py = s.PY[i], nx = -s.UY[i], ny = s.UX[i];
    for (let o = -384; o <= 384; o += 128) paint(s, (px + ((nx * o) >> 8) + 128) >> 8, (py + ((ny * o) >> 8) + 128) >> 8, 120, 118, 114, 1);
  }
  for (let i = 0; i < n; i++) {
    const px = s.PX[i], py = s.PY[i];
    if ((i & 7) < 3) paint(s, (px + 128) >> 8, (py + 128) >> 8, 176, 168, 140, 1);
    const ox = s.OX[i], oy = s.OY[i];
    const bend = s.BN[i] > 200;
    if (bend) paint(s, (px + ox * 3 + 128) >> 8, (py + oy * 3 + 128) >> 8, 132, 128, 120, 1);
    if (bend ? (i & 3) === 0 : (i & 7) === 0) paint(s, (px + ((ox * 13) >> 2) + 128) >> 8, (py + ((oy * 13) >> 2) + 128) >> 8, 250, 246, 236, 2);
  }
  // a house below each leg but the last, two windows and a lamp in the yard
  s.nw = 0;
  s.ny = 0;
  for (let leg = 1; leg < L - 1; leg++) {
    // the node in the middle of the leg
    let i = 0, seen = 0;
    for (; i < n; i++) {
      if (s.BN[i] === 0 && (i === 0 || s.BN[i - 1] > 0)) seen++;
      if (seen === leg + 1) break;
    }
    i += 4 + (trnd() % 20);
    const side = trnd() & 1;
    if (i >= n) break;
    const hx = (s.PX[i] >> 8) - 3, hy = (s.PY[i] >> 8) + 5;
    if (hx < 1 || hx > W - 8 || hy > H - 6) continue;
    for (let yy = 0; yy < 5; yy++)
      for (let xx = 0; xx < 6; xx++) {
        if (yy === 0 && (xx === 0 || xx === 5)) continue;
        const roof = yy < 2;
        paint(s, hx + xx, hy + yy, roof ? 92 : 150, roof ? 46 : 140, roof ? 34 : 120, 0);
      }
    for (let w = 0; w < 2 && s.nw < NWIN; w++) {
      s.WX[s.nw] = hx + 1 + w * 3;
      s.WY[s.nw] = hy + 3;
      s.nw++;
    }
    if (s.ny < NYD) {
      s.YX[s.ny] = side ? hx - 2 : hx + 7;
      s.YY[s.ny] = hy + 2;
      s.ny++;
    }
  }
}

// where a vehicle is and which way it faces, Q8
function place(s, c, out) {
  const n = s.nn;
  let i = s.CS[c] >> 8, f = s.CS[c] & 255;
  if (i >= n - 1) (i = n - 2), (f = 256);
  let x = s.PX[i] + (((s.PX[i + 1] - s.PX[i]) * f) >> 8);
  let y = s.PY[i] + (((s.PY[i + 1] - s.PY[i]) * f) >> 8);
  let ux = s.UX[i] + (((s.UX[i + 1] - s.UX[i]) * f) >> 8);
  let uy = s.UY[i] + (((s.UY[i + 1] - s.UY[i]) * f) >> 8);
  if (s.CL[c]) (ux = -ux), (uy = -uy);
  // keep to the right
  x -= uy;
  y += ux;
  out[0] = x;
  out[1] = y;
  out[2] = ux;
  out[3] = uy;
}

function spawn(s, lane) {
  let c = 0;
  while (c < NCAR && s.CA[c]) c++;
  if (c >= NCAR) return;
  const lorry = rndi(s, 256) < at3(A_TRK, s.k3);
  const want = lorry ? 46 + rndi(s, 16) : 96 + rndi(s, 70);
  s.CA[c] = 1;
  s.CL[c] = lane;
  s.CS[c] = lane ? (s.nn - 1) * 256 : 0;
  s.CW[c] = want;
  s.CV[c] = want;
  s.CT[c] = lorry ? 1 : 0;
  s.CP[c] = rndi(s, 6);
  const led = rndi(s, 256) < LEDS;
  s.CK[c] = lorry ? 0 : led ? 1 : 0;
  s.CB[c] = 0;
  s.CD[c] = 0;
}

function tick(s) {
  s.tc++;
  s.dp = (s.dp + DPW) >>> 0;
  const end = (s.nn - 1) * 256;
  let live = 0;
  for (let c = 0; c < NCAR; c++) live += s.CA[c];
  // traffic comes in swells, and never stops
  const flow = 256 + (SIN[s.dp >>> 22] >> 7) + (live < 5 ? 512 : 0);
  for (let lane = 0; lane < 2; lane++) {
    s.SP[lane] -= flow;
    if (s.SP[lane] > 0) continue;
    const at = lane ? end : 0;
    let clear = 1;
    for (let c = 0; c < NCAR; c++) if (s.CA[c] && s.CL[c] === lane && abs(s.CS[c] - at) < 12 * 256) clear = 0;
    if (!clear) continue;
    spawn(s, lane);
    s.SP[lane] = (at3(A_SPB, s.k3) + rndi(s, at3(A_SPV, s.k3))) * 256;
  }
  // each driver wants their speed, less in a bend, and no closer than their gap to the one ahead
  const gap = at3(A_GAP, s.k3);
  for (let c = 0; c < NCAR; c++) {
    if (!s.CA[c]) continue;
    const lane = s.CL[c], sc = s.CS[c];
    let ahead = 1 << 30;
    for (let o = 0; o < NCAR; o++) {
      if (o === c || !s.CA[o] || s.CL[o] !== lane) continue;
      const d = lane ? sc - s.CS[o] : s.CS[o] - sc;
      if (d > 0 && d < ahead) ahead = d;
    }
    const i = sc >> 8;
    let want = (s.CW[c] * (256 - ((s.BN[i < s.nn ? i : s.nn - 1] * 150) >> 8))) >> 8;
    if (ahead < 1 << 29) {
      const room = ((ahead - gap) * 22) >> 8;
      if (room < want) want = room;
    }
    if (want < 0) want = 0;
    let dv = want - s.CV[c];
    if (dv < -9) dv = -9;
    if (dv > 3) dv = 3;
    s.CV[c] += dv;
    s.CB[c] = dv < -1 ? 256 : (s.CB[c] * 200) >> 8;
    s.CS[c] += lane ? -s.CV[c] : s.CV[c];
    if (s.CS[c] < 0 || s.CS[c] > end) s.CA[c] = 0;
  }
  // a driver on high beams dips them for a car coming the other way and near
  const P = [0, 0, 0, 0], Q = [0, 0, 0, 0];
  for (let c = 0; c < NCAR; c++) {
    if (!s.CA[c]) continue;
    place(s, c, P);
    let dip = 0;
    for (let o = 0; o < NCAR && !dip; o++) {
      if (!s.CA[o] || s.CL[o] === s.CL[c]) continue;
      place(s, o, Q);
      const dx = (Q[0] - P[0]) >> 4, dy = (Q[1] - P[1]) >> 4;
      if (dx * dx + dy * dy < 30 * 30 * 256 && dx * P[2] + dy * P[3] > 0) dip = 1;
    }
    const d = s.CD[c] + (dip ? 64 : -32);
    s.CD[c] = d < 0 ? 0 : d > 256 ? 256 : d;
  }
  // the windows go on and off
  if (s.nw && rndi(s, 256) < 2) {
    const w = rndi(s, s.nw);
    s.WT[w] ^= 1;
  }
  for (let w = 0; w < s.nw; w++) {
    const t = s.WT[w] ? 256 : 0;
    s.WL[w] += t > s.WL[w] ? 16 : t < s.WL[w] ? -16 : 0;
  }
  // and so do the yard lamps, slowly
  if (s.ny && rndi(s, 256) < 3) {
    const j = rndi(s, s.ny);
    s.YT[j] ^= 1;
  }
  for (let j = 0; j < s.ny; j++) {
    const t = s.YT[j] ? 256 : 0;
    s.YL[j] += t > s.YL[j] ? 8 : t < s.YL[j] ? -8 : 0;
  }
}

function rebuild(s, L) {
  const old = s.nn;
  scene(s, L);
  s.legs = L;
  if (old > 1)
    for (let c = 0; c < NCAR; c++) if (s.CA[c]) s.CS[c] = tdiv(s.CS[c] * (s.nn - 1), old - 1);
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
  const L = 3 + ((s.k2 + 128) >> 8);
  if (L !== s.legs) rebuild(s, L);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.dp = rnd(s);
    for (let w = 0; w < s.nw; w++) s.WL[w] = (s.WT[w] = rndi(s, 3) ? 1 : 0) * 256;
    for (let j = 0; j < s.ny; j++) s.YL[j] = (s.YT[j] = rndi(s, 2)) * 256;
    s.SP[0] = rndi(s, 60) * 256;
    s.SP[1] = rndi(s, 60) * 256;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

function add(s, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  s.FB[o] += r;
  s.FB[o + 1] += g;
  s.FB[o + 2] += b;
}
function put(s, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  s.FB[o] = r;
  s.FB[o + 1] = g;
  s.FB[o + 2] = b;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const k1 = s.k1, k4 = s.k4;
  const amr = at3(A_AMR, k1), amg = at3(A_AMG, k1), amb = at3(A_AMB, k1);
  const str = at3(A_STR, k1), stg = at3(A_STG, k1), stb = at3(A_STB, k1);
  const shr = at3(A_SHR, k1), shg = at3(A_SHG, k1), shb = at3(A_SHB, k1);
  const rh = at3(A_RH, k4), spr = at3(A_SPR, k4), bi = at3(A_BI, k4);
  const LB = s.LB, LC = s.LC, FB = s.FB, ALB = s.ALB, KIND = s.KIND;
  LB.fill(0);
  LC.fill(0);
  const P = [0, 0, 0, 0];
  // each car's cone of light
  for (let c = 0; c < NCAR; c++) {
    if (!s.CA[c]) continue;
    place(s, c, P);
    const ux = P[2], uy = P[3];
    const ox = P[0] + ux, oy = P[1] + uy;
    const R = rh + (((RLO - rh) * s.CD[c]) >> 8);
    const RQ = R * 256;
    const I = s.CT[c] ? (bi * 3) >> 2 : bi;
    const LT = s.CK[c] ? LC : LB;
    const wq = ((RQ * spr) >> 8) + 256;
    const ex = ox + ((ux * R) >> 0), ey = oy + ((uy * R) >> 0);
    const nx = (-uy * wq) >> 8, ny = (ux * wq) >> 8;
    let x0 = ox, x1 = ox, y0 = oy, y1 = oy;
    const cx = [ex + nx, ex - nx], cy = [ey + ny, ey - ny];
    for (let k = 0; k < 2; k++) {
      if (cx[k] < x0) x0 = cx[k];
      if (cx[k] > x1) x1 = cx[k];
      if (cy[k] < y0) y0 = cy[k];
      if (cy[k] > y1) y1 = cy[k];
    }
    x0 >>= 8;
    y0 >>= 8;
    x1 = (x1 >> 8) + 1;
    y1 = (y1 >> 8) + 1;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    for (let y = y0; y <= y1; y++) {
      const vy = y * 256 + 128 - oy;
      for (let x = x0; x <= x1; x++) {
        const vx = x * 256 + 128 - ox;
        const al = (vx * ux + vy * uy) >> 8;
        if (al <= 0 || al >= RQ) continue;
        const pe = abs(vx * uy - vy * ux) >> 8;
        const wd = ((al * spr) >> 8) + 192;
        if (pe >= wd) continue;
        LT[y * W + x] += (I * FALL[tdiv(al * 256, RQ)] * EDGE[tdiv(pe * 256, wd)]) >> 16;
      }
    }
  }
  // the yard lamps' pools: an oval on the ground below the lamp, seen across the valley, and a
  // little light on the wall above it
  for (let j = 0; j < s.ny; j++) {
    const v = s.YL[j];
    if (v <= 0) continue;
    const lx = s.YX[j], ly = s.YY[j];
    for (let dy = -2; dy <= 5; dy++) {
      const y = ly + dy;
      if (y < 0 || y >= H) continue;
      for (let dx = -9; dx <= 9; dx++) {
        const x = lx + dx, q = 20 * dx * dx + 64 * (dy - 1) * (dy - 1);
        if (x < 0 || x >= W || q >= 1620) continue;
        const e = ((1620 - q) * v) >> 10;
        LB[y * W + x] += dy < 0 ? e >> 2 : e;
      }
    }
  }
  // the sky, the slope and the road under the dusk and the lamps
  for (let y = 0; y < H; y++) {
    const shade = 256 - ((y * 96) >> 7);
    const ar = (amr * shade) >> 8, ag = (amg * shade) >> 8, ab = (amb * shade) >> 8;
    const t = y > 20 ? 256 : (y * 256) / 20 | 0;
    const sr = str + (((shr - str) * t) >> 8), sg = stg + (((shg - stg) * t) >> 8), sb = stb + (((shb - stb) * t) >> 8);
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3;
      const k = KIND[p];
      if (k === 3) {
        FB[o] = sr;
        FB[o + 1] = sg;
        FB[o + 2] = sb;
        continue;
      }
      let l = LB[p], m = LC[p];
      if (k === 2) (l *= 3), (m *= 3);
      // the asphalt gives back more of the sky than the trees do
      const sk = k === 1 ? 3 : 2;
      FB[o] = (ALB[o] * (((ar * sk) >> 1) + ((l * BC[0] + m * BL[0]) >> 8))) >> 8;
      FB[o + 1] = (ALB[o + 1] * (((ag * sk) >> 1) + ((l * BC[1] + m * BL[1]) >> 8))) >> 8;
      FB[o + 2] = (ALB[o + 2] * (((ab * sk) >> 1) + ((l * BC[2] + m * BL[2]) >> 8))) >> 8;
    }
  }
  // the yard lamps themselves, and lit windows
  for (let j = 0; j < s.ny; j++) {
    const v = s.YL[j];
    if (v > 0) add(s, s.YX[j], s.YY[j], (255 * v) >> 8, (206 * v) >> 8, (130 * v) >> 8);
  }
  for (let w = 0; w < s.nw; w++) {
    const v = s.WL[w];
    if (v <= 0) continue;
    add(s, s.WX[w], s.WY[w], (250 * v) >> 8, (176 * v) >> 8, (84 * v) >> 8);
  }
  // the vehicles: paint, head lamps and a glow ahead, tail lamps that brighten on the brake
  const bod = at3(A_BOD, k1);
  for (let c = 0; c < NCAR; c++) {
    if (!s.CA[c]) continue;
    place(s, c, P);
    const x = P[0], y = P[1], ux = P[2], uy = P[3];
    const lorry = s.CT[c];
    const C = PAINT[s.CP[c]];
    const hx = (x + ux + 128) >> 8, hy = (y + uy + 128) >> 8;
    const len = lorry ? 3 : 1;
    for (let k = 0; k <= len; k++) {
      const bx = (x - ((ux * k * 5) >> 2) + 128) >> 8, by = (y - ((uy * k * 5) >> 2) + 128) >> 8;
      const amb2 = ((amr + amg + amb) * bod) >> 10;
      if (lorry) put(s, bx, by, (60 * amb2) >> 8, (64 * amb2) >> 8, (60 * amb2) >> 8);
      else put(s, bx, by, (C[0] * amb2) >> 8, (C[1] * amb2) >> 8, (C[2] * amb2) >> 8);
    }
    if (lorry) {
      const mx = (x - ((ux * 5) >> 2) + 128) >> 8, my = (y - ((uy * 5) >> 2) + 128) >> 8;
      add(s, mx, my, 230, 120, 10);
    }
    const tq = ((len + 1) * 5) >> 2;
    const tx = (x - ux * tq + 128) >> 8, ty = (y - uy * tq + 128) >> 8;
    const br = s.CB[c];
    put(s, tx, ty, 120 + ((135 * br) >> 8), 6 + ((20 * br) >> 8), 4);
    if (br > 128) {
      add(s, tx + 1, ty, 40, 0, 0);
      add(s, tx - 1, ty, 40, 0, 0);
      add(s, tx, ty + 1, 40, 0, 0);
      add(s, tx, ty - 1, 40, 0, 0);
    }
    const K = s.CK[c] ? BL : BC;
    put(s, hx, hy, 255, 240 + (s.CK[c] * 8), 200 + (s.CK[c] * 55));
    const g = 60 + ((rh * 2 * (256 - s.CD[c])) >> 8);
    const gr = (g * K[0]) >> 8, gg = (g * K[1]) >> 8, gb = (g * K[2]) >> 8;
    add(s, hx + 1, hy, gr, gg, gb);
    add(s, hx - 1, hy, gr, gg, gb);
    add(s, hx, hy + 1, gr, gg, gb);
    add(s, hx, hy - 1, gr, gg, gb);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, c8(FB[o]), c8(FB[o + 1]), c8(FB[o + 2]));
    }
}
