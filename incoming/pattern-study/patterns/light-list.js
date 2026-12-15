// ===== Patternflow pattern =====
// Title:   Light List
// Family:  lightlist
// Idea:    Every light on a coast at night names itself by its own rhythm and colour, the red and green buoys flashing their codes down the channel, the lighthouse its three, the pier heads their pair, so the water holds a polyrhythm that never lines up the same way twice; a sector light shows red, white or green by the bearing it is seen from and two leading lights stand one above the other only on the channel's line, so as the anchored boat swings the colour flips and the pair slides apart, and every light lays its own broken column down the black water.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the light characteristics of the IALA maritime buoyage system, red and green lateral marks that flash, quick-flash, occult or show isophase, groups of flashes and Morse letters, and the sector and leading lights of a harbour approach, as a List of Lights sets them out (from memory); original, pattern round 519; each light keeps its own lantern clock, the view is the perspective of a boat lying in the approach, and the glitter of a light on rough water spreads down the panel by the slopes of the waves
// Round:   519
// ===============================
// @matrix 64x128
// @knobs Bearing=-1..1, Buoys=0..4, Chop=-1..1, Murk=-1..1
//
// Knob 1: Bearing. Where the boat lies across the approach. At -1 it is well to port of the channel, the sector light burns red, the leading lights stand apart and the near buoys swing off the panel's right; at the opening it lies on the line and sheers either side of it on its cable, so the sector light turns red or green now and then; at 1 it is well to starboard and everything mirrors.
// Knob 2: Buoys. How many pairs of channel buoys are lit, counted from the boat out towards the harbour: none at 0, the six nearest at the opening, all eight at 3, and at 4 the marks off the channel as well, a wreck's cardinal and three more. The nearest pair lies a stone's throw away, low on the panel, and its lanterns swell into balls.
// Knob 3: Chop. The sea. At -1 it is glassy and every light stands over a short clean double of itself; at the opening a breeze breaks each reflection into a column of shards a few lanterns long; at 1 the columns are wide, torn and swaying, run the length of the water and the buoys bob.
// Knob 4: Murk. The air. At -1 it is clear and the far town shows as a row of pinpoints; at the opening a light haze rings each light; at 1 a fog hides the far lights, swells the near ones into soft balls and turns the lighthouse's flash into a glow over the headland.
//
// The approach. The boat lies at anchor in the channel of a small harbour and sheers on its cable, so the whole view drifts a little from side to side. The lighthouse on the headland shows three white flashes every twenty seconds; the pier heads a red and a green flash every three; the sector light on the harbour wall occults every five seconds in red, white or green; the leading lights on the hill behind are a steady front light and an occulting rear one. A row of lamps along the quay marks the shore, and the rest of the town climbs the hill behind it. Each buoy keeps its own lantern clock, a little fast or slow, so their codes drift through each other. Four other boats lie in the anchorage either side, each a white masthead light swinging on its own cable. Up in the town a window lights or goes dark about once a minute. Cat's paws run down the water from the harbour every few seconds and break the columns they cross wider, and the swell comes in groups that light more shards as they pass. Every few minutes a ship takes about a minute to cross the approach behind the buoys, a dark hull with a row of lit ports hiding what lies beyond it, and every few minutes a fog bank drifts across from one side and swallows the lights it passes.

const W = 64;
const H = 128;
const HZ = 18; // the horizon row
const HZ16 = HZ * 16;
const CAMH = 100; // the eye above the water, dm
const FX = 512; // screen x, 1/16 LED, per dm of offset per m of distance
// screen y: the water is stretched down the tall panel by distance, and a
// light stands above its water by a smaller scale
const FYW = 1600;
const FYH = 640;
const WY = CAMH * FYW;
const NL = 64; // lights at most
const NP = 8; // buoy pairs
const STEP = 20; // ms, the step of the sea and the events

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// e^(-i/16), Q16, by repeated integer products
const EXPT = new Int32Array(256);
{
  let a = 65536;
  for (let i = 0; i < 256; i++) {
    EXPT[i] = a;
    a = Math.floor((a * 61566) / 65536);
  }
}
// 160/(256 - t), Q8, the shards' brightness over their threshold t
const GL = new Int32Array(256);
for (let t = 0; t < 256; t++) GL[t] = Math.floor((160 << 8) / (256 - t));
// 48/w, Q12, the shards' falloff across their width w
const IW = new Int32Array(128);
for (let i = 1; i < 128; i++) IW[i] = Math.floor((48 << 12) / i);

// the eye's response to the summed light, an eighth of it -> 0..255
const TM = new Uint8Array(8192);
for (let i = 0; i < 8192; i++) {
  const x = i * 8;
  const v = Math.floor((300 * x) / (x + 1400));
  TM[i] = v > 255 ? 255 : v;
}

// colours, Q8 per channel
const COL = [
  255, 34, 22, // 0 port red
  30, 255, 96, // 1 starboard green
  255, 236, 200, // 2 white
  255, 196, 40, // 3 yellow
  255, 150, 64, // 4 town, sodium
  255, 214, 150, // 5 leading lights, warm white
  255, 252, 236, // 6 the lighthouse
  255, 120, 40, // 7 windows of a ship
];

// the lamps as the eye takes them in: a sixteenth of each colour lent to the
// other two, so the brightest cores burn toward white
const LAMP = new Int32Array(24);
for (let c = 0; c < 8; c++) {
  const r = COL[c * 3];
  const g = COL[c * 3 + 1];
  const b = COL[c * 3 + 2];
  LAMP[c * 3] = r + ((g + b) >> 4);
  LAMP[c * 3 + 1] = g + ((r + b) >> 4);
  LAMP[c * 3 + 2] = b + ((r + g) >> 4);
}

