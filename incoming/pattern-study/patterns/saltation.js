// ===== Patternflow pattern =====
// Title:   Saltation
// Family:  saltation
// Idea:    Every grain the wind lifts knocks more loose where it lands, so blown sand runs over damp ground in snaking streamers that grow along the wind, surge with each gust and die back from upwind when their streak of wind gives out, and whatever a streamer can no longer carry it drops in tails behind the stones.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 587; saltation and its splash feedback after R. A. Bagnold, The Physics of Blown Sand and Desert Dunes (1941)
// Round:   587
// ===============================
// @matrix 64x128
// @knobs Wet=-1..1, Stones=0..4, Gust=-1..1, Veer=-1..1
//
// Knob 1: Wet. How damp the ground is. At -1 it is dry sand itself, so every gust lifts a sheet off the whole floor and the streamers run as brighter braids in a moving carpet over marching ripples. At the opening the floor is damp and dark: the sand comes off the dry dune foot at the top and crosses it in streamers. Towards 1 it is soaked and glossy with the sky and a landing grain sticks more often than it bounces, so the streamers thin to wisps that die a few hands below the dune, reach further only while a gust surges, and leave the stones below them bare.
// Knob 2: Stones. How many stones lie on the floor: none, 6, 12 at the opening, 24 or 48. A streamer that runs over a stone loses its wind in the stone's lee and drops sand there, so a stone that streamers cross grows a pale tail that points downwind, and a streamer that has crossed one runs thin for a while below it.
// Knob 3: Gust. The wind. At -1 a steady breeze that keeps a few thin streamers. At the opening it gusts: each gust runs down the floor as a surge that thickens every streamer in turn. At 1 a gale, sixteen streamers and a sheet between them, and the stones' tails are torn away as fast as they form.
// Knob 4: Veer. How much the wind swings. At -1 it holds its line and the streamers run nearly straight down. At the opening it wanders a little. At 1 it swings through sixty degrees and the streamers snake hard, so the tails behind the stones fan out and cross.
//
// The floor. Seen from above: a ribbon of dry dune foot along the top edge, with ripples across the
// wind, and below it damp sand that keeps a faint sheen of the sky, drifting as the sky does. The
// wind blows down the panel. It comes in gusts that run downwind at about 45 LEDs a second, so a
// surge reaches the bottom more than two seconds after it leaves the dune.
//
// A streamer. Near the ground the wind runs in streaks, and a streak carries sand where a grain that
// lands knocks up more than one: from a few grains at the dune the flux grows along the streak until
// it carries what the streak can hold, and it holds less where the gust has passed or a stone shelters
// it. What it cannot carry it drops. On the open floor the next gust takes it on; behind a stone it
// settles into the stone's tail, and a tail no streamer feeds shrinks back to a stub over a quarter of
// a minute. Each streamer snakes as the streak does, two waves running down it. Every streak has its
// own strength, drifts across the floor and gives out after a quarter to three quarters of a minute:
// its streamer dies back from the dune down, the last of its sand running on off the floor, and
// another comes up where the gap between the others is widest and grows down from the dune. The grains
// in flight catch the low sun, so a streamer is a gold ribbon with glints running down it.
//
// Now and then a dust devil crosses: a small whirl that sucks up the tails of the stones it passes and
// spins the sand round before it wanders off the floor.
//
// The device twin, saltation.h, draws the same frames: every number is an integer, the sine table is
// Bhaskara's approximation built from integers, the glints come from an integer hash, and the random
// generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NL = 16; // streaks at most
const NS = 48; // stones at most
const ND = 40; // grains in a dust devil
const STONES = [0, 6, 12, 24, 48];
const WARM = 900; // ticks run before the first frame
const CQ = 341; // a gust takes CQ/256 ticks to go down a row (45 LEDs a second)
const VG = 300; // the glints run down VG/256 rows a tick
const DIE = 170; // ticks for the last sand of a dead streak to run off the floor, (127 * CQ) >> 8 and one
// at each knob's -1, 0 and 1
const ACT = [6, 10, 16]; // streaks in play, by Gust
const BASE = [100, 160, 220]; // the wind between gusts, of 256, by Gust
const GAMP = [30, 130, 160]; // a gust's peak above it, by Gust
const GGAP = [240, 150, 70]; // ticks between gusts, the least, by Gust
const AGR = [52, 40, 22]; // splash growth per row, by Wet
const LOSS = [0, 2, 9]; // what a wet floor takes from a streamer per row, of 256, by Wet
const DROP = [40, 64, 120]; // how much of what is too much falls to the floor per row, by Wet
const FEED = [48, 32, 12]; // what the thin sand between the streamers gives each tail a tick, of 256 of the wind, by Wet
const SNAKE = [60, 256, 520]; // the waves' size, by Veer
const SWING = [0, 1400, 5400]; // how far the wind swings, a 16-bit angle, by Veer

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
// a 16-bit angle, 65536 a turn
const sinF = (a) => SN[(a >> 4) & 4095];

