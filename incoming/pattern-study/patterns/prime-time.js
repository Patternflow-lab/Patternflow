// ===== Patternflow pattern =====
// Title:   Prime Time
// Family:  samechannel
// Idea:    A block of flats at night seen from across the street, where every living room lit by a television flickers with the programme it is tuned to, so the windows on the same channel blink together and the facade shows by its rhythms which households share a channel, and when a programme breaks for advertisements the kitchens of its viewers light up across the block within a few seconds of each other and go dark again as it comes back.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 601; after the TV pickup, the surge on the British grid when a popular programme breaks and its viewers put the kettle on at once
// Round:   601
// ===============================
// @matrix 64x128
// @knobs Ratings=-1..1, Channels=0..4, Breaks=-1..1, Blinds=-1..1
//
// Knob 1: Ratings. How much of the block is watching. At -1 hardly anyone: the lit windows are reading lamps, kitchens and bedrooms in warm light, many flats are out and a television is rare; at the opening about half the households at home have one on; at 1 nearly every flat is in and watching, and the facade is a wall of coloured screen light pulsing in a few rhythms.
// Knob 2: Channels. One channel on air at 0, three at the opening, five at 4: the news in studio blue, the match in green, a drama in warm and night light, cartoons in loud primaries and a music show in strobing magenta and cyan. With one channel every television in the block blinks as one; a channel taken off air sends its viewers to another.
// Knob 3: Breaks. At -1 no advertising at all, the programmes run on and the households keep their own hours. At the opening each channel breaks every two to four minutes and more than half of its viewers go to the kitchen; at 1 a break comes every half minute to a minute and runs longer, the screens cut fast between bright advertisements, and nearly every viewer gets up, so kitchens light in waves across the block.
// Knob 4: Blinds. At -1 every window is bare and the rooms show inside: the screen light on the back wall, the heads of the people on the sofa, the window bars, and the dark rooms give back the clouds. At the opening about half the windows have slatted blinds or curtains; at 1 all of them do, and the block becomes a quilt of coloured curtains that glow and flicker with the screens behind them, the cloth of the dark rooms showing faintly by the street lamp.
//
// The block. Twelve floors of two flats round a stair, each flat a living room, a kitchen and a bedroom
// across the front, with a water tank and two television aerials on the roof and a shop and the lobby
// at street level. A street lamp below lights the concrete faintly from the foot up, a passing car's
// headlights sweep the lower floors, and each lit window spills a little light onto the wall and the
// balcony rail round it. The glass of a dark room gives back the clouds drifting over the street.
//
// The households. Each flat has one to three people and a routine of its own: in or out, and when in,
// a television, a reading lamp, the kitchen, the bedroom or asleep, each for ten seconds to a minute,
// and nobody changes theirs in the middle of a break. Someone coming home turns the stair lights on
// floor by floor up to their door and someone going out turns them on down to the lobby; each goes
// off a few seconds after them. A person crosses a bare window when the room changes. Through a bare
// window the screen light falls on the back wall, the people on the sofa are dark heads against it,
// and when the match has a goal they stand up. The kitchen strip light flickers when it comes on.
//
// The channels. Each channel cuts from shot to shot at its own pace and each shot has a colour and
// a brightness of its own, so the light in every room tuned to it changes at the same moment. A
// channel breaks for advertisements on its own clock; when it does, some of its viewers go to the
// kitchen a few seconds to ten seconds later and some switch to another channel, and when the
// programme comes back the kitchens go dark and most switchers come back. The pictures are drawn by
// a generator of their own, so turning a knob does not change what is on.
//
// The device twin, prime-time.h, draws the same frames: every number is an integer, the sine is a
// table, and the random generators are xorshifts seeded from 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 2400; // forty seconds before the first frame
const NF = 12; // floors
const NFL = 24; // flats
const NW = 84; // windows, seven to a floor
const NC = 5; // channels at most
const FY0 = 18; // the top floor's slab row
const NCH = 8; // stair chases at most

// the window columns of a floor: x, width, kind (0 living, 1 kitchen, 2 bedroom, 3 stair), flat side
const COLX = [1, 18, 23, 30, 36, 42, 48];
const COLW = [15, 4, 5, 4, 5, 4, 15];
const COLK = [0, 1, 2, 3, 2, 1, 0];
const COLS = [0, 0, 0, -1, 1, 1, 1];
const ROWY = [1, 1, 1, 4]; // first row of a window below its floor's slab, by kind
const ROWH = [6, 4, 5, 4];

// lamps, kitchen lights and curtains
const LAMP = [
  [255, 150, 64],
  [255, 176, 96],
  [246, 196, 140],
  [255, 132, 52],
];
const KIT = [
  [176, 236, 214],
  [210, 240, 236],
  [255, 190, 110],
];
const BED = [
  [230, 120, 52],
  [200, 110, 150],
  [255, 160, 80],
];
const FAB = [
  [214, 52, 40],
  [226, 164, 52],
  [118, 160, 60],
  [44, 150, 140],
  [238, 214, 168],
  [160, 60, 122],
];

