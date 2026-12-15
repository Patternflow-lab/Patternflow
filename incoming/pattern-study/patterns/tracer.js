// ===== Patternflow pattern =====
// Title:   Tracer
// Family:  dyetrace
// Idea:    Rain carrying a glowing tracer dye soaks into a cut face of soil under ultraviolet light, but it does not sink as one front: dry soil only takes water once the soil above it is wet enough, so the rain breaks into fingers that run down worm burrows, cracks and sandy streaks, pools on clay and slides along the tilted layers, and every new rain, in a new dye, finds the paths the last one left wet.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: preferential flow in soil, the bypass of water through macropores (Beven and Germann 1982) and the unstable wetting front that breaks into fingers in dry sand (Hill and Parlange 1972; Glass, Steenhuis and Parlange 1989), seen the way soil scientists see it, by dye tracers sprayed on a plot and a trench cut through it afterwards (Flury, Flühler, Jury and Leuenberger 1994); original code, pattern round 504
// Round:   504
// ===============================
// @matrix 64x128
// @knobs Clay=-1..1, Burrows=0..4, Storm=-1..1, Dip=-1..1
//
// Knob 1: Clay. What the soil is made of: at -1 a clean sand, where the dye runs down in narrow fingers that hardly spread, at the opening a loam, where fingers swell into lobes and halos form round the burrows, at 1 a heavy clay that barely drinks, so the rain ponds on top and pours down the cracks that open in it as it dries and close again as it swells.
// Knob 2: Burrows. How many worm burrows and old root channels cross the face: none at 0, five at the opening, ten at 4. Each is a fast road down: water that reaches its mouth or its wall shoots to its bottom in seconds and bleeds out sideways from there.
// Knob 3: Storm. How hard it rains: at -1 short drizzles that wet a skin of soil and stop, at the opening showers that send fingers halfway down, past a quarter cloudbursts now and then, and at 1 downpours that pond on the surface, flood every burrow and push the dye to the water table at the foot of the panel.
// Knob 4: Dip. How the layers lie: level at the opening's 0.06, tilted down to the left at -1 and to the right at 1, so water perched on a clay lens or held over the gravel runs downhill along it and spills off its low end.
//
// What the picture is. A trench wall seen straight on in ultraviolet light: a strip of night air at the top where the rain falls, grass whose chlorophyll glows a dim red, then soil in horizons, a dark crumbly topsoil, a violet loam with lenses of grey clay and streaks of sparkling sand, coarse gravel and stones, and at the foot the wet band of the water table. Each rain carries a dye that glows under the lamp, fluorescein green or rhodamine pink, or carries none and only pushes the old stains deeper. The water moves on a grid half the panel's size, two LEDs to a cell. A dry cell takes water from the cell above only when that cell is wet past the dry cell's entry threshold, and a wet cell passes water on as the cube of how full it is, so the wet paths drink and the dry ground between them stays dry. Burrows and cracks take water at once and pass it fast. The dye rides with the water and stays where the water leaves it, and the lamp slowly bleaches it. The face of a finger that is moving glows brighter. Every few minutes a worm abandons a burrow and digs a new one, so the roads change, and past a quarter of Storm a cloudburst now and then floods the surface.

const W = 64;
const H = 128;
const N = W * H;
const GW = 32; // the water grid, two LEDs to a cell
const GH = 64;
const G = GW * GH;
const TICK = 33333; // microseconds a step, thirty a second
const PRESTEPS = 1200; // steps run before the first frame, 40 s
const SURF = 3; // the grid row of the ground surface; the rows above are air
const NBUR = 10; // burrows at most
const BLEN = 96; // cells in one burrow at most
const NDROP = 32; // drops falling through the air
const WRES = 48; // water a cell keeps
const WET = 36; // a cell this full (of 256) counts as wet
const DYEMAX = 30000;
const PONDMAX = 60000; // a pond this deep runs off the face

// the materials
const AIR = 0;
const TURF = 1;
const TOP = 2;
const LOAM = 3;
const SAND = 4;
const CLAY = 5;
const GRAVEL = 6;
const STONE = 7;
const CRACK = 8;
const BURROW = 9;
const BASE = 10;

// -------- tables --------

function hsh(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
const smooth = (f) => (f * f * (768 - 2 * f)) >> 16; // f 0..256, smoothstep

// how a cell passes water on as it fills: the cube of how full it is, 0..4048
const KS = new Int32Array(256);
for (let s = 0; s < 256; s++) KS[s] = (s * s * s) >> 12;

// how a dye glows by how much of it there is
const GLOW = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  // rises fast and saturates: 255 * (1 - (1 - i/255)^3)
  const u = 255 - i;
  GLOW[i] = 255 - Math.floor((u * u * u) / 65025);
}

// a smooth noise along one axis, 256 long, values 0..255
const NZ1 = new Int32Array(1024);
{
  for (let i = 0; i < 1024; i++) {
    const k = i >> 4;
    const f = smooth(((i & 15) << 4) + 8);
    const a = hsh(k, 7) & 255;
    const b = hsh((k + 1) & 63, 7) & 255;
    NZ1[i] = a + (((b - a) * f) >> 8);
  }
}

const DYEA = [90, 255, 40]; // fluorescein
const DYEB = [255, 40, 128]; // rhodamine

