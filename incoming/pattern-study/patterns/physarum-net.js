// ===== Patternflow pattern =====
// Title:   Physarum Net
// Family:  slimemold
// Idea:    A slime mould in a dish links its oat flakes with a net of glowing yellow tubes that thicken where the cytoplasm flows and wither where it does not, beads of light shuttle along the trunks and turn round as the flow reverses, a swell of peristalsis crosses the net, and now and then a flake is eaten and a new one lands, or a blade cuts a trunk and the net grows round the wound.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 372; Physarum polycephalum's adaptive network after Tero, Kobayashi and Nakagaki (2007), a conductivity per tube that grows with the flux through it and decays without it, on a hexagonal lattice of 576 nodes with the pressures relaxed in integers
// Round:   372
// ===============================
// @matrix 64x128
// @knobs Flakes=-1..1, Mesh=0..4, Beat=-1..1, Hue=0..1
//
// Knob 1: Flakes. How many oat flakes lie in the dish. At -1 there are three and the net is a thin trunk with a few spurs; at 0, the opening, seven, joined by trunks with a loop or two; at 1 eleven, and the net spreads over the whole dish. Turning it lays or eats a flake, and the tubes grow towards the new one over some seconds.
// Knob 2: Mesh. How hard the mould prunes. At 0 only the tubes that carry the most flow survive, so the net is a few fat trunks joining the flakes by the shortest ways; at 2, the opening, side tubes and loops stay as thin gold threads; at 4 almost every tube holds on and the net is a fine honeycomb of loops round the trunks.
// Knob 3: Beat. The strength of the peristalsis. At -1 the tubes are still and the beads barely show; at 0, the opening, a swell of fatter tube crosses the net every few seconds and beads run along the trunks; at 1 the tubes pump hard, the swell is deep and the beads blaze.
// Knob 4: Hue. Where the colour of the cytoplasm starts on the wheel. The opening is the yellow of the wild mould; a full turn comes back to it.
//
// The net. The dish is a hexagonal lattice of 16 by 36 nodes, a node every four LEDs, with a tube between each node and its six neighbours. Every tube has a conductivity D. The flakes inject and draw cytoplasm as sines of their own, 17 to 61 seconds a turn, taken to sum to nothing, so over a minute the flow runs from every flake to every other, and in the pressures that come of it each tube carries D times the pressure across it. Each 33 ms step the pressures are relaxed three sweeps from where the last step left them, and each D moves towards a saturating function of the flux through its tube, a function that Mesh bends from the square of the flux (the pruned tree) through the 1.25 power to the 0.75 power (the web). Twenty-four weak pores that move about the dish, one every twenty seconds, keep side twigs growing. The eight widths of the tube follow the fourth root of D, as the radius of a tube does when its conductivity is the Poiseuille one.
//
// The light. A tube is drawn as a round stroke with a hot core and a soft halo, its colour by how much it holds and how fast the flow through it is at that moment, so a trunk breathes as the flows beat. Beads of paler light run along each tube that carries enough, the way the flow runs, one train over the whole net, and they stop and go back when the flux through a tube changes sign. The swell of peristalsis is a plane wave over the dish that turns once in two and a half minutes, 45 LEDs from crest to crest, and it fattens and brightens the tubes it passes.
//
// The rare things. Every 45 to 80 seconds the oldest flake is eaten and shrinks away, and a new one lands as far as it can from the others, with a white ring that opens round it, and the trunks begin to bend that way. Every 70 to 120 seconds a blade cuts across the strongest of six tubes it tries: the tubes it crosses are severed, a white scar fades over three seconds, and the flow finds the next best way round. The wound may heal if flow comes back to it.
//
// The device twin, physarum-net.h, draws the same frames: every number is a 32-bit integer, the net steps in fixed 33 ms steps, and the one random draw is made by esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const STEP_US = 33333;
const NX = 16;
const NY = 36;
const NN = NX * NY;
const NE = NN * 3;
const SX2 = 8; // node spacing across, in half LEDs
const SY2 = 7; // node spacing down, in half LEDs
const X20 = 3; // node 0's x in half LEDs
const Y20 = 6;
const NFOOD = 13; // slots; at most eleven alive and two dying
const SWEEPS = 3;
const NW = 24; // weak sources: the pores of the body, small flows that grow the thin twigs
const NCLS = 8;
const DMIN = 6;
const DVIS = 100;
const FSH = 1; // flux (Q8) to table index

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rr = (n) => (rnd() >>> 8) % n;

