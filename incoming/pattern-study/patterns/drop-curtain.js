// ===== Patternflow pattern =====
// Title:   Drop Curtain
// Family:  watercurtain
// Idea:    A bar of valves prints pictures into a falling curtain of water, one row of drops at a time, and because every row has been falling for a different time the picture stretches as it falls, so the valves print it squeezed ahead of time and it reads true at only one height on its way down to the lit basin.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the digital water curtain, a row of solenoid valves that drops water by a bitmap (Julius Popp's bit.fall prints words this way), from memory; original code, pattern round 576
// Round:   576
// ===============================
// @matrix 64x128
// @knobs Aim=-1..1, Valves=0..4, Wind=-1..1, Shutter=-1..1
//
// Knob 1: Aim. The height at which a printed picture reads true, where a flat beam from a side lamp crosses the curtain so the picture brightens there. At -1 just under the valves, so every picture leaves the bar at its own shape and is pulled ever longer all the way down; in the middle, the opening, halfway down; at 1 just over the basin, so a picture leaves the bar as a thin squeezed band that opens out as it falls and comes right only as it lands.
// Knob 2: Valves. How many valves the bar holds: 8 heavy jets at 0, 16 at 1, 21 at 2 (the opening), 32 fine threads at 3 and 64 at 4, where the water falls as one sheet and the pictures are smooth.
// Knob 3: Wind. Still air in the middle. Toward either end a wind from that side grows and gusts, so the curtain bows out by up to 18 LED at the basin, pictures lean and each jet sways on its own.
// Knob 4: Shutter. How long the light is held on the falling water. At -1 the lamps are a strobe that flashes as each row of valves opens, so the falling water stands still as beads, a held valve's jet a column of beads drawing apart as they speed up; toward the middle each flash grows a tail, and from the middle on the light is steady, jets run unbroken and single drops draw streaks that grow with their speed, a quarter of the curtain long at 1.
//
// The curtain. The valves are a bar along the top of the panel. Every 1/30 s each valve is
// open or shut, and an open valve lets go of a drop. A drop falls 110 LED to the basin in
// 2.4 s, gathering speed all the way, so drops let go at an even pace sit close together under
// the bar and far apart above the basin. A picture printed one row a tick would leave the bar
// at its own shape and arrive pulled out to three times its height. The controller instead
// lets the rows go at the pace that brings them to the Aim height evenly spaced at the same
// moment: the bottom row first, the next ones faster and faster. So a ring is flat when it
// leaves the bar, round as it passes the Aim height and a tall oval as it lands. A side lamp
// lights a band of the curtain at that height, and the pictures flare as they cross it.
//
// The program never repeats. It runs in sections: pictures of drops in clear air, pictures cut
// as holes out of a full sheet, and sweeps where the open valve runs along the bar so the water
// writes curves that bend as they fall. Now and then the whole bar opens at once for a second
// and a half before holes are cut into the sheet, and now and then a valve sticks open,
// letting down one unbroken thread, or sticks shut for a while.
//
// The light. Two lamps under the water of the basin light the curtain from below, so the
// drops brighten as they fall. Their colours turn once in about four and a half minutes, a
// changing distance apart on the colour wheel, and the lamps wander a little along the floor.
// Each drop that lands throws up a little spray, rings the water and feeds a mist that glows
// over the basin, thicker and thinner over about three minutes, and the ripples it sends
// along the surface shake the lamps' light.
//
// The device twin, drop-curtain.h, draws the same frames: every number is an integer, every
// random draw comes from one xorshift seeded by two 32-bit draws, and nothing in the frame
// loop calls libm.