// codes: period ms, ramp ms, then up to four flashes as start and length, ms
const CODES = [
  4000, 40, 0, 500, 0, 0, 0, 0, 0, 0, // 0 Fl 4s
  6000, 40, 0, 400, 1100, 400, 0, 0, 0, 0, // 1 Fl(2) 6s
  1000, 30, 0, 450, 0, 0, 0, 0, 0, 0, // 2 Q
  600, 25, 0, 260, 0, 0, 0, 0, 0, 0, // 3 VQ
  10000, 40, 0, 400, 1000, 400, 2000, 400, 0, 0, // 4 Fl(3) 10s
  4000, 60, 0, 2000, 0, 0, 0, 0, 0, 0, // 5 Iso 4s
  5000, 50, 0, 3800, 0, 0, 0, 0, 0, 0, // 6 Oc 5s
  8000, 40, 0, 300, 600, 1100, 0, 0, 0, 0, // 7 Mo(A) 8s
  3000, 40, 0, 600, 0, 0, 0, 0, 0, 0, // 8 Fl 3s, the pier heads
  20000, 160, 0, 500, 2200, 500, 4400, 500, 0, 0, // 9 Fl(3) 20s, the lighthouse
  2000, 1, 0, 2000, 0, 0, 0, 0, 0, 0, // 10 F, steady
  4000, 60, 0, 3000, 0, 0, 0, 0, 0, 0, // 11 Oc 4s, the rear leading light
  5000, 50, 0, 4000, 0, 0, 0, 0, 0, 0, // 12 Oc 5s, the sector light
  5000, 40, 0, 250, 500, 250, 1000, 250, 0, 0, // 13 VQ(3) 5s, a cardinal mark
  5000, 40, 0, 700, 0, 0, 0, 0, 0, 0, // 14 Fl Y 5s
  2500, 40, 0, 300, 0, 0, 0, 0, 0, 0, // 15 Fl 2.5s
  2000, 40, 0, 1000, 0, 0, 0, 0, 0, 0, // 16 Iso 2s
  6000, 60, 0, 3000, 0, 0, 0, 0, 0, 0, // 17 Iso 6s
  6000, 50, 0, 3300, 3800, 1700, 0, 0, 0, 0, // 18 Oc(2) 6s
  10000, 80, 0, 2000, 0, 0, 0, 0, 0, 0, // 19 LFl 10s
];
// the codes of the port and starboard buoys, pair by pair from the harbour
// out; the lit pairs nearer the boat show isophase, quick and occulting
// lights, the far ones flashes
const PORTC = [0, 4, 19, 16, 2, 17, 6, 3];
const STBC = [1, 7, 5, 18, 3, 16, 2, 17];
// the buoy pairs: distance m, and the channel's middle, dm
const PD = [900, 560, 380, 275, 205, 155, 120, 96];
const PC = [-30, -15, 0, 10, 10, 10, 5, 0];
const HALFW = 60; // the channel's half width, dm
const LANDD = 2400; // how far the coast lies, m

// kinds
const K_TOWN = 0;
const K_BUOY = 1;
const K_PIER = 2;
const K_HOUSE = 3;
const K_LEAD = 4;
const K_SECTOR = 5;
const K_MARK = 6;
const K_WIN = 7; // a lit window on the hill, someone comes and goes
const K_ANCHOR = 8; // another boat at anchor, its white light at the masthead

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    acc: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    n: 0,
    kind: new Uint8Array(NL),
    col: new Uint8Array(NL),
    code: new Uint8Array(NL),
    pair: new Int8Array(NL), // buoy pair, -1 for the rest
    xw: new Int32Array(NL), // across, dm
    d: new Int32Array(NL), // distance, m
    h: new Int32Array(NL), // height, dm
    pw: new Int32Array(NL), // power, Q8
    lt: new Int32Array(NL), // lantern clock, Q8 ms within its period
    rate: new Int32Array(NL), // lantern clock rate, Q12
    off: new Int32Array(NL), // where its glints start in the sea table
    bob: new Int32Array(NL), // swell phase, 1024 a turn
    wl: new Int32Array(NL), // a window's light, Q8
    won: new Uint8Array(NL), // whether someone is in
    tw: new Int32Array(NL), // the twinkle of a far light through the air over the water
    sea: new Uint8Array(256), // wave heights, the glints
    sea2: new Uint8Array(256), // the shards' sideways scatter
    land: new Int32Array(160), // the coast's height above the horizon, 1/16 LED, a column every LED from -48
    ph: new Int32Array(2), // the swell's lift and its sway, Q10 of the sine table
    // the boat at anchor: it sheers across the approach and its head swings,
    // each a damped spring the gusts kick, Q8, and their speeds per second
    sw8: 0, // across, dm
    swv: 0,
    hd8: 0, // heading, 1/16 LED of the panel
    hdv: 0,
    ax8: new Int32Array(4), // the other boats' sheer, Q8 dm
    av: new Int32Array(4),
    wt: 0, // the sea's clock, steps of the glints
    ship: 0, // 0 none, else the ship's direction, 1 or -1
    sx: 0, // ship's bow, dm across
    sx8: 0, // the same, 1/256 dm
    sd: 0, // ship's distance, m
    sl: 0, // ship's length, dm
    sv: 0, // ship's speed, dm per s, Q8
    snext: 0, // ms to the next ship
    // a fog bank rolling across the approach from one side
    fon: 0, // 1 while it is in sight
    fx: 0, // its middle, 1/256 LED
    fvx: 0, // its drift, 1/256 LED a step
    fw: 0, // its half width, 1/256 LED
    fogA: 0, // its strength, Q12
    fnext: 0,
    mx: new Int32Array(W), // the air over each column, Q12
    ga: new Int32Array(W), // the town's glow on it
    // cat's paws: up to three gusts drifting down the water toward the boat
    gy: new Int32Array(3), // row, 1/16 LED
    gx: new Int32Array(3), // across, 1/16 LED
    gw: new Int32Array(3), // half width at the near water, 1/16 LED
    gs: new Int32Array(3), // strength, Q8, 0 when calm
    gv: new Int32Array(3), // speed
    gnext: 0,
    // swell groups: a ring of how steep the passing waves are, Q8 about 256,
    // fed at the far end and read down each column toward the boat
    grp: new Int32Array(256),
    gq: 0, // the ring's head, 1/16 of an entry
    gn: 0, // the noise the ring is fed from
    // the gusts that reach the column being drawn
    cgn: 0,
    cgy: new Int32Array(3), // row, 1/16 LED
    cgh: new Int32Array(3), // reach up and down, 1/16 LED
    cgi: new Int32Array(3), // 1/reach, Q24
    cgs: new Int32Array(3), // strength at the column, Q8
    R: new Uint16Array(W * H),
    G: new Uint16Array(W * H),
    B: new Uint16Array(W * H),
  };
}