// colours of the soil under the lamp, by material
const MATC = [
  [3, 2, 9], // air
  [22, 14, 30], // turf
  [20, 10, 34], // topsoil
  [34, 18, 56], // loam
  [50, 34, 80], // sand
  [28, 30, 62], // clay
  [34, 24, 54], // gravel
  [36, 32, 48], // stone
  [8, 4, 14], // crack
  [6, 3, 11], // burrow
  [18, 16, 54], // the wet base
];

// -------- state --------

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    sseed: 0, // the soil's own seed
    k1: 0,
    k2: 0,
    k3: 0,
    k4: 0,
    init: false,
    tacc: 0,
    steps: 0,
    // the soil, rebuilt when Clay or Dip change
    bk1: -99999,
    bk4: -99999,
    nb: -1,
    kind: new Uint8Array(G),
    base: new Uint8Array(G), // the material before burrows and cracks
    cap: new Int32Array(G),
    icap: new Int32Array(G), // 65536 * 256 / cap, to turn water into fullness
    kc: new Int32Array(G),
    ent: new Int32Array(G),
    lat: new Int32Array(G),
    // the water and the two dyes
    w: new Int32Array(G),
    da: new Int32Array(G),
    db: new Int32Array(G),
    act: new Int32Array(G), // how much has just flowed in, for the glow of a moving face
    pond: new Int32Array(GW),
    fr: new Int32Array(GW), // how full each cell of a row is, for the sideways pass
    pa: new Int32Array(GW),
    pb: new Int32Array(GW),
    // the burrows
    bgen: new Int32Array(NBUR),
    blen: new Int32Array(NBUR), // cells dug so far
    bful: new Int32Array(NBUR), // cells when finished
    bcell: new Int16Array(NBUR * BLEN),
    bdig: 0, // the burrow being dug, or -1
    bdigt: 0,
    worm: 0, // steps to the next new burrow
    // the cracks of a clay
    crackOpen: 256,
    // the rain
    rain: 0, // steps of rain left
    rainDye: 0, // 0 clear, 1 fluorescein, 2 rhodamine
    lastDye: 2,
    rainX0: 0,
    rainX1: GW,
    rainRate: 0, // drops a step, in 256ths
    rainAcc: 0,
    dry: 0, // steps to the next rain
    burst: 0, // steps to the next cloudburst
    dx: new Int32Array(NDROP),
    dy: new Int32Array(NDROP),
    dv: new Int32Array(NDROP),
    // the soil drawn once, as the lamp shows it dry
    bg: new Uint8Array(N * 3),
    bgDirty: true,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// a value along a knob from -4096..4096 through three points
function lerp3(a, b, c, k) {
  if (k < 0) return b + (((a - b) * -k) >> 12);
  return b + (((c - b) * k) >> 12);
}

// -------- the soil --------

// the depth of the boundaries in grid rows at column x, in 256ths, tilted by Dip
function tilt(st, x) {
  return ((x * 2 - 31) * st.k4 * 11) >> 9; // up to 11 rows across at full tilt, in 256ths of a row
}

function structKind(st, x, y) {
  if (y < SURF) return AIR;
  if (y === SURF) return TURF;
  const s = st.sseed;
  const t = tilt(st, x);
  const y8 = (y << 8) - t;
  const n1 = NZ1[(x * 9 + (s & 255)) & 1023];
  const n2 = NZ1[(x * 7 + ((s >>> 8) & 255) + 300) & 1023];
  const n3 = NZ1[(x * 5 + ((s >>> 16) & 255) + 600) & 1023];
  const topB = (11 << 8) + ((n1 - 128) * 3); // topsoil to loam
  const midB = (42 << 8) + ((n2 - 128) * 6); // loam to gravel
  const baseB = (59 << 8) + ((n3 - 128) * 2); // gravel to the wet base
  if (y8 >= baseB) return BASE;
  // stones in the gravel and a few in the loam
  {
    const cx = x >> 2;
    const cy = y >> 2;
    const h = hsh(cx + s, cy + 911);
    if (((y8 >= midB && (h & 3) === 0) || (h & 31) === 0) && y > SURF + 6) {
      const sx = (cx << 2) + 1 + ((h >>> 4) & 1);
      const sy = (cy << 2) + 1 + ((h >>> 5) & 1);
      const r = 1 + ((h >>> 6) & 1);
      const ddx = x - sx;
      const ddy = y - sy;
      if (ddx * ddx + ddy * ddy * 2 <= r * r + 1) return STONE;
    }
  }
  if (y8 >= midB) return GRAVEL;
  if (y8 < topB) return TOP;
  // clay lenses and sand streaks in the loam, lying along the tilt
  for (let l = 0; l < 3; l++) {
    const h = hsh(l + 31, s);
    const cx = 4 + (h % 24);
    const cy = 18 + ((h >>> 8) % 20);
    const half = 7 + ((h >>> 16) % 7);
    const dx = x - cx;
    if (dx < -half || dx > half) continue;
    // thickness tapers to the ends
    const th = 1 + (((half * half - dx * dx) * 2) / (half * half) | 0);
    const ry = y8 - (cy << 8);
    if (ry >= 0 && ry < th << 8) return CLAY;
  }
  for (let l = 0; l < 3; l++) {
    const h = hsh(l + 77, s);
    const cx = 3 + (h % 26);
    const cy = 14 + ((h >>> 8) % 26);
    const half = 5 + ((h >>> 16) % 6);
    const dx = x - cx;
    if (dx < -half || dx > half) continue;
    const slope = (((h >>> 24) & 7) - 3) * 40; // a streak leans a little on its own
    const ry = y8 - (cy << 8) - dx * slope;
    if (ry >= 0 && ry < 256) return SAND;
  }
  return LOAM;
}

