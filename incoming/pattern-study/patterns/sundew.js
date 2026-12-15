// ===== Patternflow pattern =====
// Title:   Sundew
// Family:  sundew
// Idea:    Every tentacle on a sundew's leaves holds up a bead of glue that glints with the light behind it, and when a gnat sticks, the tentacles round it bend in towards it one after another and carry their beads to it while the leaf rolls itself round the catch, holds it until it is eaten, then slowly opens and beads up again.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Drosera capensis and Charles Darwin's Insectivorous Plants (1875), from memory; original, pattern round 520; each leaf is a chain of 24 segments whose angles add up from the base, a catch sends a signal out along the leaf that bends each tentacle it reaches toward the gnat and then adds a curl to every segment above it, and new leaves come up rolled and unroll
// Round:   520
// ===============================
// @matrix 64x128
// @knobs Clasp=-1..1, Leaves=0..4, Gnats=-1..1, Dew=-1..1
//
// Knob 1: Clasp. How far a leaf goes round what it caught, and how far every tip stays curled. At -1 only the tentacles bend in and the leaves stand straight; at the opening the leaf above the catch folds over it in a half turn and the tips lean in a little; at 1 it rolls up round the catch in a coil of more than a turn and every tip is a crook.
// Knob 2: Leaves. How many leaves stand up from the pot: two at 0, seven at the opening, fourteen at 4.
// Knob 3: Gnats. How many gnats are about: one at -1, three at the opening, fourteen at 1, so at 1 most leaves are folded on a catch.
// Knob 4: Dew. How much glue each tentacle holds. At -1 the beads are small and dull and few gnats stick; at the opening each is a bright point; at 1 they are fat and run together into a glowing beaded edge and nearly every gnat that touches one stays.
//
// The plant. Leaves stand up from the bottom of the panel, leaning out, each with a bare green stalk and a red blade fringed with tentacles that carry a bead of glue at the tip. The light comes from behind through leaves overhead, in a few patches of sun that drift across the plant and fade, so the beads blaze where a patch falls and glint dully in the shade, and each leaf flutters on its own in a breeze that never repeats. A gnat that touches the beads sticks and struggles; the signal runs out from it along the leaf, each tentacle it reaches turning toward the gnat, and after a few seconds the leaf above the catch curls toward it. After forty-five seconds the catch is spent: the leaf unrolls, the gnat is left as a dark husk and the beads build back up. Every few minutes a leaf grows old, loses its glue, droops and goes, and a new one comes up rolled and unrolls. Now and then a gust bends the whole plant. The panel opens on two minutes of this.

const W = 64;
const H = 128;
const NL = 14; // leaves at most
const NS = 24; // segments in a leaf
const PET = 7; // stalk segments, without tentacles
const TPS = 3; // tentacles a segment: one at each edge and one on the face
const NT = NS * TPS;
const NG = 24; // gnats at most
const NF = 3; // patches of sun through the leaves overhead
const SHADE = 80; // light in the shade, 256 in full sun
const LGW = 17; // light grid, a node every 4 LEDs
const LGH = 33;
const STEP = 20; // ms a step
const UP = 12288; // straight up, 16384 a turn
const UF = 40000; // ms a new leaf takes to unroll
const DIG = 45000; // ms a catch is held
const REL = 75000; // ms after which the leaf has let go
// leaves on the plant at Leaves 0 .. 4, gnats about at Gnats -1 .. 1
const NTAB = [2, 4, 7, 10, 14, 14];
const GTAB = [1, 2, 3, 7, 14, 14];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the angle of a slope up to one, Q8 slope to 1/16384 turn, built from the
// sine table so it needs no arctangent
const ATN = new Int32Array(257);
{
  let q0 = 0;
  for (let k = 0; k <= 128; k++) {
    const q = Math.floor((SIN[k] * 256) / SIN[256 - k]);
    for (let q1 = q0; q1 <= q && q1 <= 256; q1++) ATN[q1] = k * 16;
    q0 = q + 1;
  }
  for (let q1 = q0; q1 <= 256; q1++) ATN[q1] = 2048;
}
// a glint: sharp peaks over a steady shine, 140 .. 256
const TW = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  let v = SIN[(i * 4) & 1023];
  if (v < 0) v = 0;
  const v2 = (v * v) >> 14;
  const v4 = (v2 * v2) >> 14;
  TW[i] = 140 + ((v4 * 116) >> 14);
}
// the eye's response to the summed light, 0..1023 -> 0..255
const TM = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const v = i < 160 ? i : 160 + Math.floor(((i - 160) * 100) / (i - 160 + 160));
  TM[i] = v > 255 ? 255 : v;
}

const sinq = (a) => SIN[(a >> 4) & 1023];
const cosq = (a) => SIN[((a >> 4) + 256) & 1023];

