// ===== Patternflow pattern =====
// Title:   Spin Art
// Family:  spinart
// Idea:    Drops of paint land near the middle of a card that turns, and each one is flung out into a streak that bends, tapers, forks into a fan and dries, so a painting of curved ribbons in six vivid paints on deep indigo builds and turns while its oldest colour fades under the new.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the spin-art toy; the outward flow of a thin film on a spinning disc (Emslie, Bonner and Peck, 1958, year from memory), whose rate grows with the spin squared and falls with the viscosity, and the Coriolis turn that bends what slides over a turning card into a curve; the drawing original, pattern round 332
// Round:   332
// ===============================
// @matrix 64x128
// @knobs Viscosity=-1..1, Fling=0.8..4, Drops=-1..1, Curl=0..0.125
//
// Knob 1: Viscosity. How thick the paint is. The flow is eight times as fast at -1 and a fifth as fast at 1. At 0, the opening, a drop throws one or two streaks two to four LEDs wide that run from the drop to 64 LEDs out in 3.5 s, and one fork check in four puts a branch on a streak. At -1 the paint is runny: half a second to the edge, two or three streaks to a drop, a fork at every second check, and a streak lives half again as long, so long ribbons cover most of the panel. At 1 it is thick: 19 s to the edge, one streak to a drop and three to five LEDs wide at the start, never forking, and it dries a third sooner, so the picture is short fat strokes that creep out from the middle and stop, with the edges of the panel the thinnest part of it.
// Knob 2: Fling. How hard the card spins. It turns 0.095 turns a second at 2, the opening, 0.092 at 0.8 and 0.175 at 4 (a turn in 10.5 s, 10.8 s and 5.7 s), so below 2 only the throw changes, and the paint is thrown out with the square of Fling. At 0.8 the throw is a sixth of the opening's, 20 s to the 64 LEDs, and the card has time to bend each streak through more than half a turn (0.56), so the picture is tight whorls round the middle. At 4 the throw is four times the opening's, under a second, and the streaks are near-straight rays that turn a tenth of a turn.
// Knob 3: Drops. How big the drops are and how often they fall. At -1 one falls every 3.7 s on average, a splash six or seven LEDs wide with streaks four to six wide, so the card is a few broad ribbons. At 0, the opening, one every 2 s, a splash of four or five and streaks of two to four. At 1 one every 1.6 s, a splash of three or four and streaks of two or three: more ribbons, each thinner. The rate climbs less above 0 than it falls below, because thin streaks cover little and the middle of the card would fill with paint otherwise. Never more than 160 streaks are in flight, and a drop that finds no room throws fewer.
// Knob 4: Curl. How far the card slips under the paint, which bends each streak. At 0 the streaks are straight rays from the middle. At 0.06, the opening, a streak turns 0.21 of a turn (75 degrees) between the drop and 64 LEDs out. At 0.125 it turns 0.69 of a turn, and the turn grows with the radius, so every streak ends in a hook and the panel is one spiral. The bend is about Curl over Fling, since a streak that flies slowly has longer to turn: at Fling 0.8 and Curl 0.06 it is 0.56 of a turn, at Fling 4 only 0.11. Viscosity does not change it.
//
// The picture. A card of deep indigo, 152 LEDs across so that it covers the panel at any angle, turns about the middle of the panel, and the paint is laid on it in its own frame. Each drop is a splash and one to three particles that run outward at a rate in proportion to their radius, the way a film runs on a disc, so a path is a logarithmic spiral. They slip sideways against the card and stamp round dabs as they go. A streak starts about as wide as its drop and tapers to two LEDs as its paint runs out, and it ends where the paint is gone or at the edge of the card. The particles of one drop differ in flow by more than two to one and in slip by as much, and the fan is what that makes. Paint is six colours laid over each other and never blended: hot pink, violet, cyan, lime, lemon and cream. A slow clock moves a favourite round the six in 211 s. Of sixteen drops six take it, five the next colour round, three the one after and one each of the two just before it, so for a while the painting leans one way and carries an odd accent.
//
// Ageing. Every cell of the card holds a colour and the time it was painted, in 4 s units. Nothing is faded in a pass over the card: the age is read as the cell is drawn. A cell is full colour for about 18 s, dries over the next 32 s to a dark version of its paint (wine, deep violet, deep teal, forest, jade, mauve; a darker colour, not a dimmer one, so no age is a grey or a brown), and is bare card at 100 s. A sweep of 48 cells a step, once round the card in 8 s, writes bare card over what is done. New paint covers old, so the painting renews and never fills up. Clocks of 37 and 61 s change how often drops fall, between a half and one and a half times the rates above, and one of 53 s changes the spin by 15 percent either way, so the minutes do not repeat.
//
// Two rules speed the ageing up. Paint ages faster the slower the flow: below a flow a quarter of the opening's it ages in proportion, up to 5.9 times as fast, so thick paint on a slow card does not sit in the middle for a minute and a half. And it ages faster the fuller the card is. The sweep counts the painted cells as it goes round, and once more than 72 percent of the cells that paint can reach are painted, ageing speeds up, to five times as fast at 84 percent. That is what keeps a runny paint on a slow card with a tight curl from covering the panel, as it did when the sweep only cleared. Both change the age a cell is drawn and swept at, and nothing on the card. Both follow a change slowly. Thick paint on a slow card also never flows slower than the Viscosity 1 flow at the opening, 19 s to the edge.
//
// Time. The paint runs in steps of 1/60 s, two to a frame at 30 fps. The first update runs 3600 of them (60 s of card time) with the knobs as they stand, at most 90 to a frame and no more than 12000 units of work (cell writes, particle moves, steps), which takes 40 to 150 frames, 1.5 to 5 s, and shows the painting being made. After that a knob acts at once on every streak in flight (flow, slip and width are read each step) and on the next drop, and the paint already down stays as it was. A knob moved by a tenth of its range and then left for half a second also owes the card 1200 steps (20 s) at the new setting, paid the same way, so the card shows the new paint soon after the turn stops.
//
// The device twin, spin-art.h, draws the same frames. The clocks, the paint, the card and the colours are integer arithmetic, the tables (a sine, a power of two, the stamp offsets, the colour by age) are built at load by integer steps so the .h holds the same ones to the digit, the knobs become whole numbers once a frame, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame. No libm call runs in it, and the card comes from PFMem in setup().