// the water properties of a material, by Clay
function setCell(st, i, kd) {
  const k = st.k1;
  let cap = 0;
  let kc = 0;
  let ent = 255;
  let lat = 0;
  switch (kd) {
    case AIR:
      break;
    case TURF:
      cap = 3000;
      kc = lerp3(170, 140, 60, k);
      ent = 10;
      lat = 40;
      break;
    case TOP:
      cap = 3000;
      kc = lerp3(150, 100, 40, k);
      ent = lerp3(40, 60, 90, k);
      lat = lerp3(24, 56, 100, k);
      break;
    case LOAM:
      cap = 2600;
      kc = lerp3(150, 70, 10, k);
      ent = lerp3(80, 110, 160, k);
      lat = lerp3(10, 40, 110, k);
      break;
    case SAND:
      cap = 2400;
      kc = 220;
      ent = 50;
      lat = 8;
      break;
    case CLAY:
      cap = 2000;
      kc = 3;
      ent = 236;
      lat = 120;
      break;
    case GRAVEL:
      cap = 1800;
      kc = 200;
      ent = lerp3(120, 140, 170, k); // coarse under fine: water waits until the soil above is well wet
      lat = 6;
      break;
    case STONE:
      break;
    case CRACK:
      cap = 1400;
      kc = (255 * st.crackOpen) >> 8;
      ent = 255 - ((255 * st.crackOpen) >> 8);
      lat = 30;
      break;
    case BURROW:
      cap = 1200;
      kc = 255;
      ent = 0;
      lat = 40;
      break;
    case BASE:
      cap = 2800;
      kc = 60;
      ent = 0;
      lat = 80;
      break;
  }
  // a little variety from cell to cell seeds the fingers
  if (kd === LOAM || kd === TOP || kd === GRAVEL) {
    const h = hsh(i, st.sseed + 5);
    ent += ((h & 63) - 32) >> 1;
    kc += (kc * (((h >>> 8) & 63) - 32)) >> 6;
    if (ent < 0) ent = 0;
    if (ent > 250) ent = 250;
  }
  st.kind[i] = kd;
  st.cap[i] = cap;
  st.icap[i] = cap > 0 ? Math.floor(16777216 / cap) : 0;
  st.kc[i] = kc;
  st.ent[i] = ent;
  st.lat[i] = lat;
  if (st.w[i] > cap) st.w[i] = cap;
}

// a crack of a clay: does it run through this cell?
function crackAt(st, x, y) {
  if (st.k1 < 1200) return false;
  const depth = 6 + Math.floor(((st.k1 - 1200) * 20) / 2896);
  if (y <= SURF || y > SURF + depth) return false;
  const span = 7; // cracks every seven cells, give or take
  const c = Math.floor(x / span);
  const h = hsh(c + 400, st.sseed);
  const cx = c * span + 1 + (h % 5) + (((y - SURF) * ((h >>> 8) % 3 - 1)) >> 3);
  return x === cx && ((h >>> 12) & 7) !== 0;
}

function rebuild(st) {
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      let kd = structKind(st, x, y);
      if (kd !== AIR && kd !== STONE && crackAt(st, x, y)) kd = CRACK;
      st.base[i] = kd;
      setCell(st, i, kd);
    }
  for (let b = 0; b < NBUR; b++) if (b < st.nb) layBurrow(st, b, st.blen[b]);
  st.bk1 = st.k1;
  st.bk4 = st.k4;
  st.bgDirty = true;
}

// the path of burrow b, generation g, laid out cell by cell
function planBurrow(st, b) {
  const g = st.bgen[b];
  let h = hsh(b * 131 + g * 7 + 3, st.sseed ^ 0x5bd1);
  let x = 2 + (h % 28);
  let y = SURF;
  const depth = 18 + ((h >>> 8) % 34);
  let n = 0;
  let drift = 0;
  while (y < SURF + depth && n < BLEN - 2) {
    st.bcell[b * BLEN + n++] = y * GW + x;
    h = hsh(h, n);
    // now and then the burrow wanders a cell sideways
    if ((h & 7) < 2) {
      drift = (h >>> 3) & 1 ? 1 : -1;
      const nx = x + drift;
      if (nx >= 1 && nx < GW - 1 && st.base[y * GW + nx] !== STONE) {
        x = nx;
        st.bcell[b * BLEN + n++] = y * GW + x;
      }
    }
    if (st.base[(y + 1) * GW + x] === STONE || st.base[(y + 1) * GW + x] === BASE) {
      // round a stone, or stop at the wet base
      const nx = x + (drift || 1);
      if (st.base[(y + 1) * GW + x] === BASE || nx < 1 || nx >= GW - 1) break;
      x = nx;
      st.bcell[b * BLEN + n++] = y * GW + x;
      continue;
    }
    y++;
  }
  st.bful[b] = n;
}

function layBurrow(st, b, upto) {
  for (let n = 0; n < upto && n < st.bful[b]; n++) {
    const i = st.bcell[b * BLEN + n];
    if (st.base[i] !== STONE && st.base[i] !== AIR) setCell(st, i, BURROW);
  }
}