const W = 64;
const H = 128;
const TICK_US = 33333;       // the valves are clocked at 30 Hz
const Y0 = 4;                // the row the drops leave the valves at
const YB = 114;              // the basin's surface
const FALL = 72;             // ticks a drop takes to fall from Y0 to YB
const NA = 84;               // ticks of history: the fall and the spray after it
const PREWARM = 330;         // 11 s of ticks before the first frame
const SP = [8, 4, 3, 2, 1];  // valve spacing for each Valves stop
const JW = [3, 2, 2, 1, 1];  // jet width
const MIST_TOP = 18;         // the mist rises this far over the basin
const GLOW_TOP = 50;         // the lamps' glow in the air fades out by this row
const BAR = [38, 58, 40, 18]; // the valve bar's rows, top to the nozzles
const HUE_RATE = 50;         // the lamps' hue turns once in 262 s, Q8 of 1536 a tick

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the height of a drop of age a ticks, Q8: y = Y0 + 110 (a / 72)^2
const YT = new Int32Array(NA + 2);
for (let a = 0; a < NA + 2; a++) YT[a] = (Y0 << 8) + Math.floor((a * a * 28160) / 5184);
// sine, 1024 steps a turn, Q14, Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the lamps' light on the curtain by row, 0..256: dim under the bar, full over the basin
const LR = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const t = y < Y0 ? 0 : y > YB ? 256 : Math.floor(((y - Y0) * 256) / (YB - Y0));
  LR[y] = 84 + ((t * t * 172) >> 16);
}
// mist falloff with height over the basin, MF[0] at the surface
const MF = new Int32Array(MIST_TOP);
for (let i = 0; i < MIST_TOP; i++) {
  const t = MIST_TOP - i;
  MF[i] = Math.floor((t * t * 256) / (MIST_TOP * MIST_TOP));
}
// the faint light the lamps throw up into the air, by row from GLOW_TOP to the basin
const GL = new Int32Array(YB - GLOW_TOP);
for (let y = GLOW_TOP; y < YB; y++) {
  const t = y - GLOW_TOP;
  GL[y - GLOW_TOP] = Math.floor((t * t * 40) / ((YB - GLOW_TOP) * (YB - GLOW_TOP)));
}

function hash(a, b) {
  let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77)) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  return h;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
// a draw in [0, n)
const rn = (s, n) => (rnd(s) >>> 8) % n;

// hue of 1536, saturation and value 0..255, into out at k
function hsv(h, sat, val, out, k) {
  h = ((h % 1536) + 1536) % 1536;
  const i = h >> 8, f = h & 255;
  const p = (val * (255 - sat)) >> 8;
  const q = (val * (255 - ((sat * f) >> 8))) >> 8;
  const t = (val * (255 - ((sat * (255 - f)) >> 8))) >> 8;
  let r, g, b;
  if (i === 0) { r = val; g = t; b = p; }
  else if (i === 1) { r = q; g = val; b = p; }
  else if (i === 2) { r = p; g = val; b = t; }
  else if (i === 3) { r = p; g = q; b = val; }
  else if (i === 4) { r = t; g = p; b = val; }
  else { r = val; g = p; b = q; }
  out[k] = r;
  out[k + 1] = g;
  out[k + 2] = b;
}

function newState() {
  return {
    ready: false,
    rs: 1,
    T: 0,                         // ticks since the start
    acc: 0,
    hist: new Uint8Array(W * NA), // per LED column, per tick slot: 0 none, 1 picture, 2 stray, 3 stuck
    open: new Uint8Array(W),      // the valves open this tick, by column
    F: new Int32Array(NA),        // the wind's push for each tick slot, Q16 LED per tick^2
    DR: new Int32Array(NA + 1),   // a drop's sideways drift by age, Q16 LED, worked out each frame
    wind: 0, gust: 0, gustV: 0,
    wh: new Int32Array(W), wv: new Int32Array(W), // the basin surface, Q8
    foam: new Int32Array(W),
    mist: new Int32Array(W),
    // what the frame shows of the water: each follows its field only past a small step, so a
    // field hovering on a rounding edge does not make its LEDs tremble
    whS: new Int32Array(W), foamS: new Int32Array(W), mistS: new Int32Array(W),
    // the program
    mode: 0, modeLeft: 0, lastMode: -1,
    item: 0, itemT: 0, itemJ: 0, gap: 0,
    kind: 0, neg: 0, cx: 0, cx2: -1, fw: 32, fh: 32, invW: 0, yaQ: 0, amax: 0,
    nd: 0, dp: new Int32Array(3), dv: new Int32Array(3), dw: 3, wk: 0, wt: 0, wth: 0,
    stuckX: -1, stuckOpen: 0, stuckLeft: 0, nextStuck: 0,
    // the lamps
    hue: 0,                       // Q8 of 1536
    pA: 0, pB: 0, pC: 0, pD: 0, pE: 0, // slow drifts of the lamps and the fog, Q8 of a 1024-step turn
    fog: 280,
    lampL: new Int32Array(3), lampR: new Int32Array(3), lxL: 16, lxR: 47,
    CX: new Int32Array(W * 3),
    BM: new Int32Array(H),        // the side beam's light by row
    // knobs, as the tick reads them
    aim: 128, nv: 2, wk3: 256, sh: 256,
    acc16: new Uint16Array(W * H * 3),
  };
}