const W = 64;
const H = 128;
const PW = 152; // the card, in cells, with a margin so no stamp needs a bounds check
const PC = 76; // the card's middle, on the corner between four cells
const NCELL = PW * PW;
const MAXP = 160;
const STEP_US = 16666;
const R0 = 3 << 8; // the flow is out from 3 LED beyond a particle's radius, so a drop in the middle still leaves
const RMAX = 72 << 8;
const MAXDR = 6 << 8;
const PRE_STEPS = 3600;
const PRE_PER_CALL = 90; // at most, and no more work than WORK_BUDGET
const WORK_BUDGET = 12000; // cell writes, particle updates and steps, the catch-up's share of a frame
const CATCH_STEPS = 1200;
const SETTLE_FRAMES = 15;
const MAX_STEPS_CALL = 8;
const SWEEP = 48;
const DEAD = 26; // age, in 4 s units, at which a cell is bare paper again
const RDROP = 16 << 8; // drops land within 16 LED of the middle
const GMAX = 5500;
const GMIN = 90; // thick paint on a slow card still creeps this fast
const GREF = 130; // below this flow paint ages faster, in proportion, up to AGE_CAP (Q8)
const AGE_CAP = 1500;
const BASE_STEP = 48; // how fast that follows a knob, Q8 per half second
const FORKED = 0x7fffffff; // a branch does not branch again
const DISCN = 16300; // cells of the card that paint can reach
const COV0 = 185; // the painted share of those cells (Q8) above which the card is too full, and
const COV1 = 215; // the share at which paint ages at its fastest
const E_STEP = 6; // how fast the card's answer to that grows and falls, in Q8 per half second
const AGE_GAIN = 1024; // paint on a full card ages five times as fast

// sine in Q14, 1024 steps a turn, from the first quadrant by a Taylor series in whole numbers so the twin's table is the same to the digit
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8;
  const t = q & 1 ? 256 - (i & 255) : i & 255;
  const a = (t * 25736) >> 8; // the angle in Q14 radians
  const x2 = (a * a) >> 14;
  let p = 16384 - Math.floor(x2 / 72);
  p = 16384 - Math.floor(((x2 * p) >> 14) / 42);
  p = 16384 - Math.floor(((x2 * p) >> 14) / 20);
  p = 16384 - Math.floor(((x2 * p) >> 14) / 6);
  const v = (a * p) >> 14;
  SIN[i] = q & 2 ? -v : v;
}