function addLight(st, kind, col, code, pair, xw, d, h, pw) {
  if (st.n >= NL) return;
  const i = st.n++;
  st.kind[i] = kind;
  st.col[i] = col;
  st.code[i] = code;
  st.pair[i] = pair;
  st.xw[i] = xw;
  st.d[i] = d;
  st.h[i] = h;
  st.pw[i] = pw;
  const per = CODES[code * 10];
  st.lt[i] = (rnd() % per) << 8;
  // a lantern clock a little fast or slow, steady lights exact
  st.rate[i] = kind === K_TOWN || kind === K_WIN || code === 10 ? 4096 : 4040 + (rnd() % 113);
  st.off[i] = rnd() & 255;
  st.bob[i] = rnd() & 1023;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let i = 0; i < 256; i++) {
    st.sea[i] = rnd() & 255;
    st.sea2[i] = rnd() & 255;
  }
  // the coast, 1/16 LED above the horizon: a headland on the left with a
  // cliff to the sea, a low shore, a hill behind the harbour
  for (let c = 0; c < 160; c++) {
    const x = c - 48; // LED column with the boat on the line
    let hh = 14 + (rnd() % 10);
    if (x < 16) {
      const u = 16 - x;
      let k = u * 36;
      if (k > 230) k = 230 + ((u - 7) * 5 > 0 ? (u - 7) * 5 : 0);
      hh += k;
    }
    if (x > 22 && x < 56) {
      const u = x - 39;
      const k = 140 - (u * u >> 1);
      if (k > 0) hh += k;
    }
    st.land[c] = hh;
  }
  // the lights, far to near
  addLight(st, K_HOUSE, 6, 9, -1, -1700, 2600, 1000, 640);
  addLight(st, K_LEAD, 5, 11, -1, 0, 2300, 500, 300);
  // the town along the shore and up the hill, each lamp under the skyline,
  // and the windows of the houses on the hill
  for (let k = 0; k < 32; k++) {
    const win = (k & 3) === 2;
    const d = 2000 + (rnd() % 400);
    const xw = -1150 + ((k * 3000) / 32 | 0) + (rnd() % 80) - 40;
    const xs = 32 + ((xw * FX) / (d * 16) | 0) + 48;
    const top = st.land[xs < 0 ? 0 : xs > 159 ? 159 : xs];
    const hmax = ((WY - d * (((WY / LANDD) | 0) - top + 10)) / FYH) | 0;
    const h = 40 + (hmax > 60 ? rnd() % (hmax - 40) : 0);
    if (win) {
      addLight(st, K_WIN, 5, 10, -1, xw, d, h, 90 + (rnd() % 90));
      const i = st.n - 1;
      st.won[i] = (rnd() & 3) !== 0 ? 1 : 0;
      st.wl[i] = st.won[i] ? 256 : 0;
    } else {
      addLight(st, K_TOWN, 4, 10, -1, xw, d, h, 130 + (rnd() % 140));
      if ((k & 3) === 0) {
        // every fourth lamp stands on the quay, one height and one power,
        // so the waterfront reads as a row of lamps along the shore
        const i = st.n - 1;
        st.h[i] = 45;
        st.pw[i] = 240;
      }
    }
  }
  addLight(st, K_SECTOR, 2, 12, -1, 40, 1300, 110, 260);
  addLight(st, K_PIER, 0, 8, -1, -230, 1180, 90, 230);
  addLight(st, K_PIER, 1, 8, -1, 230, 1180, 90, 230);
  addLight(st, K_LEAD, 5, 10, -1, 0, 1100, 150, 250);
  addLight(st, K_MARK, 2, 13, -1, 700, 700, 40, 210);
  for (let k = 0; k < NP; k++) {
    addLight(st, K_BUOY, 0, PORTC[k], k, PC[k] - HALFW, PD[k], 15, 340);
    addLight(st, K_BUOY, 1, STBC[k], k, PC[k] + HALFW, (PD[k] * 270) >> 8, 15, 340);
    if (k === 4) addLight(st, K_MARK, 3, 14, -1, -430, 260, 15, 190);
  }
  // the other boats lying in the anchorage either side of the channel
  addLight(st, K_ANCHOR, 2, 10, 0, -110, 180, 60, 170);
  addLight(st, K_ANCHOR, 2, 10, 1, 150, 240, 60, 160);
  addLight(st, K_ANCHOR, 2, 10, 2, -260, 420, 70, 170);
  addLight(st, K_ANCHOR, 2, 10, 3, 300, 520, 60, 160);
  // marks off the channel that the Buoys knob lights last: a wreck's
  // cardinal, a yellow spoil-ground mark, a red and a white mark by the
  // anchorage
  addLight(st, K_BUOY, 2, 13, 8, 124, 330, 20, 300);
  addLight(st, K_BUOY, 3, 14, 8, -127, 150, 15, 280);
  addLight(st, K_BUOY, 0, 1, 9, -94, 104, 15, 280);
  addLight(st, K_BUOY, 2, 5, 9, 98, 125, 15, 280);
  sortFar(st);
  for (let i = 0; i < 2; i++) st.ph[i] = (rnd() & 1023) << 10;
  st.snext = 20000 + (rnd() % 40000);
  st.fnext = 60000 + (rnd() % 120000);
  st.gnext = 1000 + (rnd() % 3000);
  for (let i = 0; i < 256; i++) feed(st, i);
  st.gq = 255 << 4;
  st.built = true;
}

// the next swell group strength into the ring at e
function feed(st, e) {
  st.gn += (rnd() % 513) - 256 - (st.gn >> 3);
  let v = 256 + ((st.gn * 110) >> 8);
  if (v < 40) v = 40;
  if (v > 520) v = 520;
  st.grp[e & 255] = v;
}