function knob256(v, lo, hi) {
  const q = Math.floor(v * 256);
  return q < lo ? lo : q > hi ? hi : q;
}

function setKnobs(s, kv) {
  s.aim = (knob256(kv[0], -256, 256) + 256) >> 1;          // 0..256
  let nv = (knob256(kv[1], 0, 1024) + 128) >> 8;
  s.nv = nv > 4 ? 4 : nv;
  s.wk3 = knob256(kv[2], -256, 256) + 256;                  // 0..512, still at 256
  s.sh = knob256(kv[3], -256, 256) + 256;                   // 0..512
}

// the age a drop of this column would need to reach height yQ (Q8): the first a with YT[a] >= yQ
function ageAt(yQ) {
  let a = 0;
  while (a < NA && YT[a] < yQ) a++;
  return a;
}

// is the point (u, v) of the picture, each -256..256 across its box, water?
function shape(kind, u, v) {
  const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
  const r2 = u * u + v * v;
  switch (kind) {
    case 0: return r2 >= 25190 && r2 <= 62915;                       // ring
    case 1: return (r2 >= 40000 && r2 <= 65536) || (r2 >= 5600 && r2 <= 17000); // two rings
    case 2: return au + av >= 168 && au + av <= 256;                  // diamond
    case 3: return r2 <= 59000;                                       // disc
    case 4: return ((((u + 256) * 3) >> 8) + (((v + 256) * 3) >> 8) & 1) === 0; // chequer
    case 5: return ((((v + 256) * 7) >> 9) & 1) === 0;                // bars
    case 6: {                                                         // wave
      const c = (SIN[((u * 3) >> 1) & 1023] * 115) >> 14;
      const d = v - c;
      return d > -60 && d < 60;
    }
    case 7: return ((((v + 512 - ((au * 160) >> 8)) * 3) >> 8) & 1) === 0; // chevrons
    case 8: {                                                         // triangle
      const e = ((v + 230) * 150) >> 8;
      return v > -230 && v < 240 && au < e && (au > e - 64 || v > 176);
    }
    case 9: {                                                         // dots
      const cu = (((u + 256) * 4) & 511) - 256, cv = (((v + 256) * 4) & 511) - 256;
      return cu * cu + cv * cv < 30000;
    }
    case 10: { const d = au - av; return d > -56 && d < 56; }        // cross
    default: { const m = au > av ? au : av; return m >= 186; }        // frame
  }
}

// choose the next section of the program
function newMode(s) {
  let m;
  do {
    const r = rn(s, 100);
    m = r < 38 ? 0 : r < 62 ? 1 : r < 86 ? 2 : 3;
  } while (m === s.lastMode);
  s.lastMode = m;
  s.mode = m;
  s.modeLeft = m === 0 ? 750 + rn(s, 600) : m === 1 ? 480 + rn(s, 360) : m === 2 ? 390 + rn(s, 300) : 420 + rn(s, 300);
  s.item = 0;
  s.gap = 8 + rn(s, 20);
  if (m === 3) {
    // the deluge: the whole bar opens, then pictures are cut out of the sheet
    s.item = 3;
    s.itemT = 0;
    s.itemJ = 36 + rn(s, 18);
  }
}