// 65536 * 2^((i-100)/32), by integer steps so the twin's table is the same to the digit
const POW2 = new Int32Array(201);
{
  POW2[100] = 65536;
  for (let i = 101; i <= 200; i++) POW2[i] = Math.floor((POW2[i - 1] * 66971 + 32768) / 65536);
  for (let i = 99; i >= 0; i--) POW2[i] = Math.floor((POW2[i + 1] * 64131 + 32768) / 65536);
}

// stamps: a round dab of D LED across, D = 2..7, as the cells whose centres lie within D/2 of the dab's
// middle, which is a corner for an even D and a cell centre for an odd one
const OFFX = new Int8Array(256);
const OFFY = new Int8Array(256);
const OFFS = new Int32Array(8);
const OFFN = new Int32Array(8);
{
  let n = 0;
  for (let D = 2; D <= 7; D++) {
    OFFS[D] = n;
    const lo = D & 1 ? -((D - 1) >> 1) : -(D >> 1);
    const hi = D & 1 ? (D - 1) >> 1 : (D >> 1) - 1;
    for (let oy = lo; oy <= hi; oy++)
      for (let ox = lo; ox <= hi; ox++) {
        const d2 = D & 1 ? 4 * (ox * ox + oy * oy) : (2 * ox + 1) * (2 * ox + 1) + (2 * oy + 1) * (2 * oy + 1);
        if (d2 <= D * D) {
          OFFX[n] = ox;
          OFFY[n] = oy;
          n++;
        }
      }
    OFFN[D] = n - OFFS[D];
  }
}

// paper and six paints, and a seventh row that is paper; each paint at each age from 0 to 31 four-second units
const PAPER = [10, 8, 34];
const PAINT = [
  [255, 38, 128], // hot pink
  [150, 66, 255], // violet
  [0, 208, 255], // cyan
  [120, 236, 44], // lime
  [255, 224, 36], // lemon
  [255, 236, 208], // cream
];
// as paint ages it dries to a dark version of itself, not a dimmer one, so no mid-age is a muddy grey or brown, and then to the card
const DRIED = [
  [124, 14, 74], // wine
  [72, 30, 150], // deep violet
  [0, 98, 134], // deep teal
  [22, 112, 46], // forest
  [24, 122, 58], // jade
  [146, 56, 122], // mauve
];
const COL = new Uint8Array(8 * 32 * 3);
for (let a = 0; a < 32; a++) {
  for (let c = 0; c < 3; c++) COL[a * 3 + c] = PAPER[c];
  for (let c = 0; c < 3; c++) COL[(7 * 32 + a) * 3 + c] = PAPER[c];
  for (let p = 1; p <= 6; p++)
    for (let c = 0; c < 3; c++) {
      let v;
      if (a <= 4) v = PAINT[p - 1][c];
      else if (a <= 12) v = PAINT[p - 1][c] + (((DRIED[p - 1][c] - PAINT[p - 1][c]) * (a - 4)) / 8 | 0);
      else if (a <= 25) v = PAPER[c] + (((DRIED[p - 1][c] - PAPER[c]) * (25 - a)) / 13 | 0);
      else v = PAPER[c];
      COL[(p * 32 + a) * 3 + c] = v;
    }
}

// which of the six a drop takes, as a step from the favourite: mostly it, then its neighbours, now and then a far one
const MOOD = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 4, 5];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, acc: 0, pre: 0, kn: new Int32Array(4), last: new Int32Array(4), base: new Int32Array(4), settle: 0, work: 0,
    paper: new Uint8Array(NCELL),
    pr: new Int32Array(MAXP), pt: new Int32Array(MAXP), pk: new Int32Array(MAXP), pc: new Int32Array(MAXP),
    pv: new Int32Array(MAXP), pl: new Int32Array(MAXP), pf: new Int32Array(MAXP),
    pcol: new Uint8Array(MAXP), pD: new Uint8Array(MAXP), alive: 0,
    cnt: 0, cov: 0, e: 0, ageT: 256, ageB: 256, amap: Uint8Array.from({ length: 32 }, (_, a) => a), cola: Uint8Array.from(COL),
    tn: 0, tsub: 0, sweep: 0, phi: 0,
    c1: 0x2545f491, c2: 0x4f1bbcdc, c3: 0x1b873593, cm: 0xcbaf7c57,
    G: 0, OM: 0, HK: 0, BURN: 4, DRY: 256, W: 0, pDrop: 0, Dbase: 4, nBase: 2, forkP: 128,
  };
}