// order the lights far to near, so nearer ones draw over farther ones
function sortFar(st) {
  const a = [st.kind, st.col, st.code, st.pair, st.xw, st.d, st.h, st.pw, st.lt, st.rate, st.off, st.bob, st.wl, st.won, st.tw];
  for (let i = 1; i < st.n; i++) {
    for (let j = i; j > 0 && st.d[j - 1] < st.d[j]; j--) {
      for (let q = 0; q < a.length; q++) {
        const t = a[q][j];
        a[q][j] = a[q][j - 1];
        a[q][j - 1] = t;
      }
    }
  }
}

// how bright light i shows now, Q8, from its code
function level(st, i) {
  const c = st.code[i] * 10;
  const ramp = CODES[c + 1];
  const u = st.lt[i] >> 8;
  let v = 0;
  for (let f = 0; f < 4; f++) {
    const s = CODES[c + 2 + f * 2];
    const l = CODES[c + 3 + f * 2];
    if (l === 0) break;
    if (u >= s && u < s + l) {
      const a = u - s;
      const b = s + l - u;
      const m = a < b ? a : b;
      v = m >= ramp ? 256 : ((m * 256) / ramp) | 0;
      break;
    }
  }
  return v;
}

function step(st, ms) {
  // lantern clocks
  for (let i = 0; i < st.n; i++) {
    const per = CODES[st.code[i] * 10] << 8;
    st.lt[i] += (ms * st.rate[i]) >> 4;
    while (st.lt[i] >= per) st.lt[i] -= per;
  }
  // the swell lifting the buoys, and its sway down the columns
  st.ph[0] = (st.ph[0] + ((ms * 263) >> 4)) & 0xfffff;
  st.ph[1] = (st.ph[1] + ((ms * 2900) >> 4)) & 0xfffff;
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    st.wt++;
    // now and then someone comes home and puts a light on, or goes out and
    // puts one off; three windows in four are lit on the whole
    if ((rnd() & 1023) < 4) {
      const j = rnd() % st.n;
      if (st.kind[j] === K_WIN) {
        if (!st.won[j]) st.won[j] = 1;
        else if (rnd() % 3 === 0) st.won[j] = 0;
      }
    }
    for (let j = 0; j < st.n; j++) {
      if (st.kind[j] !== K_WIN) continue;
      const t = st.won[j] ? 256 : 0;
      st.wl[j] += ((t - st.wl[j]) * STEP) / 160 | 0;
    }
    // the lights past a kilometre twinkle through the air over the water
    for (let j = 0; j < st.n; j++) {
      if (st.d[j] < 1000) continue;
      st.tw[j] += ((rnd() & 255) - 128) - (st.tw[j] >> 2);
    }
    // the boat sheers on its cable and swings its head
    st.swv += -((st.sw8 * 202) / 1048576 | 0) - ((st.swv * 1885) / 1048576 | 0) + (rnd() % 181) - 90;
    st.sw8 += (st.swv * 1311) / 65536 | 0;
    st.hdv += -((st.hd8 * 518) / 1048576 | 0) - ((st.hdv * 3293) / 1048576 | 0) + (rnd() % 401) - 200;
    st.hd8 += (st.hdv * 1311) / 65536 | 0;
    for (let j = 0; j < 4; j++) {
      st.av[j] += -((st.ax8[j] * 202) / 1048576 | 0) - ((st.av[j] * 1885) / 1048576 | 0) + (rnd() % 251) - 125;
      st.ax8[j] += (st.av[j] * 1311) / 65536 | 0;
    }
    if (st.hd8 > 40960) st.hd8 = 40960;
    if (st.hd8 < -40960) st.hd8 = -40960;
    // the swell rolls one sixteenth of a group entry nearer
    st.gq++;
    if ((st.gq & 15) === 0) feed(st, st.gq >> 4);
    // the waves never come back the same: a crest and a scatter are redrawn
    // every step
    st.sea[(st.wt * 37) & 255] = rnd() & 255;
    st.sea2[(st.wt * 91) & 255] = rnd() & 255;
    // a ship
    if (st.ship) {
      // three to six metres a second, so a crossing takes about a minute
      st.sx8 += ((st.ship * st.sv * STEP) / 1000) | 0;
      st.sx = st.sx8 >> 8;
      // gone past the far side, just out of view
      const lim = st.sd + (st.sd >> 2) + st.sl;
      if ((st.ship > 0 && st.sx - st.sl > lim) || (st.ship < 0 && st.sx + st.sl < -lim)) {
        st.ship = 0;
        st.snext = 110000 + (rnd() % 130000);
      }
    } else {
      st.snext -= STEP;
      if (st.snext <= 0) {
        st.ship = rnd() & 1 ? 1 : -1;
        st.sd = 380 + (rnd() % 420);
        st.sl = 500 + (rnd() % 700);
        st.sv = (30 + (rnd() % 30)) << 8;
        st.sx = -st.ship * (st.sd + (st.sd >> 2) + st.sl);
        st.sx8 = st.sx << 8;
      }
    }
    // cat's paws: a gust touches down by the far shore and runs at the boat,
    // quicker the nearer it comes
    for (let j = 0; j < 3; j++) {
      if (!st.gs[j]) continue;
      st.gy[j] += (st.gv[j] * (st.gy[j] - HZ16 + 160)) >> 12;
      if (st.gy[j] > (H + 48) * 16) st.gs[j] = 0;
    }
    st.gnext -= STEP;
    if (st.gnext <= 0) {
      let j = 0;
      while (j < 3 && st.gs[j]) j++;
      if (j < 3) {
        st.gy[j] = HZ16 + 64 + (rnd() % 240);
        st.gx[j] = (rnd() % 1536) - 256;
        st.gw[j] = 200 + (rnd() % 400);
        st.gs[j] = 110 + (rnd() % 147);
        st.gv[j] = 14 + (rnd() % 18);
      }
      st.gnext = 2500 + (rnd() % 8000);
    }
    // a fog bank
    if (st.fon) {
      st.fx += st.fvx;
      if ((st.fvx > 0 && st.fx - st.fw > W << 8) || (st.fvx < 0 && st.fx + st.fw < 0)) {
        st.fon = 0;
        st.fnext = 90000 + (rnd() % 170000);
      }
    } else {
      st.fnext -= STEP;
      if (st.fnext <= 0) {
        const dir = rnd() & 1 ? 1 : -1;
        st.fw = (14 + (rnd() % 17)) << 8;
        st.fogA = 1100 + (rnd() % 1600);
        st.fx = dir > 0 ? -st.fw : (W << 8) + st.fw;
        st.fvx = dir * (5 + (rnd() % 9));
        st.fon = 1;
      }
    }
  }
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
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (ms > 0) step(st, ms);
}