function unlayBurrow(st, b) {
  for (let n = 0; n < st.blen[b]; n++) {
    const i = st.bcell[b * BLEN + n];
    setCell(st, i, st.base[i]);
  }
  // another burrow may share these cells
  for (let o = 0; o < st.nb; o++) if (o !== b) layBurrow(st, o, st.blen[o]);
}

function setBurrows(st) {
  const n = Math.min(NBUR, (st.k2 * 10 + 4096) >> 13);
  if (n === st.nb) return;
  if (n > st.nb) {
    for (let b = Math.max(0, st.nb); b < n; b++) {
      planBurrow(st, b);
      st.blen[b] = st.bful[b];
      layBurrow(st, b, st.blen[b]);
    }
  } else {
    const old = st.nb;
    st.nb = n;
    for (let b = n; b < old; b++) {
      for (let k = 0; k < st.blen[b]; k++) {
        const i = st.bcell[b * BLEN + k];
        setCell(st, i, st.base[i]);
      }
      st.blen[b] = 0;
    }
    for (let o = 0; o < n; o++) layBurrow(st, o, st.blen[o]);
    if (st.bdig >= n) st.bdig = -1;
  }
  st.nb = n;
  st.bgDirty = true;
}

// -------- the water --------

// 2^24 / w, so a move can take its share of the dye without dividing
const RECIP = new Int32Array(3001);
for (let w = 1; w <= 3000; w++) RECIP[w] = Math.floor(16777216 / w);

function move(st, i, j, q) {
  const w = st.w;
  const wi = w[i];
  const part = (q * RECIP[wi]) >> 8; // q / wi in 65536ths
  const fa = (st.da[i] * part) >> 16;
  const fb = (st.db[i] * part) >> 16;
  w[i] = wi - q;
  w[j] += q;
  st.da[i] -= fa;
  st.db[i] -= fb;
  st.da[j] = Math.min(DYEMAX, st.da[j] + fa);
  st.db[j] = Math.min(DYEMAX, st.db[j] + fb);
  const a = st.act[j] + (q >> 3);
  st.act[j] = a > 255 ? 255 : a;
}

const full = (st, i) => {
  const s = (st.w[i] * st.icap[i]) >> 16;
  return s > 255 ? 255 : s;
};

function newRain(st, big) {
  const k = st.k3;
  st.rain = lerp3(75, 210, 450, k) + rndInt(st, lerp3(60, 150, 250, k));
  st.rainRate = lerp3(56, 140, 300, k);
  if (big) {
    st.rain = 750 + rndInt(st, 300);
    st.rainRate = 420;
  }
  // which dye: never the same twice running, and now and then clear water
  let d = 1 + rndInt(st, 2);
  if (d === st.lastDye) d = 3 - d;
  if (rndInt(st, 5) === 0 && !big) d = 0;
  st.rainDye = d;
  if (d) st.lastDye = d;
  // a shower may cover only part of the face
  if (big || rndInt(st, 3) === 0) {
    st.rainX0 = 0;
    st.rainX1 = GW;
  } else {
    const c = rndInt(st, GW);
    const half = 8 + rndInt(st, 10);
    st.rainX0 = Math.max(0, c - half);
    st.rainX1 = Math.min(GW, c + half);
  }
}