// the knobs as whole numbers, so the twin and this agree to the digit
function setKnobs(st, kv) {
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0.8 ? 0.8 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 0.125 ? 0.125 : kv[3];
  const v = Math.floor(k1 * 1024 + 0.5);
  const f = Math.floor(k2 * 1024 + 0.5);
  const d = Math.floor(k3 * 1024 + 0.5);
  const c = Math.floor(k4 * 8192 + 0.5);
  // flow per step, Q16: 0.72 a second at the opening, faster as the paint thins (2^-3 per unit) and with the square of the spin
  const nuf = POW2[100 - ((v * (v > 0 ? 76 : 96)) >> 10)];
  const ff = (f * f) >> 6;
  const g = (((491 * nuf) >> 16) * ff) >> 16;
  st.kn[0] = v;
  st.kn[1] = f;
  st.kn[2] = d;
  st.kn[3] = c;
  st.G = g > GMAX ? GMAX : g < GMIN ? GMIN : g;
  st.ageT = g >= GREF ? 256 : Math.min(AGE_CAP, Math.floor((GREF * 256) / g));
  // the card's slip against the paint, Q20 turns a step (thick paint is held by the card and slips as little as it flows), and how much it grows with the radius
  const om = (((c * f * 58) >> 16) * nuf) >> 16;
  st.OM = g < GMIN ? Math.floor((om * GMIN) / g) : om;
  st.HK = ((((c * c) >> 10) * 455) >> 10);
  st.BURN = 2 + ((v + 1024) >> 9);
  st.DRY = v >= 0 ? 256 + (v >> 3) : 256 + ((v * 85) >> 10);
  // the card's turn a step in Q32 turns: 0.095 turns a second at 2 and, below that, hardly slower, above it faster with the spin
  st.W = f >= 2048 ? f * 2800 + 1070000 : 6804400 - (2048 - f) * 150;
  st.pDrop = (560 * POW2[100 + (((d > 0 ? d * 10 : d * 30) + v * 8) >> 10)]) >> 16;
  const size = ((1024 - d) * 640) >> 11;
  const thick = (v + 1024) >> 3;
  st.Dbase = 2 + ((size + thick) >> 8);
  st.nBase = ((1024 - v) * 5) >> 12;
  st.forkP = (1024 - v) >> 4;
}

// a round dab of D LED across at radius r (Q8) and angle th (Q20 turns) on the card
function stamp(st, r, th, D, val) {
  const paper = st.paper;
  const i = th >> 10, fr = (th >> 2) & 255;
  const a = SIN[(i + 256) & 1023], b = SIN[(i + 257) & 1023];
  const e = SIN[i], f = SIN[(i + 1) & 1023];
  const X = (r * (a + (((b - a) * fr) >> 8))) >> 14;
  const Y = (r * (e + (((f - e) * fr) >> 8))) >> 14;
  let ix, iy;
  if (D & 1) {
    ix = PC + (X >> 8);
    iy = PC + (Y >> 8);
  } else {
    ix = PC + ((X + 128) >> 8);
    iy = PC + ((Y + 128) >> 8);
  }
  const o = OFFS[D], n = OFFN[D];
  st.work += n + 4;
  for (let k = 0; k < n; k++) paper[(iy + OFFY[o + k]) * PW + ix + OFFX[o + k]] = val;
}

function freeSlot(st) {
  for (let j = 0; j < MAXP; j++) if (st.pcol[j] === 0) return j;
  return -1;
}

// a drop: its splash on the card, and the particles it throws
function drop(st) {
  const q = rnd32();
  const mood = (((st.cm >>> 16) * 6) >>> 16);
  const col = ((mood + MOOD[q >>> 28]) % 6) + 1;
  const D0 = Math.min(7, st.Dbase + ((q >>> 27) & 1));
  let n = st.nBase + ((q >>> 26) & 1);
  if (n < 1) n = 1;
  const q2 = rnd32();
  const ra = q2 >>> 16, rb = q2 & 0xffff;
  const r0 = ((ra > rb ? ra : rb) * RDROP) >>> 16;
  const th0 = rnd32() >>> 12;
  const val = col | (st.tn << 3);
  stamp(st, r0, th0, Math.min(7, D0 + 1), val);
  for (let k = 0; k < n; k++) {
    const j = freeSlot(st);
    if (j < 0) break;
    const qi = rnd32();
    const qj = rnd32();
    st.pr[j] = r0;
    st.pt[j] = (th0 + (((qj & 31) - 16) * 1024)) & 0xfffff;
    st.pk[j] = 160 + (((qi & 255) * 200) >> 8);
    st.pc[j] = 128 + ((qi >>> 8) & 255);
    st.pv[j] = (110 + ((qi >>> 16) & 63) * 2) << 8;
    st.pl[j] = (400 + (qi >>> 27) * 100) << 8;
    st.pf[j] = r0 + ((10 + ((qj >>> 5) & 15)) << 8);
    st.pcol[j] = col;
    st.pD[j] = D0;
    st.alive++;
  }
}

