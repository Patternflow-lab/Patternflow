// ===== Patternflow pattern =====
// Title:   Peloton
// Family:  peloton
// Idea:    A bike race's bunch seen from straight above with the camera riding along, where every rider looks for the spot in another rider's wake, the wake trailing along the wind the rider feels, so a headwind strings the bunch into single file, a crosswind stacks it into diagonal echelons that leave the riders who do not fit exposed in the gutter until they fall back and start an echelon of their own, and a tailwind lets it spread into a loose fan.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 337
// Round:   337
// ===============================
// @matrix 64x128
// @knobs Crosswind=-2..2, Riders=24..64, Road=20..60, Surge=0..1
//
// Knob 1: Crosswind. Where the wind comes from, a quarter turn a step: from the left at 0, the opening, where the bunch stacks into echelons from front left to back right; a headwind at -1 that strings it into single file; a tailwind at 1 where shelter is worth almost nothing and it spreads into a loose fan; from the right at -2 and 2.
// Knob 2: Riders. How many ride, 24 at the opening up to 64; the ones that join come in from the top as a group.
// Knob 3: Road. How wide the road is between its edge lines, 20 LED at the opening to 60, so a narrow road holds five or six riders to an echelon and splits the bunch into three or four, and a wide one takes most of it in one.
// Knob 4: Surge. How often a rider attacks and how hard: never at 0, about once a minute at the opening 0.06 at 9 LED a second over the bunch, every few seconds at 1 at 26 LED a second with up to five chasing.
//
// The picture. A dark blue-grey road with a faint grain of 2 LED blocks runs up the panel between two white edge lines, with grey centre dashes, and scrolls down at the bunch's speed: 23 LED a second in a headwind, 30 in a crosswind, 37 in a tailwind. Each rider is a 2 by 4 LED capsule in one of five team colours, lighter at the front, darker at the back, with a shadow 1 LED right and 2 LED down. The fields either side carry soft gusts that move with the air past the camera, so they cross the panel along the wind the riders feel.
//
// The wind. The wind a rider feels is the real wind plus the wind of riding, and its wake trails back along that sum: straight back in a headwind, about 40 degrees to the lee in a full crosswind, and almost nothing in a tailwind, where the two nearly cancel. Shelter is none closer than 2 LED along that line, full from 3 to 8 LED, gone at 24 LED, and gone 2.5 LED to the side.
//
// The riders. Each rider weighs the spot just clear of every other rider along its wake: the shelter there times how hard the wind blows, plus a small bonus for staying in contact, less 8 for each LED across or forward and 2 for each LED back. A spot someone else holds or heads for is not free. A spot past the edge line is moved onto the road, where it is barely sheltered: that is the gutter, where riders hang on behind an echelon until they tire. A rider with no spot worth taking rides toward the windward edge as hard as the crosswind blows, so the next ones can sit in its wake, or else in a lane of its own that wanders. Riding in the wind tires a rider and shelter rests it; a tired rider drops back on the lee side and comes back in at the end. Capsules keep a 1 LED gap and a rider closing on the one ahead brakes. The camera follows the middle of the bunch; riders who fall off the bottom come back from the top as a group the bunch catches. Now and then a rider attacks toward the top, the front riders chase in its wake, and the spent attacker drops back.
//
// Time and chance. The race runs in steps of 1/30 s, and 20 s of it runs ahead in the first four updates, so the opening is a bunch already formed. Random draws are 32-bit: four per rider at the start, two a step (a wandering lane, an attack), one where each returning group comes in and one to time the next. Everything is integer on tables built at load, so peloton.h, drawing esp_random() where this draws Math.random(), matches it frame for frame.

