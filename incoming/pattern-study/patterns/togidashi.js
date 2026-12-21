// ===== Patternflow pattern =====
// Title:   Togidashi
// Family:  buriedgold
// Idea:    A brush lays lines of red drawing lacquer on a black ground and gold dust sifted behind it sticks only where the lacquer is still wet, so each drawing comes up in gold out of a drifting glitter; every fifteen to twenty seconds a fresh coat of black wipes down over half the panel or more and buries what lies there, and a polishing stone working here and there grinds the black back down, so earlier drawings come up again through it, dark amber where they lie deep and bright where the stone has reached them, and where it grinds too long the red coat under the black shows through.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 514; togidashi maki-e, the Japanese lacquer technique in which gold sprinkled onto wet lacquer is buried under further coats and polished out again with charcoal until it lies flush, and negoro, black lacquer over red that wears through to the red with use
// Round:   514
// ===============================
// @matrix 64x128
// @knobs Brush=-1..1, Layers=0..4, Polish=-1..1, Flakes=-1..1
//
// Knob 1: Brush. What the brush draws. At -1 sets of six hairlines one LED wide run side by side like a stream; at the opening sets of three lines two LEDs wide; at 1 a single wash ten LEDs wide that lays gold over a whole band.
// Knob 2: Layers. How much the black lets through. At 0 a single coat hides a drawing until the stone grinds it bare; at 2 a drawing shows at half its light under one coat and at a fifth under two; at 4 drawings glow through from eight coats deep.
// Knob 3: Polish. How hard and how often the stone works. At -1 it never comes and drawings only sink; at the opening it comes every 30 to 45 seconds and opens a grey window about twenty LEDs across onto older gold; at 1 it grinds often and long, and wears through to the red coat in patches where the lacquer is thin.
// Knob 4: Flakes. What the gold is. At -1 a fine powder that lies in smooth satin lines; at the opening a dust that settles a little mottled with a few sparks; at 1 coarse flakes that stick in separate glinting chips.

const W = 64;
const H = 128;
const STEP = 20; // ms a step
const COAT = 256; // one coat of black, in the depth units
const PREFILL = 5200; // steps run before the first frame, 104 s
const TRAIL = 20; // the dust falls this many steps behind the brush

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// square roots: SQ[n] is the root of 4n in Q4 (n in units of 1/64 LED^2)
const SQ = new Uint8Array(8192);
for (let n = 0; n < 8192; n++) {
  let r = 0;
  while ((r + 1) * (r + 1) <= 4 * n) r++;
  SQ[n] = r > 255 ? 255 : r;
}

// how much a coat lets through, per sixteenth of a coat, Q16, for Layers 0..64: a whole coat
// passes 0 at 0, 0.28 at 1, 0.46 at 2, 0.61 at 3 and 0.75 at 4
const T16 = new Int32Array([
  0, 53660, 55312, 56302, 57015, 57575, 58036, 58428, 58771, 59074, 59347, 59595, 59823, 60032, 60227, 60409, 60580,
  60741, 60893, 61037, 61175, 61305, 61430, 61550, 61664, 61775, 61881, 61983, 62082, 62177, 62269, 62359, 62446,
  62530, 62611, 62691, 62768, 62843, 62917, 62988, 63058, 63126, 63193, 63258, 63322, 63384, 63445, 63505, 63563,
  63620, 63677, 63732, 63786, 63839, 63892, 63943, 63993, 64043, 64092, 64140, 64187, 64233, 64279, 64324, 64368,
]);

// red showing through thin black, by thickness in sixty-fourths of a coat
const REDL = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const u = 63 - i;
  REDL[i] = (u * u * 255) / 3969;
}

