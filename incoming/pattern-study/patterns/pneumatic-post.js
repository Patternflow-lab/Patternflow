// ===== Patternflow pattern =====
// Title:   Pneumatic Post
// Family:  pneumatic
// Idea:    A mesh of dark brass pneumatic tubes joins nineteen to twenty-eight stations on the standing panel, and short bright capsules in the colour of the station they are sent to run through it, each switched by a diverter that clicks round before it arrives, each held back by a slow capsule ahead or a busy station and let go one by one, and each, when it lands, ringing its station in that colour and resting there before it is sent on.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: pneumatic tube post (Josiah Latimer Clark's London tubes, 1853; the Paris poste pneumatique, 1866 to 1984; dates from memory); next-hop tables from a breadth-first search; the queues, diverters and drawing original, pattern round 342
// Round:   342
// ===============================
// @matrix 64x128
// @knobs Mesh=1..6, Load=8..20, Routing=-1..1, Dwell=0.8..8
//
// Knob 1: Mesh. Which network the tubes make, one of six laid by hand: an irregular one at the opening, nested ring roads round a hub, a brick lattice, an H-tree with a thick trunk, a second irregular one and a ladder grid. Each fills the panel from edge to edge. Changing it takes every capsule off the old tubes and sends new ones out of the stations of the new mesh within a second and a half.
// Knob 2: Load. How many capsules are out at once, 8 at the opening up to 20. Eight run mostly free and every landing is clear; twenty fill the tubes, so queues stand behind busy stations and at every junction, and the heavily used tubes warm from brass towards copper. Lowering it lets the extra capsules finish their trip and stop where they land.
// Knob 3: Routing. How sure each diverter is of the way, from -1 where every junction sends the capsule down a random tube (it can wander the mesh for minutes before it happens on its station) through 0, the opening, where half the decisions follow the shortest path, to 1 where all of them do and the flow runs straight and in order.
// Knob 4: Dwell. How long a station keeps a landed capsule before it is sent on, 0.8 s at the opening up to 8 s. Short, the stations flick the capsules back out. Long, each landed capsule holds its station lit while the ones behind stand in the tube outside the ring, and the queue backs up the tube and across the junction behind it.
//
// The mesh. Tubes are three LED wide, dark graphite with a brass edge lit from the top left, and turn a right angle with the corner cut, so the bend reads as round. A station is a brass ring seven LED across where three or more tubes meet, with a bar inside that is the diverter, a ring five across where two do, and a small plate at a dead end. Each carries a dot in its own colour, spread round the colour wheel by the golden angle so near stations differ.
// The capsules. A capsule is five LED of light in the colour of its destination, with a brighter spine, a soft glow round the middle and a short comet trail while it moves. It runs at a fixed 28 LED/s (the tube pressure is not a knob), starts and stops over a few LED, and keeps seven LED between its head and the one ahead of it in the same tube. Each tube keeps a count of how many capsules have run through it lately and warms with it.
// The way on. At every junction the capsule that will pass next sets the diverter: the bar swings to the tube it will take, an eighth of a turn at a time, before the capsule is near. A capsule asks for the way on 12 LED before the station. It gets it when the tube it wants has room at its mouth and nobody else has been promised it, or, for its own station, when that station is empty. If not it stops 4 LED short of the ring. After three seconds stopped at a junction it takes another free tube. After forty-five it is vented and a new capsule leaves a free station.
// Routing. Each decision is, with the odds the knob sets, the next step of a shortest-path table that is built once by breadth-first search from every station when the mesh is laid (setup, and when Mesh changes), or a random tube other than the one it came by.
// Landing. A capsule that enters its own station fills the ring with a disc of its colour, sends one ring of light 14 LED out, and rests for the dwell time (a random three-quarters to five-quarters of it). It leaves with a new station drawn at random at least two tubes away.
//
// The device twin, pneumatic-post.h, draws the same frames: the sim runs in integers at 60 steps a second whatever the frame rate, every table is built at load with integer arithmetic (no sine at all), the tubes and stations are painted once into a byte layer when the mesh is laid, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const STEP_US = 16666;
const MAXN = 32; // stations
const MAXE = 48; // tubes
const MAXC = 20; // capsules
const MAXCELL = 1024; // LED in all the tubes of one mesh
const HN = 16; // points of its path a capsule remembers
const CH = 2; // corner cut
const SPC = 7 << 8; // head to head in a queue, Q8 LED
const GATE = 4 << 8; // where a capsule stops short of a station
const CHECK = 12 << 8; // how near it asks for the way on
const VMAX = 120; // Q8 LED a step, 28 LED/s
const ACC = 8;
const BODY = 5;
const TAILN = 24;
const PULSE_LEN = 72;
const DOORR = 20 << 8;
const REROUTE = 180;
const VENT = 2700;
const PRIME = 1200; // 20 s run before the first frame
const OFF = 0, HOLD = 1, RUN = 2;
const HOT = [120, 70, 26]; // the colour a tube warms towards