// the lattice
const ADJN = new Int32Array(NN * 6), ADJE = new Int32Array(NN * 6), DEG = new Int32Array(NN);
const EA = new Int32Array(NE), EB = new Int32Array(NE), ET = new Int32Array(NE);
const EAX = new Int32Array(NE), EAY = new Int32Array(NE); // the pixel the tube starts in
const EMX = new Int32Array(NE), EMY = new Int32Array(NE); // its middle, in LEDs
const NXQ = new Int32Array(NN), NYQ = new Int32Array(NN); // the node, in 1/16 LED
const D = new Int32Array(NE), FL = new Int32Array(NE);
const LQ = new Int32Array(NE), G = new Int32Array(NE); // a tube's own length factor, Q8, and its conduction D * LQ >> 8
const P = new Int32Array(NN), INJ = new Int32Array(NN);
const BS = new Int32Array(NN), BV = new Int32Array(NN); // how much tube leaves each node, and that spread to its neighbours

// the tables
const TAB = [new Int32Array(192), new Int32Array(192), new Int32Array(192)]; // flux to target conductivity: x^2, x^1.25, x^0.75
const RADC = new Int32Array(256); // width class by D >> 4
const BR0 = new Int32Array(256); // base brightness by D >> 4
const PAL = new Int32Array(768); // the colour ramp at this hue
const BLOB = new Int32Array(256); // a soft round bump by squared distance
const RQ = [7, 10, 13, 17, 22, 28, 35, 43]; // stroke radius in 1/16 LED
const HA = [0, 14, 26, 36, 42, 45, 45, 45]; // halo strength by width
const FPX = new Int32Array(14000), FPY = new Int32Array(14000), FPC = new Int32Array(14000), FPO = new Int32Array(14000);
const FPS = new Int32Array(6 * NCLS + 1);
const FBX0 = new Int32Array(NCLS), FBX1 = new Int32Array(NCLS), FBY0 = new Int32Array(NCLS), FBY1 = new Int32Array(NCLS); // how far a class's footprint reaches, over the six directions
const BFX = new Int32Array(160), BFY = new Int32Array(160), BFV = new Int32Array(160), BFS = new Int32Array(3); // the body's blob round a node, for the two row parities
const FB = new Uint16Array(W * H * 3); // sums of adds, clamped when it goes out to the panel
const BB = new Uint16Array(W * H); // the body's glow, one channel, tinted when it is copied out
const RSC = new Int32Array(256); // 65536 over the square of a blob's radius, for the radii a blob has

// the flakes
const FNODE = new Int32Array(NFOOD), FST = new Int32Array(NFOOD), FS = new Int32Array(NFOOD), FAGE = new Int32Array(NFOOD);
const PH = new Int32Array(NFOOD), PHV = new Int32Array(NFOOD);
const WNODE = new Int32Array(NW), WPH = new Int32Array(NW), WPHV = new Int32Array(NW);

let S = null;
let hueSet = -1;

function newState() {
  return {
    built: false, prew: false, acc: 0, age: 0, tgt: 5, mi: 1, bl: 0, beat: 128, hk: 15,
    phi: 0, wph: 0, theta: 0, mph: 0, nextSwap: 0, nextCut: 0, cutAge: 9999, cax: 0, cay: 0, cbx: 0, cby: 0, rsh: 8,
  };
}

function setKnobs(st, kv) {
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.tgt = 3 + Math.floor((k1 + 1) * 4);
  const t = Math.floor(k2 * 64); // 0..256
  if (t < 128) {
    st.mi = 0;
    st.bl = t * 2;
  } else {
    st.mi = 1;
    st.bl = (t - 128) * 2;
  }
  st.beat = Math.floor((k3 + 1) * 128);
  st.hk = Math.floor(k4 * 256) & 255;
}