const W = 64;
const H = 128;
const CAP = 64;
const STEP = 33333; // us of race a step
const PRIME = 600; // steps run ahead at the start, 20 s
const PRIME_STEP = 150; // of them in each of the first four updates
const SX = 768; // riders keep 3 LED apart across (2 LED wide and a gap)
const SY = 1280; // or 5 LED apart along (4 LED long and a gap)
const YTOP = -58 * 256; // no rider rides further up than near the top
const YOUT = 72 * 256; // below this a rider has fallen off the bottom
const FT = 58000; // fatigue that sends a rider back
const FR = 16000; // and the level it rides again at
// modes
const OFF = 0, RIDE = 1, DROP = 2, ATTACK = 3, CHASE = 4, JOIN = 5, WAIT = 6;

// sine in Q14, 1024 steps a turn, from an integer Taylor polynomial on the first quarter
const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const x = (i * 25736) >> 8;
  const x2 = (x * x) >> 14;
  let t = x;
  let s = x;
  for (let k = 2; k <= 8; k += 2) {
    t = -((((t * x2) >> 14) / (k * (k + 1))) | 0);
    s += t;
  }
  s = s > 16384 ? 16384 : s < 0 ? 0 : s;
  SIN[i] = s;
  SIN[512 - i] = s;
  SIN[(512 + i) & 1023] = -s;
  SIN[(1024 - i) & 1023] = -s;
}
// the wake along the wind, by quarter LED: none closer than 2 LED, full from 3 to 8, gone at 24
const ALONG = new Int32Array(96);
for (let k = 0; k < 96; k++) ALONG[k] = k < 8 ? 0 : k < 12 ? (k - 8) * 64 : k < 32 ? 256 : ((96 - k) * 4) | 0;
// and across it, by eighth LED: gone 2.5 LED to the side
const PERP = new Int32Array(20);
for (let k = 0; k < 20; k++) PERP[k] = ((256 * (400 - k * k)) / 400) | 0;

// colours: five teams, each as a front row, two body rows and a back row
const TEAM = [[255, 206, 0], [236, 28, 44], [0, 196, 232], [30, 214, 64], [226, 36, 200]];
const BODY = new Uint8Array(24 * 3);
for (let t = 0; t < 5; t++)
  for (let p = 0; p < 4; p++)
    for (let c = 0; c < 3; c++) {
      const v = TEAM[t][c];
      BODY[(2 + t * 4 + p) * 3 + c] = p === 0 ? v + (((255 - v) * 90) >> 8) : p === 3 ? (v * 160) >> 8 : v;
    }
const ASPH = [40, 46, 64], LINE = [206, 208, 200], DASH = [118, 122, 126];
// the fields either side: smooth value noise on a 64 by 64 tile that wraps, from an 8 by 8 lattice of hashed values
const EASE = [0, 3, 10, 20, 32, 44, 54, 61];
const TILE = new Uint8Array(64 * 64);
{
  const L = new Int32Array(64);
  for (let i = 0; i < 64; i++) L[i] = Math.imul(Math.imul(i + 0x3c6e, 0x9e3779b1) ^ 0x5f356495, 0x85ebca6b) >>> 24;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const lx = x >> 3, ly = y >> 3, wx = EASE[x & 7], wy = EASE[y & 7];
      const a = L[ly * 8 + lx], b = L[ly * 8 + ((lx + 1) & 7)], c = L[((ly + 1) & 7) * 8 + lx], d = L[((ly + 1) & 7) * 8 + ((lx + 1) & 7)];
      const top = a * (64 - wx) + b * wx, bot = c * (64 - wx) + d * wx;
      TILE[y * 64 + x] = (top * (64 - wy) + bot * wy) >> 12;
    }
}

// the road's grain: a hash of each 2 LED and 8 LED column block, mixed with one of the row
const XA = new Int32Array(32), XB = new Int32Array(8);
for (let p = 0; p < 32; p++) XA[p] = Math.imul(p, 0x9e3779b1);
for (let q = 0; q < 8; q++) XB[q] = Math.imul(q, 0x7feb352d);
const GA = new Int32Array(32), GB = new Int32Array(8);

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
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