function step(st) {
  const w = st.w;
  const cap = st.cap;
  const kc = st.kc;
  const ent = st.ent;
  const lat = st.lat;
  const da = st.da;
  const db = st.db;
  const odd = st.steps & 1;
  const odd2 = (st.steps >> 1) & 1;
  st.steps++;

  // the weather
  if (st.rain > 0) {
    st.rain--;
    st.rainAcc += st.rainRate * (st.rainX1 - st.rainX0);
    while (st.rainAcc >= 256 * 8) {
      st.rainAcc -= 256 * 8;
      const x = st.rainX0 + rndInt(st, st.rainX1 - st.rainX0);
      const add = 200;
      st.pond[x] = Math.min(PONDMAX, st.pond[x] + add);
      if (st.rainDye === 1) st.pa[x] = Math.min(DYEMAX, st.pa[x] + add);
      else if (st.rainDye === 2) st.pb[x] = Math.min(DYEMAX, st.pb[x] + add);
      // a drop to draw falling
      const d = rndInt(st, NDROP);
      st.dx[d] = x * 2 + rndInt(st, 2);
      st.dy[d] = 0;
      st.dv[d] = 1 + st.rainDye;
    }
    if (st.rain === 0) st.dry = lerp3(450, 250, 120, st.k3) + rndInt(st, lerp3(450, 300, 150, st.k3));
  } else if (--st.dry <= 0) newRain(st, false);
  // cloudbursts only come with the heavier storms
  if (st.k3 > 1024 && --st.burst <= 0) {
    st.burst = 5400 + rndInt(st, 3600);
    newRain(st, true);
  }
  for (let d = 0; d < NDROP; d++) if (st.dv[d]) {
    st.dy[d] += 4;
    if (st.dy[d] > SURF * 2 + 1) st.dv[d] = 0;
  }

  // ponds on the surface spread and soak in
  for (let x = 0; x < GW; x++) {
    const p = st.pond[x];
    if (p <= 0) continue;
    const i = SURF * GW + x;
    let q = cap[i] - w[i];
    const rate = 80 + (kc[i] << 3);
    if (q > rate) q = rate;
    if (q > p) q = p;
    if (q > 0) {
      const fa = Math.floor((st.pa[x] * q) / p);
      const fb = Math.floor((st.pb[x] * q) / p);
      st.pond[x] = p - q;
      st.pa[x] -= fa;
      st.pb[x] -= fb;
      w[i] += q;
      da[i] = Math.min(DYEMAX, da[i] + fa);
      db[i] = Math.min(DYEMAX, db[i] + fb);
      const a = st.act[i] + (q >> 3);
      st.act[i] = a > 255 ? 255 : a;
    }
  }
  for (let k = 0; k < GW - 1; k++) {
    const x = odd ? GW - 2 - k : k;
    const p = st.pond[x];
    const r = st.pond[x + 1];
    const q = (p - r) >> 2;
    if (q > 0 && p > 0) {
      const fa = Math.floor((st.pa[x] * q) / p);
      const fb = Math.floor((st.pb[x] * q) / p);
      st.pond[x] -= q;
      st.pond[x + 1] += q;
      st.pa[x] -= fa;
      st.pa[x + 1] += fa;
      st.pb[x] -= fb;
      st.pb[x + 1] += fb;
    } else if (q < 0 && r > 0) {
      const fa = Math.floor((st.pa[x + 1] * -q) / r);
      const fb = Math.floor((st.pb[x + 1] * -q) / r);
      st.pond[x + 1] += q;
      st.pond[x] -= q;
      st.pa[x + 1] -= fa;
      st.pa[x] += fa;
      st.pb[x + 1] -= fb;
      st.pb[x] += fb;
    }
  }

  // down, bottom up, so water moves at most a cell a step
  for (let y = GH - 2; y >= SURF; y--) {
    for (let k = 0; k < GW; k++) {
      const x = odd ? GW - 1 - k : k;
      const i = y * GW + x;
      if (w[i] <= WRES) continue;
      const s = full(st, i);
      if (s < 16) continue; // too dry to pass anything on: KS is 0 below 16
      let j = i + GW;
      let moved = 0;
      if (cap[j] > 0) {
        const sj = full(st, j);
        if (sj >= WET || s > ent[j]) {
          let q = (kc[j] * KS[s]) >> 7;
          const room = cap[j] - w[j];
          if (q > room) q = room;
          if (q > w[i] - WRES) q = w[i] - WRES;
          if (q > 0) {
            move(st, i, j, q);
            moved = q;
          }
        }
      }
      // held up: slide down a slope beside, along a tilted layer
      if (moved < 8 && w[i] > WRES && s > 96) {
        for (let side = 0; side < 2; side++) {
          const dxs = (side ^ odd) ? 1 : -1;
          const nx = x + dxs;
          if (nx < 0 || nx >= GW) continue;
          j = i + GW + dxs;
          if (cap[j] === 0 || cap[i + dxs] === 0) continue;
          const sj = full(st, j);
          if (sj >= WET || s > ent[j]) {
            let q = (kc[j] * KS[s]) >> 9;
            const room = cap[j] - w[j];
            if (q > room) q = room;
            if (q > w[i] - WRES) q = w[i] - WRES;
            if (q > 0) {
              move(st, i, j, q);
              break;
            }
          }
        }
      }
    }
  }

  // sideways, by capillarity, every other row in turn
  const fr = st.fr;
  for (let y = SURF + ((SURF ^ odd) & 1); y < GH; y += 2) {
    const r0 = y * GW;
    for (let x = 0; x < GW; x++) fr[x] = full(st, r0 + x);
    for (let k = 0; k < GW - 1; k++) {
      const x = odd2 ? GW - 2 - k : k;
      const i = r0 + x;
      const j = i + 1;
      if (cap[i] === 0 || cap[j] === 0) continue;
      if (w[i] <= WRES && w[j] <= WRES) continue;
      const si = fr[x];
      const sj = fr[x + 1];
      let gi = i;
      let gj = j;
      let sg = si;
      let sr = sj;
      if (sj > si) {
        gi = j;
        gj = i;
        sg = sj;
        sr = si;
      }
      const d = sg - sr;
      if (d < 12 || w[gi] <= WRES) continue;
      if (sr < WET && sg <= ent[gj]) continue;
      // a share of the difference, lat/32 of it but never past half, so it cannot overshoot
      const l = lat[gi] < lat[gj] ? lat[gi] : lat[gj];
      const cm = cap[gi] < cap[gj] ? cap[gi] : cap[gj];
      let q = (d * cm * l) >> 14;
      const half = (d * cm) >> 10;
      if (q > half) q = half;
      const room = cap[gj] - w[gj];
      if (q > room) q = room;
      const most = (w[gi] - WRES) >> 2;
      if (q > most) q = most;
      if (q > 0) {
        move(st, gi, gj, q);
        fr[x] = full(st, i);
        fr[x + 1] = full(st, j);
      }
    }
  }

  // the water table drains, the top dries, the lamp bleaches the dye
  for (let i = 0; i < G; i++) {
    const a = st.act[i];
    if (a) st.act[i] = (a * 3) >> 2;
  }
  // the base lies below row 47 at any tilt. Its water drains away, and the groundwater
  // carries the dye that reaches it downhill along the dip and off the face
  for (let i = 40 * GW; i < G; i++)
    if (st.kind[i] === BASE) {
      w[i] -= w[i] >> 6;
      da[i] -= da[i] >> 9;
      db[i] -= db[i] >> 9;
    }
  if ((st.steps & 7) === 0) {
    const dir = st.k4 < 0 ? -1 : 1;
    for (let y = 40; y < GH; y++)
      for (let k = 0; k < GW; k++) {
        const x = dir > 0 ? GW - 1 - k : k;
        const i = y * GW + x;
        if (st.kind[i] !== BASE) continue;
        const fa = da[i] >> 3;
        const fb = db[i] >> 3;
        da[i] -= fa;
        db[i] -= fb;
        const nx = x + dir;
        if (nx < 0 || nx >= GW) continue;
        const j = i + dir;
        if (st.kind[j] !== BASE) {
          da[i] += fa;
          db[i] += fb;
          continue;
        }
        da[j] = Math.min(DYEMAX, da[j] + fa);
        db[j] = Math.min(DYEMAX, db[j] + fb);
      }
  }
  // the lamp bleaches the dye, a 256th every sixteen steps: two minutes to fade
  if ((st.steps & 15) === 0)
    for (let i = 0; i < G; i++) {
      if (da[i] > 0) da[i] -= (da[i] + 255) >> 8;
      if (db[i] > 0) db[i] -= (db[i] + 255) >> 8;
    }
  for (let y = SURF; y < SURF + 3; y++)
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      w[i] -= (w[i] * (3 - (y - SURF))) >> 10;
    }
  for (let x = 0; x < GW; x++) {
    st.pond[x] -= (st.pond[x] + 127) >> 7;
    if (st.pond[x] < 0) st.pond[x] = 0;
    if (st.pa[x] > st.pond[x]) st.pa[x] = st.pond[x];
    if (st.pb[x] > st.pond[x]) st.pb[x] = st.pond[x];
  }

  // the cracks of a clay open as the topsoil dries and close as it swells
  if ((st.steps & 7) === 0 && st.k1 >= 1200) {
    let sum = 0;
    for (let x = 0; x < GW; x++) sum += full(st, (SURF + 1) * GW + x);
    const want = 256 - Math.min(256, (sum >> 5) * 3);
    if (want !== st.crackOpen) {
      st.crackOpen += want > st.crackOpen ? 1 : -1;
      if ((st.steps & 127) === 0)
        for (let i = 0; i < G; i++) if (st.kind[i] === CRACK) setCell(st, i, CRACK);
    }
  }

  // a worm leaves a burrow and digs another
  if (st.nb > 0) {
    if (st.bdig >= 0) {
      if (--st.bdigt <= 0) {
        const b = st.bdig;
        st.bdigt = 10;
        if (st.blen[b] < st.bful[b]) {
          const i = st.bcell[b * BLEN + st.blen[b]];
          if (st.base[i] !== STONE && st.base[i] !== AIR) setCell(st, i, BURROW);
          st.blen[b]++;
          st.bgDirty = true;
        } else st.bdig = -1;
      }
    } else if (--st.worm <= 0) {
      st.worm = 3600 + rndInt(st, 3600);
      const b = rndInt(st, st.nb);
      unlayBurrow(st, b);
      st.blen[b] = 0;
      st.bgen[b]++;
      planBurrow(st, b);
      st.bdig = b;
      st.bdigt = 10;
      st.bgDirty = true;
    }
  }
}