// what each channel shows: shots as r, g, b, low and high brightness, weight; then shot lengths
const SHOTS = [
  // the news
  [
    [80, 136, 255, 196, 232, 10],
    [206, 170, 150, 176, 220, 6],
    [150, 200, 120, 120, 200, 2],
    [230, 230, 236, 200, 236, 2],
  ],
  // the match
  [
    [56, 210, 84, 180, 230, 14],
    [210, 150, 120, 140, 210, 3],
    [120, 110, 150, 100, 170, 2],
    [226, 232, 255, 200, 240, 1],
  ],
  // a drama
  [
    [236, 150, 72, 110, 200, 6],
    [44, 64, 170, 50, 120, 5],
    [220, 216, 196, 160, 226, 4],
    [150, 40, 40, 60, 130, 2],
  ],
  // cartoons
  [
    [255, 220, 30, 216, 255, 4],
    [40, 196, 255, 216, 255, 4],
    [255, 70, 150, 206, 255, 4],
    [110, 255, 70, 206, 255, 4],
  ],
  // the music show
  [
    [240, 50, 220, 90, 255, 5],
    [30, 226, 255, 90, 255, 5],
    [140, 70, 255, 70, 230, 4],
    [250, 250, 250, 160, 255, 1],
  ],
  // advertisements, on any channel
  [
    [255, 255, 255, 220, 255, 3],
    [255, 56, 56, 220, 255, 3],
    [255, 220, 40, 220, 255, 3],
    [50, 150, 255, 220, 255, 3],
  ],
];
const SHOTLO = [180, 120, 100, 50, 30, 50];
const SHOTHI = [540, 420, 360, 140, 100, 150];
const POP = [8, 9, 6, 4, 4]; // how many tune in to each channel, by weight
// the kitchen strip light starting: on and off, in ticks
const KFL = [5, 4, 3, 7, 3, 5];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// a sine of 4096 steps a turn, Q14, by Bhaskara's rational form
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}

// ---- the block, laid out once ----

// PW: the window an LED belongs to, or 128 and up for the rest of the block
const K_WALL = 128, K_SLAB = 129, K_RAIL = 130, K_SKY = 131, K_ROOF = 132, K_SHOP = 133, K_LOBBY = 134,
  K_SHUT = 135, K_PAVE = 136, K_AV = 137, K_CANOPY = 138, K_SIGN = 139;