// the age a cell is drawn at and swept at, from the paint's own age: faster when the card is full and when the flow is slow
function ageTable(st) {
  const k = ((256 + ((st.e * AGE_GAIN) >> 8)) * st.ageB) >> 8;
  for (let a = 0; a < 32; a++) {
    const v = (a * k) >> 8;
    st.amap[a] = v > 31 ? 31 : v;
  }
  // the colours by the cell's own age, so a LED is still one lookup
  for (let p = 1; p < 7; p++)
    for (let a = 0; a < 32; a++) {
      const from = (p * 32 + st.amap[a]) * 3, to = (p * 32 + a) * 3;
      st.cola[to] = COL[from];
      st.cola[to + 1] = COL[from + 1];
      st.cola[to + 2] = COL[from + 2];
    }
}

function step(st) {
  const paper = st.paper;
  st.work += 40;
  // clocks
  st.c1 = (st.c1 + 1934000) >>> 0; // 37 s
  st.c2 = (st.c2 + 1174000) >>> 0; // 61 s
  st.c3 = (st.c3 + 1352000) >>> 0; // 53 s
  st.cm = (st.cm + 339247) >>> 0; // 211 s
  if (++st.tsub === 240) {
    st.tsub = 0;
    st.tn = (st.tn + 1) & 31;
  }
  // the card turns
  const w = st.W;
  st.phi = (st.phi + w + (w >> 8) * ((SIN[st.c3 >>> 22] * 38) >> 14)) >>> 0;
  // drops fall, more in some minutes than others
  const mod = 256 + ((SIN[st.c1 >>> 22] * 70) >> 14) + ((SIN[st.c2 >>> 22] * 50) >> 14);
  if (rnd32() >>> 16 < (st.pDrop * mod) >> 8) drop(st);

  const G = st.G, OM = st.OM, HK = st.HK, BURN = st.BURN, DRY = st.DRY;
  const tstamp = st.tn << 3;
  for (let i = 0; i < MAXP; i++) {
    const col = st.pcol[i];
    if (col === 0) continue;
    st.work += 10;
    let r = st.pr[i], th = st.pt[i];
    const kp = (G * st.pk[i]) >> 8;
    let dr = ((r + R0) * kp) >> 16;
    if (dr > MAXDR) dr = MAXDR;
    let om = (OM * st.pc[i]) >> 8;
    om = (om * (256 + ((HK * (r >> 4)) >> 10))) >> 8;
    // a stamp every LED of the way, along the radius or round the arc, whichever is longer
    const arc = ((r >> 4) * (om >> 4)) >> 9;
    let nsub = 1 + ((dr > arc ? dr : arc) >> 8);
    if (nsub > 24) nsub = 24;
    const drs = (dr / nsub) | 0;
    const oms = (om / nsub) | 0;
    const D0 = st.pD[i];
    const val = col | tstamp;
    const v = st.pv[i] - ((dr * BURN) >> 1);
    st.pv[i] = v;
    for (let s = 0; s < nsub; s++) {
      r += drs;
      th = (th + oms) & 0xfffff;
      if (r < RMAX) stamp(st, r, th, 2 + (((D0 - 2) * (v >> 8) + 128) >> 8), val);
    }
    st.pr[i] = r;
    st.pt[i] = th;
    if ((st.pl[i] -= DRY) <= 0 || v <= 0 || r >= RMAX) {
      st.pcol[i] = 0;
      st.alive--;
      continue;
    }
    if (r >= st.pf[i]) {
      const qq = rnd32();
      st.pf[i] = r + ((10 + ((qq >>> 24) % 20)) << 8);
      if (((qq >>> 16) & 255) < st.forkP && st.alive < MAXP - 6) {
        const j = freeSlot(st);
        if (j >= 0) {
          st.pr[j] = r;
          st.pt[j] = th;
          st.pk[j] = (st.pk[i] * (192 + ((qq >>> 8) & 127))) >> 8;
          st.pc[j] = 100 + (qq & 255) * 2;
          st.pv[j] = (st.pv[i] * 179) >> 8;
          st.pv[i] = (st.pv[i] * 179) >> 8;
          st.pl[j] = st.pl[i];
          st.pf[j] = FORKED;
          st.pcol[j] = col;
          st.pD[j] = D0;
          st.alive++;
        }
      }
    }
  }

  // dried paint goes back to bare card, a few cells a step
  // and, once round the card, how much of it is painted: the fuller it is, the faster paint ages
  let s = st.sweep, cnt = st.cnt;
  const tn = st.tn, amap = st.amap;
  for (let n = 0; n < SWEEP; n++) {
    const c = paper[s];
    if ((c & 7) !== 0) {
      if (amap[(tn - (c >> 3)) & 31] >= DEAD) paper[s] = 0;
      else cnt++;
    }
    if (++s === NCELL) {
      s = 0;
      const v = ((cnt << 8) / DISCN) | 0;
      st.cov = v > 256 ? 256 : v;
      cnt = 0;
    }
  }
  st.sweep = s;
  st.cnt = cnt;
  if (st.tsub % 30 === 0) {
    const cov = st.cov;
    const want = cov <= COV0 ? 0 : cov >= COV1 ? 256 : (((cov - COV0) * 256) / (COV1 - COV0)) | 0;
    let e = st.e;
    if (want > e) e = want - e > E_STEP ? e + E_STEP : want;
    else e = e - want > E_STEP ? e - E_STEP : want;
    let b = st.ageB;
    const bt = st.ageT;
    if (bt > b) b = bt - b > BASE_STEP ? b + BASE_STEP : bt;
    else b = b - bt > BASE_STEP ? b - BASE_STEP : bt;
    if (e !== st.e || b !== st.ageB) {
      st.e = e;
      st.ageB = b;
      ageTable(st);
    }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(st, kv);
  const kn = st.kn, last = st.last, base = st.base;
  if (!st.ready) {
    st.ready = true;
    st.pre = PRE_STEPS;
    st.ageB = st.ageT;
    ageTable(st);
    for (let i = 0; i < 4; i++) base[i] = last[i] = kn[i];
  } else {
    // a knob that was moved and has been still for half a second, a tenth of its range or more away from where the painting last caught up, brings the card up to date
    let moved = false;
    for (let i = 0; i < 4; i++) if (kn[i] !== last[i]) moved = true;
    for (let i = 0; i < 4; i++) last[i] = kn[i];
    if (moved) st.settle = 0;
    else if (st.settle < 255) st.settle++;
    if (st.settle === SETTLE_FRAMES) {
      if (Math.abs(kn[0] - base[0]) > 200 || Math.abs(kn[1] - base[1]) > 330 || Math.abs(kn[2] - base[2]) > 200 || Math.abs(kn[3] - base[3]) > 100) {
        for (let i = 0; i < 4; i++) base[i] = kn[i];
        if (st.pre < CATCH_STEPS) st.pre = CATCH_STEPS;
      }
    }
  }
  st.acc += Math.round(dt * 1e6);
  let n = 0;
  while (st.acc >= STEP_US && n < MAX_STEPS_CALL) {
    step(st);
    st.acc -= STEP_US;
    n++;
  }
  if (st.acc >= STEP_US) st.acc %= STEP_US;
  // the catch-up, a few steps a call until it is done
  st.work = 0;
  for (let m = 0; st.pre > 0 && m < PRE_PER_CALL && st.work < WORK_BUDGET; m++) {
    step(st);
    st.pre--;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const paper = st.paper;
  const tn = st.tn, cola = st.cola;
  // the card's turn, the sine and cosine of its angle, Q14
  const i = st.phi >>> 22, fr = (st.phi >>> 14) & 255;
  const ca = SIN[(i + 256) & 1023], cb = SIN[(i + 257) & 1023];
  const sa = SIN[i], sb = SIN[(i + 1) & 1023];
  const c = ca + (((cb - ca) * fr) >> 8);
  const s = sa + (((sb - sa) * fr) >> 8);
  const c2 = 2 * c, s2 = 2 * s;
  for (let y = 0; y < H; y++) {
    const dy = 2 * y - 127;
    let U = (PC << 15) - 63 * c - dy * s;
    let V = (PC << 15) - 63 * s + dy * c;
    for (let x = 0; x < W; x++) {
      const cell = paper[(V >> 15) * PW + (U >> 15)];
      const k = (((cell & 7) << 5) + ((tn - (cell >> 3)) & 31)) * 3;
      display.setPixel(x, y, cola[k], cola[k + 1], cola[k + 2]);
      U += c2;
      V += s2;
    }
  }
}