function begin(st) {
  st.seed = rnd32() || 1;
  st.sseed = next(st) & 0xffffff;
  st.burst = 5400 + rndInt(st, 3600);
  st.worm = 3600 + rndInt(st, 3600);
  st.bdig = -1;
  st.nb = 0;
  st.crackOpen = 256;
  rebuild(st);
  setBurrows(st);
  // an older rain has soaked in, and a new one began a few seconds before the first frame
  st.lastDye = 1 + rndInt(st, 2);
  newRain(st, false);
  st.rainDye = st.lastDye;
  st.dry = 0;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
    for (let n = 0; n < PRESTEPS; n++) {
      step(st);
      // the second rain starts so that it is under way at the first frame
      if (n === PRESTEPS - 210) {
        st.rain = 0;
        newRain(st, false);
        if (st.rainDye === 0) {
          st.rainDye = 3 - st.lastDye;
          st.lastDye = st.rainDye;
        }
      }
    }
  }
  if (st.k1 !== st.bk1 || st.k4 !== st.bk4) rebuild(st);
  setBurrows(st);
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

const FB = new Uint8Array(W * SURF * 2 * 3); // the rows above the ground
// where each LED row reads the grid: the row before it and its weight, 0..256
const YA = new Int32Array(H);
const YW = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const f = y * 128 - 64; // the LED's centre in 256ths of a cell, less half a cell
  YA[y] = f < 0 ? 0 : Math.min(GH - 2, f >> 8);
  YW[y] = f < 0 ? 0 : (f >> 8) >= GH - 1 ? 256 : f & 255;
}
const CO = new Int32Array(GW * 4); // one grid row: the dyes' glow as red, green and blue, and how full
const HR = new Int32Array(2 * W * 4); // two grid rows read across at each LED column
const HF = new Uint8Array(2 * W); // at each LED column of a row: 1 if it may have dye, 2 if it may be wet
const CF = new Uint8Array(GW); // the same for each cell of the row