// a streamer's section, falling from 252 at its middle to 0 at u = 255
// zero past 255, so the edge of a streamer needs no test: a streak is at least 26 sixteenths
// wide, so no LED it reaches lies past 438
const PROF = new Int32Array(512);
for (let u = 0; u < 256; u++) PROF[u] = ((255 - u) * (255 - u) * (255 - u)) >> 16;
// 65536 * 64 over a half width squared, the half width in sixteenths of an LED
const INVW = new Int32Array(160);
for (let i = 1; i < 160; i++) INVW[i] = Math.floor(16777216 / (i * i));
// how bright a streamer's sand is: the square root of its flux, so a thin one still shows and a gust does not blind
const FQ = new Int32Array(2048);
for (let i = 0, r = 0; i < 2048; i++) {
  while ((r + 1) * (r + 1) <= i * 256) r++;
  FQ[i] = r;
}
// what goes to the panel, a soft knee from 176 up
const TM = new Uint8Array(1024);
for (let v = 0; v < 1024; v++) TM[v] = v < 176 ? v : 176 + (((v - 176) * 79) / (v - 176 + 79) | 0);

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);
// a glint's brightness at a grain cell is an integer hash of its column and its row, 0..255,
// and a grain's light comes from it: most catch a little, one in eleven flashes
const GT = new Int32Array(256);
for (let g = 0; g < 256; g++) GT[g] = 176 + (g > 232 ? 300 : g >> 2);

// a value at a knob from its three settings, at -1, 0 and 1
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

function newState() {
  return {
    init: 0, acc: 0, T: 0, rs: 1,
    wv: 0, ni: 2, gv: 0, vv: 15,
    // streaks
    LA: new Int32Array(NL), LT: new Int32Array(NL), LX: new Int32Array(NL), LV: new Int32Array(NL),
    LP1: new Int32Array(NL), LP2: new Int32Array(NL), LK1: new Int32Array(NL), LK2: new Int32Array(NL),
    LW1: new Int32Array(NL), LW2: new Int32Array(NL), LA1: new Int32Array(NL), LA2: new Int32Array(NL),
    LWD: new Int32Array(NL), LL: new Int32Array(NL), LQ: new Int32Array(NL),
    // each streak's strength over the last 256 ticks: a row feels the strength it had when the sand there left the dune
    LH: new Uint8Array(NL * 256),
    FL: new Int16Array(NL * H), XC: new Int16Array(NL * H),
    // stones
    SX: new Int32Array(NS), SY: new Int32Array(NS), SR: new Int32Array(NS), ns: 0,
    // the sand each stone holds in its lee
    SL: new Int32Array(NS),
    // the gust that left the dune each of the last 256 ticks
    GB: new Int32Array(256), GY: new Int32Array(H), GI: new Int32Array(H),
    gp: 0, gt: 60, ang: 0, ws: 0,
    // the sky's sheen on the damp floor drifts at speeds that wander, so it never lines up the same way twice
    sp1: 0, sp2: 0, sv1: 23, sv2: 17,
    // the dust devil
    dt: 5400, da: 0, dx: 0, dy: 0, dvx: 0, dvy: 0, dage: 0, dlife: 0,
    DA: new Int32Array(ND), DRR: new Int32Array(ND), DW: new Int32Array(ND),
    // the dune foot along the top, a row per column
    FOOT: new Int32Array(W),
    // the stones' shelter, the stone whose lee each LED is in, and the tails drawn from their sand
    LEE: new Uint8Array(W * H), LID: new Uint8Array(W * H), TL: new Uint8Array(W * H),
    // the stones as drawn, which only change when the knob does: a face's weight and half its light,
    // or a shadow's darkening with no weight
    SK: new Uint8Array(W * H), SV: new Uint8Array(W * H),
    // the dust devil's light along a row, and its grains this frame
    R0: new Int32Array(W), R1: new Int32Array(W), R2: new Int32Array(W), DPX: new Int32Array(ND), DPY: new Int32Array(ND),
    FX: new Int32Array(W),
    // the sheen's part that changes along a row, the same down every row of a frame
    RX: new Int32Array(W), GX: new Int32Array(W), BX: new Int32Array(W), fm: 0,
  };
}