// the night sky's blue, lost as the air thickens past the opening's haze
function navy(nv, m) {
  return 30 + ((nv * (m < 2048 ? 256 : 256 - ((m - 2048) >> 3))) >> 8);
}

// a pixel of sky or sea, mixed the way the lamps are
function base(st, p, r, g, b) {
  st.R[p] = r + ((g + b) >> 4);
  st.G[p] = g + ((r + b) >> 4);
  st.B[p] = b + ((r + g) >> 4);
}

// a row of one colour
function fill(st, p0, r, g, b) {
  st.R.fill(r + ((g + b) >> 4), p0, p0 + W);
  st.G.fill(g + ((r + b) >> 4), p0, p0 + W);
  st.B.fill(b + ((r + g) >> 4), p0, p0 + W);
}

function put(st, p, ar, ag, ab) {
  let v = st.R[p] + ar;
  st.R[p] = v > 65535 ? 65535 : v;
  v = st.G[p] + ag;
  st.G[p] = v > 65535 ? 65535 : v;
  v = st.B[p] + ab;
  st.B[p] = v > 65535 ? 65535 : v;
}

function add(st, p, a, c) {
  // a is Q8 of a light that fills the eye
  let v = st.R[p] + ((LAMP[c * 3] * a) >> 3);
  st.R[p] = v > 65535 ? 65535 : v;
  v = st.G[p] + ((LAMP[c * 3 + 1] * a) >> 3);
  st.G[p] = v > 65535 ? 65535 : v;
  v = st.B[p] + ((LAMP[c * 3 + 2] * a) >> 3);
  st.B[p] = v > 65535 ? 65535 : v;
}

// a light's glow at (x16, y16), strength I (Q8 of a light that fills the
// eye): a core and a halo, each a Gaussian of width wc and wh (1/16 LED),
// the halo ah/256 of the core
function glow(st, x16, y16, I, c, wc, wh, ah) {
  const ic = ((16 << 16) / (wc * wc)) | 0;
  const ih = ((16 << 16) / (wh * wh)) | 0;
  const lc = ((255 << 16) / ic) | 0;
  const lh = ((255 << 16) / ih) | 0;
  // the reach where the core and the halo each fall under three steps, too
  // faint for an LED: e^(-j/16) of the light is under 3 when j passes
  // 16 ln(I/3), 11 a doubling
  const jc0 = reach((I / 3) | 0);
  const jh0 = reach(((I * ah) >> 8) / 3 | 0);
  let r2max = (jc0 * wc * wc) >> 4;
  const r2h = (jh0 * wh * wh) >> 4;
  if (r2h > r2max) r2max = r2h;
  let r = 1;
  while (r < 48 && (r * r) << 8 < r2max) r++;
  const x0 = (x16 >> 4) - r;
  const y0 = (y16 >> 4) - r;
  for (let py = y0 < 0 ? 0 : y0; py <= (y16 >> 4) + r && py < H; py++) {
    const dy = (py << 4) + 8 - y16;
    for (let px = x0 < 0 ? 0 : x0; px <= (x16 >> 4) + r && px < W; px++) {
      const dx = (px << 4) + 8 - x16;
      const r2 = dx * dx + dy * dy; // 1/256 LED^2
      if (r2 >= r2max) continue;
      const jc = r2 >= lc ? 255 : (r2 * ic) >> 16;
      const jh = r2 >= lh ? 255 : (r2 * ih) >> 16;
      const a = (I * (EXPT[jc] + ((EXPT[jh] * ah) >> 8))) >> 16;
      add(st, py * W + px, a, c);
    }
  }
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + ((n / x) | 0)) >> 1;
  }
  return x;
}

// 16 ln v rounded up, 11 for each doubling of v
function reach(v) {
  if (v <= 1) return 11;
  const h = 31 - Math.clz32(v);
  return (h > 23 ? 23 : h) * 11 + 11;
}

// what reaches the eye through the air over d m, Q12, where f is what is
// left after 500 m
function through(d, f) {
  let tr = 4096;
  let n = d;
  while (n >= 500) {
    tr = (tr * f) >> 12;
    n -= 500;
  }
  return (tr * (4096 - (((4096 - f) * n) / 500 | 0))) >> 12;
}

// the gusts that reach the column at x16, and how hard each blows there
function gustsAt(st, x16) {
  st.cgn = 0;
  for (let j = 0; j < 3; j++) {
    const s = st.gs[j];
    if (!s) continue;
    const depth = st.gy[j] - HZ16 + 32;
    const ww = 48 + ((st.gw[j] * depth) >> 11);
    let dx = x16 - st.gx[j];
    if (dx < 0) dx = -dx;
    if (dx >= ww) continue;
    const hh = 24 + (depth >> 3);
    const n = st.cgn++;
    st.cgy[n] = st.gy[j];
    st.cgh[n] = hh;
    st.cgi[n] = ((256 << 16) / hh) | 0;
    st.cgs[n] = (s * (256 - ((dx * 256) / ww | 0))) >> 8;
  }
}

// how hard those gusts blow at y16 down the column, Q8
function gustRow(st, y16) {
  let g = 0;
  for (let j = 0; j < st.cgn; j++) {
    let dy = y16 - st.cgy[j];
    if (dy < 0) dy = -dy;
    if (dy >= st.cgh[j]) continue;
    g += (st.cgs[j] * (256 - ((dy * st.cgi[j]) >> 16))) >> 8;
  }
  return g > 256 ? 256 : g;
}