const PW = new Uint8Array(W * H);
const PL = new Uint8Array(W * H); // a window LED's column and row inside it, x + 16 y
const HW = new Uint8Array(W * H); // the window a wall LED takes light from, or 255
const WX = new Int32Array(NW), WY = new Int32Array(NW), WWd = new Int32Array(NW), WHt = new Int32Array(NW);
const WKIND = new Int32Array(NW), WFLAT = new Int32Array(NW), WFLOOR = new Int32Array(NW);
const WU = new Int32Array(NW), WCK = new Int32Array(NW), WFAB = new Int32Array(NW);
function hash(i) {
  let h = Math.imul(i + 7919, 2654435761) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
const WALLV = new Int32Array(H);
for (let y = 0; y < H; y++) WALLV[y] = 20 + ((y * y * 28) >> 14);
{
  PW.fill(K_WALL);
  HW.fill(255);
  for (let y = 0; y < FY0 - 1; y++) for (let x = 0; x < W; x++) PW[y * W + x] = K_SKY;
  // the roof: a parapet, the stair hut, the water tank, two aerials and a dish
  const roof = (x0, y0, x1, y1) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) PW[y * W + x] = K_ROOF;
  };
  roof(0, FY0 - 1, W - 1, FY0 - 1);
  roof(26, 12, 37, 16);
  roof(43, 8, 54, 16);
  roof(45, 7, 52, 7);
  roof(9, 4, 9, 16);
  roof(6, 6, 12, 6);
  roof(7, 9, 11, 9);
  roof(8, 12, 10, 12);
  roof(20, 8, 20, 16);
  roof(17, 10, 23, 10);
  roof(18, 13, 22, 13);
  roof(57, 13, 59, 15);
  roof(56, 14, 56, 14);
  roof(58, 16, 58, 16);
  PW[2 * W + 9] = K_AV;
  PW[2 * W + 10] = K_AV;
  PW[3 * W + 9] = K_AV;
  PW[3 * W + 10] = K_AV;
  // the floors
  for (let f = 0; f < NF; f++) {
    const y0 = FY0 + f * 8;
    for (let x = 0; x < W; x++) PW[y0 * W + x] = K_SLAB;
    for (let c = 0; c < 7; c++) {
      const id = f * 7 + c, k = COLK[c];
      WX[id] = COLX[c];
      WY[id] = y0 + ROWY[k];
      WWd[id] = COLW[c];
      WHt[id] = ROWH[k];
      WKIND[id] = k;
      WFLAT[id] = COLS[c] < 0 ? -1 : f * 2 + COLS[c];
      WFLOOR[id] = f;
      const h = hash(id);
      WU[id] = h & 255;
      WCK[id] = k === 1 ? 1 : k === 3 ? 0 : ((h >>> 8) & 3) < 2 ? 1 : 2;
      WFAB[id] = ((h >>> 12) & 255) % 6;
      for (let ly = 0; ly < WHt[id]; ly++)
        for (let lx = 0; lx < WWd[id]; lx++) {
          const p = (WY[id] + ly) * W + WX[id] + lx;
          PW[p] = id;
          PL[p] = lx + 16 * ly;
        }
      // the balcony rail under a living room
      if (k === 0)
        for (let lx = -1; lx <= WWd[id]; lx++) {
          const p = (y0 + 7) * W + WX[id] + lx;
          PW[p] = K_RAIL;
          HW[p] = id;
        }
    }
  }
  // the wall round each window takes a little of its light
  for (let id = 0; id < NW; id++)
    for (let ly = -1; ly <= WHt[id]; ly++)
      for (let lx = -1; lx <= WWd[id]; lx++) {
        const x = WX[id] + lx, y = WY[id] + ly;
        if (x < 0 || x >= W) continue;
        const p = y * W + x;
        if (PW[p] === K_WALL || PW[p] === K_SLAB) HW[p] = id;
      }
  // the street: a shop, the lobby, a shutter and the pavement
  for (let x = 0; x < W; x++) {
    PW[114 * W + x] = K_CANOPY;
    PW[126 * W + x] = K_PAVE;
    PW[127 * W + x] = K_PAVE;
  }
  for (let x = 2; x <= 23; x++) PW[115 * W + x] = K_SIGN;
  for (let y = 116; y <= 125; y++) {
    for (let x = 2; x <= 23; x++) PW[y * W + x] = K_SHOP;
    for (let x = 28; x <= 35; x++) PW[y * W + x] = K_LOBBY;
    for (let x = 40; x <= 61; x++) PW[y * W + x] = K_SHUT;
  }
}

// the shop's shelves: a colour for each LED of a shelf row
const SHELF = new Uint8Array(22 * 10);
for (let i = 0; i < 22 * 10; i++) SHELF[i] = hash(i + 4000) & 7;
const GOODS = [
  [255, 80, 60],
  [255, 210, 60],
  [60, 170, 255],
  [80, 220, 110],
  [240, 240, 240],
  [255, 120, 200],
  [140, 90, 255],
  [255, 150, 40],
];

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);
// the channels' own generator, so the knobs never change what is on
function rndc(s) {
  let x = s.rc;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rc = x >>> 0;
  return s.rc;
}
const rndci = (s, n) => (((rndc(s) >>> 16) * n) >>> 16);

function newFlat(i) {
  const h = hash(i + 1000);
  return {
    home: 0, lv: 0, kt: 0, bd: 0, tv: 0, ch: 0,
    nt: 0, pa: 0, // the next change of routine; ticks until someone arriving reaches the door
    kp: 0, kq: 0, ko: 0, kc: -1, kf: 0, // the kitchen pickup: on, ticks to on, ticks to off, its channel, strip light starting
    lw: 0, // the living room lamp before the pickup
    zo: -1, // the channel a switcher left
    wk: -1, wd: 1, // a person crossing the living room: column in Q4, direction
    hh: 1 + ((h >>> 4) % 3), // people in the household
    lamp: (h >>> 8) & 3,
    kl: ((h >>> 12) & 255) % 3,
    bl: ((h >>> 20) & 255) % 3,
  };
}
function newChannel() {
  return { g: 0, r: 0, gg: 0, b: 0, lv: 0, lt: 0, st: 0, mt: 0, br: 0, pt: 0, bt: 0, gl: 0, gt: 0 };
}
function newState() {
  const F = [];
  for (let i = 0; i < NFL; i++) F.push(newFlat(i));
  const C = [];
  for (let i = 0; i < NC; i++) C.push(newChannel());
  const CH = [];
  for (let i = 0; i < NCH; i++) CH.push({ on: 0, f: 0, to: 0, d: 0, t: 0 });
  return {
    init: 0, rs: 1, rc: 1, acc: 0, tk: 0, nch: 3, rv: 0, bv: 0, cv: 0,
    F, C, CH, SL: new Int32Array(NF), lob: 0,
    c1: 0, c2: 0, c3: 0, c4: 0, // the clouds, and their reflection in the glass
    sw: -1, swd: 1, swt: 600, // someone in the shop
    cx: -999, cv2: 0, ct: 120, // a car's headlights crossing the foot of the block: column in Q4, step, ticks to the next
  };
}