// The meshes: nodes as x, y pairs; tubes as a, b, bend, where bend 0 is straight, 1 leaves a along x
// first and 2 along y first. Every mesh keeps its stations inside x 4..59 and y 4..123.
const MESH = [
  {
  n: [
    11, 6, 21, 6, 43, 6, 53, 6, 5, 34, 21, 28, 43, 28, 59, 34,
    5, 57, 21, 57, 43, 57, 59, 51, 11, 74, 27, 80, 37, 80, 53, 74,
    11, 97, 21, 97, 43, 103, 59, 103, 11, 122, 21, 116, 43, 122, 53, 116,
    53, 92,
  ],
  e: [
    1, 5, 0, 5, 9, 0, 9, 10, 0, 8, 12, 2, 1, 2, 0, 0, 1, 0,
    19, 23, 2, 20, 21, 2, 11, 15, 2, 17, 18, 2, 14, 18, 1, 2, 6, 0,
    8, 9, 0, 4, 8, 0, 4, 5, 2, 2, 3, 0, 5, 6, 0, 3, 7, 2,
    14, 15, 2, 22, 23, 1, 13, 14, 0, 9, 13, 2, 13, 17, 2, 16, 17, 0,
    7, 11, 0, 21, 22, 2, 18, 22, 0, 6, 10, 0, 15, 24, 0, 24, 19, 1,
    24, 18, 2, 12, 16, 0,
  ],
  },
  {
  n: [
    8, 8, 32, 8, 56, 8, 56, 36, 56, 64, 56, 92, 56, 120, 32, 120,
    8, 120, 8, 92, 8, 64, 8, 36, 20, 30, 32, 30, 44, 30, 44, 64,
    44, 98, 32, 98, 20, 98, 20, 64, 32, 64,
  ],
  e: [
    0, 1, 0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0,
    6, 7, 0, 7, 8, 0, 8, 9, 0, 9, 10, 0, 10, 11, 0, 11, 0, 0,
    12, 13, 0, 13, 14, 0, 14, 15, 0, 15, 16, 0, 16, 17, 0, 17, 18, 0,
    18, 19, 0, 19, 12, 0, 20, 15, 0, 20, 19, 0, 20, 13, 0, 20, 17, 0,
    13, 1, 0, 17, 7, 0, 15, 4, 0, 19, 10, 0,
  ],
  },
  {
  n: [
    8, 7, 24, 7, 40, 7, 56, 7, 8, 26, 24, 26, 40, 26, 56, 26,
    8, 45, 24, 45, 40, 45, 56, 45, 8, 64, 24, 64, 40, 64, 56, 64,
    8, 83, 24, 83, 40, 83, 56, 83, 8, 102, 24, 102, 40, 102, 56, 102,
    8, 121, 24, 121, 40, 121, 56, 121,
  ],
  e: [
    0, 1, 0, 1, 2, 0, 2, 3, 0, 4, 5, 0, 5, 6, 0, 6, 7, 0,
    8, 9, 0, 9, 10, 0, 10, 11, 0, 12, 13, 0, 13, 14, 0, 14, 15, 0,
    16, 17, 0, 17, 18, 0, 18, 19, 0, 20, 21, 0, 21, 22, 0, 22, 23, 0,
    24, 25, 0, 25, 26, 0, 26, 27, 0, 0, 4, 0, 2, 6, 0, 5, 9, 0,
    7, 11, 0, 8, 12, 0, 10, 14, 0, 13, 17, 0, 15, 19, 0, 16, 20, 0,
    18, 22, 0, 21, 25, 0, 23, 27, 0,
  ],
  },
  {
  n: [
    32, 64, 32, 36, 32, 92, 12, 36, 52, 36, 12, 92, 52, 92, 12, 14,
    12, 58, 52, 14, 52, 58, 12, 70, 12, 114, 52, 70, 52, 114, 26, 14,
    38, 14, 26, 114, 38, 114, 32, 48, 32, 80, 20, 48, 44, 48, 20, 80,
    44, 80, 26, 26, 38, 26, 26, 102, 38, 102,
  ],
  e: [
    1, 3, 0, 1, 4, 0, 2, 5, 0, 2, 6, 0, 3, 7, 0, 3, 8, 0,
    4, 9, 0, 4, 10, 0, 5, 11, 0, 5, 12, 0, 6, 13, 0, 6, 14, 0,
    7, 15, 0, 9, 16, 0, 12, 17, 0, 14, 18, 0, 1, 19, 0, 19, 0, 0,
    0, 20, 0, 20, 2, 0, 19, 21, 0, 19, 22, 0, 20, 23, 0, 20, 24, 0,
    15, 25, 0, 16, 26, 0, 17, 27, 0, 18, 28, 0,
  ],
  },
  {
  n: [
    11, 12, 27, 12, 43, 12, 53, 12, 11, 28, 21, 34, 37, 34, 59, 28,
    5, 51, 21, 51, 43, 51, 59, 57, 5, 80, 27, 80, 37, 80, 53, 74,
    11, 103, 21, 97, 43, 97, 59, 103, 11, 116, 27, 122, 37, 116, 53, 122,
    53, 90,
  ],
  e: [
    12, 13, 0, 0, 1, 0, 14, 18, 2, 2, 6, 1, 4, 5, 2, 17, 21, 1,
    16, 17, 1, 19, 23, 1, 14, 15, 2, 1, 5, 2, 2, 3, 0, 12, 16, 2,
    16, 20, 0, 18, 22, 2, 13, 14, 0, 18, 19, 1, 8, 9, 0, 21, 22, 1,
    5, 9, 0, 3, 7, 2, 8, 12, 0, 20, 21, 2, 9, 10, 0, 4, 8, 1,
    6, 10, 1, 7, 11, 0, 11, 15, 2, 10, 11, 2, 15, 24, 0,
  ],
  },
  {
  n: [
    9, 7, 32, 7, 55, 7, 9, 26, 32, 26, 55, 26, 9, 46, 32, 46,
    55, 46, 9, 65, 32, 65, 55, 65, 9, 84, 32, 84, 55, 84, 9, 104,
    32, 104, 55, 104, 9, 122, 32, 122, 55, 122,
  ],
  e: [
    0, 1, 0, 1, 2, 0, 4, 5, 0, 6, 7, 0, 7, 8, 0, 9, 10, 0,
    10, 11, 0, 12, 13, 0, 13, 14, 0, 15, 16, 0, 18, 19, 0, 19, 20, 0,
    0, 3, 0, 1, 4, 0, 2, 5, 0, 3, 6, 0, 4, 7, 0, 5, 8, 0,
    6, 9, 0, 8, 11, 0, 10, 13, 0, 12, 15, 0, 13, 16, 0, 14, 17, 0,
    15, 18, 0, 16, 19, 0, 17, 20, 0,
  ],
  },
];
const NMESH = MESH.length;