// start a picture, cut into the sheet when neg
function newFigure(s, neg) {
  s.item = 1;
  s.itemT = 0;
  s.neg = neg;
  s.kind = rn(s, 12);
  s.fh = 28 + rn(s, 34);
  const pair = !neg && rn(s, 5) === 0;
  if (pair) {
    s.fw = 20 + rn(s, 10);
    s.cx = 2 + (s.fw >> 1) + rn(s, 4);
    s.cx2 = W - 2 - (s.fw >> 1) - rn(s, 4);
  } else {
    s.fw = 30 + rn(s, 34);
    const room = W - 2 - s.fw;
    s.cx = 1 + (s.fw >> 1) + (room > 0 ? rn(s, room + 1) : 0);
    s.cx2 = -1;
  }
  s.invW = Math.floor(131072 / s.fw);  // Q8 picture units per LED
  // the release schedule: the picture reads true at height ya
  const hh = s.fh >> 1;
  const ylo = Y0 + hh + 3, yhi = YB - hh - 2;
  const ya = ylo + (((yhi - ylo) * s.aim) >> 8);
  s.yaQ = ya << 8;
  s.amax = ageAt((ya + hh) << 8);
  const amin = ageAt((ya - hh) << 8);
  s.itemJ = s.amax - amin + 1;
}

function newSweep(s) {
  s.item = 2;
  s.itemT = 0;
  if (rn(s, 3) === 0) {
    // a wave runs along the bar: the valves open where it crests
    s.nd = 0;
    s.wk = 10 + rn(s, 40);
    s.wt = (rn(s, 2) ? 1 : -1) * (6 + rn(s, 22));
    s.wth = 3000 + rn(s, 9000);
  } else {
    s.nd = 1 + rn(s, 3);
    for (let i = 0; i < s.nd; i++) {
      s.dp[i] = rn(s, W) << 8;
      s.dv[i] = (rn(s, 2) ? 1 : -1) * (110 + rn(s, 400));
    }
    s.dw = 2 + rn(s, 4);
  }
  s.itemJ = 45 + rn(s, 75);
}

// which LED columns are open this tick, into s.open
function valves(s) {
  const open = s.open;
  open.fill(0);
  const sp = SP[s.nv], jw = JW[s.nv], off = sp >> 1;
  // the program
  if (s.modeLeft <= 0) newMode(s);
  s.modeLeft--;
  if (s.item === 0) {
    if (s.gap > 0) s.gap--;
    else if (s.mode === 0) newFigure(s, 0);
    else if (s.mode === 2) newSweep(s);
    else newFigure(s, 1);
  }
  const stray = 520;
  for (let x = off; x < W; x += sp) {
    let on = 0;
    if (s.item === 1) {
      // the row of the picture let go this tick
      const d = YT[s.amax - s.itemT] - s.yaQ;           // Q8 LED below the Aim height
      const v = Math.trunc(d / (s.fh >> 1));            // -256..256
      if (v >= -256 && v <= 256) {
        let u = ((x - s.cx) * s.invW) >> 8;
        let inBox = u >= -256 && u <= 256;
        if (!inBox && s.cx2 >= 0) {
          u = ((x - s.cx2) * s.invW) >> 8;
          inBox = u >= -256 && u <= 256;
        }
        const w = inBox && shape(s.kind, u, v);
        on = s.neg ? (w ? 0 : 1) : w ? 1 : 0;
      }
    } else if (s.item === 2) {
      if (s.nd === 0) {
        on = SIN[(x * s.wk + s.itemT * s.wt) & 1023] > s.wth ? 1 : 0;
      } else {
        for (let i = 0; i < s.nd; i++) {
          const dd = (x << 8) - s.dp[i];
          if (dd > -(s.dw << 7) && dd < s.dw << 7) on = 1;
        }
      }
    } else if (s.item === 3) {
      on = 1;
    }
    if (!on && rn(s, stray) === 0) on = 2;
    if (x === s.stuckX) on = s.stuckOpen ? 3 : 0;
    if (on) for (let j = 0; j < jw && x + j < W; j++) open[x + j] = on;
  }
  // advance the item
  if (s.item === 2 && s.nd > 0) {
    for (let i = 0; i < s.nd; i++) {
      s.dp[i] += s.dv[i];
      if (s.dp[i] < 0) { s.dp[i] = -s.dp[i]; s.dv[i] = -s.dv[i]; }
      if (s.dp[i] > (W - 1) << 8) { s.dp[i] = ((W - 1) << 9) - s.dp[i]; s.dv[i] = -s.dv[i]; }
    }
  }
  if (s.item) {
    s.itemT++;
    if (s.itemT >= s.itemJ) {
      const was = s.item;
      s.item = 0;
      s.gap = was === 3 ? 0 : s.mode === 1 || s.mode === 3 ? 6 + rn(s, 16) : 3 + rn(s, 14);
    }
  }
}