function newState() {
  return {
    primed: false, ahead: PRIME, acc: 0, scroll: 0,
    x: new Int32Array(CAP), y: new Int32Array(CAP), vx: new Int32Array(CAP), vy: new Int32Array(CAP),
    f: new Int32Array(CAP), mode: new Uint8Array(CAP), tgt: new Int32Array(CAP), xp: new Int32Array(CAP),
    yo: new Int32Array(CAP), xd: new Int32Array(CAP), tm: new Int32Array(CAP),
    sh: new Int32Array(CAP), sx: new Int32Array(CAP), sy: new Int32Array(CAP), sg: new Int32Array(CAP),
    occN: new Int32Array(CAP), occK: new Int32Array(CAP), claim: new Int32Array(CAP), idx: new Uint8Array(W * H),
    n: 0, left: 0, right: 0, xmin: 0, xmax: 0, ax: 0, ay: 16384, s2: 0, sdx: 0, sdy: 0, vroad: 0,
    cw: 0, xw: 0, wl: 0, gvx: 0, gvy: 0, gx: 0, gy: 0, hx: 0, hy: 0, contact: 0, lee: 1, pAtt: 0, attV: 0, attT: 0, nChase: 0, atk: 0, rel: 60,
  };
}

const clampX = (st, x) => (x < st.xmin ? st.xmin : x > st.xmax ? st.xmax : x);

// the shelter rider j's wake gives at (dx, dy) Q8 from it
function wake(st, dx, dy) {
  const al = (dx * st.ax + dy * st.ay) >> 14;
  if (al < 512 || al >= 6144) return 0;
  let pp = (dx * st.ay - dy * st.ax) >> 14;
  pp = pp < 0 ? -pp : pp;
  if (pp >= 640) return 0;
  return (ALONG[al >> 6] * PERP[pp >> 5]) >> 8;
}

// the lane a rider wanders in, and where it likes to sit along the bunch (the middle further up)
function setLane(st, i, x) {
  st.xp[i] = clampX(st, x);
  const c = (st.xmin + st.xmax) >> 1;
  const d = st.xp[i] > c ? st.xp[i] - c : c - st.xp[i];
  st.yo[i] = ((d * 3) >> 1) - 2560 + ((((i * 41) & 31) - 16) << 8);
}

function place(st) {
  // riders scattered over the middle of the panel, then pushed apart
  const span = st.xmax - st.xmin;
  for (let i = 0; i < st.n; i++) {
    st.mode[i] = RIDE;
    st.x[i] = st.xmin + (((rnd32() >>> 16) * span) >> 16);
    st.y[i] = ((rnd32() >>> 16) * 100 >> 8) - 12800;
    setLane(st, i, st.xmin + (((rnd32() >>> 16) * span) >> 16));
    st.f[i] = (rnd32() >>> 16) * 3 >> 2;
    st.tgt[i] = -1;
  }
  for (let k = 0; k < 8; k++) separate(st);
}

const rides = (m) => m === RIDE || m === DROP || m === ATTACK || m === CHASE || m === JOIN;
// whose wake a rider may take: the bunch takes anyone's but a dropping rider's, a chaser only the attack's
const provides = (m, mj) => (m === RIDE ? mj === RIDE || mj === CHASE || mj === ATTACK || mj === JOIN : mj === ATTACK || mj === CHASE);
// a spot nobody else sits in
const free = (st, i, j) => st.occN[j] === 0 || (st.occN[j] === 1 && st.occK[j] === i);