// ---- tables built at load, all integers ----
// 120 hues (3 degrees each) at full colour, 120 lightened for the capsule's spine, a cream and a white
const DYN = new Uint8Array(242 * 3);
for (let h = 0; h < 120; h++) {
  const sector = (h / 20) | 0;
  const f = (((h % 20) * 255) / 20) | 0;
  const S = 224;
  const p = (255 * (255 - S)) / 255 | 0;
  const q = 255 - ((S * f) / 255 | 0);
  const t = 255 - ((S * (255 - f)) / 255 | 0);
  let r, g, b;
  switch (sector) {
    case 0: r = 255; g = t; b = p; break;
    case 1: r = q; g = 255; b = p; break;
    case 2: r = p; g = 255; b = t; break;
    case 3: r = p; g = q; b = 255; break;
    case 4: r = t; g = p; b = 255; break;
    default: r = 255; g = p; b = q;
  }
  DYN[h * 3] = r; DYN[h * 3 + 1] = g; DYN[h * 3 + 2] = b;
  DYN[(h + 120) * 3] = r + (((255 - r) * 100) >> 8);
  DYN[(h + 120) * 3 + 1] = g + (((255 - g) * 100) >> 8);
  DYN[(h + 120) * 3 + 2] = b + (((255 - b) * 100) >> 8);
}
DYN[240 * 3] = 255; DYN[240 * 3 + 1] = 232; DYN[240 * 3 + 2] = 178;
DYN[241 * 3] = 255; DYN[241 * 3 + 1] = 255; DYN[241 * 3 + 2] = 255;

// the base layer's palette: ground, the tube's five shades, ring, fill, plate, plate edge, and from 32 a dot in each hue
const PAL = new Uint8Array(256 * 3);
{
  const set = (i, r, g, b) => { PAL[i * 3] = r; PAL[i * 3 + 1] = g; PAL[i * 3 + 2] = b; };
  set(0, 4, 5, 9);
  set(1, 14, 12, 11);
  set(2, 30, 25, 19);
  set(3, 58, 48, 35);
  set(4, 96, 80, 56);
  set(5, 150, 126, 84);
  set(6, 16, 14, 13);
  set(7, 74, 62, 44);
  set(8, 132, 110, 74);
  for (let h = 0; h < 120; h++) {
    PAL[(32 + h) * 3] = (DYN[h * 3] * 150) >> 8;
    PAL[(32 + h) * 3 + 1] = (DYN[h * 3 + 1] * 150) >> 8;
    PAL[(32 + h) * 3 + 2] = (DYN[h * 3 + 2] * 150) >> 8;
  }
}
// the cross-section of a tube: a 3 by 3 stamp, light from the top left
const STAMP = [3, 3, 2, 3, 4, 2, 2, 2, 1];
// a comet trail's brightness by age in steps
const TAILT = new Uint8Array(TAILN);
for (let a = 0; a < TAILN; a++) TAILT[a] = ((190 * (TAILN - a) * (TAILN - a)) / (TAILN * TAILN)) | 0;
// distance in Q4 LED from the squared distance in LED
const SQT = new Uint16Array(640);
for (let d2 = 0; d2 < 640; d2++) {
  let n = d2 << 8, res = 0, bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; } else res >>= 1;
    bit >>= 2;
  }
  SQT[d2] = res;
}
// the orb of a landed capsule and the glow round a moving one, by squared distance in LED
const ORB = new Uint8Array(29);
for (let d2 = 0; d2 < 29; d2++) ORB[d2] = ((255 * (29 - d2) * (29 + 29 - d2)) / 1682) | 0;
const HALO = new Uint8Array(26);
for (let d2 = 0; d2 < 26; d2++) HALO[d2] = ((130 * (26 - d2) * (26 - d2)) / 676) | 0;
// how warm a tube looks from its use (0..255 in, 0..255 out), and how much of the warmth each shade of tube takes
const HEATT = new Uint8Array(256);
for (let i = 0; i < 256; i++) HEATT[i] = i * 2 > 255 ? 255 : i * 2;
const CW = [0, 90, 120, 190, 256];
const DX8 = [1, 1, 0, -1, -1, -1, 0, 1];
const DY8 = [0, 1, 1, 1, 0, -1, -1, -1];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const hueOf = (n) => (n * 73 + 11) % 120;