function step(s) {
  s.T++;
  const slot = s.T % NA;
  // stuck valves
  if (s.stuckLeft > 0) {
    s.stuckLeft--;
    if (s.stuckLeft === 0) s.stuckX = -1;
  } else if (--s.nextStuck <= 0) {
    const sp = SP[s.nv];
    s.stuckX = (sp >> 1) + sp * rn(s, Math.floor((W - 1 - (sp >> 1)) / sp) + 1);
    s.stuckOpen = rn(s, 2);
    s.stuckLeft = 240 + rn(s, 600);
    s.nextStuck = 1500 + rn(s, 2400);
  }
  valves(s);
  const base = s.hist;
  for (let x = 0; x < W; x++) base[x * NA + slot] = s.open[x];
  // the wind: a steady push from the knob and gusts that grow toward its ends
  const wk = s.wk3 - 256;                  // -256..256
  const aw = wk < 0 ? -wk : wk;
  s.gustV += ((rn(s, 513) - 256) * aw) >> 9;
  s.gustV = ((s.gustV * 248) / 256) | 0;
  s.gust += s.gustV;
  s.gust = ((s.gust * 250) / 256) | 0;
  s.wind += ((wk * 7) - s.wind) >> 5;
  s.F[slot] = (s.wind >> 2) + ((s.gust * aw) >> 15);
  // drops landing this tick ring the basin and feed the mist, where the wind has carried them
  let dL = 0;
  for (let a = 1; a <= FALL; a++) dL += a * s.F[(s.T - a + 1 + NA * 4) % NA];
  const land = (s.T - FALL + NA * 4) % NA;
  const wh = s.wh, wv = s.wv, foam = s.foam, mist = s.mist;
  for (let x = 0; x < W; x++) {
    if (base[x * NA + land]) {
      const xx = x + ((dL + 32768) >> 16);
      if (xx >= 0 && xx < W) {
        wv[xx] -= 140;
        foam[xx] += 60;
        mist[xx] += 26;
      }
    }
  }
  // the basin surface: a string of 64 springs
  for (let x = 0; x < W; x++) {
    const l = wh[x > 0 ? x - 1 : 0], r = wh[x < W - 1 ? x + 1 : W - 1];
    wv[x] += ((l + r - 2 * wh[x]) / 8) | 0;
  }
  // every decay rounds toward zero, so the water comes to rest instead of trembling by one step
  for (let x = 0; x < W; x++) {
    wv[x] = ((wv[x] * 250) / 256) | 0;
    wh[x] += (wv[x] / 2) | 0;
    wh[x] = ((wh[x] * 254) / 256) | 0;
  }
  let pf = foam[0], pm = mist[0];
  for (let x = 0; x < W; x++) {
    const nf = x < W - 1 ? foam[x + 1] : foam[x], nm = x < W - 1 ? mist[x + 1] : mist[x];
    const f = (pf + 2 * foam[x] + nf) >> 2, m = (pm + 2 * mist[x] + nm) >> 2;
    pf = foam[x];
    pm = mist[x];
    foam[x] = (f * 232) >> 8;
    mist[x] = (m * 250) >> 8;
  }
  for (let x = 0; x < W; x++) {
    let d = wh[x] - s.whS[x];
    if (d > 24 || d < -24) s.whS[x] += (d / 2) | 0;
    d = foam[x] - s.foamS[x];
    if (d > 3 || d < -3) s.foamS[x] += (d / 2) | 0;
    d = mist[x] - s.mistS[x];
    if (d > 3 || d < -3) s.mistS[x] += (d / 2) | 0;
  }
  // the lamps' hue turns, and they drift on their own slow periods: places 73 s and 89 s,
  // the gap between their hues 97 s, saturation 131 s, the fog 200 s
  s.hue = (s.hue + HUE_RATE) % (1536 << 8);
  s.pA = (s.pA + 120) & 262143;
  s.pB = (s.pB + 98) & 262143;
  s.pC = (s.pC + 90) & 262143;
  s.pD = (s.pD + 67) & 262143;
  s.pE = (s.pE + 44) & 262143;
  s.fog = 280 + ((SIN[s.pE >> 8] * 200) >> 14);
  // the lamps' colours are worked out every fourth tick, so the slow drifts move them in steps
  // instead of rounding back and forth by one
  if ((s.T & 3) === 0) lamps(s);
}