// riders keep apart: across if that is the smaller move and there is room, else the one behind brakes
function separate(st) {
  const x = st.x, y = st.y, mode = st.mode;
  for (let i = 0; i < CAP; i++) {
    if (!rides(mode[i])) continue;
    for (let j = i + 1; j < CAP; j++) {
      if (!rides(mode[j])) continue;
      const dx = x[j] - x[i], dy = y[j] - y[i];
      const adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
      if (adx >= SX || ady >= SY) continue;
      const ox = SX - adx, oy = SY - ady;
      // a dropping rider squeezes round the line it passes rather than shoving it
      const di = mode[i] === DROP, dj = mode[j] === DROP;
      if (di !== dj) {
        const d = di ? i : j, o = di ? j : i;
        const sgn = x[d] > x[o] ? 1 : x[d] < x[o] ? -1 : st.lee !== 0 ? st.lee : 1;
        const nx = clampX(st, x[d] + sgn * ox);
        if (nx - x[o] >= SX || x[o] - nx >= SX) {
          x[d] = nx;
          continue;
        }
      }
      if (ox * 5 < oy * 3) {
        const h = (ox + 1) >> 1;
        let xi, xj;
        if (dx >= 0) {
          xi = clampX(st, x[i] - h);
          xj = clampX(st, x[j] + h);
        } else {
          xi = clampX(st, x[i] + h);
          xj = clampX(st, x[j] - h);
        }
        const nd = xj - xi;
        if (nd >= SX || -nd >= SX) {
          x[i] = xi;
          x[j] = xj;
          continue;
        }
      }
      if (dy >= 0) {
        y[j] += oy;
        if (st.vy[j] < st.vy[i]) st.vy[j] = st.vy[i];
      } else {
        y[i] += oy;
        if (st.vy[i] < st.vy[j]) st.vy[i] = st.vy[j];
      }
    }
  }
}