// ---- the channels ----

function newShot(s, c, g) {
  const C = s.C[c];
  const T = SHOTS[g];
  let tot = 0;
  for (let i = 0; i < 4; i++) tot += T[i][5];
  let k = rndci(s, tot), i = 0;
  while (k >= T[i][5]) {
    k -= T[i][5];
    i++;
  }
  const e = T[i];
  // each shot its own cast round its kind
  C.r = e[0] + rndci(s, 41) - 20;
  C.gg = e[1] + rndci(s, 41) - 20;
  C.b = e[2] + rndci(s, 41) - 20;
  if (C.r < 0) C.r = 0;
  if (C.r > 255) C.r = 255;
  if (C.gg < 0) C.gg = 0;
  if (C.gg > 255) C.gg = 255;
  if (C.b < 0) C.b = 0;
  if (C.b > 255) C.b = 255;
  C.lt = e[3] + rndci(s, e[4] - e[3] + 1);
  C.st = SHOTLO[g] + rndci(s, SHOTHI[g] - SHOTLO[g] + 1);
}

// ticks between breaks and the length of a break, by the Breaks knob
function breakGap(s) {
  const b = s.bv;
  const lo = b < 0 ? 7200 + ((-b * 7200) >> 8) : 7200 - ((b * 5400) >> 8);
  return lo + rndci(s, lo);
}
function breakLen(s) {
  return 1200 + rndci(s, 1200 + ((s.bv + 256) * 4));
}

function tickChannel(s, c) {
  const C = s.C[c];
  const g = C.br ? 5 : c;
  if (--C.st <= 0) newShot(s, c, g);
  // a small unsteadiness in the picture, every eighth of a second
  if (--C.mt <= 0) {
    C.mt = 8;
    C.g = C.lt + rndci(s, 41) - 20;
  }
  // the match: a goal now and then, a flash and then the replays
  if (c === 1 && !C.br) {
    if (C.gl > 0) {
      C.gl--;
      if (C.gl > 560) C.g = 255;
    } else if (--C.gt <= 0) {
      C.gt = 9000 + rndci(s, 12600);
      C.gl = 600;
      C.r = 236;
      C.gg = 255;
      C.b = 236;
      C.st = 40;
    }
  }
  let t = C.g;
  if (t < 0) t = 0;
  if (t > 255) t = 255;
  C.lv += (t - C.lv) >> 2;
  // the breaks
  if (s.bv <= -240) {
    if (C.br) {
      C.br = 0;
      endBreak(s, c);
    }
    return;
  }
  if (C.br) {
    if (--C.bt <= 0) {
      C.br = 0;
      C.pt = breakGap(s);
      newShot(s, c, c);
      endBreak(s, c);
    }
  } else if (--C.pt <= 0) {
    C.br = 1;
    C.bt = breakLen(s);
    newShot(s, c, 5);
    startBreak(s, c);
  }
}

// ---- the households ----

function pickChannel(s, not) {
  let tot = 0;
  for (let c = 0; c < s.nch; c++) if (c !== not && !s.C[c].br) tot += POP[c];
  if (tot === 0) {
    for (let c = 0; c < s.nch; c++) if (c !== not) tot += POP[c];
    if (tot === 0) return 0;
    let k = rndi(s, tot);
    for (let c = 0; c < s.nch; c++) {
      if (c === not) continue;
      if (k < POP[c]) return c;
      k -= POP[c];
    }
    return 0;
  }
  let k = rndi(s, tot);
  for (let c = 0; c < s.nch; c++) {
    if (c === not || s.C[c].br) continue;
    if (k < POP[c]) return c;
    k -= POP[c];
  }
  return 0;
}

function livingLit(F) {
  return F.home && (F.lv || F.tv);
}

// a person walks across the living room when it changes
function cross(s, F, was) {
  if (!livingLit(F) && !was) return;
  F.wd = rndi(s, 2) ? 1 : -1;
  F.wk = F.wd > 0 ? -32 : 15 * 16 + 16;
}

function activity(s, F) {
  const was = livingLit(F);
  F.kp = F.kq = F.ko = 0;
  F.kc = -1;
  // more people find something to watch when more is on
  let tvp = ((118 + ((s.rv * 120) >> 8)) * (176 + s.nch * 32)) >> 8;
  tvp = tvp < 12 ? 12 : tvp > 236 ? 236 : tvp;
  F.lv = 0;
  F.kt = 0;
  F.bd = 0;
  F.tv = 0;
  if (rndi(s, 256) < tvp) {
    F.tv = 1;
    F.lv = rndi(s, 256) < 100 ? 1 : 0;
    F.ch = pickChannel(s, -1);
    // someone else in the house is elsewhere
    const o = F.hh > 1 ? rndi(s, 256) : 255;
    if (o < 60) {
      F.kt = 1;
      F.kf = 27;
    } else if (o < 110) F.bd = 1;
    F.nt = 900 + rndi(s, 2700);
  } else {
    const k = rndi(s, 256);
    if (k < 110) F.lv = 1;
    else if (k < 174) {
      F.kt = 1;
      F.kf = 27;
    } else if (k < 244) F.bd = 1;
    F.nt = 480 + rndi(s, 1920);
  }
  F.zo = -1;
  cross(s, F, was);
}