// the soft edge of the lamp's reflection, by distance past its flat middle in Q2 LED
const EDGE = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const u = i >= 48 ? 0 : 48 - i;
  EDGE[i] = (u * u * 255) / 2304;
}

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
// smoothstep over eight LEDs, 0..256
const SM = [0, 10, 40, 81, 128, 175, 216, 246];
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
    GOLD: new Uint8Array(W * H), // how much gold lies on each LED
    GD: new Uint16Array(W * H), // how much black lies over that gold, COAT a coat
    BK: new Uint16Array(W * H), // how much black lies over the red coat
    WET: new Uint8Array(W * H), // how wet the lacquer is
    MT: new Uint8Array(W * H), // the grey left by the stone
    FM: new Uint8Array(W * H), // each LED's own grain of dust
    FB: new Uint8Array(W * H), // and the flake it falls in, in two by two blocks
    TH: new Uint8Array(W * H), // how thin the lacquer lies, a smooth field
    GCOL: new Int32Array(256), // gold by depth, ten bits a colour
    HLC: new Uint8Array(W), // the lamp's reflection, by column and by row
    HLR: new Uint8Array(H),
    glev: -1,
    // the brush
    bmode: 0, // 0 resting, 1 drawing
    bwait: 0,
    nstr: 3,
    jstr: 0,
    rq4: 24,
    gap: 0, // Q8 LED between lines
    vel: 128, // Q8 LED a step
    sx: 0, // where the drawing starts, Q8
    sy: 0,
    sa: 0, // its heading there, 65536 a turn
    k0: 0, // its bend: a constant, a sway and a winding that grows
    ka: 0,
    kw: 0,
    kp: 0,
    kg: 0,
    len: 0, // Q8 LED
    bx: 0, // the line's own path, Q8
    by: 0,
    ba: 0,
    bs: 0,
    ph: 0,
    tipx: 0,
    tipy: 0,
    drawn: false,
    TX: new Int32Array(TRAIL), // where the tip was, for the dust behind it
    TY: new Int32Array(TRAIL),
    TV: new Uint8Array(TRAIL), // and whether it was down
    tpos: 0,
    // the coat
    cclock: 0,
    cfront: -1, // the coat's front, Q8 rows, or -1
    cfrom: 0, // the band of rows this coat covers
    cto: H,
    cend: 0, // the step the last coat was done
    RA: new Int32Array(H), // the step each row last had a coat
    // the stone
    pclock: 0,
    pleft: 0,
    px: 0,
    py: 0,
    pa: 0,
    pturn: 0,
    pr: 0, // Q4 LED
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let i = 0; i < W * H; i++) {
    st.FM[i] = rnd() & 255;
    st.BK[i] = 3 * COAT;
  }
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const f = rnd() & 255;
      st.FB[y * W + x] = f;
      st.FB[y * W + x + 1] = f;
      st.FB[(y + 1) * W + x] = f;
      st.FB[(y + 1) * W + x + 1] = f;
    }
  }
  // the lacquer lies unevenly: a smooth field on an eight LED lattice, read from the dust grains
  for (let y = 0; y < H; y++) {
    const r0 = (y & ~7) * W;
    const r1 = ((y + 8) & 127 & ~7) * W;
    const wy = SM[y & 7];
    for (let x = 0; x < W; x++) {
      const c0 = x & ~7;
      const c1 = (x + 8) & 63 & ~7;
      const wx = SM[x & 7];
      const top = (st.FM[r0 + c0] * (256 - wx) + st.FM[r0 + c1] * wx) >> 8;
      const bot = (st.FM[r1 + c0] * (256 - wx) + st.FM[r1 + c1] * wx) >> 8;
      st.TH[y * W + x] = (top * (256 - wy) + bot * wy) >> 8;
    }
  }
  st.cclock = 900 + (rnd() % 600);
  st.pclock = 300 + (rnd() % 400);
  st.bwait = 10;
  st.built = true;
}

// the gold's colour at each depth, built when Layers moves
function buildGold(st, lev) {
  st.glev = lev;
  const t16 = T16[lev];
  let v = 16384; // Q14
  for (let d = 0; d < 256; d++) {
    const g = v >> 6; // 0..256
    // flush gold is pale yellow gold; under the black it goes deep amber
    const m = d < 48 ? d : 48;
    const r = 236 - (((m * 76) / 48) | 0);
    const gg = 184 - (((m * 120) / 48) | 0);
    const b = 92 - (((m * 78) / 48) | 0);
    st.GCOL[d] = ((r * g) >> 8) | (((gg * g) >> 8) << 10) | (((b * g) >> 8) << 20);
    v = (v * t16) >> 16;
    if (v < 16) v = 0;
  }
}