function atan2q(dy, dx) {
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = ATN[((ay * 256) / ax) | 0];
  else a = 4096 - ATN[((ax * 256) / ay) | 0];
  if (dx < 0) a = 8192 - a;
  if (dy < 0) a = (16384 - a) & 16383;
  return a;
}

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
    filled: false,
    first: true,
    tr: 0,
    acc: 0,
    tm: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    wp1: 0,
    wp2: 0,
    wp3: 0,
    gust: 0,
    gustT: 50000,
    gustA: 0,
    gspawn: 0,
    // sunflecks
    fx: new Int32Array(NF),
    fy: new Int32Array(NF),
    fvx: new Int32Array(NF),
    fvy: new Int32Array(NF),
    fr: new Int32Array(NF),
    fage: new Int32Array(NF),
    flife: new Int32Array(NF),
    LG: new Int32Array(LGW * LGH),
    // leaves
    lon: new Uint8Array(NL),
    lbx: new Int32Array(NL), // base, 1/256 LED
    la0: new Int32Array(NL), // base angle, 1/16384 turn
    lcv: new Int32Array(NL), // rest curl a segment
    lsl: new Int32Array(NL), // segment length, 1/256 LED
    lhw: new Int32Array(NL), // half width
    lage: new Int32Array(NL),
    llife: new Int32Array(NL),
    ldie: new Int32Array(NL), // ms it takes to die once old
    lph: new Int32Array(NL),
    ldep: new Int32Array(NL), // how near, 140 .. 256
    lfade: new Int32Array(NL), // ms of fading in
    lprey: new Int32Array(NL).fill(-1),
    lps: new Int32Array(NL),
    lpd: new Int32Array(NL), // side of the catch, 1 or -1
    lpt: new Int32Array(NL),
    lsw: new Int32Array(NL), // its own flutter at the tip
    lsv: new Int32Array(NL),
    lw: new Int32Array(NL * NS), // curl of each segment, 1/16
    spx: new Int32Array(NL * (NS + 1)),
    spy: new Int32Array(NL * (NS + 1)),
    sth: new Int32Array(NL * NS),
    ord: new Int32Array(NL),
    // tentacles
    tlen: new Int32Array(NL * NT),
    toff: new Int32Array(NL * NT),
    tbend: new Int32Array(NL * NT), // 0 .. 256, 1/256
    tdew: new Int32Array(NL * NT), // 0 .. 256, 1/256
    tph: new Int32Array(NL * NT),
    trate: new Int32Array(NL * NT),
    // gnats
    gs: new Uint8Array(NG), // 0 none, 1 flying, 2 caught, 3 leaving
    gx: new Int32Array(NG),
    gy: new Int32Array(NG),
    gvx: new Int32Array(NG),
    gvy: new Int32Array(NG),
    gtx: new Int32Array(NG),
    gty: new Int32Array(NG),
    gtt: new Int32Array(NG),
    gl: new Int32Array(NG),
    gseg: new Int32Array(NG),
    goff: new Int32Array(NG),
    gt: new Int32Array(NG),
    gjx: new Int32Array(NG),
    gjy: new Int32Array(NG),
    gwp: new Int32Array(NG),
    // light
    R: new Uint16Array(W * H),
    G: new Uint16Array(W * H),
    B: new Uint16Array(W * H),
    BR: new Uint16Array(W * H),
    BG: new Uint16Array(W * H),
    BB: new Uint16Array(W * H),
  };
}

// the dark garden behind the plant: out-of-focus light in a few soft discs
// and a warm haze toward the top where the light comes from
function buildBack(st) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const top = y < 64 ? 64 - y : 0;
      st.BR[p] = 6 + ((top * 10) >> 6);
      st.BG[p] = 9 + ((top * 6) >> 6);
      st.BB[p] = 6 + ((top * 2) >> 6);
    }
  for (let k = 0; k < 5; k++) {
    const cx = 4 + (rnd() % 56);
    const cy = 6 + (rnd() % 80);
    const r = 5 + (rnd() % 8);
    const warm = (rnd() & 3) === 0;
    const lv = 10 + (rnd() % 10);
    for (let y = cy - r; y <= cy + r; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 0 || x >= W) continue;
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 > r * r) continue;
        // a disc a little brighter at its rim, as out-of-focus light is
        const f = 160 + ((d2 * 96) / (r * r) | 0);
        const v = (lv * f) >> 8;
        const p = y * W + x;
        if (warm) {
          st.BR[p] += v;
          st.BG[p] += (v * 3) >> 2;
          st.BB[p] += v >> 3;
        } else {
          st.BR[p] += v >> 2;
          st.BG[p] += v;
          st.BB[p] += (v * 3) >> 2;
        }
      }
    }
  }
}

// a patch of sun somewhere over the plant, drifting as the canopy moves
function newFleck(st, k) {
  st.fx[k] = (6 << 8) + (rnd() % (52 << 8));
  st.fy[k] = (30 << 8) + (rnd() % (84 << 8));
  st.fr[k] = (12 << 8) + (rnd() % (10 << 8));
  const v = 64 + (rnd() % 256);
  st.fvx[k] = rnd() & 1 ? v : -v;
  st.fvy[k] = (rnd() % 129) - 64;
  st.flife[k] = 10000 + (rnd() % 16000);
  st.fage[k] = 0;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildBack(st);
  for (let k = 0; k < NF; k++) {
    newFleck(st, k);
    st.fage[k] = rnd() % st.flife[k];
  }
  st.built = true;
}