function buildPalette(hk) {
  if (hueSet === hk) return;
  hueSet = hk;
  const stops = [[0, 0, 0, 0], [40, 60, 20, 0], [90, 150, 70, 5], [150, 235, 150, 10], [210, 255, 195, 24], [255, 255, 225, 80]];
  const ang = ((hk - 15) & 255) * 4; // 1024 steps; the opening, 15, is no turn
  const c = SIN[(ang + 256) & 1023] >> 6;
  const s = SIN[ang & 1023] >> 6; // Q8
  const m = [
    (77 + ((180 * c) >> 8) + ((43 * s) >> 8)), (150 - ((150 * c) >> 8) + ((84 * s) >> 8)), (29 - ((29 * c) >> 8) - ((127 * s) >> 8)),
    (77 - ((77 * c) >> 8) - ((66 * s) >> 8)), (150 + ((106 * c) >> 8) + ((26 * s) >> 8)), (29 - ((29 * c) >> 8) + ((40 * s) >> 8)),
    (77 - ((77 * c) >> 8) + ((255 * s) >> 8)), (150 - ((150 * c) >> 8) - ((255 * s) >> 8)), (29 + ((226 * c) >> 8) + ((0 * s) >> 8)),
  ];
  for (let i = 0; i < 256; i++) {
    let k = 0;
    while (k < 4 && i > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    const f = ((i - a[0]) * 256) / (b[0] - a[0]) | 0;
    const r = a[1] + (((b[1] - a[1]) * f) >> 8);
    const g = a[2] + (((b[2] - a[2]) * f) >> 8);
    const bb = a[3] + (((b[3] - a[3]) * f) >> 8);
    let r2 = (m[0] * r + m[1] * g + m[2] * bb) >> 8;
    let g2 = (m[3] * r + m[4] * g + m[5] * bb) >> 8;
    let b2 = (m[6] * r + m[7] * g + m[8] * bb) >> 8;
    PAL[i * 3] = r2 < 0 ? 0 : r2 > 255 ? 255 : r2;
    PAL[i * 3 + 1] = g2 < 0 ? 0 : g2 > 255 ? 255 : g2;
    PAL[i * 3 + 2] = b2 < 0 ? 0 : b2 > 255 ? 255 : b2;
  }
}

function build() {
  // the lattice
  let ne = 0;
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const n = j * NX + i;
      const par = j & 1;
      const x2 = X20 + SX2 * i + (SX2 >> 1) * par;
      const y2 = Y20 + SY2 * j;
      NXQ[n] = x2 * 8;
      NYQ[n] = y2 * 8;
      DEG[n] = 0;
    }
  }
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const n = j * NX + i;
      const par = j & 1;
      const x2 = X20 + SX2 * i + (SX2 >> 1) * par;
      const y2 = Y20 + SY2 * j;
      for (let d = 0; d < 3; d++) {
        const e = n * 3 + d;
        let ni = -1, nj = j;
        if (d === 0) {
          ni = i + 1;
        } else {
          nj = j + 1;
          ni = d === 1 ? i + (par ? 0 : -1) : i + (par ? 1 : 0);
        }
        EA[e] = n;
        ET[e] = d * 2 + par;
        EAX[e] = x2 >> 1;
        EAY[e] = y2 >> 1;
        if (ni < 0 || ni >= NX || nj >= NY) {
          EB[e] = -1;
          EMX[e] = 0;
          EMY[e] = 0;
          continue;
        }
        const m = nj * NX + ni;
        EB[e] = m;
        const mx2 = X20 + SX2 * ni + (SX2 >> 1) * (nj & 1);
        const my2 = Y20 + SY2 * nj;
        EMX[e] = (x2 + mx2) >> 2;
        EMY[e] = (y2 + my2) >> 2;
        ADJN[n * 6 + DEG[n]] = m;
        ADJE[n * 6 + DEG[n]] = e;
        DEG[n]++;
        ADJN[m * 6 + DEG[m]] = n;
        ADJE[m * 6 + DEG[m]] = e;
        DEG[m]++;
        ne++;
      }
    }
  }
  // flux to target conductivity, Q12. The key is the flux in a coarse log scale: m = |D * dP| >> 4, below 8 itself, above it
  // the octave and the top three bits under the leading one. The flux is x = m / 65536 units, then x^mu / (1 + x^mu) for mu = 2, 1.25 and 0.75
  for (let k = 0; k < 192; k++) {
    let m = k;
    if (k >= 8) {
      const e = (k >> 3) + 2;
      m = ((8 + (k & 7)) << (e - 3)) + (e > 3 ? 1 << (e - 4) : 0);
    }
    let xq = m >> 4; // x in Q12: m / 65536 * 4096
    if (xq > 16380) xq = 16380; // x of 4 and over is the same
    const sq = isqrt(xq << 12); // x^0.5
    const s4 = isqrt(sq << 12); // x^0.25
    const a = (xq * xq) >> 12; // x^2
    const b = (xq * s4) >> 12; // x^1.25
    const c = (sq * s4) >> 12; // x^0.75
    TAB[0][k] = Math.floor((4095 * a) / (4096 + a));
    TAB[1][k] = Math.floor((4095 * b) / (4096 + b));
    TAB[2][k] = Math.floor((4095 * c) / (4096 + c));
  }
  // width class and base brightness from D >> 4 (fourth root of D)
  for (let k = 0; k < 256; k++) {
    const r4 = isqrt(isqrt((k * 16 + 8) << 12)); // 0..64
    let c = (r4 - 16) >> 3;
    RADC[k] = c < 0 ? 0 : c > NCLS - 1 ? NCLS - 1 : c;
    const b = 40 + ((isqrt((k * 16 + 8) << 8) * 130) >> 10);
    BR0[k] = b > 255 ? 255 : b;
  }
  for (let k = 1; k < 256; k++) RSC[k] = Math.floor(65536 / (k * k));
  for (let k = 0; k < 256; k++) {
    const u = 256 - k; // 1 at the centre
    BLOB[k] = u === 256 ? 255 : (u * u) >> 8;
  }
  // stroke footprints
  let cnt = 0;
  FBX0.fill(0);
  FBX1.fill(0);
  FBY0.fill(0);
  FBY1.fill(0);
  for (let t = 0; t < 6; t++) {
    const d = t >> 1, par = t & 1;
    const ax = 8, ay = par * 8;
    const vx = d === 0 ? 64 : d === 1 ? -32 : 32;
    const vy = d === 0 ? 0 : 56;
    const bx = ax + vx, by = ay + vy;
    const vv = vx * vx + vy * vy;
    for (let w = 0; w < NCLS; w++) {
      FPS[t * NCLS + w] = cnt;
      const R = RQ[w];
      const HX = 40;
      const ext = ((R + HX + 15) >> 4) + 1;
      const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
      const pxa = (x0 >> 4) - ext, pxb = (x1 >> 4) + ext, pya = (y0 >> 4) - ext, pyb = (y1 >> 4) + ext;
      for (let py = pya; py <= pyb; py++) {
        for (let px = pxa; px <= pxb; px++) {
          const cx = px * 16 + 8, cy = py * 16 + 8;
          let u = ((cx - ax) * vx + (cy - ay) * vy) * 256;
          u = Math.floor(u / vv); // Q8 along the segment
          if (u < 0) u = 0;
          if (u > 256) u = 256;
          const qx = ax + ((vx * u) >> 8), qy = ay + ((vy * u) >> 8);
          const dx = cx - qx, dy = cy - qy;
          const dist = isqrt(dx * dx + dy * dy);
          let core = 0;
          if (dist < R + 8) {
            const edge = dist <= R - 8 ? 256 : ((R + 8 - dist) * 256) >> 4;
            const q = dist < R ? 256 - ((dist * 256) / R | 0) : 0;
            const shade = 140 + (((q * q) >> 8) * 115 >> 8);
            core = (shade * edge) >> 8;
          }
          let halo = 0;
          if (dist >= R - 8 && dist < R + HX) {
            const f = dist <= R ? 256 : (((R + HX - dist) * 256) / HX | 0);
            halo = (((f * f) >> 8) * HA[w]) >> 8;
          }
          const v = core > halo ? core : halo;
          if (v >= 26 && cnt < 14000) {
            if (px < FBX0[w]) FBX0[w] = px;
            if (px > FBX1[w]) FBX1[w] = px;
            if (py < FBY0[w]) FBY0[w] = py;
            if (py > FBY1[w]) FBY1[w] = py;
            FPO[cnt] = (py * W + px) * 3;
            FPX[cnt] = px;
            FPY[cnt] = py;
            FPC[cnt] = v;
            cnt++;
          }
        }
      }
    }
  }
  FPS[6 * NCLS] = cnt;
  // the body's blob round a node, radius 48 in 1/16 LED
  let bc = 0;
  for (let par = 0; par < 2; par++) {
    BFS[par] = bc;
    const sc = Math.floor(65536 / (48 * 48));
    for (let py = -4; py <= 5; py++) {
      for (let px = -4; px <= 5; px++) {
        const dx = px * 16 + 8 - 8, dy = py * 16 + 8 - par * 8;
        const k = (dx * dx + dy * dy) * sc >> 8;
        if (k >= 256) continue;
        const v = BLOB[k];
        if (v < 6) continue;
        BFX[bc] = px;
        BFY[bc] = py;
        BFV[bc] = v;
        bc++;
      }
    }
  }
  BFS[2] = bc;
}