function lamps(s) {
  const a = [0, 0, 0];
  const hL = s.hue >> 8;
  const off = 520 + ((SIN[s.pC >> 8] * 300) >> 14);
  const sat = 200 + ((SIN[s.pD >> 8] * 30) >> 14);
  hsv(hL, sat, 255, a, 0);
  for (let c = 0; c < 3; c++) s.lampL[c] = a[c];
  hsv(hL + off, sat, 255, a, 0);
  for (let c = 0; c < 3; c++) s.lampR[c] = a[c];
  // the two lamps wander along the basin floor; each column takes the colour of the nearer one
  s.lxL = 16 + ((SIN[s.pA >> 8] * 10) >> 14);
  s.lxR = 47 + ((SIN[s.pB >> 8] * 10) >> 14);
  const span = s.lxR - s.lxL;
  for (let x = 0; x < W; x++) {
    let u = (((x - s.lxL) * 256) / span) | 0;
    u = u < 0 ? 0 : u > 256 ? 256 : u;
    for (let c = 0; c < 3; c++) s.CX[x * 3 + c] = s.lampL[c] + (((s.lampR[c] - s.lampL[c]) * u) >> 8);
  }
}

function first(s) {
  s.rs = (rnd32() | 1) >>> 0;
  s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
  s.nextStuck = 900 + rn(s, 1800);
  s.hue = rn(s, 1536) << 8;
  s.pA = rn(s, 1024) << 8;
  s.pB = rn(s, 1024) << 8;
  s.pC = rn(s, 1024) << 8;
  s.pD = rn(s, 1024) << 8;
  s.pE = rn(s, 1024) << 8;
  s.mode = 0;
  s.lastMode = 0;
  s.modeLeft = 600 + rn(s, 400);
  s.gap = 0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(s, kv);
  if (!s.ready) {
    first(s);
    for (let t = 0; t < PREWARM; t++) step(s);
    s.ready = true;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK_US) {
    s.acc -= TICK_US;
    step(s);
  }
}