// the column a light lays down the water
function column(st, h, o, x16, d, I, c, chop, murk, sw) {
  if (I < 4) return;
  const ym = HZ16 + ((WY + h * FYH) / d | 0);
  const yw = HZ16 + (WY / d | 0);
  let near = 3000 / d | 0; // 1/16 LED
  if (near > 12) near = 12;
  // how far the glitter reaches below the mirror point, LEDs: a breeze
  // leaves each column short enough to tell one lantern from the next, a
  // gale stretches it the length of the water, and a gust under the light
  // stretches it further
  gustsAt(st, x16);
  let L = 4 + ((((chop * chop) >> 12) * 124) >> 12) + ((gustRow(st, ym) * 56) >> 8);
  L = (L * (4096 - (murk >> 1))) >> 12;
  if (L < 2) L = 2;
  const Lq = L << 4;
  const iL = ((256 << 16) / Lq) | 0;
  const iU = ((160 << 16) / Lq) | 0;
  // the column ends where the light falls under four steps, e past 16 ln(I/4)
  const fl = isqrt(((reach((I / 4) | 0) << 16) / 56) | 0) + 1;
  let y0 = (yw >> 4) + 1;
  if (y0 <= HZ) y0 = HZ + 1;
  let y1 = (ym + ((fl * Lq) >> 8)) >> 4;
  if (y1 > (ym >> 4) + L) y1 = (ym >> 4) + L;
  if (y1 > H - 1) y1 = H - 1;
  // a glassy sea holds the double whole, wind breaks it into shards that
  // thin out and scatter the farther they lie from the light
  const thr0 = 20 + ((chop * 90) >> 12);
  // a far light keeps only its brightest glints: the faint ones would come
  // out brown on the panel and smear the town into a stain
  const cut = 4 + (d >> 7);
  // past the opening a rising sea scatters the shards wider apart rather
  // than widening each one, so a gale reads as sparks and not as bars
  const hw = 8 + near + (((chop < 2048 ? chop : 2048) * 22) >> 12);
  const sc = (chop * (40 + near * 3)) >> 12;
  const sway = 3 + ((chop * 18) >> 12);
  const wt = st.wt >> 2;
  const fr = st.wt & 3;
  const cr = LAMP[c * 3];
  const cg = LAMP[c * 3 + 1];
  const cb = LAMP[c * 3 + 2];
  // a crest spans two rows, so the shards are worked a pair of rows at a time
  for (let y = y0 & ~1; y <= y1; y += 2) {
    const dy = (y << 4) + 16 - ym;
    const fe = dy <= 0 ? 0 : (dy * iL) >> 16;
    const far = fe > 256 ? 256 : fe;
    // the wave crest under this row, two rows tall, slowly changing
    const k = ((y >> 1) * 5 + o - wt) & 255;
    const g = (st.sea[k] * (4 - fr) + st.sea[(k + 1) & 255] * fr) >> 2;
    // a gust on this row breaks the glints wider and scatters them; a
    // steep swell group lights more of them
    const gg = st.cgn ? gustRow(st, (y << 4) + 16) : 0;
    const pq = st.gq - 16 - (y << 4) - (o << 2);
    const pe = pq >> 4;
    const pf = pq & 15;
    const sg = (st.grp[pe & 255] * (16 - pf) + st.grp[(pe + 1) & 255] * pf) >> 4;
    let thr = thr0 + ((far * 70) >> 8) - ((gg * 60) >> 8) - ((sg - 256) >> 3);
    if (thr < 0) thr = 0;
    if (g < thr) continue;
    // above the mirror point the double ends at once; below it the glints
    // thin out as the slopes that send them grow rarer
    const e = dy < 0 ? (-dy * iU) >> 16 : (fe * fe * 56) >> 16;
    if (e > 255) continue;
    const gl = 96 + (((g - thr) * GL[thr]) >> 8);
    const a0 = (((((I * EXPT[e]) >> 16) * gl) >> 8) * sg) >> 8;
    if (a0 < cut) continue;
    // the shard's width, its place and the swell's sway
    const k2 = (k + 37) & 255;
    const ws = hw + ((st.sea2[k2] * hw) >> 8) + ((hw * gg) >> 8);
    const scg = sc + ((gg * (24 + near * 3)) >> 8);
    const cx = x16 + (((((st.sea2[(k2 + 91) & 255] - 128) * scg) >> 7) * (far + 32)) >> 8) + ((SIN[(y * 24 + sw) & 1023] * sway) >> 14);
    const iw = IW[ws + 8];
    // the shard ends where it falls under three steps, or at 48/16 of its
    // width, so j stays under 96
    const jm = reach((a0 / 3) | 0);
    const dxm = jm < 48 ? (jm * (ws + 8) * 1366) >> 16 : ws + 8;
    const xl = (cx - dxm) >> 4;
    const xr = (cx + dxm) >> 4;
    const top = y >= y0;
    const low = y + 1 <= y1;
    for (let x = xl < 0 ? 0 : xl; x <= xr && x < W; x++) {
      let dx = (x << 4) + 8 - cx;
      if (dx < 0) dx = -dx;
      const a = (a0 * EXPT[(dx * iw) >> 12]) >> 16;
      const ar = (cr * a) >> 3;
      const ag = (cg * a) >> 3;
      const ab = (cb * a) >> 3;
      if (top) put(st, y * W + x, ar, ag, ab);
      if (low) put(st, (y + 1) * W + x, ar, ag, ab);
    }
  }
}

// how thick the fog bank lies over x16, Q12
function fogAt(st, x16) {
  if (!st.fon) return 0;
  let u = (x16 << 4) - st.fx;
  if (u < 0) u = -u;
  if (u >= st.fw) return 0;
  const q = ((u << 8) / st.fw) | 0;
  const b = 256 - ((q * q) >> 8);
  return (st.fogA * ((b * b) >> 8)) >> 8;
}