function pickNode() {
  let best = -1, bd = -1;
  for (let c = 0; c < 10; c++) {
    const i = 1 + rr(NX - 2), j = 2 + rr(NY - 4);
    const n = j * NX + i;
    let md = 1 << 30;
    for (let k = 0; k < NFOOD; k++) {
      if (FST[k] === 0) continue;
      const dx = (NXQ[n] - NXQ[FNODE[k]]) >> 3, dy = (NYQ[n] - NYQ[FNODE[k]]) >> 3;
      const d2 = dx * dx + dy * dy;
      if (d2 < md) md = d2;
    }
    if (md > bd) {
      bd = md;
      best = n;
    }
  }
  return best;
}

function spawnFood(initial) {
  let k = 0;
  while (k < NFOOD && FST[k] !== 0) k++;
  if (k >= NFOOD) return;
  FNODE[k] = pickNode();
  FST[k] = 1;
  FS[k] = initial ? 256 : 0;
  FAGE[k] = initial ? rr(1800) : 0;
  PH[k] = rr(1 << 20);
  PHV[k] = Math.floor((1 << 20) / ((17 + rr(45)) * 30));
}

function oldestAlive() {
  let b = -1, ba = -1;
  for (let k = 0; k < NFOOD; k++) if (FST[k] === 1 && FAGE[k] > ba) {
    ba = FAGE[k];
    b = k;
  }
  return b;
}