function newState() {
  return {
    mesh: -1, N: 0, E: 0,
    nx: new Uint8Array(MAXN), ny: new Uint8Array(MAXN), deg: new Uint8Array(MAXN), adj: new Uint8Array(MAXN * 8),
    ecnt: new Uint16Array(MAXE), eoff: new Uint16Array(MAXE), cell: new Uint16Array(MAXCELL),
    edst: new Uint8Array(MAXE * 2), edir: new Uint8Array(MAXE * 2), lenq: new Int32Array(MAXE * 2),
    dist: new Uint8Array(MAXN * MAXN), nh: new Uint8Array(MAXN * MAXN),
    P: new Uint8Array(W * H), EL: new Uint8Array(W * H), A: new Uint8Array(W * H), HQ: new Uint8Array(W * H),
    heat: new Uint16Array(MAXE), hv: new Uint8Array(MAXE + 1),
    hold: new Int8Array(MAXN), glow: new Uint8Array(MAXN), pulse: new Uint8Array(MAXN),
    door: new Uint8Array(MAXN), doorSub: new Uint8Array(MAXN), doorTgt: new Int8Array(MAXN), doorBest: new Int32Array(MAXN),
    cst: new Uint8Array(MAXC), cnode: new Uint8Array(MAXC), cedge: new Uint8Array(MAXC), cdest: new Uint8Array(MAXC),
    cnxt: new Int16Array(MAXC), cpos: new Int32Array(MAXC), cvel: new Int32Array(MAXC), clast: new Int32Array(MAXC),
    ccommit: new Uint8Array(MAXC), cresv: new Int8Array(MAXC), cretire: new Uint8Array(MAXC), cdestset: new Uint8Array(MAXC),
    cwait: new Int32Array(MAXC), ctimer: new Int32Array(MAXC),
    hpix: new Uint16Array(MAXC * HN), hbirth: new Uint16Array(MAXC * HN), hhead: new Uint8Array(MAXC), hcnt: new Uint8Array(MAXC),
    tick: 0, acc: 0, load: 6, smart16: 32768, dwell: 48, primed: false,
  };
}

// ---- laying a mesh ----
function chain(st, off, ax, ay, bx, by, bend) {
  let n = 0;
  const cell = st.cell;
  if (bend === 0) {
    const dx = (bx > ax) - (bx < ax), dy = (by > ay) - (by < ay);
    const len = Math.abs(bx - ax) + Math.abs(by - ay);
    for (let i = 0; i <= len; i++) cell[off + n++] = (ay + dy * i) * W + ax + dx * i;
    return n;
  }
  const cx = bend === 1 ? bx : ax, cy = bend === 1 ? ay : by;
  const d1x = (cx > ax) - (cx < ax), d1y = (cy > ay) - (cy < ay);
  const d2x = (bx > cx) - (bx < cx), d2y = (by > cy) - (by < cy);
  const l1 = Math.abs(cx - ax) + Math.abs(cy - ay), l2 = Math.abs(bx - cx) + Math.abs(by - cy);
  for (let i = 0; i <= l1 - CH; i++) cell[off + n++] = (ay + d1y * i) * W + ax + d1x * i;
  const sx = cx - d1x * CH, sy = cy - d1y * CH;
  for (let j = 1; j <= CH; j++) cell[off + n++] = (sy + j * (d1y + d2y)) * W + sx + j * (d1x + d2x);
  for (let i = CH + 1; i <= l2; i++) cell[off + n++] = (cy + d2y * i) * W + cx + d2x * i;
  return n;
}

function cellAt(st, d, k) {
  const e = d >> 1;
  return d & 1 ? st.cell[st.eoff[e] + st.ecnt[e] - 1 - k] : st.cell[st.eoff[e] + k];
}

function dirOf(delta) {
  return delta === 1 ? 0 : delta === 64 ? 2 : delta === -1 ? 4 : 6;
}