function add(A, i, r, g, b) {
  A[i] += r;
  A[i + 1] += g;
  A[i + 2] += b;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.ready) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const A = s.acc16;
  A.fill(0);
  const CX = s.CX;
  const fr = Math.floor((s.acc * 256) / TICK_US);      // the fraction of a tick, Q8
  // drift by age: X(a) = X(a-1) + a F[T-a], from the push each tick slot held
  const DR = s.DR;
  DR[0] = 0;
  for (let a = 1; a <= NA; a++) DR[a] = DR[a - 1] + a * s.F[(s.T - a + 1 + NA * 4) % NA];
  const wk = s.wk3 - 256;
  const aw = wk < 0 ? -wk : wk;
  // the exposure, Q8 ticks: under 1 tick the lamps are a strobe flashing as each row of valves
  // opens, so the curtain is seen frozen at the tick; from 1 tick on they are steady light
  const E = s.sh < 256 ? s.sh : 256 + (s.sh - 256) * 3;
  const strobe = E < 256;
  const ph = strobe ? 0 : fr;
  // a side lamp throws a flat beam across the curtain at the Aim height of a middling picture,
  // so a picture brightens as it passes the height where it reads true
  const yA = 29 + ((61 * s.aim) >> 8);
  const BM = s.BM;
  for (let y = 0; y < H; y++) {
    const d = y - yA, ad = d < 0 ? -d : d;
    BM[y] = ad < 7 ? (7 - ad) * (7 - ad) * 3 : 0;
  }
  const hist = s.hist;
  for (let x = 0; x < W; x++) {
    const hb = x * NA;
    const cr = CX[x * 3], cg = CX[x * 3 + 1], cb = CX[x * 3 + 2];
    let yUp = -1, qUp = 0, dUp = 0;                    // the drop let go one tick later: LED row (-1 if none), Q8 row, Q16 drift
    for (let a = 0; a < NA; a++) {
      const slot = (s.T - a + NA * 4) % NA;
      const k = hist[hb + slot];
      if (!k) { yUp = -1; continue; }
      const t0 = s.T - a;                              // the tick it was let go
      if (a < FALL) {
        const yq = YT[a] + (((YT[a + 1] - YT[a]) * ph) >> 8);
        const vq = YT[a + 1] - YT[a];
        const y = yq >> 8;
        const down = !strobe && a + 1 < NA && hist[hb + ((s.T - a - 1 + NA * 4) % NA)] !== 0;
        // sideways: the wind's drift and, in wind, a scatter that grows with the fall and wanders
        // slowly along each jet, so a jet sways as one rope instead of breaking up drop by drop
        const hj = hash(x, t0);
        const a1 = a > 0 ? a - 1 : 0;                  // a tick earlier, where its streak starts
        let dx = DR[a] + (((DR[a + 1] - DR[a]) * ph) >> 8);
        let dx1 = DR[a1] + (((DR[a1 + 1] - DR[a1]) * ph) >> 8);
        if (aw) {
          const q = t0 >> 3, r = t0 & 7;
          const n = ((hash(x, q) & 255) * (8 - r) + (hash(x, q + 1) & 255) * r) >> 3;
          dx += ((n - 128) * aw * a * a) >> 9;
          dx1 += ((n - 128) * aw * a1 * a1) >> 9;
        }
        const xi = x + ((dx + 32768) >> 16);
        const up = strobe ? -1 : yUp, qu = qUp, du = dUp;
        yUp = y;
        qUp = yq;
        dUp = dx;
        if (xi < 0 || xi >= W) continue;
        const kf = k === 2 ? 200 : 256;
        let from, f0, df;
        if (up >= 0) {
          // a valve held open lets down a jet: a line up to the drop above, evenly lit, placed
          // row by row from the two drops' exact places so a still jet stays still
          const dq = yq - qu;
          for (let yy = up + 1; yy <= y && yy < YB; yy++) {
            if (yy < 0) continue;
            const xx = x + ((du + (((dx - du) * ((yy << 8) - qu)) / dq | 0) + 32768) >> 16);
            if (xx < 0 || xx >= W) continue;
            const l = (((LR[yy] * kf) >> 8) * 200) >> 8, bm = (BM[yy] * kf) >> 8;
            add(A, (yy * W + xx) * 3, ((cr * l) >> 8) + bm, ((cg * l) >> 8) + bm, ((cb * l) >> 8) + bm);
          }
          from = y + 1;
          f0 = 0;
          df = 0;
        } else {
          // a single drop, or any drop under the strobe, draws a streak that grows with its speed
          // and the exposure, fading upward
          from = (yq - ((vq * E) >> 8)) >> 8;
          df = y - from;
          f0 = df ? 70 : 220;
        }
        // the streak leans from where the drop was a tick before, when the wind carries it
        for (let yy = from < 0 ? 0 : from; yy <= y && yy < YB; yy++) {
          const f = df ? f0 + ((150 * (df - (y - yy))) / df | 0) : f0;
          const xx = x + ((dx + (((dx1 - dx) * (yq - (yy << 8))) / vq | 0) + 32768) >> 16);
          if (xx < 0 || xx >= W) continue;
          const l = (((LR[yy] * kf) >> 8) * f) >> 8, bm = (((BM[yy] * kf) >> 8) * f) >> 8;
          add(A, (yy * W + xx) * 3, ((cr * l) >> 8) + bm, ((cg * l) >> 8) + bm, ((cb * l) >> 8) + bm);
        }
        // the leading drop of a jet, or a single drop, carries a white glint
        if (!down && y < YB) {
          const g2 = k === 3 ? 70 : 22 + ((hj >>> 8) & 31);
          add(A, (y * W + xi) * 3, g2, g2, g2);
        }
      } else {
        yUp = -1;
        // spray thrown up where it landed
        const hj = hash(t0, x + 977);
        if ((hj & 3) !== 0) continue;
        const t = a - FALL;
        const v0 = 40 + ((hj >>> 4) & 127);           // Q8 LED per tick
        const sx = x + ((DR[FALL] + 32768) >> 16), vx = ((hj >>> 12) & 15) - 7;
        const l = 150 - t * 10;
        // the bead now, and dimmer where it was a tick before
        for (let b = 0; b < 2 && b <= t; b++) {
          const tb = t - b;
          const up = (v0 * tb - 3 * tb * tb) >> 8;
          if (up < 0) continue;
          const xi = sx + ((vx * tb) >> 4);
          const y = YB - 1 - up;
          if (xi < 0 || xi >= W || y < 0) continue;
          const lb = b ? l >> 1 : l, wb = b ? 12 : 30;
          add(A, (y * W + xi) * 3, ((cr * lb) >> 8) + wb, ((cg * lb) >> 8) + wb, ((cb * lb) >> 8) + wb);
        }
      }
    }
  }
  // the lamps' light thrown up into the air, and the mist over the basin
  for (let y = GLOW_TOP; y < YB; y++) {
    const g = (GL[y - GLOW_TOP] * s.fog) >> 8;
    const i = YB - 1 - y;
    for (let x = 0; x < W; x++) {
      let l = g;
      if (i < MIST_TOP) {
        let m = (((s.mistS[x] * MF[i]) >> 9) * s.fog) >> 8;
        m = m > 48 ? 48 + ((m - 48) >> 2) : m;
        l += m;
      }
      add(A, (y * W + x) * 3, (CX[x * 3] * l) >> 8, (CX[x * 3 + 1] * l) >> 8, (CX[x * 3 + 2] * l) >> 8);
    }
  }
  // the basin: foam on the surface, the lamps under the water shaken by the ripples
  for (let x = 0; x < W; x++) {
    // where the surface curves up the lamps' light gathers into a bright line, where it curves
    // down it spreads a little thinner
    let caus = (s.whS[x < W - 1 ? x + 1 : x] + s.whS[x > 0 ? x - 1 : x] - 2 * s.whS[x]) >> 2;
    caus = caus < -24 ? -24 : caus > 70 ? 70 : caus;
    const fo = s.foamS[x] > 255 ? 255 : s.foamS[x];
    for (let y = YB; y < H; y++) {
      const dep = y - YB;
      let l;
      if (dep === 0) l = 70 + (fo >> 1);
      else if (dep === 1) l = 40 + (fo >> 2);
      else {
        // two lamps near the floor of the basin, at a quarter and three quarters across
        const dl = x - s.lxL, dr = x - s.lxR;
        const sp = 4 + ((H - y) >> 1);
        const gl = 220 - (((dl * dl) << 4) / (sp * sp) | 0);
        const gr = 220 - (((dr * dr) << 4) / (sp * sp) | 0);
        l = (gl > gr ? gl : gr);
        l = l < 18 ? 18 : l;
        l = (l * (16 + dep)) >> 5;
        l += (caus * (16 - dep)) >> 4;
        l = l < 20 ? 20 : l > 255 ? 255 : l;
      }
      const w = dep <= 1 ? fo >> 2 : 0;
      add(A, (y * W + x) * 3, ((CX[x * 3] * l) >> 8) + w, ((CX[x * 3 + 1] * l) >> 8) + w, ((CX[x * 3 + 2] * l) >> 8) + w);
    }
  }
  // the valve bar: a metal bar with a bright edge, its underside tinted by the lamps below, and
  // a row of nozzles that flash white as their valves open
  const sp = SP[s.nv], off = sp >> 1;
  for (let y = 0; y < Y0; y++) {
    const v = BAR[y], u = y >= 2 ? 26 : 0;
    for (let x = 0; x < W; x++) add(A, (y * W + x) * 3, v + ((CX[x * 3] * u) >> 8), v + ((CX[x * 3 + 1] * u) >> 8), v + 4 + ((CX[x * 3 + 2] * u) >> 8));
  }
  const jw = JW[s.nv];
  for (let x = off; x < W; x += sp) {
    for (let j = 0; j < jw && x + j < W; j++) {
      const i = ((Y0 - 1) * W + x + j) * 3;
      if (s.open[x + j]) add(A, i, 120 + (CX[(x + j) * 3] >> 2), 120 + (CX[(x + j) * 3 + 1] >> 2), 120 + (CX[(x + j) * 3 + 2] >> 2));
      else add(A, i, 30, 30, 34);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const r = A[i], g = A[i + 1], b = A[i + 2];
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