function cutNet() {
  // the strongest of six tubes it tries
  let be = -1, bd = -1;
  for (let c = 0; c < 6; c++) {
    const e = rr(NE);
    if (EB[e] < 0) continue;
    if (D[e] > bd) {
      bd = D[e];
      be = e;
    }
  }
  if (be < 0) return;
  const t = ET[be];
  const d = t >> 1;
  const vx = d === 0 ? 8 : d === 1 ? -4 : 4;
  const vy = d === 0 ? 0 : 7;
  // the middle of the tube, in half LEDs; the blade runs across it
  const mx = EMX[be] * 2, my = EMY[be] * 2;
  // perpendicular (-vy, vx) of length about 14 LEDs: scale by 28/|v|, |v| about 8
  const px = -vy * 3, py = vx * 3;
  const ax = mx - px, ay = my - py, bx = mx + px, by = my + py;
  S.cax = ax;
  S.cay = ay;
  S.cbx = bx;
  S.cby = by;
  S.cutAge = 0;
  for (let e = 0; e < NE; e++) {
    if (EB[e] < 0) continue;
    const cx = EMX[e] * 2, cy = EMY[e] * 2;
    // quick reject: middle farther than 20 half LEDs from the blade's middle
    if (Math.abs(cx - mx) > 22 || Math.abs(cy - my) > 22) continue;
    const a = EA[e], b = EB[e];
    const x1 = (NXQ[a] >> 3), y1 = (NYQ[a] >> 3), x2 = (NXQ[b] >> 3), y2 = (NYQ[b] >> 3);
    const o1 = (bx - ax) * (y1 - ay) - (by - ay) * (x1 - ax);
    const o2 = (bx - ax) * (y2 - ay) - (by - ay) * (x2 - ax);
    const o3 = (x2 - x1) * (ay - y1) - (y2 - y1) * (ax - x1);
    const o4 = (x2 - x1) * (by - y1) - (y2 - y1) * (bx - x1);
    if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
      D[e] = DMIN;
      G[e] = (DMIN * LQ[e]) >> 8;
    }
  }
}