function interp(tab, q, segs) {
  // q from 0 to segs << 12
  let seg = q >> 12;
  if (seg > segs - 1) seg = segs - 1;
  if (seg < 0) seg = 0;
  const f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

function sortLeaves(st) {
  let n = 0;
  for (let i = 0; i < NL; i++) if (st.lon[i]) st.ord[n++] = i;
  for (let a = 1; a < n; a++) {
    const v = st.ord[a];
    let b = a - 1;
    while (b >= 0 && st.ldep[st.ord[b]] > st.ldep[v]) {
      st.ord[b + 1] = st.ord[b];
      b--;
    }
    st.ord[b + 1] = v;
  }
  for (let a = n; a < NL; a++) st.ord[a] = -1;
}

// a new leaf at a free place along the pot, rolled up if it is growing
function spawnLeaf(st, grown) {
  let i = -1;
  for (let k = 0; k < NL; k++)
    if (!st.lon[k]) {
      i = k;
      break;
    }
  if (i < 0) return;
  // of three places, the one farthest from the leaves already there
  let bx = 0;
  let bd = -1;
  for (let t = 0; t < 3; t++) {
    const x = (10 << 8) + (rnd() % (44 << 8));
    let d = 1 << 30;
    for (let k = 0; k < NL; k++) {
      if (!st.lon[k]) continue;
      const e = st.lbx[k] - x;
      const e2 = e < 0 ? -e : e;
      if (e2 < d) d = e2;
    }
    if (d > bd) {
      bd = d;
      bx = x;
    }
  }
  st.lon[i] = 1;
  st.lbx[i] = bx;
  const off = (bx - (32 << 8)) >> 8; // -22 .. 22
  const lean = off * 26 + (rnd() % 801) - 400;
  st.la0[i] = UP + lean;
  st.lcv[i] = (lean >> 6) + (rnd() % 31) - 15;
  st.lsl[i] = 760 + (rnd() % 480);
  st.lhw[i] = 200 + (rnd() % 90);
  st.llife[i] = 240000 + (rnd() % 300000);
  st.ldie[i] = 30000;
  st.lage[i] = grown ? UF + (rnd() % 60000) : 0;
  st.lph[i] = rnd() & 1023;
  st.ldep[i] = 140 + (rnd() % 117);
  st.lfade[i] = grown ? 1500 : 0;
  st.lprey[i] = -1;
  st.lpt[i] = 0;
  st.lsw[i] = 0;
  st.lsv[i] = 0;
  for (let s = 0; s < NS; s++) st.lw[i * NS + s] = 0;
  for (let k = 0; k < NT; k++) {
    const j = i * NT + k;
    const s = (k / TPS) | 0;
    // shorter toward the tip, and short on the face
    const tip = s > NS - 5 ? NS - s : 5;
    st.tlen[j] = ((k % TPS === 2 ? 260 + (rnd() % 200) : 760 + (rnd() % 460)) * (3 + tip)) >> 3;
    st.toff[j] = (rnd() % 1201) - 600;
    st.tbend[j] = 0;
    st.tdew[j] = grown ? 65536 : 0;
    st.tph[j] = rnd() & 255;
    st.trate[j] = 24 + (rnd() % 60);
  }
  sortLeaves(st);
}

function spine(st, i) {
  const ns1 = NS + 1;
  let x = st.lbx[i];
  let y = (H << 8) + 512;
  // the breeze leans each leaf by its own share of three slow swings
  const ph = st.lph[i];
  const i1 = ((st.wp1 >> 8) + ph) & 1023;
  const i2 = ((st.wp2 >> 8) + ph * 3) & 1023;
  const i3 = ((st.wp3 >> 8) + ph * 7) & 1023;
  const w = SIN[i1] * 3 + SIN[i2] * 2 + SIN[i3] + st.gustA * 6;
  const amp = 500 + (st.gustA >> 1);
  const sway = (((w >> 6) * amp) >> 12) + st.lsw[i]; // at the tip, 1/16384 turn
  let a = st.la0[i];
  const age = st.lage[i];
  if (age > st.llife[i]) {
    // an old leaf droops outward as it dies
    const lean = st.la0[i] - UP;
    let dp = (((age - st.llife[i]) * 256) / st.ldie[i]) | 0;
    if (dp > 256) dp = 256;
    a += (lean * dp) >> 8;
  }
  st.spx[i * ns1] = x;
  st.spy[i * ns1] = y;
  const sl = st.lsl[i];
  for (let s = 0; s < NS; s++) {
    a += st.lcv[i] + (st.lw[i * NS + s] >> 4) + ((sway * (s + 1)) / (NS * 6) | 0);
    st.sth[i * NS + s] = a;
    x += (cosq(a) * sl) >> 14;
    y += (sinq(a) * sl) >> 14;
    st.spx[i * ns1 + s + 1] = x;
    st.spy[i * ns1 + s + 1] = y;
  }
}

function catchGnat(st, g, i, s, side, d) {
  st.gs[g] = 2;
  st.gl[g] = i;
  st.gseg[g] = s;
  st.goff[g] = d * side;
  st.gt[g] = 0;
  st.lprey[i] = g;
  st.lps[i] = s;
  st.lpd[i] = side;
  st.lpt[i] = 0;
}

// a gnat heads for a bead on some leaf, or for open air
function retarget(st, g) {
  st.gtt[g] = 1500 + (rnd() % 3500);
  let n = 0;
  for (let i = 0; i < NL; i++) if (st.lon[i]) n++;
  if (n === 0 || (rnd() & 7) < 3) {
    st.gtx[g] = (4 << 8) + (rnd() % (56 << 8));
    st.gty[g] = (8 << 8) + (rnd() % (100 << 8));
    return;
  }
  let pick = rnd() % n;
  let i = 0;
  for (; i < NL; i++) if (st.lon[i] && pick-- === 0) break;
  const s = PET + 4 + (rnd() % (NS - PET - 4));
  const ns1 = NS + 1;
  const a = st.sth[i * NS + s] + ((rnd() & 1) ? 4096 : -4096);
  const r = st.lhw[i] + 900 + (rnd() % 600);
  st.gtx[g] = st.spx[i * ns1 + s] + ((cosq(a) * r) >> 14);
  st.gty[g] = st.spy[i * ns1 + s] + ((sinq(a) * r) >> 14);
}

function spawnGnat(st) {
  let g = -1;
  for (let k = 0; k < NG; k++)
    if (!st.gs[k]) {
      g = k;
      break;
    }
  if (g < 0) return;
  st.gs[g] = 1;
  const e = rnd() % 3;
  if (e === 0) {
    st.gx[g] = -512;
    st.gy[g] = (rnd() % (90 << 8)) + (8 << 8);
  } else if (e === 1) {
    st.gx[g] = (W << 8) + 512;
    st.gy[g] = (rnd() % (90 << 8)) + (8 << 8);
  } else {
    st.gx[g] = rnd() % (W << 8);
    st.gy[g] = -512;
  }
  st.gvx[g] = 0;
  st.gvy[g] = 0;
  st.gwp[g] = rnd() & 255;
  retarget(st, g);
}

function step(st, ms) {
  st.tm = (st.tm + ms) & 0xffffff;
  // the breeze: three swings that never line up, and now and then a gust
  st.wp1 = (st.wp1 + 576) & 262143; // 9.1 s
  st.wp2 = (st.wp2 + 383) & 262143; // 13.7 s
  st.wp3 = (st.wp3 + 1133) & 262143; // 4.6 s
  st.gustT -= ms;
  if (st.gustT <= 0) {
    st.gustT = 40000 + (rnd() % 60000);
    st.gust = 2000 + (rnd() % 2000);
  }
  if (st.gust > 0) {
    st.gustA += ((st.gust - st.gustA) * ms) / 900 | 0;
    st.gust -= (ms * 3) >> 1;
    if (st.gust < 0) st.gust = 0;
  } else st.gustA -= (st.gustA * ms) / 2500 | 0;
  // the sun through the leaves overhead
  for (let k = 0; k < NF; k++) {
    st.fage[k] += ms;
    if (st.fage[k] >= st.flife[k]) newFleck(st, k);
    st.fx[k] += (st.fvx[k] * ms) / 1000 | 0;
    st.fy[k] += (st.fvy[k] * ms) / 1000 | 0;
  }

  // the leaves
  const nk = interp(NTAB, st.k2s, 5);
  let alive = 0;
  for (let i = 0; i < NL; i++) {
    if (!st.lon[i]) continue;
    const was = st.lage[i];
    st.lage[i] += ms;
    if (st.lfade[i] > 0) st.lfade[i] -= ms;
    if (was <= st.llife[i] && st.lage[i] > st.llife[i]) {
      // grown old: a new leaf comes up to take its place
      if (st.lprey[i] < 0) spawnLeaf(st, false);
      else st.llife[i] += 20000;
    }
    if (st.lage[i] > st.llife[i] + st.ldie[i]) {
      st.lon[i] = 0;
      if (st.lprey[i] >= 0) st.gs[st.lprey[i]] = 0;
      st.lprey[i] = -1;
      sortLeaves(st);
      continue;
    }
    if (st.lage[i] <= st.llife[i]) alive++;
  }
  // more than the knob asks: the oldest goes quickly
  if (alive > nk) {
    let o = -1;
    let oa = -1;
    for (let i = 0; i < NL; i++)
      if (st.lon[i] && st.lage[i] <= st.llife[i] && st.lage[i] > oa) {
        oa = st.lage[i];
        o = i;
      }
    if (o >= 0) {
      st.llife[o] = st.lage[o];
      st.ldie[o] = 4000;
    }
  } else if (alive < nk) spawnLeaf(st, true);

  const k1 = st.k1s + 4096; // 0 .. 8192
  // how far round the catch the leaf goes, 1/16384 turn: none, a half turn, a turn and a quarter
  const clasp = k1 < 4096 ? (k1 * 8192) >> 12 : 8192 + (((k1 - 4096) * 12288) >> 12);
  // how many segments either side of the catch the tentacles answer from
  const reach = 3 + ((k1 * 5) >> 13);
  // and how far the tip of every leaf stays curled in, a crook at 1
  const crook = (((k1 * k1) >> 13) * 700) >> 13;
  const k4 = st.k4s + 4096;
  for (let i = 0; i < NL; i++) {
    if (!st.lon[i]) continue;
    const age = st.lage[i];
    const g = st.lprey[i];
    if (g >= 0) st.lpt[i] += ms;
    const pt = st.lpt[i];
    if (g >= 0 && pt > REL) {
      st.lprey[i] = -1;
      st.gs[g] = 0;
    }
    const caught = st.lprey[i] >= 0;
    const ps = st.lps[i];
    // unrolling: the tip of a young leaf is coiled toward the plant
    let uf = (age * 256) / UF | 0;
    if (uf > 256) uf = 256;
    const coil = 256 - uf;
    const inner = st.la0[i] > UP ? -1 : 1;
    // the curl the leaf is heading for, and how fast it goes there
    const holding = caught && pt > 4000 && pt < DIG;
    const tau = holding ? 9000 : 16000;
    // the fold gathers round the catch: the eight segments from just below it
    const n = NS - ps + 2 < 8 ? NS - ps + 2 : 8;
    const per = holding ? (clasp / n) | 0 : 0;
    for (let s = 0; s < NS; s++) {
      let tgt = 0;
      if (coil > 0 && s > NS / 3) tgt += (inner * coil * 1500 * (s - 8)) / (256 * 16) | 0;
      if (s >= NS - 6) tgt += inner * crook;
      if (holding && s >= ps - 2 && s < ps - 2 + n) {
        const p = per > 2600 ? 2600 : per;
        tgt += p * st.lpd[i];
      }
      const j = i * NS + s;
      // in sixteenths, so a slow approach still moves each step
      st.lw[j] += ((tgt * 16 - st.lw[j]) * ms) / (coil > 0 ? 1200 : tau) | 0;
    }
    // the tentacles: bend in as the signal reaches them, bead up again after
    const dying = age > st.llife[i];
    for (let k = 0; k < NT; k++) {
      const j = i * NT + k;
      const s = (k / TPS) | 0;
      let tb = 0;
      if (caught && pt < DIG) {
        const ds = s > ps ? s - ps : ps - s;
        if (ds <= reach && pt > 400 + ds * 600) tb = 256;
      }
      st.tbend[j] += (((tb << 8) - st.tbend[j]) * ms) / (tb > 0 ? 1800 : 7000) | 0;
      let dt = dying || uf < 200 ? 0 : 256;
      if (st.tbend[j] > 128 << 8) dt = 70;
      const r = dt << 8 > st.tdew[j] ? 30000 : 4000;
      st.tdew[j] += (((dt << 8) - st.tdew[j]) * ms) / r | 0;
    }
  }
  // each leaf flutters on its own: a spring of about four seconds, kicked at random
  for (let i = 0; i < NL; i++) {
    if (!st.lon[i]) continue;
    st.lsv[i] += (rnd() % 461) - 230 - ((st.lsw[i] * ms) / 405 | 0) - ((st.lsv[i] * ms) / 1430 | 0);
    st.lsw[i] += (st.lsv[i] * ms) / 1000 | 0;
  }
  for (let i = 0; i < NL; i++) if (st.lon[i]) spine(st, i);

  // the gnats
  const ng = interp(GTAB, (st.k3s + 4096) * 2, 4);
  let flying = 0;
  for (let g = 0; g < NG; g++) if (st.gs[g] === 1) flying++;
  st.gspawn -= ms;
  if (flying < ng && st.gspawn <= 0) {
    spawnGnat(st);
    st.gspawn = 600 + (rnd() % 1400);
  }
  // how likely a gnat in reach of the beads sticks this step, 1/65536: the
  // eighth power of Dew, so a catch is now and then at the opening and nearly
  // every touch at 1
  const q4 = (k4 * k4) >> 12;
  const q8 = (q4 * q4) >> 14;
  const stick = 3 + ((q8 * q8) >> 20) * 3;
  const ns1 = NS + 1;
  for (let g = 0; g < NG; g++) {
    const s0 = st.gs[g];
    if (s0 === 2) {
      st.gt[g] += ms;
      const gt = st.gt[g];
      if (gt < 10000) {
        const a = ((10000 - gt) * 300) / 10000 | 0;
        st.gjx[g] = (rnd() % (2 * a + 1)) - a;
        st.gjy[g] = (rnd() % (2 * a + 1)) - a;
      } else {
        st.gjx[g] = 0;
        st.gjy[g] = 0;
      }
      continue;
    }
    if (s0 !== 1 && s0 !== 3) continue;
    if (s0 === 1 && flying > ng) {
      st.gs[g] = 3;
      flying--;
      st.gtx[g] = st.gx[g] < (32 << 8) ? -2048 : (W + 8) << 8;
      st.gty[g] = st.gy[g] - (20 << 8);
      st.gtt[g] = 1 << 30;
    }
    st.gtt[g] -= ms;
    let dx = st.gtx[g] - st.gx[g];
    let dy = st.gty[g] - st.gy[g];
    if (st.gs[g] === 1 && (st.gtt[g] <= 0 || (dx < 400 && dx > -400 && dy < 400 && dy > -400))) {
      retarget(st, g);
      dx = st.gtx[g] - st.gx[g];
      dy = st.gty[g] - st.gy[g];
    }
    // fly at about ten LEDs a second toward the target, jinking
    const ad = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) + 1;
    const dvx = ((dx * 2560) / ad) | 0;
    const dvy = ((dy * 2560) / ad) | 0;
    st.gvx[g] += (((dvx - st.gvx[g]) * ms) / 500 | 0) + (rnd() % 1201) - 600;
    st.gvy[g] += (((dvy - st.gvy[g]) * ms) / 500 | 0) + (rnd() % 1201) - 600;
    st.gx[g] += (st.gvx[g] * ms) / 1000 | 0;
    st.gy[g] += (st.gvy[g] * ms) / 1000 | 0;
    if (st.gs[g] === 3) {
      if (st.gx[g] < -1536 || st.gx[g] > (W + 6) << 8 || st.gy[g] < -1536) st.gs[g] = 0;
      continue;
    }
    // does it touch the beads of a leaf that has nothing yet
    const x = st.gx[g];
    const y = st.gy[g];
    for (let i = 0; i < NL; i++) {
      if (!st.lon[i] || st.lprey[i] >= 0 || st.lage[i] < UF || st.lage[i] > st.llife[i]) continue;
      const lim = st.lhw[i] + 1100;
      let best = -1;
      let bd = lim * lim;
      for (let s = PET + 1; s <= NS; s++) {
        const ex = x - st.spx[i * ns1 + s];
        const ey = y - st.spy[i * ns1 + s];
        if (ex > lim || ex < -lim || ey > lim || ey < -lim) continue;
        const d2 = ex * ex + ey * ey;
        if (d2 < bd) {
          bd = d2;
          best = s;
        }
      }
      if (best < 0) continue;
      if ((rnd() & 65535) >= stick) continue;
      const s = best > NS - 1 ? NS - 1 : best;
      const a = st.sth[i * NS + s];
      const ex = x - st.spx[i * ns1 + s + 1];
      const ey = y - st.spy[i * ns1 + s + 1];
      // which side: across the leaf's direction
      const cr = ((cosq(a) * ey) >> 14) - ((sinq(a) * ex) >> 14);
      let d = cr < 0 ? -cr : cr;
      if (d < st.lhw[i]) d = st.lhw[i];
      catchGnat(st, g, i, s, cr < 0 ? -1 : 1, d);
      break;
    }
  }
}