function chase(s, f, up) {
  for (let i = 0; i < NCH; i++) {
    const c = s.CH[i];
    if (c.on) continue;
    c.on = 1;
    c.d = up ? -1 : 1;
    c.f = up ? NF : f;
    c.to = up ? f : NF;
    c.t = 0;
    if (up) s.lob = 900;
    return 50 * (NF - f) + 20;
  }
  return 20;
}

function tickFlat(s, i) {
  const F = s.F[i];
  // a switcher whose channel went off air
  if (F.tv && F.ch >= s.nch) F.ch = pickChannel(s, -1);
  if (F.zo >= s.nch) F.zo = -1;
  if (F.pa > 0) {
    if (--F.pa === 0) {
      F.home = 1;
      activity(s, F);
    }
  } else if (--F.nt <= 0) {
    // nobody changes their evening in the middle of a break
    if (F.kc >= 0) F.nt = 60;
    else if (F.home) {
      let out = 30 - ((s.rv * 22) >> 8);
      out = out < 6 ? 6 : out > 64 ? 64 : out;
      if (rndi(s, 256) < out) {
        const was = livingLit(F);
        F.home = 0;
        F.lv = F.kt = F.bd = F.tv = 0;
        F.kp = F.kq = F.ko = 0;
        F.kc = -1;
        F.zo = -1;
        if (was) cross(s, F, 1);
        chase(s, i >> 1, 0);
        F.nt = 600 + rndi(s, 2400);
      } else activity(s, F);
    } else {
      F.pa = chase(s, i >> 1, 1);
    }
  }
  // the kitchen during a break
  if (F.kq > 0 && --F.kq === 0) {
    F.kp = 1;
    if (!F.kt) F.kf = 27;
    // whoever gets up puts the big light on and crosses the room to the kitchen
    F.lw = F.lv;
    F.lv = 1;
    cross(s, F, 1);
  }
  if (F.ko > 0 && --F.ko === 0) {
    F.kp = 0;
    F.kc = -1;
    F.lv = F.lw;
  }
  if (F.kf > 0) F.kf--;
  // now and then a viewer flicks to another channel
  if (F.tv && s.nch > 1 && F.zo < 0 && F.kc < 0 && rndi(s, 3000) === 0) F.ch = pickChannel(s, F.ch);
  if (F.wk > -64) {
    F.wk += F.wd * 3;
    if (F.wk < -40 || F.wk > 15 * 16 + 24) F.wk = -64;
  } else if (livingLit(F) && rndi(s, 2400) === 0) cross(s, F, 1);
}

function startBreak(s, c) {
  let pk = 150 + ((s.bv * 96) >> 8);
  pk = pk < 10 ? 10 : pk;
  for (let i = 0; i < NFL; i++) {
    const F = s.F[i];
    if (!F.home || !F.tv || F.ch !== c || F.kc >= 0) continue;
    const r = rndi(s, 256);
    if (r < pk) {
      F.kc = c;
      F.kq = 60 + rndi(s, 540);
      F.ko = 0;
    } else if (r < pk + 60 && s.nch > 1) {
      F.zo = c;
      F.ch = pickChannel(s, c);
    }
  }
}

function endBreak(s, c) {
  for (let i = 0; i < NFL; i++) {
    const F = s.F[i];
    if (F.kc === c) {
      if (F.kq > 0) {
        F.kq = 0;
        F.kc = -1;
      } else if (F.ko === 0) F.ko = 30 + rndi(s, 400);
    }
    if (F.zo === c) {
      if (F.tv && rndi(s, 256) < 160) F.ch = c;
      F.zo = -1;
    }
  }
}