// a new drawing: a set of lines side by side along one bending path that comes in from an edge
function newDrawing(st) {
  const u = (st.k1s + 4096) >> 5; // Brush, 0..256
  st.rq4 = 9 + ((u * u * u * 71) >> 24); // the line's half-width: 0.6 LED, 1.1 at the opening, 5 LED
  st.nstr = 6 - ((u * 5 + 128) >> 8);
  if (st.nstr < 1) st.nstr = 1;
  st.gap = (st.rq4 * 2 + 36) * 16;
  st.vel = 150 - ((u * 64) >> 8);
  const e = rnd() & 3;
  const t = rnd() & 65535;
  let a = 0;
  if (e === 0) {
    st.sx = (4 + ((t * 56) >> 16)) << 8;
    st.sy = -2 << 8;
    a = 16384;
  } else if (e === 1) {
    st.sx = (4 + ((t * 56) >> 16)) << 8;
    st.sy = (H + 1) << 8;
    a = 49152;
  } else if (e === 2) {
    st.sx = -2 << 8;
    st.sy = (6 + ((t * 116) >> 16)) << 8;
    a = 0;
  } else {
    st.sx = (W + 1) << 8;
    st.sy = (6 + ((t * 116) >> 16)) << 8;
    a = 32768;
  }
  st.sa = (a + ((rnd() & 16383) - 8192)) & 65535;
  st.k0 = (rnd() % 361) - 180;
  st.ka = 120 + (rnd() % 260);
  st.kw = 700 + (rnd() % 900);
  st.kp = rnd() & 65535;
  st.kg = (rnd() & 7) === 0 ? 3 + (rnd() % 4) : 0; // now and then the path winds into a whorl
  if (st.kg && (rnd() & 1)) st.kg = -st.kg;
  st.len = (60 + (rnd() % 90)) << 8;
  st.jstr = 0;
  startLine(st);
  st.bmode = 1;
}

function startLine(st) {
  st.bx = st.sx;
  st.by = st.sy;
  st.ba = st.sa;
  st.bs = 0;
  st.ph = st.kp;
  st.drawn = false;
  placeTip(st);
}

function placeTip(st) {
  const o = st.jstr * st.gap - (((st.nstr - 1) * st.gap) >> 1); // Q8 LED off the path
  st.tipx = st.bx - ((sinA(st.ba) * o) >> 14);
  st.tipy = st.by + ((cosA(st.ba) * o) >> 14);
}

// lay wet lacquer in a disc at the tip
function stamp(st, rq4) {
  const cx = st.tipx >> 4; // Q4
  const cy = st.tipy >> 4;
  const ext = (rq4 >> 4) + 2;
  const x0 = (cx >> 4) - ext;
  const y0 = (cy >> 4) - ext;
  const WET = st.WET;
  for (let y = y0; y <= y0 + 2 * ext; y++) {
    if (y < 0 || y >= H) continue;
    const dy = y * 16 + 8 - cy;
    for (let x = x0; x <= x0 + 2 * ext; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x * 16 + 8 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 32768) continue;
      const d = SQ[d2 >> 2];
      let c = (rq4 + 8 - d) * 16;
      if (c <= 0) continue;
      if (c > 255) c = 255;
      const i = y * W + x;
      if (c > WET[i]) WET[i] = c;
    }
  }
}

// the dust that falls a little behind the brush sticks where the lacquer is wet
function dust(st, cxq8, cyq8, rq4) {
  const cx = cxq8 >> 4;
  const cy = cyq8 >> 4;
  const rc = rq4 + 40; // the cloud reaches two and a half LEDs past the line's edge
  const rec = (65536 / rc) | 0;
  const ext = (rc >> 4) + 1;
  const x0 = (cx >> 4) - ext;
  const y0 = (cy >> 4) - ext;
  const c = (st.k4s + 4096) >> 5; // Flakes, 0..256
  const cc = c > 128 ? (c - 128) * 2 : 0; // how coarse: past the middle the dust is flakes
  const tl = cc < 64 ? 0 : ((cc - 64) * 200) >> 8;
  const rate = 40 + ((c * 40) >> 8);
  const { WET, GOLD, GD, FM, FB, BK } = st;
  for (let y = y0; y <= y0 + 2 * ext; y++) {
    if (y < 0 || y >= H) continue;
    const dy = y * 16 + 8 - cy;
    for (let x = x0; x <= x0 + 2 * ext; x++) {
      if (x < 0 || x >= W) continue;
      const i = y * W + x;
      const w = WET[i];
      if (w < 48) continue;
      const dx = x * 16 + 8 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 32768) continue;
      const d = SQ[d2 >> 2];
      if (d >= rc) continue;
      if (FB[i] < tl) continue; // a coarse flake falls in two by two, and the flakes that catch are the ones that shine
      const fall = (((rc - d) * rec) >> 8) * (256 - ((FM[i] * c) >> 10)) >> 8; // 0..256, a little mottled
      if (GD[i] > 0) {
        // new gold over old buried gold: the old is under the new lacquer now
        GD[i] = 0;
        GOLD[i] = 0;
      }
      if (BK[i] < COAT) BK[i] = COAT; // the new lacquer covers any red the stone opened
      let g = GOLD[i] + ((((fall * w) >> 8) * rate) >> 8);
      if (g > 255) g = 255;
      GOLD[i] = g;
    }
  }
}