function tick(live) {
  const st = S;
  st.age++;
  // the flakes' sines, summing to nothing
  let wsum = 0, ssum = 0;
  for (let k = 0; k < NFOOD; k++) {
    if (FST[k] === 0) continue;
    PH[k] = (PH[k] + PHV[k]) & 0xfffff;
    FAGE[k]++;
    if (FST[k] === 1) {
      if (FS[k] < 256) FS[k] = Math.min(256, FS[k] + 6);
    } else {
      FS[k] -= 5;
      if (FS[k] <= 0) {
        FS[k] = 0;
        FST[k] = 0;
        continue;
      }
    }
    wsum += FS[k];
    ssum += SIN[PH[k] >> 10] * FS[k];
  }
  for (let k = 0; k < NW; k++) {
    WPH[k] = (WPH[k] + WPHV[k]) & 0xfffff;
    wsum += 34;
    ssum += SIN[WPH[k] >> 10] * 34;
  }
  const mean = wsum > 0 ? Math.trunc(ssum / wsum) : 0;
  for (let k = 0; k < NFOOD; k++) INJ[FNODE[k]] = 0;
  for (let k = 0; k < NW; k++) INJ[WNODE[k]] = 0;
  for (let k = 0; k < NFOOD; k++) {
    if (FST[k] === 0) continue;
    const s = SIN[PH[k] >> 10] - mean;
    INJ[FNODE[k]] += ((s * FS[k]) >> 8) * 150;
  }
  for (let k = 0; k < NW; k++) INJ[WNODE[k]] += (((SIN[WPH[k] >> 10] - mean) * 34) >> 8) * 150;
  // relax the pressures
  for (let sw = 0; sw < SWEEPS; sw++) {
    for (let n = 0; n < NN; n++) {
      let sum = 3, num = INJ[n];
      const b = n * 6, dg = DEG[n];
      for (let q = 0; q < dg; q++) {
        const dd = G[ADJE[b + q]];
        sum += dd;
        num += dd * P[ADJN[b + q]];
      }
      let p = Math.trunc(num / sum);
      p = p < -65535 ? -65535 : p > 65535 ? 65535 : p;
      P[n] = p;
    }
  }
  // the tubes follow the flux
  const t0 = TAB[st.mi], t1 = TAB[st.mi + 1], bl = st.bl;
  const rsh = live ? 7 : 4; // half the tubes a step, so twice the rate
  for (let e = st.age & 1; e < NE; e += 2) {
    if (EB[e] < 0) continue;
    const fq = (G[e] * (P[EA[e]] - P[EB[e]])) >> 12;
    FL[e] = fq;
    const f20 = G[e] * (P[EA[e]] - P[EB[e]]);
    const m = (f20 < 0 ? -f20 : f20) >> 4;
    let key = m;
    if (m >= 8) {
      const e = 31 - Math.clz32(m);
      key = ((e - 2) << 3) | ((m >> (e - 3)) & 7);
    }
    const target = (t0[key] * (256 - bl) + t1[key] * bl) >> 8;
    let dv = D[e] + ((target - D[e]) >> rsh);
    if (dv < DMIN) dv = DMIN;
    D[e] = dv;
    G[e] = (dv * LQ[e]) >> 8;
  }
  // the body: the cytoplasm that lies round the thick tubes, every fourth step
  if ((st.age & 3) === 0) {
  for (let n = 0; n < NN; n++) {
    let m = 0;
    const b = n * 6, dg = DEG[n];
    for (let q = 0; q < dg; q++) {
      const dd = D[ADJE[b + q]];
      if (dd > m) m = dd;
    }
    m >>= 3;
    BS[n] = m > 255 ? 255 : m;
  }
  for (let n = 0; n < NN; n++) {
    let sum = BS[n] * 3;
    const b = n * 6, dg = DEG[n];
    for (let q = 0; q < dg; q++) sum += BS[ADJN[b + q]];
    BV[n] = Math.trunc(sum / (3 + dg));
  }
  }
  // the clocks
  st.phi = (st.phi + 2730) & 0xffff;
  // the swell's speed drifts, so a lag of half a minute never finds the same phase
  st.mph = (st.mph + 499) & 0xfffff;
  st.wph = (st.wph + 2913 + ((SIN[st.mph >> 10] * 900) >> 14)) & 0xfffff;
  st.theta = (st.theta + 233) & 0xfffff;
  if (st.cutAge < 9999) st.cutAge++;
  if (!live) return;
  // the flakes: keep the count, and swap the oldest now and then
  if (st.age % 600 === 300) {
    // a pore moves
    const k = (st.age / 600 | 0) % NW;
    WNODE[k] = (2 + rr(NY - 4)) * NX + 1 + rr(NX - 2);
  }
  if (st.age % 15 === 0) {
    let alive = 0;
    for (let k = 0; k < NFOOD; k++) if (FST[k] === 1) alive++;
    if (alive < st.tgt) spawnFood(false);
    else if (alive > st.tgt) {
      const o = oldestAlive();
      if (o >= 0) FST[o] = 2;
    }
  }
  if (st.age >= st.nextSwap) {
    st.nextSwap = st.age + (45 + rr(36)) * 30;
    const o = oldestAlive();
    if (o >= 0) {
      FST[o] = 2;
      spawnFood(false);
    }
  }
  if (st.age >= st.nextCut) {
    st.nextCut = st.age + (70 + rr(51)) * 30;
    cutNet();
  }
}