function tick(s) {
  s.tk = s.tk === 96 ? 0 : s.tk + 1;
  for (let c = 0; c < NC; c++) tickChannel(s, c);
  for (let i = 0; i < NFL; i++) tickFlat(s, i);
  // the stair lights
  for (let f = 0; f < NF; f++) if (s.SL[f] > 0) s.SL[f]--;
  if (s.lob > 0) s.lob--;
  for (let i = 0; i < NCH; i++) {
    const c = s.CH[i];
    if (!c.on) continue;
    if (c.t-- > 0) continue;
    c.t = 50;
    if (c.f >= 0 && c.f < NF) s.SL[c.f] = 80;
    if (c.f === c.to) {
      c.on = 0;
      if (c.to === NF) s.lob = 900;
      continue;
    }
    c.f += c.d;
  }
  // the clouds drift and the shop has a customer now and then
  s.c1 = (s.c1 + 7) & 65535;
  s.c2 = (s.c2 + 3) & 65535;
  s.c3 = (s.c3 + 11) & 65535;
  s.c4 = (s.c4 - 8) & 65535;
  if (s.cx > -999) {
    s.cx += s.cv2;
    if (s.cx < -40 * 16 || s.cx > (W + 40) * 16) s.cx = -999;
  } else if (--s.ct <= 0) {
    s.ct = 240 + rndi(s, 720);
    s.cv2 = (rndi(s, 2) ? 1 : -1) * (12 + rndi(s, 10));
    s.cx = s.cv2 > 0 ? -40 * 16 : (W + 40) * 16;
  }
  if (s.sw > -64) {
    s.sw += s.swd * 2;
    if (s.sw < -40 || s.sw > 22 * 16 + 24) s.sw = -64;
  } else if (--s.swt <= 0) {
    s.swt = 900 + rndi(s, 2400);
    s.swd = rndi(s, 2) ? 1 : -1;
    s.sw = s.swd > 0 ? -32 : 22 * 16 + 16;
  }
}