function brush(st) {
  if (st.bmode === 0) {
    if (st.bwait > 0) {
      st.bwait--;
      return;
    }
    newDrawing(st);
  }
  // the bend at this point of the path
  const s8 = st.bs >> 8;
  let k = st.k0 + ((st.ka * sinA(st.ph)) >> 14) + ((st.kg * s8 * s8) >> 6);
  if (k > 1600) k = 1600;
  if (k < -1600) k = -1600;
  const v = st.vel;
  st.ba = (st.ba + ((k * v) >> 8)) & 65535;
  st.ph = (st.ph + ((st.kw * v) >> 8)) & 65535;
  st.bx += (cosA(st.ba) * v) >> 14;
  st.by += (sinA(st.ba) * v) >> 14;
  st.bs += v;
  placeTip(st);
  // the line swells in from its start and thins out at its end
  const u = (st.bs << 8) / st.len | 0; // 0..256 along
  let p = 256;
  if (u < 26) p = 90 + ((u * 166) / 26 | 0);
  else if (u > 210) p = 256 - (((u - 210) * 170) / 46 | 0);
  if (p < 60) p = 60;
  const rq4 = (st.rq4 * p) >> 8;
  const inside = st.tipx > -(4 << 8) && st.tipx < (W + 4) << 8 && st.tipy > -(4 << 8) && st.tipy < (H + 4) << 8;
  if (inside) {
    stamp(st, rq4);
    st.drawn = true;
  }
  const k2 = st.tpos;
  st.TX[k2] = st.tipx;
  st.TY[k2] = st.tipy;
  st.TV[k2] = inside ? rq4 : 0;
  st.tpos = (k2 + 1) % TRAIL;
  // the end of a line: past its length, or gone off the panel after it was on
  if (st.bs >= st.len || (!inside && st.drawn) || (!inside && st.bs > 40 << 8)) {
    st.jstr++;
    if (st.jstr >= st.nstr) {
      st.bmode = 0;
      st.bwait = 100 + (rnd() % 200);
    } else {
      startLine(st);
    }
  }
}

function coat(st) {
  if (st.cfront < 0) {
    st.cclock--;
    if (st.cclock <= 0) {
      // a coat is a band of half the panel or more, laid from its top edge down
      // over the row that has waited longest
      const span = 64 + (rnd() % 65);
      let yo = 0;
      for (let y = 1; y < H; y++) if (st.RA[y] < st.RA[yo]) yo = y;
      let c0 = yo - (rnd() % span);
      let c1 = c0 + span;
      if (c0 < 0) c0 = 0;
      if (c1 > H) c1 = H;
      st.cfrom = c0;
      st.cto = c1;
      for (let y = c0; y < c1; y++) st.RA[y] = st.now;
      st.cfront = c0 << 8;
      st.cclock = 750 + (rnd() % 350);
    }
    return;
  }
  const r0 = st.cfront >> 8;
  st.cfront += 276; // about a row a step
  let r1 = st.cfront >> 8;
  if (r1 > st.cto) r1 = st.cto;
  const { GOLD, GD, BK } = st;
  for (let y = r0; y < r1; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const b = BK[i] + COAT;
      BK[i] = b > 8 * COAT ? 8 * COAT : b;
      if (GOLD[i]) {
        const g = GD[i] + COAT;
        if (g > 8 * COAT) GOLD[i] = 0; // too deep to ever show again
        GD[i] = GOLD[i] ? g : 0;
      }
    }
  }
  if (st.cfront >> 8 >= st.cto + 10) {
    st.cfront = -1;
    st.cend = st.now;
  }
}