// the plant as it stood when the panel came on: two minutes of it
function prefill(st) {
  for (let k = 0; k < 6000; k++) step(st, STEP);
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
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st, STEP);
  }
}

function add(st, x, y, a, r, g, b) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const p = y * W + x;
  let v = st.R[p] + ((r * a) >> 8);
  st.R[p] = v > 65535 ? 65535 : v;
  v = st.G[p] + ((g * a) >> 8);
  st.G[p] = v > 65535 ? 65535 : v;
  v = st.B[p] + ((b * a) >> 8);
  st.B[p] = v > 65535 ? 65535 : v;
}

// a point of light at x, y (1/256 LED) shared among its four LEDs
function splat(st, x, y, a, r, g, b) {
  const xi = x >> 8;
  const yi = y >> 8;
  const fx = x & 255;
  const fy = y & 255;
  add(st, xi, yi, ((256 - fx) * (256 - fy) * a) >> 16, r, g, b);
  add(st, xi + 1, yi, (fx * (256 - fy) * a) >> 16, r, g, b);
  add(st, xi, yi + 1, ((256 - fx) * fy * a) >> 16, r, g, b);
  add(st, xi + 1, yi + 1, (fx * fy * a) >> 16, r, g, b);
}

// the light on the plant at every grid node: the shade and the flecks over it
function buildLight(st) {
  for (let gy = 0; gy < LGH; gy++)
    for (let gx = 0; gx < LGW; gx++) {
      let l = SHADE;
      for (let k = 0; k < NF; k++) {
        const dx = ((gx << 10) - st.fx[k]) >> 4;
        const dy = ((gy << 10) - st.fy[k]) >> 4;
        const r = st.fr[k] >> 4;
        const d2 = dx * dx + dy * dy;
        const r2 = r * r;
        if (d2 >= r2) continue;
        const u = 256 - ((d2 * 256) / r2 | 0);
        const a = st.fage[k];
        const b = st.flife[k] - a;
        let e = a < b ? a : b;
        if (e > 3000) e = 3000;
        l += (((200 * e) / 3000 | 0) * ((u * u) >> 8)) >> 8;
      }
      st.LG[gy * LGW + gx] = l > 300 ? 300 : l;
    }
}