function loadMesh(st, k) {
  const m = MESH[k];
  const N = m.n.length >> 1, E = (m.e.length / 3) | 0;
  st.mesh = k;
  st.N = N;
  st.E = E;
  st.deg.fill(0);
  for (let i = 0; i < N; i++) {
    st.nx[i] = m.n[i * 2];
    st.ny[i] = m.n[i * 2 + 1];
  }
  let off = 0;
  for (let e = 0; e < E; e++) {
    const a = m.e[e * 3], b = m.e[e * 3 + 1], bend = m.e[e * 3 + 2];
    const n = chain(st, off, st.nx[a], st.ny[a], st.nx[b], st.ny[b], bend);
    st.eoff[e] = off;
    st.ecnt[e] = n;
    st.edst[e * 2] = b;
    st.edst[e * 2 + 1] = a;
    st.lenq[e * 2] = st.lenq[e * 2 + 1] = (n - 1) << 8;
    st.edir[e * 2] = dirOf(st.cell[off + 1] - st.cell[off]);
    st.edir[e * 2 + 1] = dirOf(st.cell[off + n - 2] - st.cell[off + n - 1]);
    st.adj[a * 8 + st.deg[a]++] = e * 2;
    st.adj[b * 8 + st.deg[b]++] = e * 2 + 1;
    off += n;
  }

  // next hop and hops to every station, by breadth-first search from it
  const q = new Uint8Array(MAXN);
  st.dist.fill(255);
  st.nh.fill(255);
  for (let dest = 0; dest < N; dest++) {
    const base = dest * MAXN;
    let head = 0, tail = 0;
    st.dist[base + dest] = 0;
    q[tail++] = dest;
    while (head < tail) {
      const u = q[head++];
      for (let j = 0; j < st.deg[u]; j++) {
        const d = st.adj[u * 8 + j];
        const w = st.edst[d];
        if (st.dist[base + w] === 255) {
          st.dist[base + w] = st.dist[base + u] + 1;
          st.nh[base + w] = d ^ 1;
          q[tail++] = w;
        }
      }
    }
  }

  // paint the tubes, then the stations over them
  const P = st.P;
  P.fill(0);
  st.EL.fill(0);
  st.heat.fill(0);
  for (let e = 0; e < E; e++) {
    for (let c = 0; c < st.ecnt[e]; c++) {
      const pix = st.cell[st.eoff[e] + c];
      const x = pix & 63, y = pix >> 6;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || X >= W || Y < 0 || Y >= H) continue;
          const v = STAMP[(dy + 1) * 3 + dx + 1];
          if (v > P[Y * W + X]) {
            P[Y * W + X] = v;
            st.EL[Y * W + X] = e + 1;
          }
        }
    }
  }
  for (let n = 0; n < N; n++) {
    const cx = st.nx[n], cy = st.ny[n], dot = 32 + hueOf(n), dg = st.deg[n];
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const d2 = dx * dx + dy * dy, ax = Math.abs(dx), ay = Math.abs(dy);
        let v = -1;
        if (dg >= 3) v = d2 <= 1 ? dot : d2 <= 5 ? 6 : d2 >= 8 && d2 <= 10 ? 5 : -1;
        else if (dg === 2) v = ax > 2 || ay > 2 ? -1 : d2 <= 1 ? dot : d2 <= 2 ? 6 : d2 === 4 || d2 === 5 ? 5 : -1;
        else v = ax > 2 || ay > 2 ? -1 : d2 <= 1 ? dot : ax === 2 || ay === 2 ? 8 : 7;
        if (v >= 0) {
          P[(cy + dy) * W + cx + dx] = v;
          st.EL[(cy + dy) * W + cx + dx] = 0;
        }
      }
    st.door[n] = st.deg[n] ? st.edir[st.adj[n * 8]] : 0;
    st.doorSub[n] = 0;
  }

  // every capsule off the old mesh
  st.cst.fill(OFF);
  st.hold.fill(-1);
  st.glow.fill(0);
  st.pulse.fill(0);
  st.ccommit.fill(0);
  st.cresv.fill(-1);
}

// ---- the sim ----
function entranceClear(st, i, d) {
  for (let j = 0; j < MAXC; j++) {
    if (j === i || st.cst[j] !== RUN) continue;
    if (st.cedge[j] === d && st.cpos[j] < SPC) return false;
    if (st.ccommit[j] && st.cnxt[j] === d) return false;
  }
  return true;
}

// the tube a capsule takes out of station v: the table's, with the odds the knob gives, or a random one that is not the way it came
function routeFrom(st, v, dest, back) {
  let smart;
  if (st.smart16 >= 65536) smart = true;
  else if (st.smart16 <= 0) smart = false;
  else smart = rnd32() >>> 16 < st.smart16;
  if (smart) return st.nh[dest * MAXN + v];
  const dg = st.deg[v];
  const cnt = back >= 0 && dg > 1 ? dg - 1 : dg;
  let k = (rnd32() >>> 16) % cnt;
  for (let j = 0; j < dg; j++) {
    const d = st.adj[v * 8 + j];
    if (back >= 0 && dg > 1 && d === back) continue;
    if (k === 0) return d;
    k--;
  }
  return st.adj[v * 8];
}

function histPush(st, i, pix) {
  const h = (st.hhead[i] + 1) & (HN - 1);
  st.hhead[i] = h;
  st.hpix[i * HN + h] = pix;
  st.hbirth[i * HN + h] = st.tick;
  if (st.hcnt[i] < HN) st.hcnt[i]++;
}

// a capsule has entered tube d: where it will go at the far end, or -1 if that is its own station
function decideNext(st, i, d) {
  const v = st.edst[d];
  st.cnxt[i] = st.cdest[i] === v ? -1 : routeFrom(st, v, st.cdest[i], d ^ 1);
  st.ccommit[i] = 0;
}