function stone(st) {
  const u3 = (st.k3s + 4096) >> 5; // Polish, 0..256
  if (st.pleft <= 0) {
    if (u3 < 16) return;
    st.pclock--;
    if (st.pclock > 0) return;
    st.pclock = 1700 - u3 * 4 + (rnd() % 500);
    st.pleft = 260 + u3 + (rnd() % 200);
    st.px = (8 + (rnd() % 48)) << 8;
    st.py = (10 + (rnd() % 108)) << 8;
    st.pa = rnd() & 65535;
    st.pturn = (rnd() % 301) - 150;
    st.pr = 128 + ((u3 * 96) >> 8); // 8 to 14 LED
  }
  st.pleft--;
  // the stone drifts on a slowly turning heading and scrubs in small circles
  st.pa = (st.pa + st.pturn) & 65535;
  st.px += (cosA(st.pa) * 80) >> 14;
  st.py += (sinA(st.pa) * 80) >> 14;
  if (st.px < 6 << 8) {
    st.pa = (32768 - st.pa) & 65535;
    st.px = 6 << 8;
  }
  if (st.px > (W - 6) << 8) {
    st.pa = (32768 - st.pa) & 65535;
    st.px = (W - 6) << 8;
  }
  if (st.py < 8 << 8) {
    st.pa = (65536 - st.pa) & 65535;
    st.py = 8 << 8;
  }
  if (st.py > (H - 8) << 8) {
    st.pa = (65536 - st.pa) & 65535;
    st.py = (H - 8) << 8;
  }
  const sc = (st.now * 2731) & 65535; // a scrub every 1.2 s
  const cx = (st.px + ((cosA(sc) * 384) >> 14)) >> 4; // Q4
  const cy = (st.py + ((sinA(sc) * 384) >> 14)) >> 4;
  const pr = st.pr;
  const rec = (65536 / pr) | 0;
  const rate = 2 + ((u3 * 14) >> 8);
  const ext = (pr >> 4) + 1;
  const x0 = (cx >> 4) - ext;
  const y0 = (cy >> 4) - ext;
  const { GOLD, GD, BK, MT, TH } = st;
  for (let y = y0; y <= y0 + 2 * ext; y++) {
    if (y < 0 || y >= H) continue;
    const dy = y * 16 + 8 - cy;
    for (let x = x0; x <= x0 + 2 * ext; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x * 16 + 8 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 32768) continue;
      const d = SQ[d2 >> 2];
      if (d >= pr) continue;
      const f = ((pr - d) * rec) >> 8; // 0..256
      const i = y * W + x;
      // it wears through first where the lacquer is thin
      let hm = 224 + (TH[i] - 128) * 3;
      if (hm < 16) hm = 16;
      if (hm > 512) hm = 512;
      const cut = (f * rate * hm) >> 16;
      const m = (f * 220) >> 8;
      if (m > MT[i]) MT[i] = m;
      if (cut <= 0) continue;
      BK[i] = BK[i] > cut ? BK[i] - cut : 0;
      if (GOLD[i]) {
        if (GD[i] > 0) GD[i] = GD[i] > cut ? GD[i] - cut : 0;
        else if (BK[i] === 0) GOLD[i] = GOLD[i] > cut ? GOLD[i] - cut : 0; // worn through
      }
    }
  }
}

function step(st) {
  st.now++;
  const lev = (st.k2s + 32) >> 6;
  if (lev !== st.glev) buildGold(st, lev > 64 ? 64 : lev);
  // the lacquer dries
  const WET = st.WET;
  for (let i = 0; i < W * H; i++) {
    const w = WET[i];
    if (w) WET[i] = w > 3 ? w - 3 : 0;
  }
  if ((st.now & 1) === 0) {
    const MT = st.MT;
    for (let i = 0; i < W * H; i++) if (MT[i]) MT[i]--;
  }
  brush(st);
  // the dust from where the tip was four tenths of a second ago
  const k = st.tpos; // the oldest
  if (st.TV[k]) dust(st, st.TX[k], st.TY[k], st.TV[k]);
  coat(st);
  stone(st);
}