function spawnLane(s, i) {
  // a new streak comes up where the gap between the others is widest
  let best = 0, bx = 0;
  for (let c = 0; c < 4; c++) {
    const x = -2048 + rndi(s, 20480);
    let near = 1 << 30;
    for (let j = 0; j < NL; j++) {
      if (j === i || s.LA[j] === 0) continue;
      const d = x > s.LX[j] ? x - s.LX[j] : s.LX[j] - x;
      if (d < near) near = d;
    }
    if (near > best) {
      best = near;
      bx = x;
    }
  }
  s.LX[i] = bx;
  s.LV[i] = rndi(s, 9) - 4;
  s.LT[i] = 110 + rndi(s, 147);
  s.LL[i] = 900 + rndi(s, 1800);
  s.LP1[i] = rndi(s, 65536);
  s.LP2[i] = rndi(s, 65536);
  s.LK1[i] = 700 + rndi(s, 900); // a wave 40 to 90 rows long
  s.LK2[i] = 2600 + rndi(s, 2600); // and one 12 to 25
  s.LW1[i] = 180 + rndi(s, 240);
  s.LW2[i] = 900 + rndi(s, 900);
  s.LA1[i] = 400 + rndi(s, 1000); // 1.6 to 5.5 LEDs
  s.LA2[i] = 120 + rndi(s, 260);
  s.LWD[i] = 26 + rndi(s, 18); // a half width of 1.6 to 2.7 LEDs, in sixteenths
}

function placeStones(s, n) {
  s.ns = n;
  for (let i = 0; i < NS; i++) {
    s.SX[i] = 768 + rndi(s, 15360);
    s.SY[i] = 6400 + rndi(s, 24064);
    s.SR[i] = 480 + rndi(s, 560);
  }
}