function release(st, i) {
  if (st.cresv[i] >= 0) {
    st.hold[st.cresv[i]] = -1;
    st.cresv[i] = -1;
  }
  if (st.cst[i] === HOLD) st.hold[st.cnode[i]] = -1;
  st.cst[i] = OFF;
  st.ccommit[i] = 0;
}

function launch(st, i) {
  const n = st.cnode[i];
  if (st.cretire[i]) {
    release(st, i);
    return;
  }
  if (!st.cdestset[i]) {
    let far = 0, any = 0;
    for (let m = 0; m < st.N; m++) {
      if (m === n) continue;
      any++;
      if (st.dist[m * MAXN + n] >= 2) far++;
    }
    const need = far > 0 ? 2 : 0;
    const cnt = far > 0 ? far : any;
    let k = (rnd32() >>> 16) % cnt;
    for (let m = 0; m < st.N; m++) {
      if (m === n || st.dist[m * MAXN + n] < need) continue;
      if (k === 0) {
        st.cdest[i] = m;
        break;
      }
      k--;
    }
    st.cdestset[i] = 1;
    st.cnxt[i] = routeFrom(st, n, st.cdest[i], -1);
  }
  if (entranceClear(st, i, st.cnxt[i])) {
    const d = st.cnxt[i];
    st.cst[i] = RUN;
    st.cedge[i] = d;
    st.cpos[i] = 0;
    st.cvel[i] = 0;
    st.clast[i] = 0;
    st.hold[n] = -1;
    st.hcnt[i] = 0;
    histPush(st, i, cellAt(st, d, 0));
    st.cdestset[i] = 0;
    st.cwait[i] = 0;
    decideNext(st, i, d);
    return;
  }
  st.cwait[i]++;
  if (st.cwait[i] === REROUTE) {
    // the tube it wanted stays full: any other with room
    let free = 0;
    for (let j = 0; j < st.deg[n]; j++) if (st.adj[n * 8 + j] !== st.cnxt[i] && entranceClear(st, i, st.adj[n * 8 + j])) free++;
    if (free > 0) {
      let k = (rnd32() >>> 16) % free;
      for (let j = 0; j < st.deg[n]; j++) {
        const d = st.adj[n * 8 + j];
        if (d === st.cnxt[i] || !entranceClear(st, i, d)) continue;
        if (k === 0) {
          st.cnxt[i] = d;
          break;
        }
        k--;
      }
    }
  } else if (st.cwait[i] > VENT) release(st, i);
}

function dwellSteps(st) {
  const base = st.dwell;
  return ((base * 3) >> 2) + (((rnd32() >>> 16) * (base >> 1)) >> 16);
}

function arrive(st, i, n) {
  st.cst[i] = HOLD;
  st.cnode[i] = n;
  st.hold[n] = i;
  st.cresv[i] = -1;
  st.ccommit[i] = 0;
  st.cdestset[i] = 0;
  st.cwait[i] = 0;
  st.pulse[n] = 1;
  st.glow[n] = 255;
  st.ctimer[i] = dwellSteps(st);
}

function tryCommit(st, i) {
  const d = st.cedge[i], v = st.edst[d];
  if (st.cnxt[i] < 0) {
    if (st.hold[v] >= 0) return false;
    st.hold[v] = i;
    st.cresv[i] = v;
  } else if (!entranceClear(st, i, st.cnxt[i])) return false;
  st.ccommit[i] = 1;
  return true;
}

function runStep(st, i) {
  const d = st.cedge[i], L = st.lenq[d];
  let pos = st.cpos[i], vel = st.cvel[i];
  let limit = L, lead = false;
  for (let j = 0; j < MAXC; j++) {
    if (j === i || st.cst[j] !== RUN || st.cedge[j] !== d) continue;
    const pj = st.cpos[j];
    if (pj > pos || (pj === pos && j < i)) {
      lead = true;
      if (pj - SPC < limit) limit = pj - SPC;
    }
  }
  if (!st.ccommit[i]) {
    if (!lead && L - pos <= CHECK) tryCommit(st, i);
    if (!st.ccommit[i] && L - GATE < limit) limit = L - GATE;
  }
  if (limit >= L) {
    // clear all the way: run on
    vel += ACC;
    if (vel > VMAX) vel = VMAX;
    pos += vel;
    st.cwait[i] = 0;
  } else {
    const dist = limit - pos;
    if (dist < 48) {
      if (dist > 0) pos = limit;
      vel = 0;
      st.cwait[i]++;
      if (!lead && !st.ccommit[i] && st.cwait[i] === REROUTE && st.cnxt[i] >= 0) {
        const v = st.edst[d];
        let free = 0;
        for (let j = 0; j < st.deg[v]; j++) if (st.adj[v * 8 + j] !== st.cnxt[i] && entranceClear(st, i, st.adj[v * 8 + j])) free++;
        if (free > 0) {
          let k = (rnd32() >>> 16) % free;
          for (let j = 0; j < st.deg[v]; j++) {
            const e2 = st.adj[v * 8 + j];
            if (e2 === st.cnxt[i] || !entranceClear(st, i, e2)) continue;
            if (k === 0) {
              st.cnxt[i] = e2;
              break;
            }
            k--;
          }
        }
      }
      if (st.cwait[i] > VENT) {
        release(st, i);
        return;
      }
    } else {
      let vm = dist >> 3;
      if (vm > VMAX) vm = VMAX;
      vel += ACC;
      if (vel > vm) vel = vm;
      pos += vel;
      if (pos > limit) pos = limit;
      st.cwait[i] = 0;
    }
  }
  if (pos >= L) {
    const v = st.edst[d];
    // the head has reached the station's centre
    const c = L >> 8;
    while (st.clast[i] < c) histPush(st, i, cellAt(st, d, ++st.clast[i]));
    if (st.cnxt[i] < 0) {
      arrive(st, i, v);
      return;
    }
    const e2 = st.cnxt[i];
    pos -= L;
    st.cedge[i] = e2;
    st.clast[i] = 0;
    st.cpos[i] = pos;
    st.cvel[i] = vel;
    decideNext(st, i, e2);
    return;
  }
  st.cpos[i] = pos;
  st.cvel[i] = vel;
  const c = pos >> 8;
  while (st.clast[i] < c) histPush(st, i, cellAt(st, d, ++st.clast[i]));
}