// what is left of a light after 500 m of air, Q12, from 20 km in clear air
// through 6 km of haze to 800 m of fog
function visOf(murk) {
  if (murk < 2048) return 3715 - ((murk * 765) >> 11);
  // the haze thickens slowly past the opening and turns to fog only over
  // the knob's last quarter
  const t = murk - 2048;
  if (t < 256) return 2950 - ((t * 2594) >> 11);
  return 2950 - 324 - (((((t - 256) * (t - 256)) / 1792 | 0) * 2270) / 1792 | 0);
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const chop = (st.k3s + 4096) >> 1; // Q12 0..4096
  const haze = (st.k4s + 4096) >> 1; // the air the knob sets, Q12
  // pairs lit, 1/16 of a pair: none at 0, six at the opening, eight and the
  // marks off the channel at 4
  const np16 = st.k2s < 8192 ? (st.k2s * 96) >> 13 : 96 + (((st.k2s - 8192) * 64) >> 13);
  // where the boat lies across the approach in dm; its heading in 1/16 LED
  const bx = ((st.k1s * 190) >> 12) + (st.sw8 >> 8);
  const yaw = st.hd8 >> 8;
  const sw = st.ph[1] >> 10;
  const R = st.R;
  const G = st.G;
  const B = st.B;
  // the air over each column of the panel with the fog bank in it, and the
  // town's glow it holds
  const MX = st.mx;
  const GA = st.ga;
  let gm = 0;
  let gmin = 4096;
  for (let x = 0; x < W; x++) {
    const m = haze + fogAt(st, (x << 4) + 8);
    MX[x] = m > 4096 ? 4096 : m;
    GA[x] = 60 + ((MX[x] * 70) >> 12);
    if (GA[x] > gm) gm = GA[x];
    if (GA[x] < gmin) gmin = GA[x];
  }
  // with no fog bank over the water every column glows alike
  const even = gmin === gm;
  const ys = HZ16 + ((WY / LANDD) | 0); // the shore, 1/16 LED
  for (let y = 0; y < H; y++) {
    const u = (y << 4) + 8 - ys;
    const p0 = y * W;
    if (u < 0) {
      // the sky: the town's glow on the haze low down, night above
      let k = (-u * 3) >> 4;
      if (k > 255) k = 255;
      const e = EXPT[k];
      // night above, a navy the headland and the hill stand black against
      const nv = (170 * (65536 - e)) >> 16;
      if (even) {
        const a = (gm * e) >> 16;
        fill(st, p0, 8 + a * 3, 10 + a * 2, navy(nv, MX[0]) + a * 2);
        continue;
      }
      for (let x = 0; x < W; x++) {
        const a = (GA[x] * e) >> 16;
        base(st, p0 + x, 8 + a * 3, 10 + a * 2, navy(nv, MX[x]) + a * 2);
      }
      continue;
    }
    // the sea: the sky's glow on the faces of the waves, strongest near the
    // shore; a glassy sea holds an even sheen, a rough one breaks it into
    // dashes that grow toward the boat
    let k = (u * 2) >> 4;
    if (k > 255) k = 255;
    const e = EXPT[k];
    if (18 + ((gm * 2 * e) >> 16) < 40) {
      // too dark for the dashes to show
      if (even) {
        const a = (gm * e) >> 16;
        fill(st, p0, 2 + a * 2, 5 + a, 18 + a * 2);
        continue;
      }
      for (let x = 0; x < W; x++) {
        const a = (GA[x] * e) >> 16;
        base(st, p0 + x, 2 + a * 2, 5 + a, 18 + a * 2);
      }
      continue;
    }
    const dd = (WY / (u + 8)) | 0; // how far this row lies, m
    const dash = (4096 * 16) / (dd + 40) | 0; // dash steps per LED, Q12
    const seed = (st.sea[(dd >> 2) & 255] + (st.wt >> 3)) & 255;
    const lo = 256 - ((chop * 200) >> 12);
    const hi = 120 + ((chop * 400) >> 12);
    const xo = (bx * 4096) / (dd * 4 + 1) | 0;
    let a = (gm * e) >> 16;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let x = 0; x < W; x++) {
      if (x === 0 || !even) {
        if (!even) a = (GA[x] * e) >> 16;
        const r = 2 + a * 2;
        const g = 5 + a;
        const b = 18 + a * 2;
        sr = r + ((g + b) >> 4);
        sg = g + ((r + b) >> 4);
        sb = b + ((r + g) >> 4);
      }
      const q = ((((x << 4) - 512 - yaw) * dash) >> 12) + xo;
      const f = st.sea2[(seed + (q >> 4)) & 255];
      let m = lo + ((f * hi) >> 8) - 128;
      if (m < 0) m = 0;
      R[p0 + x] = (sr * m) >> 8;
      G[p0 + x] = (sg * m) >> 8;
      B[p0 + x] = (sb * m) >> 8;
    }
  }
  // the coast, black against the sky's glow, lost as the air thickens
  for (let x = 0; x < W; x++) {
    let c16 = (x << 4) - yaw + ((bx * FX) / LANDD | 0) + 48 * 16;
    if (c16 < 0) c16 = 0;
    if (c16 > 158 * 16) c16 = 158 * 16;
    const c = c16 >> 4;
    const f = c16 & 15;
    const hh = (st.land[c] * (16 - f) + st.land[c + 1] * f) >> 4;
    const top = ys - hh;
    const hide = (MX[x] * MX[x]) >> 16; // Q8
    for (let y = top >> 4; y <= ys >> 4; y++) {
      if (y < 0) continue;
      const p = y * W + x;
      if (y === top >> 4) {
        const k = 16 - (top & 15);
        R[p] = (R[p] * (16 - k) + ((R[p] * hide) >> 8) * k) >> 4;
        G[p] = (G[p] * (16 - k) + ((G[p] * hide) >> 8) * k) >> 4;
        B[p] = (B[p] * (16 - k) + ((B[p] * hide) >> 8) * k) >> 4;
      } else {
        R[p] = (R[p] * hide) >> 8;
        G[p] = (G[p] * hide) >> 8;
        B[p] = (B[p] * hide) >> 8;
      }
    }
  }
  // the lights, far to near, the ship at its distance
  let shipDone = st.ship === 0;
  for (let i = 0; i < st.n; i++) {
    const d = st.d[i];
    if (!shipDone && d < st.sd) {
      shipDone = true;
      drawShip(st, bx, yaw, chop, sw);
    }
    let lv = level(st, i);
    if (lv === 0) continue;
    const kind = st.kind[i];
    let c = st.col[i];
    if (kind === K_WIN) lv = (lv * st.wl[i]) >> 8;
    if (kind === K_BUOY) {
      // pairs light from the boat out toward the harbour, the marks last
      const k = st.pair[i];
      let f = np16 - (k < NP ? NP - 1 - k : k) * 16;
      if (f <= 0) continue;
      if (f < 16) lv = (lv * f) >> 4;
    }
    if (kind === K_SECTOR) {
      // red to port of the line, green to starboard, white on it
      if (bx < -55) c = 0;
      else if (bx > 55) c = 1;
    }
    const xw = kind === K_ANCHOR ? st.xw[i] + (st.ax8[st.pair[i]] >> 8) : st.xw[i];
    const x16 = 512 + yaw + (((xw - bx) * FX) / d | 0);
    if (x16 < -400 || x16 > 1424) continue;
    // the air between the boat and this light
    const murk = MX[x16 < 0 ? 0 : x16 > 1023 ? W - 1 : x16 >> 4];
    const m2 = (murk * murk) >> 12;
    const vis = visOf(murk);
    let y16 = HZ16 + ((WY - st.h[i] * FYH) / d | 0);
    if (kind === K_BUOY || kind === K_MARK) y16 += (SIN[(st.bob[i] + (st.ph[0] >> 10)) & 1023] * (2 + ((chop * 10) >> 12))) >> 14;
    // a lantern near the boat fills more of the eye than a far one
    const pn = d < 560 ? ((st.pw[i] * 560) / d) | 0 : st.pw[i];
    const I = (((((pn * lv) >> 8) * through(d, vis)) >> 12) * (256 + (st.tw[i] >> 1))) >> 8;
    if (I < 3) continue;
    let near = 3000 / d | 0; // 1/16 LED
    if (near > 12) near = 12;
    const wc = 6 + (near >> 1) + ((murk * 6) >> 12);
    // past the opening's haze the halo swells at half the rate, so in fog
    // the near lanterns grow into balls that still keep apart
    let wh = 14 + near + (m2 < 1152 ? (m2 * 56) >> 12 : 15 + (((m2 - 1152) * 28) >> 12));
    let ah = 8 + ((m2 * 90) >> 12);
    if (kind === K_HOUSE) {
      wh += (m2 * 170) >> 12;
      ah += (m2 * 50) >> 12;
    }
    glow(st, x16, y16, I, c, wc, wh, ah);
    // the town's doubles are laid as the opening's haze leaves them whatever
    // the air, so clear air sharpens its lamps alone and never fuses their
    // thirty-two doubles into one slab under the skyline
    let mc = murk;
    let Ic = I;
    if ((kind === K_TOWN || kind === K_WIN) && murk < 2048) {
      mc = 2048;
      Ic = (((((pn * lv) >> 8) * through(d, visOf(2048))) >> 12) * (256 + (st.tw[i] >> 1))) >> 8;
    }
    column(st, st.h[i], st.off[i], x16, d, (Ic * (230 - ((mc * 90) >> 12))) >> 8, c, chop, mc, sw);
  }
  if (!shipDone) drawShip(st, bx, yaw, chop, sw);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      display.setPixel(x, y, TM[R[p] >> 3], TM[G[p] >> 3], TM[B[p] >> 3]);
    }
  }
}