// the stones' shelter, 255 in the open, less over a stone and least at the end of its lee,
// and each stone's tail: as long as its lee, brightest at the stone and down its middle
function shelter(s) {
  const LEE = s.LEE, LID = s.LID, TL = s.TL, FOOT = s.FOOT;
  // how dry the sand lies at each LED: a dry floor when Wet is turned down, the dune foot, the tails
  const dry0 = s.wv < 0 ? (s.wv < -255 ? 255 : -s.wv) : 0;
  LEE.fill(255);
  TL.fill(dry0);
  for (let y = 0; y < s.fm + 2; y++) {
    for (let x = 0, p = y * W; x < W; x++, p++) {
      const fo = y < FOOT[x] ? 255 : y < FOOT[x] + 2 ? 140 : 0;
      if (fo > TL[p]) TL[p] = fo;
    }
  }
  for (let i = 0; i < s.ns; i++) {
    const cx = s.SX[i], cy = s.SY[i], r = s.SR[i];
    let load = s.SL[i] >> 7;
    if (load > 256) load = 256;
    const len = (r * 8) >> 8; // the lee runs eight radii downwind
    // the tail, in 256ths of a row from the stone's middle: past the stone it reaches as far down the
    // lee as the stone's sand goes, the whole lee once the stone holds its fill
    const tlen = r + (((len * 256 - r) * load) >> 8);
    const y0 = (cy - r) >> 8;
    for (let k = 0; k <= len + (r >> 8) + 1; k++) {
      const y = y0 + k;
      if (y < 0 || y >= H) continue;
      const dy = y * 256 + 128 - cy;
      // where the lee's middle has moved with the wind
      const mx = cx + (dy > 0 ? (dy * s.ws) >> 8 : 0);
      let hw, v;
      if (dy < 0) {
        // the grains hop over the stone
        hw = r;
        v = 200;
      } else {
        // the lee leaves the stone at its widest, so stone and tail make one teardrop
        const back = dy;
        const L = len * 256;
        hw = r - ((r * back) / L | 0);
        if (hw <= 0) continue;
        // the wind weakens along a narrowing tongue, so a streamer that runs down it drops sand all the way
        v = 230 - ((226 * back) / L | 0);
      }
      const x0 = (mx - hw) >> 8, x1 = (mx + hw) >> 8;
      // the tail: as wide as the stone where it leaves it and narrowing to a point, solid sand down its
      // middle and fading over its last third
      let th = 0, tv = 0, invt = 0;
      if (dy >= 0 && dy < tlen) {
        th = dy <= r ? r : ((r * (tlen - dy)) / (tlen - r)) | 0;
        if (th < 1) th = 1;
        tv = (((tlen - dy) * 768) / tlen) | 0;
        if (tv > 256) tv = 256;
        invt = (16777216 / (th * th)) | 0;
      }
      for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const p = y * W + x;
        if (v < LEE[p]) {
          LEE[p] = v;
          LID[p] = i;
        }
        if (tv > 0) {
          const ax = x * 256 + 128 - mx;
          if (ax < th && ax > -th) {
            let t = (tv * (256 - ((((ax * ax) >> 8) * invt) >> 8))) >> 7;
            if (t > 255) t = 255;
            if (t > TL[p]) TL[p] = t;
          }
        }
      }
    }
  }
}

// the stones, lit by the low sun from the upper left, each throwing a long shadow to the lower right
function stoneMap(s) {
  const SK = s.SK, SV = s.SV;
  SK.fill(0);
  SV.fill(0);
  for (let i = 0; i < s.ns; i++) {
    const cx = s.SX[i], cy = s.SY[i], r = s.SR[i];
    const rr = (r * r) >> 8;
    const sl = (r * 5) >> 1; // the shadow runs two and a half radii past the stone's middle
    const reach = (sl * 181) >> 8; // which is this far across and down
    for (let y = (cy - r) >> 8; y <= (cy + r + reach + 256) >> 8; y++) {
      if (y < 0 || y >= H) continue;
      const dy = y * 256 + 128 - cy;
      for (let x = (cx - r) >> 8; x <= (cx + r + reach + 256) >> 8; x++) {
        if (x < 0 || x >= W) continue;
        const p = y * W + x;
        const dx = x * 256 + 128 - cx;
        const d2 = (dx * dx + dy * dy) >> 8;
        if (d2 < rr + 96) {
          // the face: lighter toward the sun, its edge blended into the floor
          const lit = 256 - (((dx + dy) * 128) / r | 0);
          let k = rr + 96 - d2;
          k = k > 192 ? 255 : (k * 4) / 3 | 0;
          if (k < 1) k = 1;
          SK[p] = k;
          SV[p] = lit >> 1;
        } else if (SK[p] === 0) {
          // the shadow: within a radius of the line from the stone's middle to the lower right,
          // darkest at the stone and paler toward its end; two shadows darken each other
          const t = ((dx + dy) * 181) >> 8;
          if (t <= 0) continue;
          const q = ((dx - dy) * 181) >> 8;
          const e = t > sl ? t - sl : 0;
          if (((q * q + e * e) >> 8) < rr) {
            const sh = 96 + ((128 * t) / (sl + r) | 0);
            SV[p] = SV[p] ? (SV[p] * sh) >> 8 : sh;
          }
        }
      }
    }
  }
}