function step(st) {
  const n = st.n, x = st.x, y = st.y, mode = st.mode, f = st.f, sh = st.sh;

  // a lane wanders; an attack may start
  {
    const r = rnd32();
    const i = r >>> 26;
    if (rides(mode[i])) setLane(st, i, st.xp[i] + ((((r >>> 8) & 255) - 128) << 2));
  }
  {
    const r = rnd32();
    if (st.atk <= 0 && (r >>> 16) < st.pAtt) {
      let a = r & 63;
      for (let k = 0; k < CAP; k++, a = (a + 1) & 63) if (mode[a] === RIDE && f[a] < 36000) break;
      if (mode[a] === RIDE && f[a] < 36000) {
        mode[a] = ATTACK;
        st.tm[a] = st.attT;
        st.atk = st.attT + 60;
        const c = (st.xmin + st.xmax) >> 1;
        st.xd[a] = clampX(st, x[a] + (x[a] < c ? 1024 : -1024));
        // the riders furthest up go after it
        for (let c2 = 0; c2 < st.nChase; c2++) {
          let b = -1;
          for (let k = 0; k < CAP; k++) if (mode[k] === RIDE && (b < 0 || y[k] < y[b])) b = k;
          if (b < 0) break;
          mode[b] = CHASE;
          st.tm[b] = st.attT + 45;
        }
      }
    }
    if (st.atk > 0) st.atk--;
  }

  // shelter: the wakes of every rider at every other
  for (let i = 0; i < CAP; i++) {
    sh[i] = 0;
    if (!rides(mode[i])) continue;
    let s = 0;
    for (let j = 0; j < CAP; j++) {
      if (j === i || !rides(mode[j])) continue;
      const dy = y[i] - y[j];
      if (dy < -6144 || dy > 6144) continue;
      s += wake(st, x[i] - x[j], dy);
    }
    sh[i] = s > 256 ? 256 : s;
  }

  // effort and fatigue; the tired drop back, the rested ride again, the spent attacker gives up
  for (let i = 0; i < CAP; i++) {
    const m = mode[i];
    if (!rides(m)) continue;
    const str = 200 + ((i * 37) & 127);
    let e = (((st.s2 * (256 - sh[i])) >> 8) * str) >> 7;
    if (st.vy[i] < 0) e -= st.vy[i] * 3;
    if (m === ATTACK) e += 180;
    let fi = m === DROP ? f[i] + (e >> 2) - 280 : f[i] + e - 80;
    fi = fi < 0 ? 0 : fi > 65535 ? 65535 : fi;
    f[i] = fi;
    if (m === RIDE && fi > FT) {
      mode[i] = DROP;
      let side = st.lee;
      if (side === 0) side = x[i] < (st.xmin + st.xmax) >> 1 ? 1 : -1;
      let xd = x[i] + side * 832;
      if (xd < st.xmin || xd > st.xmax) xd = x[i] - side * 832;
      st.xd[i] = clampX(st, xd);
    } else if (m === DROP && fi < FR) mode[i] = RIDE;
    else if (m === ATTACK || m === CHASE) {
      st.tm[i]--;
      if (st.tm[i] <= 0 || (m === ATTACK && fi >= 65000)) {
        if (m === ATTACK) {
          mode[i] = DROP;
          st.xd[i] = x[i];
        } else mode[i] = RIDE;
      }
    }
  }

  // the spot in each rider's wake, moved onto the road if it falls off it, and who holds it
  for (let j = 0; j < CAP; j++) {
    st.occN[j] = 0;
    st.occK[j] = -1;
    if (!rides(mode[j])) continue;
    const px = x[j] + st.sdx, py = y[j] + st.sdy;
    const cx = clampX(st, px);
    st.sx[j] = cx;
    st.sy[j] = py;
    st.sg[j] = cx === px ? 256 : wake(st, cx - x[j], py - y[j]);
    for (let k = 0; k < CAP; k++) {
      if (k === j || !rides(mode[k])) continue;
      const ex = x[k] - cx, ey = y[k] - py;
      if (ex > -640 && ex < 640 && ey > -1024 && ey < 1024) {
        if (st.occN[j] === 0) st.occK[j] = k;
        st.occN[j]++;
        if (st.occN[j] > 1) break;
      }
    }
  }

  // each rider picks where to go
  let cy = 0;
  let cn = 0;
  for (let i = 0; i < CAP; i++) {
    const m = mode[i];
    if (m === RIDE || m === DROP || m === ATTACK || m === CHASE) {
      cy += y[i] >> 4;
      cn++;
    }
  }
  const yc = cn > 0 ? ((cy / cn) | 0) << 4 : 0;
  // a spot a rider already heads for stays its own while it is free; then each picks again, in turn
  const claim = st.claim, tgt = st.tgt;
  for (let j = 0; j < CAP; j++) claim[j] = -1;
  for (let i = 0; i < CAP; i++) {
    const j = tgt[i];
    if (j < 0) continue;
    if ((mode[i] === RIDE || mode[i] === CHASE) && provides(mode[i], mode[j]) && free(st, i, j) && claim[j] < 0) claim[j] = i;
    else tgt[i] = -1;
  }
  for (let i = 0; i < CAP; i++) {
    const m = mode[i];
    if (!rides(m)) continue;
    let tx = x[i], ty = y[i], vxm = 28, vf = 52, vb = 60;
    if (m === RIDE || m === CHASE) {
      // staying put is worth the shelter here, a little less than a spot of its own
      let best = (st.s2 * sh[i] * 3) >> 10, bj = -1;
      const contact = m === CHASE ? 160 : st.contact;
      for (let j = 0; j < CAP; j++) {
        if (j === i || !provides(m, mode[j]) || tgt[j] === i) continue;
        if ((claim[j] >= 0 && claim[j] !== i) || !free(st, i, j)) continue;
        const ddx = st.sx[j] - x[i], ddy = st.sy[j] - y[i];
        if (ddy < -16384 || ddy > 16384) continue;
        const cost = ((ddx < 0 ? -ddx : ddx) * 8 + (ddy < 0 ? -ddy * (m === CHASE ? 2 : 8) : ddy * 2)) >> 8;
        let v = ((st.s2 * st.sg[j]) >> 8) + contact - cost;
        if (tgt[i] === j) v += 24;
        if (v > best) {
          best = v;
          bj = j;
        }
      }
      if (tgt[i] >= 0 && tgt[i] !== bj) claim[tgt[i]] = -1;
      if (bj >= 0) claim[bj] = i;
      tgt[i] = bj;
      if (bj >= 0) {
        tx = st.sx[bj];
        ty = st.sy[bj];
      } else if (sh[i] < 128) {
        tx = st.xp[i] + (((st.xw - st.xp[i]) * st.cw) >> 14);
        ty = y[i] + (((yc + st.yo[i] - y[i]) * st.wl) >> 8);
        // far ahead of the bunch with nobody to sit behind: ease off
        if (y[i] < yc - 10240) ty += 1024;
      }
      if (m === CHASE) {
        vxm = 36;
        vf = st.attV - 12;
      }
    } else if (m === DROP) {
      tx = st.xd[i];
      ty = y[i] + 4096;
      vxm = 20;
      vf = 0;
      vb = 40;
    } else if (m === ATTACK) {
      tx = st.xd[i];
      ty = y[i] - 10240;
      vxm = 40;
      vf = st.attV;
      vb = 20;
    } else {
      // JOIN: a returning group drifts back into view
      tx = st.xp[i];
      ty = y[i] + 4096;
      vxm = 24;
      vf = 0;
      vb = 48;
    }
    let dvx = (tx - x[i]) >> 3;
    dvx = dvx < -vxm ? -vxm : dvx > vxm ? vxm : dvx;
    let dvy = (ty - y[i]) >> 3;
    dvy = dvy < -vf ? -vf : dvy > vb ? vb : dvy;
    let ax = dvx - st.vx[i];
    ax = ax < -8 ? -8 : ax > 8 ? 8 : ax;
    let ay = dvy - st.vy[i];
    ay = ay < -12 ? -12 : ay > 12 ? 12 : ay;
    st.vx[i] += ax;
    st.vy[i] += ay;
    const nx = x[i] + st.vx[i];
    x[i] = clampX(st, nx);
    if (x[i] !== nx) st.vx[i] = 0;
    y[i] += st.vy[i];
    if (m !== JOIN && y[i] < YTOP) {
      y[i] = YTOP;
      if (st.vy[i] < 0) st.vy[i] = 0;
    }
  }

  separate(st);
  separate(st);

  // the camera follows the middle of the bunch, a little below the middle of the panel
  let dc = 0;
  if (cn > 0) dc = (yc - 1536) >> 4;
  for (let i = 0; i < CAP; i++) if (rides(mode[i])) y[i] -= dc;
  st.scroll = (st.scroll + st.vroad - dc) >>> 0;
  // gusts ride the air, which passes the camera along the wind the riders feel
  st.gx = (st.gx + st.gvx) >>> 0;
  st.gy = (st.gy + st.gvy - dc) >>> 0;
  st.hx = (st.hx + ((st.gvx * 5) >> 3)) >>> 0;
  st.hy = (st.hy + ((st.gvy * 5) >> 3) - dc) >>> 0;

  // off the bottom: wait for the group; a group comes back from the top
  for (let i = 0; i < CAP; i++) {
    const m = mode[i];
    if (m === JOIN && y[i] > -11264) mode[i] = RIDE;
    else if (m !== JOIN && rides(m) && y[i] > YOUT) mode[i] = WAIT;
  }
  st.rel--;
  if (st.rel <= 0) {
    let waiting = 0;
    for (let i = 0; i < CAP; i++) if (mode[i] === WAIT) waiting++;
    if (waiting > 0) {
      const span = st.xmax - st.xmin;
      const c = st.xmin + (((rnd32() >>> 16) * span) >> 16);
      let k = 0;
      for (let i = 0; i < CAP; i++) {
        if (mode[i] !== WAIT) continue;
        mode[i] = JOIN;
        const off = k & 1 ? -448 : 448;
        x[i] = clampX(st, c + off);
        y[i] = -(70 * 256) - (k >> 1) * 1408;
        st.vx[i] = 0;
        st.vy[i] = 40;
        f[i] = 12000 + ((k * 5000) & 32767);
        st.tgt[i] = -1;
        setLane(st, i, x[i]);
        k++;
      }
    }
    st.rel = 90 + (rnd32() >>> 24);
  }
}