function paintSoil(st) {
  const bg = st.bg;
  const k1 = st.k1;
  // what the soil is made of shows under the lamp: pale glinting quartz in a sand, blue-grey in a clay
  const lc0 = lerp3(54, 34, 30, k1);
  const lc1 = lerp3(40, 18, 32, k1);
  const lc2 = lerp3(84, 56, 70, k1);
  const tc0 = lerp3(32, 20, 22, k1);
  const tc1 = lerp3(22, 10, 22, k1);
  const tc2 = lerp3(42, 34, 46, k1);
  const spark = k1 < 0 ? -k1 >> 8 : 0; // in 256ths of the loam's grains
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y >> 1) * GW + (x >> 1);
      const kd = st.kind[i];
      const c = MATC[kd];
      const h = hsh(x + 1000, y + st.sseed);
      let r = c[0];
      let g = c[1];
      let b = c[2];
      if (kd === LOAM) {
        r = lc0;
        g = lc1;
        b = lc2;
      } else if (kd === TOP) {
        r = tc0;
        g = tc1;
        b = tc2;
      }
      let k = 256;
      if (kd === LOAM) k = ((h >>> 8) & 255) < spark ? 340 : 200 + (h & 127);
      else if (kd === TOP || kd === TURF) k = 200 + (h & 127);
      else if (kd === SAND) k = (h & 7) === 0 ? 420 : 210 + (h & 63);
      else if (kd === GRAVEL) k = 150 + ((hsh(x >> 1, y >> 1) & 255) >> 1) + (h & 31);
      else if (kd === CLAY) k = 236 + (h & 31);
      else if (kd === STONE) {
        // a stone catches the lamp on its upper edge and shades its lower one
        const up = y > 0 ? st.kind[((y - 1) >> 1) * GW + (x >> 1)] : STONE;
        const dn = y < H - 1 ? st.kind[((y + 1) >> 1) * GW + (x >> 1)] : STONE;
        k = up !== STONE ? 330 : dn !== STONE ? 150 : 220 + (h & 31);
      } else if (kd === BURROW || kd === CRACK) k = 200 + (h & 31);
      else if (kd === AIR) {
        // the night air, a little lighter toward the ground
        k = 160 + y * 14;
      } else if (kd === BASE) k = 220 + (h & 63);
      r = (r * k) >> 8;
      g = (g * k) >> 8;
      b = (b * k) >> 8;
      // grass along the surface, its chlorophyll glowing dim red under the lamp
      if (y >= SURF * 2 - 3 && y < SURF * 2) {
        const gh = hsh(x, st.sseed + 17);
        const tall = 1 + (gh % 3);
        if (y >= SURF * 2 - tall && (gh & 3) !== 0) {
          r = 70 + ((gh >>> 8) & 31);
          g = 6;
          b = 16;
        }
      }
      // pale roots in the topsoil
      if (kd === TOP || kd === TURF) {
        const rh = hsh(x >> 1, 300 + st.sseed) & 255;
        if ((rh & 15) < 2 && ((x + ((y * (rh >> 6)) >> 3)) & 7) === 0 && y < 26) {
          r += 30;
          g += 26;
          b += 40;
        }
      }
      const o = (y * W + x) * 3;
      bg[o] = r > 255 ? 255 : r;
      bg[o + 1] = g > 255 ? 255 : g;
      bg[o + 2] = b > 255 ? 255 : b;
    }
  st.bgDirty = false;
}