function gustTick(s) {
  const g = s.gv;
  // a gust rises in a few ticks and decays over a second or two
  if (--s.gt <= 0) {
    s.gt = at3(GGAP, g) + rndi(s, 2 * at3(GGAP, g));
    const a = at3(GAMP, g);
    const peak = (a >> 1) + rndi(s, a);
    if (peak > s.gp) s.gp = peak;
  }
  s.gp -= (s.gp >> 6) + 1;
  if (s.gp < 0) s.gp = 0;
  const base = at3(BASE, g);
  // two slow swells under the gusts
  const sw = (sinF(Math.imul(s.T, 37)) + sinF(Math.imul(s.T, 23) + 20000)) >> 10;
  let v = base + s.gp + sw;
  if (v < 0) v = 0;
  s.GB[s.T & 255] = v;
}

function windTick(s) {
  // the wind swings on two slow waves, 97 and 41 seconds long
  const sw = at3(SWING, s.vv);
  s.ang = (sw * (sinF(Math.imul(s.T, 11)) + (sinF(Math.imul(s.T, 26) + 9000) >> 1))) >> 14;
  // how far the wind carries sand sideways per row, in 1/256 LED
  s.ws = sinF(s.ang) >> 6;
}

function devilTick(s) {
  if (!s.da) {
    if (--s.dt > 0) return;
    s.da = 1;
    s.dage = 0;
    s.dlife = 300 + rndi(s, 240);
    const side = rndi(s, 2);
    s.dx = side ? -1024 : 17408;
    s.dy = 5120 + rndi(s, 20480);
    s.dvx = (side ? 1 : -1) * (40 + rndi(s, 30));
    s.dvy = 20 + rndi(s, 40);
    for (let i = 0; i < ND; i++) {
      s.DA[i] = rndi(s, 65536);
      s.DRR[i] = 40 + rndi(s, 216);
      s.DW[i] = 1500 + rndi(s, 1500);
    }
    return;
  }
  s.dage++;
  s.dx += s.dvx;
  s.dy += s.dvy;
  for (let i = 0; i < ND; i++) s.DA[i] = (s.DA[i] + s.DW[i] + ((s.DW[i] * (256 - s.DRR[i])) >> 8)) & 65535;
  // it sucks up the sand behind any stone it passes
  for (let i = 0; i < s.ns; i++) {
    const ex = s.SX[i] - s.dx, ey = s.SY[i] - s.dy;
    if (ex > -1280 && ex < 1280 && ey > -1280 && ey < 2560) s.SL[i] -= s.SL[i] >> 4;
  }
  if (s.dage >= s.dlife || s.dx < -2048 || s.dx > 18432 || s.dy > 34816) {
    s.da = 0;
    s.dt = at3([9000, 5400, 3000], s.gv) + rndi(s, 5400);
  }
}

// one streak's flux, row by row from the dune down
function lane(s, i) {
  const FL = s.FL, XC = s.XC, LEE = s.LEE, LID = s.LID, SL = s.SL, GY = s.GY, GI = s.GI, FOOT = s.FOOT, LH = s.LH;
  const o = i * H, hb = i * 256;
  if (s.LA[i] <= 0 && s.LQ[i] > DIE) {
    for (let y = 0; y < H; y++) FL[o + y] = 0;
    return;
  }
  const sn = at3(SNAKE, s.vv);
  const a1 = (s.LA1[i] * sn) >> 8, a2 = (s.LA2[i] * sn) >> 8;
  const agr = at3(AGR, s.wv), loss = at3(LOSS, s.wv), drop = at3(DROP, s.wv);
  const dry0 = s.wv < 0 ? -s.wv : 0;
  const wet = s.wv > 0 ? s.wv : 0; // a wet floor takes up to a grain more a row, so a thin streamer dies there
  let f = 0;
  let p1 = s.LP1[i], p2 = s.LP2[i];
  const k1 = s.LK1[i], k2 = s.LK2[i];
  for (let y = 0; y < H; y++) {
    let xc = s.LX[i] + ((a1 * sinF(p1)) >> 14) + ((a2 * sinF(p2)) >> 14) + (((y - 64) * s.ws));
    p1 += k1;
    p2 += k2;
    if (xc < -4096) xc = -4096;
    if (xc > 20480) xc = 20480;
    XC[o + y] = xc >> 2; // a quarter of the precision fits 16 bits
    const xi = xc >> 8;
    if (xi < 0 || xi >= W) {
      // off the floor the streak keeps what it carries
      FL[o + y] = f;
      continue;
    }
    const p = y * W + xi;
    const la = LH[hb + GI[y]];
    const cap = (((GY[y] * la) >> 8) * LEE[p]) >> 8;
    const dry = y < FOOT[xi] ? 256 : dry0;
    // a grain that lands knocks up more
    f += (((agr * f) >> 8) * (cap - f)) >> 8;
    // dry sand under it gives grains to the wind
    f += (cap * dry) >> 12;
    f -= (f * loss + wet) >> 8;
    if (f > cap) {
      const ex = ((f - cap) * drop) >> 8;
      f -= ex;
      // in a stone's lee it settles into the stone's tail; on the open floor the next gust takes it on
      if (LEE[p] < 255) {
        const j = LID[p];
        SL[j] += ex << 1;
        if (SL[j] > 65535) SL[j] = 65535;
      }
    }
    if (f < 0) f = 0;
    if (f > 4000) f = 4000;
    FL[o + y] = f;
  }
}