export function setup(params) {
  params.st = newState();
  S = params.st;
  const seed = rnd32();
  rs = seed | 1;
  hueSet = -1;
  build();
  for (let e = 0; e < NE; e++) {
    LQ[e] = 190 + rr(140);
    D[e] = EB[e] < 0 ? 0 : 250 + rr(650);
    G[e] = (D[e] * LQ[e]) >> 8;
  }
  P.fill(0);
  INJ.fill(0);
  FL.fill(0);
  FST.fill(0);
  FS.fill(0);
  setKnobs(S, [0, 2, 0, 0.06]);
  for (let k = 0; k < NW; k++) {
    WNODE[k] = (2 + rr(NY - 4)) * NX + 1 + rr(NX - 2);
    WPH[k] = rr(1 << 20);
    WPHV[k] = Math.floor((1 << 20) / ((9 + rr(23)) * 30));
  }
  for (let i = 0; i < S.tgt; i++) spawnFood(true);
  S.nextSwap = 14 * 30 + rr(150);
  S.nextCut = 22 * 30 + rr(240);
  S.built = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  S = params.st;
  const st = S;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(st, kv);
  if (!st.prew) {
    st.prew = true;
    // the net as it would be after a while with the knobs where they are held
    const keep = st.tgt;
    for (let k = 0; k < NFOOD; k++) FST[k] = 0;
    for (let i = 0; i < keep; i++) spawnFood(true);
    for (let i = 0; i < 360; i++) tick(false);
    st.age = 0;
    st.acc = 0;
  }
  const us = Math.round(dt * 1e6);
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    tick(true);
    st.acc -= STEP_US;
  }
}

function addPx(x, y, r, g, b) {
  const o = (y * W + x) * 3;
  FB[o] += r;
  FB[o + 1] += g;
  FB[o + 2] += b;
}