// a ship crossing behind the near buoys: a black hull hides what lies beyond
// it, its masthead lights, the sidelight it shows us and a row of windows
function drawShip(st, bx, yaw, chop, sw) {
  if (!st.ship) return;
  const d = st.sd;
  const xb = st.sx; // bow
  const xs = st.sx - st.ship * st.sl; // stern
  const xa = xb < xs ? xb : xs;
  const xz = xb < xs ? xs : xb;
  const x0 = (512 + yaw + (((xa - bx) * FX) / d | 0)) >> 4;
  const x1 = (512 + yaw + (((xz - bx) * FX) / d | 0)) >> 4;
  const xm = (x0 + x1) >> 1;
  const murk = st.mx[xm < 0 ? 0 : xm > W - 1 ? W - 1 : xm];
  const m2 = (murk * murk) >> 12;
  const vis = visOf(murk);
  const ytop = (HZ16 + ((WY - 120 * FYH) / d | 0)) >> 4;
  const ywl = (HZ16 + (WY / d | 0)) >> 4;
  for (let y = ytop < 0 ? 0 : ytop; y <= ywl && y < H; y++) {
    for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
      const p = y * W + x;
      st.R[p] = 0;
      st.G[p] = 0;
      st.B[p] = 1;
    }
  }
  const tr = through(d, vis);
  let near = 3000 / d | 0;
  if (near > 12) near = 12;
  const wc = 6 + (near >> 1) + ((murk * 6) >> 12);
  const wh = 14 + near + (m2 < 1152 ? (m2 * 56) >> 12 : 15 + (((m2 - 1152) * 28) >> 12));
  const ah = 8 + ((m2 * 90) >> 12);
  // windows along the hull
  const nwin = (st.sl / 90) | 0;
  for (let w = 1; w < nwin; w++) {
    const xw = xa + ((w * (xz - xa)) / nwin | 0);
    const x16 = 512 + yaw + (((xw - bx) * FX) / d | 0);
    const y16 = HZ16 + ((WY - 70 * FYH) / d | 0);
    if ((w * 7 + st.sl) % 5 === 0) continue;
    glow(st, x16, y16, (70 * tr) >> 12, 7, 7, 16, 8);
  }
  // masthead lights, the fore one lower
  const lights = [
    [xb - st.ship * ((st.sl * 1) >> 2), 240, 2, 260],
    [xb - st.ship * ((st.sl * 3) >> 4) - st.ship * ((st.sl * 9) >> 4), 300, 2, 260],
    [xb - st.ship * ((st.sl * 3) >> 3), 140, st.ship > 0 ? 1 : 0, 240],
  ];
  for (let k = 0; k < 3; k++) {
    const L = lights[k];
    const x16 = 512 + yaw + (((L[0] - bx) * FX) / d | 0);
    const y16 = HZ16 + ((WY - L[1] * FYH) / d | 0);
    const I = (L[3] * tr) >> 12;
    glow(st, x16, y16, I, L[2], wc, wh, ah);
    column(st, L[1], (k * 77 + st.sd) & 255, x16, d, (I * 200) >> 8, L[2], chop, murk, sw);
  }
}