function prefill(st) {
  for (let i = 0; i < PREFILL; i++) step(st);
  // the first frame has fresh gold on it and the brush at work
  for (let i = 0; i < 1500 && (st.cfront >= 0 || st.now - st.cend < 600 || st.cclock < 400 || st.bmode === 0); i++) step(st);
  if (st.bmode === 0) st.bwait = 0;
  st.filled = true;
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
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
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
  const now = st.now;
  const { GOLD, GD, BK, WET, MT, FM, FB, GCOL } = st;
  const c4 = (st.k4s + 4096) >> 5; // Flakes: how many glints
  const fk = (c4 * c4) >> 6; // and how unevenly the gold lies
  // the lamp's reflection, a soft window that wanders over the lacquer
  const hx = 32 * 4 + ((SIN[((now * 293) >> 10) & 1023] * 88) >> 14); // Q2 LED, 71.6 s
  const hy = 64 * 4 + ((SIN[(((now * 184) >> 10) + 300) & 1023] * 210) >> 14); // 114 s
  const { HLC, HLR } = st;
  for (let x = 0; x < W; x++) {
    let d = x * 4 + 2 - hx;
    if (d < 0) d = -d;
    d -= 30;
    HLC[x] = d <= 0 ? 255 : d >= 64 ? 0 : EDGE[d];
  }
  for (let y = 0; y < H; y++) {
    let d = y * 4 + 2 - hy;
    if (d < 0) d = -d;
    d = (d >> 1) - 26;
    HLR[y] = d <= 0 ? 255 : d >= 64 ? 0 : EDGE[d];
  }
  // the coat's wet front
  const cf = st.cfront;
  const cfrom = st.cfrom;
  const cto = st.cto;
  // the dust cloud
  const dk = st.tpos;
  const drq = st.TV[dk];
  const dcx = st.TX[dk] >> 6; // Q2
  const dcy = st.TY[dk] >> 6;
  const dext = (drq >> 2) + 14; // Q2
  const sparkT = now >> 2;
  for (let y = 0; y < H; y++) {
    const hr = HLR[y];
    let sheen = 0;
    if (cf >= 0 && y >= cfrom && y < cto) {
      const dd = (cf >> 8) - y;
      if (dd > 0 && dd < 10) sheen = (10 - dd) * 5;
    }
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const hl = (HLC[x] * hr) >> 8;
      const mt = MT[i];
      // black lacquer: the lamp's reflection where it is glossy, grey where the stone left it dull
      let base = ((hl * (255 - mt)) >> 8) * 44 + mt * 20;
      base >>= 8;
      let r = base + sheen;
      let g = base + sheen;
      let b = base + sheen;
      // the red coat where the black has worn thin
      const bk = BK[i] + (FB[i] >> 1);
      if (bk < COAT) {
        const rl = REDL[bk >> 2];
        r += (rl * 128) >> 8;
        g += (rl * 22) >> 8;
        b += (rl * 16) >> 8;
      }
      let gv = GOLD[i];
      if (gv) {
        // what the gold is: smooth powder, or dust that settles mottled, or flakes that lie two by two
        const n = (FM[i] * (256 - c4) + FB[i] * c4) >> 8;
        let mg = 256 + (((n - 128) * fk) >> 8);
        if (mg < 24) mg = 24;
        gv = (gv * mg) >> 8;
        const di = GD[i] >> 4;
        const P = GCOL[di > 255 ? 255 : di];
        r += ((P & 1023) * gv) >> 8;
        g += (((P >> 10) & 1023) * gv) >> 8;
        b += ((P >> 20) * gv) >> 8;
        if (di < 8) {
          // flush gold catches the lamp
          const sp = (((hl * (8 - di)) >> 3) * gv) >> 8;
          r += (sp * 60) >> 8;
          g += (sp * 56) >> 8;
          b += (sp * 44) >> 8;
          // and a flake now and then turns to it
          const ph = (FB[i] * 3 + FM[i] + sparkT) & 255;
          if (ph < 3 + (c4 >> 6)) {
            const k = 3 - (ph > 3 ? 3 : ph);
            r += 40 * k;
            g += 36 * k;
            b += 24 * k;
          }
        }
      }
      // wet lacquer shines a little, and the drawing lacquer is red until the gold hides it
      const w = WET[i];
      if (w) {
        const s = (w * (10 + (hl >> 4))) >> 8;
        const e = (w * (256 - (gv > 255 ? 256 : gv))) >> 8;
        r += s + ((e * 120) >> 8);
        g += s + ((e * 26) >> 8);
        b += s + ((e * 14) >> 8);
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      display.setPixel(x, y, r, g, b);
    }
  }
  // the glitter of the falling dust
  if (drq) {
    const x0 = (dcx - dext) >> 2;
    const x1 = (dcx + dext) >> 2;
    const y0 = (dcy - dext) >> 2;
    const y1 = (dcy + dext) >> 2;
    for (let y = y0 < 0 ? 0 : y0; y <= (y1 >= H ? H - 1 : y1); y++) {
      for (let x = x0 < 0 ? 0 : x0; x <= (x1 >= W ? W - 1 : x1); x++) {
        const h = Math.imul(x * 73 + y * 151 + (now >> 2) * 37, -1640531535) >>> 24;
        if (h < 10) display.setPixel(x, y, 255, 214, 140);
      }
    }
  }
}