// grid row gy read across at each LED column, into HR from o
function readRow(st, gy, o) {
  const da = st.da;
  const db = st.db;
  const w = st.w;
  const icap = st.icap;
  const act = st.act;
  for (let cx = 0; cx < GW; cx++) {
    const i = gy * GW + cx;
    // only water past the damp that soil keeps anyway darkens it
    let s = ((w[i] * icap[i]) >> 16) - 16;
    if (s < 0) s = 0;
    else if (s > 239) s = 239;
    const c = cx * 4;
    CO[c + 3] = s;
    const f = s ? 2 : 0;
    let ga = da[i] >> 3;
    let gb = db[i] >> 3;
    if ((ga | gb) === 0) {
      CO[c] = 0;
      CO[c + 1] = 0;
      CO[c + 2] = 0;
      CF[cx] = f;
      continue;
    }
    if (ga > 255) ga = 255;
    if (gb > 255) gb = 255;
    // the dyes glow, brighter where the water is moving
    const boost = 256 + (act[i] << 1);
    const ka = (GLOW[ga] * boost) >> 8;
    const kb = (GLOW[gb] * boost) >> 8;
    CO[c] = (DYEA[0] * ka + DYEB[0] * kb) >> 8;
    CO[c + 1] = (DYEA[1] * ka + DYEB[1] * kb) >> 8;
    CO[c + 2] = (DYEA[2] * ka + DYEB[2] * kb) >> 8;
    CF[cx] = f | 1;
  }
  // across: LED 0 is cell 0 and LED 63 is cell 31; between, LEDs 2c+1 and 2c+2 lie a quarter
  // and three quarters of the way from cell c to cell c+1
  const hf = o >> 2;
  for (let k = 0; k < 4; k++) {
    HR[o + k] = CO[k];
    HR[o + 63 * 4 + k] = CO[31 * 4 + k];
  }
  HF[hf] = CF[0];
  HF[hf + 63] = CF[31];
  for (let c = 0; c < GW - 1; c++) {
    const p = c * 4;
    const qa = o + (2 * c + 1) * 4;
    const qb = qa + 4;
    const f = CF[c] | CF[c + 1];
    if (f & 2) {
      const d = CO[p + 7] - CO[p + 3];
      HR[qa + 3] = CO[p + 3] + ((d * 64) >> 8);
      HR[qb + 3] = CO[p + 3] + ((d * 192) >> 8);
    } else {
      HR[qa + 3] = 0;
      HR[qb + 3] = 0;
    }
    if (f & 1) {
      for (let k = 0; k < 3; k++) {
        const d = CO[p + 4 + k] - CO[p + k];
        HR[qa + k] = CO[p + k] + ((d * 64) >> 8);
        HR[qb + k] = CO[p + k] + ((d * 192) >> 8);
      }
    } else {
      HR[qa] = 0;
      HR[qa + 1] = 0;
      HR[qa + 2] = 0;
      HR[qb] = 0;
      HR[qb + 1] = 0;
      HR[qb + 2] = 0;
    }
    HF[hf + 2 * c + 1] = f;
    HF[hf + 2 * c + 2] = f;
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (st.bgDirty) paintSoil(st);
  const bg = st.bg;
  let cur = -2;
  let s0 = 0;
  let s1 = W * 4;
  for (let y = 0; y < H; y++) {
    const ya = YA[y];
    const yw = YW[y];
    if (ya !== cur) {
      if (ya === cur + 1) {
        const t = s0;
        s0 = s1;
        s1 = t;
      } else readRow(st, ya, s0);
      readRow(st, ya + 1, s1);
      cur = ya;
    }
    const top = y < SURF * 2; // the air and the grass go through FB, for the ponds and the rain
    for (let x = 0; x < W; x++) {
      const p0 = s0 + x * 4;
      const p1 = s1 + x * 4;
      const o = (y * W + x) * 3;
      let r = bg[o];
      let g = bg[o + 1];
      let b = bg[o + 2];
      const f = HF[(s0 >> 2) + x] | HF[(s1 >> 2) + x];
      if (f) {
        if (f & 2) {
          // wet soil is darker
          const s = HR[p0 + 3] + (((HR[p1 + 3] - HR[p0 + 3]) * yw) >> 8);
          const dk = 256 - (s >> 2);
          r = (r * dk) >> 8;
          g = (g * dk) >> 8;
          b = (b * dk) >> 8;
        }
        if (f & 1) {
          r += HR[p0] + (((HR[p1] - HR[p0]) * yw) >> 8);
          g += HR[p0 + 1] + (((HR[p1 + 1] - HR[p0 + 1]) * yw) >> 8);
          b += HR[p0 + 2] + (((HR[p1 + 2] - HR[p0 + 2]) * yw) >> 8);
          if (r > 255) r = 255;
          if (g > 255) g = 255;
          if (b > 255) b = 255;
        }
      }
      if (top) {
        FB[o] = r;
        FB[o + 1] = g;
        FB[o + 2] = b;
      } else display.setPixel(x, y, r, g, b);
    }
  }
  // ponds: a film of water on the surface, glowing with its dye
  for (let x = 0; x < W; x++) {
    const c = x >> 1;
    const p = st.pond[c];
    if (p <= 0) continue;
    const y = SURF * 2 - 1;
    const o = (y * W + x) * 3;
    let ga = st.pa[c] >> 4;
    let gb = st.pb[c] >> 4;
    ga = ga > 255 ? 255 : ga;
    gb = gb > 255 ? 255 : gb;
    const sh = p > 2000 ? 255 : p >> 3;
    const r = FB[o] + ((DYEA[0] * GLOW[ga] + DYEB[0] * GLOW[gb]) >> 8) + (sh >> 3);
    const g = FB[o + 1] + ((DYEA[1] * GLOW[ga] + DYEB[1] * GLOW[gb]) >> 8) + (sh >> 3);
    const b = FB[o + 2] + ((DYEA[2] * GLOW[ga] + DYEB[2] * GLOW[gb]) >> 8) + (sh >> 2);
    FB[o] = r > 255 ? 255 : r;
    FB[o + 1] = g > 255 ? 255 : g;
    FB[o + 2] = b > 255 ? 255 : b;
  }
  // rain falling through the air
  for (let d = 0; d < NDROP; d++) {
    if (!st.dv[d]) continue;
    const x = st.dx[d];
    const kd = st.dv[d] - 1;
    for (let k = 0; k < 2; k++) {
      const y = st.dy[d] - k;
      if (y < 0 || y >= SURF * 2) continue;
      const o = (y * W + x) * 3;
      const v = k === 0 ? 120 : 60;
      const r = kd === 1 ? (DYEA[0] * v) >> 8 : kd === 2 ? (DYEB[0] * v) >> 8 : v >> 1;
      const g = kd === 1 ? (DYEA[1] * v) >> 8 : kd === 2 ? (DYEB[1] * v) >> 8 : v >> 1;
      const b = kd === 1 ? (DYEA[2] * v) >> 8 : kd === 2 ? (DYEB[2] * v) >> 8 : (v * 3) >> 2;
      FB[o] = Math.min(255, FB[o] + r);
      FB[o + 1] = Math.min(255, FB[o + 1] + g);
      FB[o + 2] = Math.min(255, FB[o + 2] + b);
    }
  }
  for (let y = 0; y < SURF * 2; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