// a soft round blob of radius rq (1/16 LED) centred on (xq, yq) in 1/16 LED
function blob(xq, yq, rq, cr, cg, cb) {
  const sc = RSC[rq]; // d2 * sc >> 8 gives 0..256 at the edge
  const x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  for (let y = y0; y <= y1; y++) {
    if (y < 0 || y >= H) continue;
    const dy = y * 16 + 8 - yq;
    for (let x = x0; x <= x1; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x * 16 + 8 - xq;
      const k = (dx * dx + dy * dy) * sc >> 8;
      if (k >= 256) continue;
      const v = BLOB[k];
      addPx(x, y, (cr * v) >> 8, (cg * v) >> 8, (cb * v) >> 8);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  S = params.st;
  const st = S;
  buildPalette(st.hk);
  FB.fill(0);
  const beat = st.beat;
  const ca = SIN[((st.theta >> 10) + 256) & 1023] >> 6, sa = SIN[(st.theta >> 10) & 1023] >> 6;
  const wph = st.wph >> 10;
  const bphi = st.phi;
  BB.fill(0);
  for (let n = 0; n < NN; n++) {
    const v = BV[n];
    if (v < 48) continue;
    const a = (v * 230) >> 8;
    const par = (n >> 4) & 1;
    const ax = NXQ[n] >> 4, ay = NYQ[n] >> 4;
    for (let q = BFS[par]; q < BFS[par + 1]; q++) {
      const x = ax + BFX[q], y = ay + BFY[q];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const o = y * W + x;
      BB[o] += (a * BFV[q]) >> 8;
    }
  }
  for (let e = 0; e < NE; e++) {
    if (EB[e] < 0) continue;
    const dq = D[e];
    if (dq < DVIS) continue;
    const dk = dq >> 4;
    let wc = RADC[dk];
    const fq = FL[e];
    const fa = fq < 0 ? -fq : fq;
    let lv = fa >> FSH;
    if (lv > 255) lv = 255;
    // the swell
    const ph = ((((EMX[e] * ca + EMY[e] * sa) * 22) >> 8) - wph) & 1023;
    const sw = (SIN[ph] * beat) >> 8; // Q14 times 0..256 >> 8
    wc += (sw * 4) >> 14;
    if (wc < 0) wc = 0;
    if (wc > NCLS - 1) wc = NCLS - 1;
    let bri = BR0[dk] + ((lv * 130) >> 8) + ((sw * 150) >> 14);
    bri = bri < 0 ? 0 : bri > 255 ? 255 : bri;
    const cr = PAL[bri * 3], cg = PAL[bri * 3 + 1], cb = PAL[bri * 3 + 2];
    const t = ET[e];
    const fs = FPS[t * NCLS + wc], fe = FPS[t * NCLS + wc + 1];
    const ax = EAX[e], ay = EAY[e];
    if (ax + FBX0[wc] >= 0 && ax + FBX1[wc] < W && ay + FBY0[wc] >= 0 && ay + FBY1[wc] < H) {
      const base = (ay * W + ax) * 3;
      for (let q = fs; q < fe; q++) {
        const o = base + FPO[q];
        const v = FPC[q];
        FB[o] += (cr * v) >> 8;
        FB[o + 1] += (cg * v) >> 8;
        FB[o + 2] += (cb * v) >> 8;
      }
    } else {
      for (let q = fs; q < fe; q++) {
        const x = ax + FPX[q], y = ay + FPY[q];
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const v = FPC[q];
        addPx(x, y, (cr * v) >> 8, (cg * v) >> 8, (cb * v) >> 8);
      }
    }
  }
  // the beads
  if (beat > 24) {
    const br = PAL[255 * 3], bg = PAL[255 * 3 + 1], bb = PAL[255 * 3 + 2];
    for (let e = 0; e < NE; e++) {
      if (EB[e] < 0) continue;
      const fq = FL[e];
      const fa = fq < 0 ? -fq : fq;
      let lv = fa >> FSH;
      if (lv < 60 || D[e] < 500) continue;
      if (lv > 255) lv = 255;
      let a = lv * 3 + 40;
      a = ((a > 255 ? 255 : a) * (beat + 64)) >> 8;
      if (a > 255) a = 255;
      const t = ET[e];
      const d = t >> 1, par = t & 1;
      const sx = EAX[e] * 16 + 8, sy = EAY[e] * 16 + par * 8;
      const vx = d === 0 ? 64 : d === 1 ? -32 : 32;
      const vy = d === 0 ? 0 : 56;
      const rq = 26 + (RADC[D[e] >> 4] << 1);
      for (let b = 0; b < 2; b++) {
        let f = ((bphi + b * 32768) & 0xffff) >> 8; // 0..255
        if (fq < 0) f = 255 - f;
        const xq = sx + ((vx * f) >> 8), yq = sy + ((vy * f) >> 8);
        // fade the bead as it reaches the ends so trains join across a node
        blob(xq, yq, rq, (br * a) >> 8, (bg * a) >> 8, (bb * a) >> 8);
      }
    }
  }
  // the flakes
  const fr = PAL[255 * 3], fg = PAL[255 * 3 + 1], fb2 = PAL[255 * 3 + 2];
  for (let k = 0; k < NFOOD; k++) {
    if (FST[k] === 0) continue;
    const n = FNODE[k];
    const s = FS[k];
    blob(NXQ[n], NYQ[n], 52, (fr * s) >> 9, (fg * s) >> 9, (fb2 * s) >> 9);
    blob(NXQ[n], NYQ[n], 26, (235 * s) >> 8, (205 * s) >> 8, (140 * s) >> 8);
    if (FST[k] === 1 && FAGE[k] < 60) {
      // a white ring opening round a flake that has just landed
      const rad = 28 + FAGE[k] * 3;
      const al = 255 - FAGE[k] * 4;
      blob(NXQ[n], NYQ[n], rad, (al * 140) >> 8, (al * 130) >> 8, (al * 100) >> 8);
    }
  }
  // the scar
  if (st.cutAge < 90) {
    const al = 255 - st.cutAge * 2;
    const len = 28;
    for (let s = 0; s <= len; s++) {
      const x = (st.cax * 8 + (((st.cbx - st.cax) * 8 * s) / len | 0)) >> 4;
      const y = (st.cay * 8 + (((st.cby - st.cay) * 8 * s) / len | 0)) >> 4;
      if (x >= 0 && x < W - 1 && y >= 0 && y < H) {
        addPx(x, y, al, al, (al * 200) >> 8);
        addPx(x + 1, y, (al * 150) >> 8, (al * 150) >> 8, (al * 100) >> 8);
      }
    }
  }
  // out to the panel, the body's glow tinted on the way
  const hr = PAL[100 * 3], hg = PAL[100 * 3 + 1], hb = PAL[100 * 3 + 2];
  for (let y = 0; y < H; y++) {
    const o0 = y * W * 3;
    for (let x = 0; x < W; x++) {
      const o = o0 + x * 3;
      let bd = BB[y * W + x];
      let r = FB[o], g = FB[o + 1], b = FB[o + 2];
      if (bd > 0) {
        if (bd > 255) bd = 255;
        r += (hr * bd) >> 8;
        g += (hg * bd) >> 8;
        b += (hb * bd) >> 8;
      }
      if (r > 19 || g > 19 || b > 19) {
        display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
    }
  }
}