function count(s, n) {
  s.nch = n;
  for (let c = n; c < NC; c++) {
    if (s.C[c].br) endBreak(s, c);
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
  s.rv = cl(kv[0], -256, 256);
  let nk = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  s.bv = cl(kv[2], -256, 256);
  s.cv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rc = (rnd32() | 1) >>> 0;
    s.nch = nk + 1;
    for (let c = 0; c < NC; c++) {
      const C = s.C[c];
      newShot(s, c, c);
      C.lv = C.lt;
      C.pt = 1 + rndci(s, breakGap(s));
      C.gt = 3000 + rndci(s, 9000);
    }
    s.c1 = rndci(s, 65536);
    s.c2 = rndci(s, 65536);
    s.c3 = rndci(s, 65536);
    s.c4 = rndci(s, 65536);
    for (let i = 0; i < NFL; i++) {
      const F = s.F[i];
      if (rndi(s, 256) < 216) {
        F.home = 1;
        activity(s, F);
        F.wk = -64;
        F.kf = 0;
      } else F.nt = 1 + rndi(s, 4800);
      F.nt = 1 + rndi(s, F.nt);
    }
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (nk + 1 !== s.nch) count(s, nk + 1);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

// the headlights' wash by column
const sweep = new Int32Array(W);
// each window's light this frame, and how it is covered
const LR = new Int32Array(NW), LG = new Int32Array(NW), LB = new Int32Array(NW);
const LCOV = new Int32Array(NW); // 0 bare, 1 blinds, 2 curtains
const LSIT = new Int32Array(NW); // people on the sofa, 2 standing for a goal
const LWK = new Int32Array(NW); // a person crossing: column, or -99
const LTV = new Int32Array(NW); // the channel on the screen, plus one, or 0

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const cth = 128 + (s.cv >> 1);
  for (let id = 0; id < NW; id++) {
    const k = WKIND[id];
    let r = 0, g = 0, b = 0, sit = 0, wk = -99, tvs = 0;
    if (k === 3) {
      let l = s.SL[WFLOOR[id]];
      if (l > 0) {
        l = l > 32 ? 200 : l * 6;
        r = (170 * l) >> 8;
        g = (186 * l) >> 8;
        b = (160 * l) >> 8;
      }
    } else {
      const F = s.F[WFLAT[id]];
      if (F.home && k === 0 && (F.lv || F.tv)) {
        if (F.lv) {
          const L = LAMP[F.lamp];
          r = (L[0] * 180) >> 8;
          g = (L[1] * 180) >> 8;
          b = (L[2] * 180) >> 8;
        }
        if (F.tv) {
          // screen light on the walls: the picture's colour over the cold white of the screen
          const C = s.C[F.ch];
          const lv = (C.lv * 250) >> 8;
          r += (((C.r * 3 + 120) >> 2) * lv) >> 8;
          g += (((C.gg * 3 + 168) >> 2) * lv) >> 8;
          b += (((C.b * 3 + 255) >> 2) * lv) >> 8;
          sit = F.hh > 1 ? 2 : 1;
          tvs = F.ch + 1;
          if (F.ch === 1 && C.gl > 480 && C.gl < 590) sit += 4;
        } else sit = 1;
        wk = F.wk > -64 ? F.wk >> 4 : -99;
      } else if (F.home && k === 1 && (F.kt || F.kp)) {
        let on = 1;
        if (F.kf > 0) {
          let t = 27 - F.kf, j = 0;
          while (j < 6 && t >= KFL[j]) {
            t -= KFL[j];
            j++;
          }
          on = j < 6 ? (j & 1 ? 0 : 1) : 1;
        }
        if (on) {
          const L = KIT[F.kl];
          r = (L[0] * 216) >> 8;
          g = (L[1] * 216) >> 8;
          b = (L[2] * 216) >> 8;
          sit = 1;
        }
      } else if (F.home && k === 2 && F.bd) {
        const L = BED[F.bl];
        r = (L[0] * 176) >> 8;
        g = (L[1] * 176) >> 8;
        b = (L[2] * 176) >> 8;
      }
    }
    LR[id] = r;
    LG[id] = g;
    LB[id] = b;
    LCOV[id] = k === 3 || WU[id] >= cth ? 0 : WCK[id];
    LSIT[id] = sit;
    LWK[id] = wk;
    LTV[id] = tvs;
  }
  // the sky over the roof
  const avOn = s.tk < 40;
  // a passing car's headlights wash the foot of the block
  for (let x = 0; x < W; x++) {
    let w = 0;
    if (s.cx > -999) {
      let d = (x * 16 + 8 - s.cx) >> 4;
      d = d < 0 ? -d : d;
      w = d < 18 ? (18 - d) * 14 : 0;
    }
    sweep[x] = w;
  }
  const lobL = 120 + (s.lob > 0 ? (s.lob > 60 ? 110 : (s.lob * 110) / 60 | 0) : 0);
  for (let y = 0; y < H; y++) {
    const wv = WALLV[y];
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const id = PW[p];
      let r, g, b;
      if (id < NW) {
        const lx = PL[p] & 15, ly = PL[p] >> 4, k = WKIND[id];
        r = LR[id];
        g = LG[id];
        b = LB[id];
        let v = 256;
        const cov = LCOV[id];
        if (cov === 2) {
          // curtains: the light comes through the cloth, in folds, a gap in the middle
          const fb = FAB[WFAB[id]];
          const mid = k === 0 && lx === 7;
          if (!mid) {
            // the cloth glows in its own colour with the room's brightness and a little of its
            // light, and the street lamp shows it faintly when the room is dark
            const lu = ((r * 77 + g * 150 + b * 29) >> 9) + wv + (wv >> 1) + 16;
            r = ((fb[0] * lu) >> 7) + (r >> 3);
            g = ((fb[1] * lu) >> 7) + (g >> 3);
            b = ((fb[2] * lu) >> 7) + (b >> 3);
            v = (lx >> 1) & 1 ? 120 : 200;
          }
        } else if (cov === 1) {
          // slats, pale from the street when the room is dark
          v = ly & 1 ? 28 : 200;
          if (!(ly & 1)) {
            r += 48;
            g += 46;
            b += 42;
          }
        } else {
          // bare: the room's depth, the sofa and the people on it, a person crossing
          if (k === 0) {
            // the ceiling a little darker, the sofa back along the sill
            v = ly === 0 ? 210 : ly === 5 ? 120 : 256;
            const sit = LSIT[id];
            const side = WFLAT[id] & 1;
            if (sit & 3) {
              const st = sit & 4;
              for (let q = 0; q < (sit & 3); q++) {
                const hx = side ? (q === 0 ? 9 : 4) : q === 0 ? 4 : 9;
                if ((lx === hx || lx === hx + 1) && (st ? ly >= 2 && ly <= 4 : ly === 4)) v = 40;
              }
            }
            const wk = LWK[id];
            if (wk > -99 && (lx === wk || lx === wk + 1) && ly >= 1) v = 34;
            // the screen itself, side on against the far wall
            const tv = LTV[id];
            if (tv && ly >= 2 && ly <= 3 && (side ? lx === 1 || lx === 2 : lx === 12 || lx === 13)) {
              const C = s.C[tv - 1];
              const lv = (C.lv * 280) >> 8;
              r = (C.r * lv) >> 8;
              g = (C.gg * lv) >> 8;
              b = (C.b * lv) >> 8;
              v = 256;
            }
          } else if (k === 1) {
            if (ly === 0) v = 170;
            else if (LSIT[id] && lx === 1 + (WFLAT[id] & 1)) v = 50;
          } else if (k === 2) {
            v = 256 - (WFLAT[id] & 1 ? (4 - lx) * 22 : lx * 22);
          } else {
            if (lx + ly === 3) v = 120;
          }
        }
        // the window bars
        if ((k === 0 && lx === 7 && cov !== 2) || (k === 2 && lx === 2)) v = (v * 70) >> 8;
        r = (r * v) >> 8;
        g = (g * v) >> 8;
        b = (b * v) >> 8;
        // the glass gives back the clouds over the street, where the room is dim enough to let it
        const m = r > g ? (r > b ? r : b) : g > b ? g : b;
        if (cov === 0 && m < 160) {
          let n = ((sinQ(x * 900 + y * 520 + s.c3) + sinQ(x * 1300 - y * 760 + s.c4)) >> 7) + 90;
          n = n < 0 ? 0 : (n * (160 - m)) >> 7;
          r += 3 + ((n * 30) >> 8);
          g += 4 + ((n * 28) >> 8);
          b += 7 + ((n * 48) >> 8);
        } else {
          r += 3;
          g += 4;
          b += 7;
        }
      } else if (id === K_WALL || id === K_SLAB) {
        const vv = (id === K_SLAB ? wv + 8 : wv) + (y > 60 ? (sweep[x] * (y - 60)) >> 9 : 0);
        r = vv + (vv >> 3);
        g = vv;
        b = vv - (vv >> 3);
        const h = HW[p];
        if (h !== 255) {
          r += LR[h] >> 4;
          g += LG[h] >> 4;
          b += LB[h] >> 4;
        }
      } else if (id === K_RAIL) {
        const h = HW[p];
        const vv = wv + 4;
        r = vv + (LR[h] >> 3);
        g = vv + (LG[h] >> 3);
        b = vv + (LB[h] >> 3);
        if ((x & 1) === 0) {
          r = (r * 3) >> 2;
          g = (g * 3) >> 2;
          b = (b * 3) >> 2;
        }
      } else if (id === K_SKY) {
        const n = (sinQ(x * 1100 + y * 2600 + s.c1) + sinQ(x * 700 - y * 1500 + s.c2) + sinQ(x * 2300 + 900 * y - s.c1)) >> 6;
        let c = n - 200 + y * 10;
        c = c < 0 ? 0 : c;
        r = 8 + y * 4 + ((c * 20) >> 8);
        g = 8 + y * 2 + (y >> 1) + ((c * 11) >> 8);
        b = 26 + y + ((c * 15) >> 8);
      } else if (id === K_ROOF) {
        r = 2;
        g = 2;
        b = 3;
      } else if (id === K_AV) {
        r = avOn ? 255 : 30;
        g = avOn ? 24 : 2;
        b = avOn ? 16 : 2;
      } else if (id === K_SHOP) {
        const lx = x - 2, ly = y - 116;
        r = 104;
        g = 124;
        b = 128;
        if (ly === 2 || ly === 3 || ly === 6 || ly === 7) {
          const gd = GOODS[SHELF[(ly >> 2) * 8 + ((lx + (ly >> 2)) / 3 | 0)]];
          r = (gd[0] * 104) >> 8;
          g = (gd[1] * 104) >> 8;
          b = (gd[2] * 104) >> 8;
          if (ly === 3 || ly === 7) {
            r = (r * 3) >> 2;
            g = (g * 3) >> 2;
            b = (b * 3) >> 2;
          }
        } else if (ly === 9) {
          r = 90;
          g = 104;
          b = 110;
        }
        const sw = s.sw > -64 ? s.sw >> 4 : -99;
        if ((lx === sw || lx === sw + 1) && ly >= 3) {
          r = 30;
          g = 34;
          b = 40;
        }
        if (ly === 3 && (lx === sw || lx === sw + 1) && sw > -99) {
          r = 46;
          g = 40;
          b = 40;
        }
      } else if (id === K_SIGN) {
        const z = ((x - 2) >> 2) % 3;
        r = z === 0 ? 40 : z === 1 ? 255 : 30;
        g = z === 0 ? 210 : z === 1 ? 130 : 120;
        b = z === 0 ? 90 : z === 1 ? 30 : 255;
      } else if (id === K_LOBBY) {
        const lx = x - 28;
        r = (230 * lobL) >> 8;
        g = (186 * lobL) >> 8;
        b = (124 * lobL) >> 8;
        if (lx === 3 || lx === 4 || y === 116) {
          r >>= 2;
          g >>= 2;
          b >>= 2;
        }
      } else if (id === K_SHUT) {
        const vv = wv + ((y & 1) ? 0 : 8) + ((sweep[x] * (y - 60)) >> 9);
        r = vv;
        g = vv;
        b = vv + 2;
      } else if (id === K_CANOPY) {
        r = 44 + (sweep[x] >> 3);
        g = 42 + (sweep[x] >> 3);
        b = 42 + (sweep[x] >> 3);
      } else {
        // the wet pavement, with the shop's light in it
        r = 16;
        g = 16;
        b = 18;
        if (x >= 2 && x <= 23) {
          r += 24;
          g += 30;
          b += 32;
        } else if (x >= 28 && x <= 35) {
          r += (lobL * 40) >> 8;
          g += (lobL * 30) >> 8;
          b += (lobL * 18) >> 8;
        }
        if (y === 127) {
          r >>= 1;
          g >>= 1;
          b >>= 1;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