function tick(s) {
  s.T++;
  s.sp1 = (s.sp1 + s.sv1) & 65535;
  s.sp2 = (s.sp2 + s.sv2) & 65535;
  if ((s.T & 63) === 0) {
    s.sv1 += rndi(s, 7) - 3;
    s.sv1 = s.sv1 < 8 ? 8 : s.sv1 > 40 ? 40 : s.sv1;
    s.sv2 += rndi(s, 7) - 3;
    s.sv2 = s.sv2 < 6 ? 6 : s.sv2 > 32 ? 32 : s.sv2;
  }
  gustTick(s);
  windTick(s);
  // the gust at each row left the dune y * CQ / 256 ticks ago
  for (let y = 0; y < H; y++) {
    s.GI[y] = (s.T - ((y * CQ) >> 8)) & 255;
    s.GY[y] = s.GB[s.GI[y]];
  }
  if ((s.T & 7) === 0) shelter(s);
  const act = at3(ACT, s.gv);
  for (let i = 0; i < NL; i++) {
    if (i >= act || s.LL[i] <= 0) s.LT[i] = 0;
    else s.LL[i]--;
    // a streak comes up slowly and dies in a few ticks, from the dune down
    if (s.LA[i] < s.LT[i]) s.LA[i] = s.LA[i] + 2 > s.LT[i] ? s.LT[i] : s.LA[i] + 2;
    else if (s.LA[i] > s.LT[i]) s.LA[i] = s.LA[i] - 8 < s.LT[i] ? s.LT[i] : s.LA[i] - 8;
    if (s.LA[i] === 0) s.LQ[i]++;
    else s.LQ[i] = 0;
    // and a new one comes up once the last of the old one's sand has run off the floor
    if (s.LA[i] === 0 && s.LT[i] === 0 && s.LQ[i] > DIE && i < act) spawnLane(s, i);
    s.LH[i * 256 + (s.T & 255)] = s.LA[i] > 255 ? 255 : s.LA[i];
    // the streak drifts across and its waves run downwind
    s.LX[i] += s.LV[i];
    if (s.LX[i] < -2048 || s.LX[i] > 18432) s.LV[i] = -s.LV[i];
    if ((s.T & 255) === (i << 4)) s.LV[i] = rndi(s, 9) - 4;
    s.LP1[i] -= s.LW1[i];
    s.LP2[i] -= s.LW2[i];
    // the sand is walked down the floor every other tick, thirty times a second
    if ((s.T & 1) === 0) lane(s, i);
  }
  devilTick(s);
  // the thin sand that moves between the streamers keeps every tail a stub, and what a streamer
  // left blows away over a quarter of a minute
  const feed = at3(FEED, s.wv);
  for (let i = 0; i < NS; i++) {
    if (i < s.ns) {
      const y = s.SY[i] >> 8;
      s.SL[i] += (s.GY[y < 0 ? 0 : y >= H ? H - 1 : y] * feed) >> 8;
    }
    s.SL[i] -= (s.SL[i] >> 9) + (s.SL[i] > 0 ? 1 : 0);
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
  s.wv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.gv = cl(kv[2], -256, 256);
  s.vv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.ni = ni;
    placeStones(s, STONES[ni]);
    // the dune foot wanders between rows 6 and 15
    let f = 2560, fv = 0;
    for (let x = 0; x < W; x++) {
      fv += rndi(s, 97) - 48;
      if (fv > 120) fv = 120;
      if (fv < -120) fv = -120;
      f += fv;
      if (f < 1536) {
        f = 1536;
        fv = -fv;
      }
      if (f > 3840) {
        f = 3840;
        fv = -fv;
      }
      s.FOOT[x] = f >> 8;
      if (s.FOOT[x] > s.fm) s.fm = s.FOOT[x];
    }
    for (let i = 0; i < NL; i++) {
      spawnLane(s, i);
      s.LA[i] = s.LT[i];
      s.LL[i] = rndi(s, 2400) + 300;
    }
    s.sp1 = rndi(s, 65536);
    s.sp2 = rndi(s, 65536);
    s.T = rndi(s, 4096) + 256;
    s.gt = 20;
    s.dt = 3600 + rndi(s, 5400);
    windTick(s);
    shelter(s);
    stoneMap(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (ni !== s.ni) {
    // the stones are the same stones, more or fewer of them
    s.ni = ni;
    s.ns = STONES[ni];
    shelter(s);
    stoneMap(s);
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
// the damp floor, the dry sand and the sand in flight, each at Wet -1, 0 and 1
const FLR = [104, 30, 20], FLG = [84, 36, 26], FLB = [60, 48, 40];
const SHR = [6, 12, 26], SHG = [6, 16, 34], SHB = [6, 22, 46]; // the sky's sheen at its brightest
const DSR = 172, DSG = 148, DSB = 114; // dry sand in the low sun
const WSR = 96, WSG = 76, WSB = 54; // sand dropped on a soaked floor
const AIR = [300, 236, 150]; // sand in flight, per 256 of flux

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FX = s.FX, TL = s.TL, FL = s.FL, XC = s.XC, RX = s.RX, GX = s.GX, BX = s.BX;
  const R0 = s.R0, R1 = s.R1, R2 = s.R2, DPX = s.DPX, DPY = s.DPY, SK = s.SK, SV = s.SV;
  const wv = s.wv;
  const fr = at3(FLR, wv), fg = at3(FLG, wv), fb = at3(FLB, wv);
  const hr = at3(SHR, wv), hg = at3(SHG, wv), hb = at3(SHB, wv);
  const wet = wv > 0 ? wv : 0;
  const dr = DSR + (((WSR - DSR) * wet) >> 8), dg = DSG + (((WSG - DSG) * wet) >> 8), db = DSB + (((WSB - DSB) * wet) >> 8);
  const sheet = wv < 0 ? (-wv * at3([20, 34, 60], s.gv)) >> 8 : 0;
  // the ripples run across the wind and creep downwind
  const kry = (14000 * sinF(s.ang + 16384)) >> 14, krx = (14000 * sinF(s.ang)) >> 14;
  const T = s.T;
  // where the dust devil's grains are this frame, round its middle
  let dfade = 0, dy0 = H, dy1 = -1;
  if (s.da) {
    const age = s.dage, life = s.dlife;
    dfade = age < 60 ? age * 4 : life - age < 60 ? (life - age) * 4 : 240;
    const rad = 900 + ((age * 1100) / life | 0);
    for (let i = 0; i < ND; i++) {
      const rr = (rad * s.DRR[i]) >> 8;
      DPX[i] = s.dx + ((rr * sinF(s.DA[i] + 16384)) >> 14);
      DPY[i] = s.dy + ((rr * sinF(s.DA[i])) >> 14);
      const y = DPY[i] >> 8;
      if (y < dy0) dy0 = y;
      if (y + 1 > dy1) dy1 = y + 1;
    }
  }
  // the sky's sheen: bands down the floor, and bands across it that drift at their own pace
  for (let x = 0; x < W; x++) {
    const sx = sinF(x * 1500 + s.sp2) >> 9;
    RX[x] = (hr * sx) >> 6;
    GX[x] = (hg * sx) >> 6;
    BX[x] = (hb * sx) >> 6;
  }
  for (let y = 0; y < H; y++) {
    // the sand in flight along this row, over the sheet a dry floor sends up
    FX.fill((s.GY[y] * sheet) >> 8);
    for (let i = 0; i < NL; i++) {
      const f = FL[i * H + y];
      if (f < 6) continue;
      const xc = XC[i * H + y] << 2;
      let hw = s.LWD[i] + (f >> 3); // sixteenths of an LED
      if (hw > 159) hw = 159;
      const inv = INVW[hw];
      const a = FQ[f > 2047 ? 2047 : f];
      const x0 = (xc - hw * 16) >> 8, x1 = (xc + hw * 16) >> 8;
      for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const dx = (x * 256 + 128 - xc) >> 4;
        const u = (dx * dx * inv) >> 16;
        FX[x] += (PROF[u] * a) >> 8;
      }
    }
    const sh = 32 + (sinF(y * 1100 + s.sp1) >> 9); // the sheen across this row, 0..64
    const rb = fr + ((hr * sh) >> 6), gb = fg + ((hg * sh) >> 6), bb = fb + ((hb * sh) >> 6);
    const ry = y * kry - Math.imul(T, 40);
    const gy = ((y << 8) - Math.imul(T, VG)) >> 8; // the grain cell along this row
    const gh = Math.imul(gy, 19349663);
    // the dust devil's grains on this row, each spread over the two LEDs of the row round it
    const devil = s.da !== 0 && y >= dy0 && y <= dy1;
    if (devil) {
      R0.fill(0);
      R1.fill(0);
      R2.fill(0);
      for (let i = 0; i < ND; i++) {
        const py = DPY[i], y0 = py >> 8;
        if (y !== y0 && y !== y0 + 1) continue;
        const px = DPX[i], x0 = px >> 8;
        const fx = px & 255, fy = py & 255;
        const wy = y === y0 ? 256 - fy : fy;
        for (let kx = 0; kx < 2; kx++) {
          const x = x0 + kx;
          if (x < 0 || x >= W) continue;
          const v = ((((kx ? fx : 256 - fx) * wy) >> 8) * dfade) >> 8;
          R0[x] += (AIR[0] * v) >> 8;
          R1[x] += (AIR[1] * v) >> 8;
          R2[x] += (AIR[2] * v) >> 8;
        }
      }
    }
    let xa = 0; // the column's half of the hash
    for (let x = 0, p = y * W; x < W; x++, p++) {
      // the damp floor with the sky's sheen on it
      let r = rb + RX[x], g = gb + GX[x], b = bb + BX[x];
      // dry sand over it: the dune foot, the stones' tails or a dry floor
      const dv = TL[p];
      if (dv > 0) {
        const rip = 224 + (sinF(ry + x * krx) >> 9);
        r += ((((dr * rip) >> 8) - r) * dv) >> 8;
        g += ((((dg * rip) >> 8) - g) * dv) >> 8;
        b += ((((db * rip) >> 8) - b) * dv) >> 8;
      }
      // the sand in flight, with glints running down it
      const k = (FX[x] * GT[Math.imul(xa ^ gh, 0x27d4eb2d) >>> 24]) >> 8;
      xa = (xa + 73856093) | 0;
      r += (AIR[0] * k) >> 8;
      g += (AIR[1] * k) >> 8;
      b += (AIR[2] * k) >> 8;
      // a stone's face or shadow
      const sv = SV[p];
      if (sv) {
        const sk = SK[p];
        if (sk) {
          const w = sk === 255 ? 256 : sk, lv = sv << 1;
          r += ((((96 * lv) >> 8) - r) * w) >> 8;
          g += ((((90 * lv) >> 8) - g) * w) >> 8;
          b += ((((84 * lv) >> 8) - b) * w) >> 8;
        } else {
          r = (r * sv) >> 8;
          g = (g * sv) >> 8;
          b = (b * sv) >> 8;
        }
      }
      if (devil) {
        r += R0[x];
        g += R1[x];
        b += R2[x];
      }
      display.setPixel(x, y, TM[r > 1023 ? 1023 : r], TM[g > 1023 ? 1023 : g], TM[b > 1023 ? 1023 : b]);
    }
  }
}