function step(st) {
  const N = st.N;
  // new capsules, for any short of the load
  for (let i = 0; i < MAXC; i++) {
    if (st.cst[i] !== OFF || i >= st.load) continue;
    let free = 0;
    for (let n = 0; n < N; n++) if (st.hold[n] < 0) free++;
    if (free === 0) continue;
    let k = (rnd32() >>> 16) % free, n = 0;
    for (; n < N; n++) {
      if (st.hold[n] >= 0) continue;
      if (k === 0) break;
      k--;
    }
    st.cst[i] = HOLD;
    st.cnode[i] = n;
    st.hold[n] = i;
    st.cdestset[i] = 0;
    st.cwait[i] = 0;
    st.ccommit[i] = 0;
    st.hcnt[i] = 0;
    st.ctimer[i] = 1 + ((rnd32() >>> 16) % 90);
  }
  for (let i = 0; i < MAXC; i++) {
    const s = st.cst[i];
    if (s === HOLD) {
      if (--st.ctimer[i] <= 0) launch(st, i);
    } else if (s === RUN) {
      runStep(st, i);
      if (st.cst[i] === RUN) {
        const e = st.cedge[i] >> 1, h = st.heat[e] + 160;
        st.heat[e] = h > 65535 ? 65535 : h;
      }
    }
  }
  for (let e = 0; e < st.E; e++) {
    const h = st.heat[e];
    if (h > 0) st.heat[e] = h - (h >> 8) - 1;
  }
  for (let n = 0; n < N; n++) {
    const h = st.hold[n];
    if (h >= 0 && st.cst[h] === HOLD) st.glow[n] = 255;
    else if (st.glow[n] > 0) st.glow[n] -= (st.glow[n] >> 3) + 1;
    if (st.pulse[n] > 0 && ++st.pulse[n] > PULSE_LEN) st.pulse[n] = 0;
    st.doorBest[n] = 0x7fffffff;
    st.doorTgt[n] = -1;
  }
  // each junction's diverter turns to the tube of the nearest capsule that has chosen one
  for (let i = 0; i < MAXC; i++) {
    if (st.cst[i] !== RUN || st.cnxt[i] < 0) continue;
    const v = st.edst[st.cedge[i]];
    if (st.deg[v] < 3) continue;
    const rem = st.lenq[st.cedge[i]] - st.cpos[i];
    if (rem < DOORR && rem < st.doorBest[v]) {
      st.doorBest[v] = rem;
      st.doorTgt[v] = st.edir[st.cnxt[i]];
    }
  }
  for (let n = 0; n < N; n++) {
    if (st.deg[n] < 3) continue;
    const tg = st.doorTgt[n];
    if (tg < 0 || tg === st.door[n]) {
      st.doorSub[n] = 0;
      continue;
    }
    if (++st.doorSub[n] >= 3) {
      st.doorSub[n] = 0;
      const diff = (tg - st.door[n] + 8) & 7;
      st.door[n] = (st.door[n] + (diff <= 4 ? 1 : 7)) & 7;
    }
  }
  st.tick = (st.tick + 1) & 0xffff;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [1, 8, 0, 0.8];
  let mesh = Math.floor(kv[0] + 0.5);
  mesh = mesh < 1 ? 1 : mesh > NMESH ? NMESH : mesh;
  let load = Math.floor(kv[1] + 0.5);
  load = load < 8 ? 8 : load > MAXC ? MAXC : load;
  let rt = Math.floor((kv[2] + 1) * 16 + 0.5);
  rt = rt < 0 ? 0 : rt > 32 ? 32 : rt;
  let d10 = Math.floor(kv[3] * 10 + 0.5);
  d10 = d10 < 8 ? 8 : d10 > 80 ? 80 : d10;
  st.load = load;
  st.smart16 = rt * 2048;
  st.dwell = d10 * 6;
  for (let i = 0; i < MAXC; i++) st.cretire[i] = i >= load ? 1 : 0;
  if (mesh - 1 !== st.mesh) loadMesh(st, mesh - 1);
  if (!st.primed) {
    st.primed = true;
    for (let s = 0; s < PRIME; s++) step(st);
  }
  let us = Math.round(dt * 1e6);
  us = us > 100000 ? 100000 : us < 0 ? 0 : us;
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

// ---- the picture ----
function put(st, pix, a, hq) {
  if (a > st.A[pix]) {
    st.A[pix] = a;
    st.HQ[pix] = hq;
  }
}

function putXY(st, x, y, a, hq) {
  if (x >= 0 && x < W && y >= 0 && y < H) put(st, y * W + x, a, hq);
}

function stamp(st, pix, aC, aF, hq) {
  put(st, pix, aC, hq + 120);
  put(st, pix - 1, aF, hq);
  put(st, pix + 1, aF, hq);
  put(st, pix - W, aF, hq);
  put(st, pix + W, aF, hq);
}

export function draw(display, params) {
  if (!params.st || params.st.mesh < 0) update(0, null, params);
  const st = params.st;
  const A = st.A, HQ = st.HQ, P = st.P;
  const N = st.N;

  // stations: the orb of a landed capsule, the diverter, the ring of light a landing sends out
  for (let n = 0; n < N; n++) {
    const cx = st.nx[n], cy = st.ny[n], h = hueOf(n), dg = st.deg[n], g = st.glow[n];
    if (g > 0) {
      for (let dy = -5; dy <= 5; dy++)
        for (let dx = -5; dx <= 5; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 > 28) continue;
          putXY(st, cx + dx, cy + dy, (g * ORB[d2]) >> 8, d2 <= 2 ? h + 120 : h);
        }
    }
    if (dg >= 3) {
      const a = st.door[n];
      put(st, (cy + DY8[a]) * W + cx + DX8[a], 255, 240);
      put(st, (cy + DY8[a] * 2) * W + cx + DX8[a] * 2, 255, 240);
      put(st, (cy + DY8[a] * 3) * W + cx + DX8[a] * 3, 190, 240);
    }
    const t = st.pulse[n];
    if (t > 0) {
      const rq = 48 + ((t * 176) / PULSE_LEN | 0);
      const rem = PULSE_LEN - t;
      const lvl = (255 * rem) / PULSE_LEN | 0;
      const R = (rq >> 4) + 3;
      for (let dy = -R; dy <= R; dy++) {
        const Y = cy + dy;
        if (Y < 0 || Y >= H) continue;
        for (let dx = -R; dx <= R; dx++) {
          const X = cx + dx;
          if (X < 0 || X >= W) continue;
          const dq = SQT[dx * dx + dy * dy];
          let w = 32 - (dq > rq ? dq - rq : rq - dq);
          w = w > 16 ? 16 : w;
          if (w > 0) put(st, Y * W + X, (lvl * w) >> 4, h);
          else if (dq < rq) put(st, Y * W + X, lvl >> 3, h);
        }
      }
    }
  }

  // capsules: a body of five LED with a bright spine, a soft glow round it, and a trail that fades with age
  for (let i = 0; i < MAXC; i++) {
    const s = st.cst[i];
    if (s === OFF) continue;
    const h = hueOf(st.cdest[i]);
    const cnt = st.hcnt[i];
    for (let k = 0; k < cnt; k++) {
      const idx = i * HN + ((st.hhead[i] - k) & (HN - 1));
      const age = (st.tick - st.hbirth[idx]) & 0xffff;
      const pix = st.hpix[idx];
      if (s === RUN && k < BODY) {
        stamp(st, pix, k === 0 ? 255 : 235, k === 0 ? 190 : 150, h);
        if (k === 2) {
          const cx = pix & 63, cy = pix >> 6;
          for (let dy = -5; dy <= 5; dy++)
            for (let dx = -5; dx <= 5; dx++) {
              const d2 = dx * dx + dy * dy;
              if (d2 > 25) continue;
              putXY(st, cx + dx, cy + dy, HALO[d2], h);
            }
        }
      } else if (age < TAILN) {
        const a = TAILT[age];
        stamp(st, pix, a, a > 60 ? (a * 5) >> 3 : 0, h);
      }
    }
  }

  const hv = st.hv, EL = st.EL;
  for (let e = 0; e < st.E; e++) hv[e + 1] = HEATT[st.heat[e] >> 8];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, p = P[i] * 3;
      let r = PAL[p], g = PAL[p + 1], b = PAL[p + 2];
      const eid = EL[i];
      if (eid) {
        const m = (hv[eid] * CW[P[i]]) >> 8;
        r += (HOT[0] * m) >> 8;
        g += (HOT[1] * m) >> 8;
        b += (HOT[2] * m) >> 8;
      }
      const a = A[i];
      if (a) {
        A[i] = 0;
        const q = HQ[i] * 3;
        r += ((DYN[q] - r) * a) >> 8;
        g += ((DYN[q + 1] - g) * a) >> 8;
        b += ((DYN[q + 2] - b) * a) >> 8;
      }
      display.setPixel(x, y, r, g, b);
    }
}