// knobs to the race's constants
function setKnobs(st, kv) {
  const k1 = kv[0] < -2 ? -2 : kv[0] > 2 ? 2 : kv[0];
  const k2 = kv[1] < 24 ? 24 : kv[1] > 64 ? 64 : kv[1];
  const k3 = kv[2] < 20 ? 20 : kv[2] > 60 ? 60 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];

  // the wind: from the nose at -1, from the left at 0, from behind at 1; felt = real wind + the wind of riding
  const th = (256 + Math.round(k1 * 256)) & 1023;
  const ws = SIN[th], wc = SIN[(th + 256) & 1023];
  const ax = (1900 * ws) >> 14, ay = 2200 + ((1900 * wc) >> 14);
  st.gvx = (ax * 15) >> 7;
  st.gvy = (ay * 15) >> 7;
  const m2 = ax * ax + ay * ay;
  const mag = isqrt(m2);
  st.ax = ((ax << 14) / mag) | 0;
  st.ay = ((ay << 14) / mag) | 0;
  st.s2 = (m2 / 65664) | 0;
  st.s2 = st.s2 > 256 ? 256 : st.s2;
  // the spot just clear of a rider along its wake
  const aax = st.ax < 0 ? -st.ax : st.ax, aay = st.ay < 0 ? -st.ay : st.ay;
  let d = 1792;
  if (aax > 0) d = Math.min(d, (12582912 / aax) | 0);
  if (aay > 0) d = Math.min(d, (20971520 / aay) | 0);
  d += 64;
  st.sdx = (d * st.ax) >> 14;
  st.sdy = (d * st.ay) >> 14;
  st.lee = st.ax > 1500 ? 1 : st.ax < -1500 ? -1 : 0;
  st.contact = (st.s2 * 48) >> 8;
  let cw = (aax * st.s2) >> 6;
  st.cw = cw > 16384 ? 16384 : cw;
  const wl = 256 - st.s2 * 4;
  st.wl = wl < 0 ? 0 : wl;
  st.vroad = 200 + (((16384 - wc) * 120) >> 15);

  // the road
  const rw = Math.round(k3);
  st.left = 32 - (rw >> 1);
  st.right = st.left + rw - 1;
  st.xmin = (st.left + 3) << 8;
  st.xmax = (st.right - 2) << 8;
  st.xw = st.ax > 0 ? st.xmin : st.ax < 0 ? st.xmax : (st.xmin + st.xmax) >> 1;

  // attacks
  const sq = Math.round(k4 * 1024);
  st.pAtt = (sq * 600) >> 10;
  st.attV = 80 + ((sq * 140) >> 10);
  st.attT = 75 + ((sq * 45) >> 10);
  st.nChase = 1 + ((sq * 4) >> 10);

  // riders: the ones over the count leave, new ones wait for the next group
  const n = Math.round(k2);
  if (st.primed && n !== st.n) {
    for (let i = 0; i < CAP; i++) {
      if (i >= n) st.mode[i] = OFF;
      else if (st.mode[i] === OFF) st.mode[i] = WAIT;
    }
  }
  st.n = n;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 24, 20, 0.06];
  setKnobs(st, kv);
  for (let i = 0; i < CAP; i++) {
    if (st.x[i] < st.xmin) st.x[i] = st.xmin;
    if (st.x[i] > st.xmax) st.x[i] = st.xmax;
  }
  if (!st.primed) {
    st.primed = true;
    place(st);
  }
  // the 20 s run ahead, a quarter in each of the first four updates
  if (st.ahead > 0) {
    const k = st.ahead < PRIME_STEP ? st.ahead : PRIME_STEP;
    for (let j = 0; j < k; j++) step(st);
    st.ahead -= k;
  }
  let us = Math.round(dt * 1e6);
  us = us > 200000 ? 200000 : us;
  st.acc += us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const idx = st.idx;
  idx.fill(0);
  // shadows, then the riders over them: 1 is shadow, 2 + team * 4 + row a rider
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < CAP; i++) {
      if (!rides(st.mode[i])) continue;
      const px = (st.x[i] + 128) >> 8, py = 64 + ((st.y[i] + 128) >> 8);
      const ox = pass ? -1 : 0, oy = pass ? -2 : 0;
      for (let r = 0; r < 4; r++) {
        const yy = py + oy + r;
        if (yy < 0 || yy >= H) continue;
        const code = pass ? 2 + (i % 5) * 4 + r : 1;
        for (let c = 0; c < 2; c++) {
          const xx = px + ox + c;
          if (xx < 0 || xx >= W) continue;
          if (pass || idx[yy * W + xx] === 0) idx[yy * W + xx] = code;
        }
      }
    }

  const left = st.left, right = st.right, mid = (left + right) >> 1;
  const srow = st.scroll >>> 8;
  const g1x = st.gx >>> 8, g1y = st.gy >>> 8, g2x = st.hx >>> 8, g2y = st.hy >>> 8;
  for (let y = 0; y < H; y++) {
    const wr = (y - srow) & 0xffffff;
    const t1 = (((y - g1y) >> 1) & 63) << 6, t2 = (((y - g2y) >> 2) & 63) << 6;
    const crop = (wr & 7) < 4 ? -4 : 0;
    const dash = (wr & 31) < 12;
    const hb = Math.imul((wr >> 1) + 0x5bd1, 0x2c1b3c6d);
    const hc = Math.imul((wr >> 3) + 0x3a8f, 0x297a2d39);
    // grain: 2 LED blocks and fainter 8 LED patches
    for (let p = 0; p < 32; p++) GA[p] = ((Math.imul(hb ^ XA[p], 0x85ebca6b) >>> 29) - 4) << 1;
    for (let q = 0; q < 8; q++) GB[q] = ((Math.imul(hc ^ XB[q], 0xc2b2ae35) >>> 30) - 2) * 3;
    for (let x = 0; x < W; x++) {
      const k = idx[y * W + x];
      if (k > 1) {
        display.setPixel(x, y, BODY[k * 3], BODY[k * 3 + 1], BODY[k * 3 + 2]);
        continue;
      }
      const g = GA[x >> 1] + GB[x >> 3];
      if (x < left || x > right) {
        // the field: crop rows that pass with the road, and gusts that light it as they cross
        let gs = TILE[t1 + (((x - g1x) >> 1) & 63)] + TILE[t2 + ((((x - g2x) >> 2) + 23) & 63)] - 236;
        gs = gs < 0 ? 0 : gs > 255 ? 255 : gs;
        let r = 26 + crop + (g >> 1) + ((gs * 34) >> 8), gr = 42 + crop + (g >> 1) + ((gs * 46) >> 8), b = 32 + crop + ((gs * 18) >> 8);
        if (k === 1) {
          r = (r * 10) >> 4;
          gr = (gr * 10) >> 4;
          b = (b * 10) >> 4;
        }
        display.setPixel(x, y, r, gr, b);
        continue;
      }
      let C, gg = g;
      if (x <= left + 1 || x >= right - 1) {
        C = LINE;
        gg = g >> 1;
      } else if (dash && (x === mid || x === mid + 1)) C = DASH;
      else C = ASPH;
      let r = C[0] + gg, gr = C[1] + gg, b = C[2] + gg;
      if (k === 1) {
        r = (r * 7) >> 4;
        gr = (gr * 7) >> 4;
        b = (b * 7) >> 4;
      }
      display.setPixel(x, y, r, gr, b);
    }
  }
}