// the light at x, y (1/256 LED), between the four nodes round it
function lightAt(st, x, y) {
  let cx = x >> 10;
  let ux = (x & 1023) >> 2;
  if (x < 0) {
    cx = 0;
    ux = 0;
  } else if (cx >= LGW - 1) {
    cx = LGW - 2;
    ux = 255;
  }
  let cy = y >> 10;
  let uy = (y & 1023) >> 2;
  if (y < 0) {
    cy = 0;
    uy = 0;
  } else if (cy >= LGH - 1) {
    cy = LGH - 2;
    uy = 255;
  }
  const p = cy * LGW + cx;
  const a = st.LG[p] + (((st.LG[p + 1] - st.LG[p]) * ux) >> 8);
  const b = st.LG[p + LGW] + (((st.LG[p + LGW + 1] - st.LG[p + LGW]) * ux) >> 8);
  return a + (((b - a) * uy) >> 8);
}

function drawLeaf(st, i) {
  const ns1 = NS + 1;
  const age = st.lage[i];
  let f = st.ldep[i];
  if (st.lfade[i] > 0) f = (f * (1500 - st.lfade[i])) / 1500 | 0;
  let old = 0;
  if (age > st.llife[i]) {
    old = (((age - st.llife[i]) * 256) / st.ldie[i]) | 0;
    if (old > 256) old = 256;
    f = (f * (256 - ((old * 3) >> 2))) >> 8;
  }
  const hw = st.lhw[i];
  const g = st.lprey[i];
  let gx = 0;
  let gy = 0;
  if (g >= 0) {
    gx = st.gx[g];
    gy = st.gy[g];
  }
  // the blade and stalk: a line of light down the middle, a little dimmer
  // toward the tip where the blade narrows
  for (let s = 0; s < NS; s++) {
    const x0 = st.spx[i * ns1 + s];
    const y0 = st.spy[i * ns1 + s];
    const x1 = st.spx[i * ns1 + s + 1];
    const y1 = st.spy[i * ns1 + s + 1];
    let cr, cg, cb;
    // a leaf in the shade still shows; in the sun it glows through
    const ll = (lightAt(st, (x0 + x1) >> 1, (y0 + y1) >> 1) + 256) >> 1;
    let a0 = (f * 510 * ll) >> 16;
    if (s > NS - 4) a0 = (a0 * (NS - s + 1)) >> 2;
    if (s < PET) {
      cr = 36;
      cg = 90;
      cb = 26;
      a0 = (a0 * 5) >> 3;
    } else {
      const u = ((s - PET) * 256) / (NS - PET) | 0;
      cr = 130 + ((u * 80) >> 8);
      cg = 46 - ((u * 26) >> 8);
      cb = 28;
    }
    cr = (cr * (256 - (old >> 1)) + 90 * (old >> 1)) >> 8;
    cg = (cg * (256 - (old >> 1)) + 40 * (old >> 1)) >> 8;
    for (let t = 0; t < 3; t++)
      splat(st, x0 + (((x1 - x0) * t * 85) >> 8), y0 + (((y1 - y0) * t * 85) >> 8), a0, cr, cg, cb);
  }
  // the tentacles and their beads
  const dew0 = 96 + ((st.k4s + 4096) * 160) / 8192 | 0; // 96 .. 256
  for (let s = PET; s < NS; s++) {
    const a = st.sth[i * NS + s];
    const x0 = st.spx[i * ns1 + s];
    const y0 = st.spy[i * ns1 + s];
    const x1 = st.spx[i * ns1 + s + 1];
    const y1 = st.spy[i * ns1 + s + 1];
    const nx = -sinq(a);
    const ny = cosq(a);
    const lean = 900 + (((s - PET) * 700) / (NS - PET) | 0);
    for (let k = 0; k < TPS; k++) {
      const j = i * NT + s * TPS + k;
      const face = k === 2;
      const side = k === 1 ? 1 : -1;
      const fr = k === 0 ? 80 : k === 1 ? 176 : 128;
      const e = face ? 0 : hw * side;
      const bx = x0 + (((x1 - x0) * fr) >> 8) + ((nx * e) >> 14);
      const by = y0 + (((y1 - y0) * fr) >> 8) + ((ny * e) >> 14);
      // edge tentacles splay out and lean to the tip; face ones point along the leaf
      let ang = face ? a + st.toff[j] : a + side * (4096 - lean) + st.toff[j];
      let len = st.tlen[j];
      const tb = st.tbend[j] >> 8;
      if (tb > 0 && g >= 0) {
        const ex = gx - bx;
        const ey = gy - by;
        const ta = atan2q(ey, ex);
        const d = ((ta - ang + 8192) & 16383) - 8192;
        ang += (d * tb) >> 8;
        const ad = (ex < 0 ? -ex : ex) + (ey < 0 ? -ey : ey);
        let dist = ad - ((ad >> 3) * 3); // about the true length
        if (dist > (len * 3) >> 1) dist = (len * 3) >> 1;
        len += ((dist - len) * tb) >> 8;
      }
      const tx = bx + ((cosq(ang) * len) >> 14);
      const ty = by + ((sinq(ang) * len) >> 14);
      const lt = lightAt(st, tx, ty);
      const sa = (f * 120 * ((lt + 256) >> 1)) >> 16;
      if (!face) {
        splat(st, (bx * 5 + tx * 3) >> 3, (by * 5 + ty * 3) >> 3, sa, 205, 15, 35);
        splat(st, (bx + tx * 3) >> 2, (by + ty * 3) >> 2, sa, 220, 22, 44);
      }
      // the bead: a glint over a soft red halo, as big as the glue it holds
      const dw = (st.tdew[j] * dew0) >> 16;
      if (dw < 8) continue;
      const tw = TW[(st.tph[j] + ((st.tm * st.trate[j]) >> 10)) & 255];
      const I = ((((dw * tw) >> 8) * ((f * lt) >> 8)) * 3) >> 7;
      splat(st, tx, ty, I, 255, 215, 225);
      // a fat bead spills over the LEDs round it
      const h = (I * (dw - 120)) >> 11;
      if (h > 4) {
        const xi = (tx + 128) >> 8;
        const yi = (ty + 128) >> 8;
        if (dw > 160) add(st, xi, yi - 1, ((dw - 160) * I) >> 9, 255, 200, 215);
        add(st, xi - 1, yi, h, 220, 40, 70);
        add(st, xi + 1, yi, h, 220, 40, 70);
        add(st, xi, yi - 1, h, 220, 40, 70);
        add(st, xi, yi + 1, h, 220, 40, 70);
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  for (let p = 0; p < W * H; p++) {
    st.R[p] = st.BR[p];
    st.G[p] = st.BG[p];
    st.B[p] = st.BB[p];
  }
  buildLight(st);
  const ns1 = NS + 1;
  // caught gnats ride their leaves, drawn in from where they stuck
  for (let g = 0; g < NG; g++) {
    if (st.gs[g] !== 2) continue;
    const i = st.gl[g];
    const s = st.gseg[g];
    const a = st.sth[i * NS + s];
    let off = st.goff[g];
    const gt = st.gt[g];
    if (gt < 15000) {
      const tgt = off < 0 ? -st.lhw[i] : st.lhw[i];
      off += ((tgt - off) * gt) / 15000 | 0;
    } else off = off < 0 ? -st.lhw[i] : st.lhw[i];
    st.gx[g] = st.spx[i * ns1 + s + 1] + ((-sinq(a) * off) >> 14) + st.gjx[g];
    st.gy[g] = st.spy[i * ns1 + s + 1] + ((cosq(a) * off) >> 14) + st.gjy[g];
  }
  for (let o = 0; o < NL; o++) {
    const i = st.ord[o];
    if (i < 0) break;
    drawLeaf(st, i);
  }
  // gnats in the air: a dim body and wings that catch the light
  for (let g = 0; g < NG; g++) {
    const s0 = st.gs[g];
    if (s0 !== 1 && s0 !== 3) continue;
    const x = st.gx[g];
    const y = st.gy[g];
    splat(st, x, y, 200, 90, 90, 100);
    const wf = TW[(st.gwp[g] + ((st.tm * 5) >> 4)) & 255];
    const wa = ((wf - 140) * lightAt(st, x, y)) >> 7;
    splat(st, x - 128, y - 256, wa, 200, 210, 230);
    splat(st, x + 256, y - 192, wa >> 1, 200, 210, 230);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let r = st.R[p];
      let g = st.G[p];
      let b = st.B[p];
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      display.setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
  // caught gnats are dark against the beads that hold them
  for (let g = 0; g < NG; g++) {
    if (st.gs[g] !== 2) continue;
    const x = (st.gx[g] + 128) >> 8;
    const y = (st.gy[g] + 128) >> 8;
    if (x < 0 || y < 0 || x >= W - 1 || y >= H) continue;
    const husk = st.lpt[st.gl[g]] > DIG;
    const v = husk ? 40 : 14;
    display.setPixel(x, y, v, v - 4, v - 6);
    if (!husk) display.setPixel(x + 1, y, v + 10, v + 6, v + 4);
  }
}
