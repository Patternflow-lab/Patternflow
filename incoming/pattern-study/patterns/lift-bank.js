// ===== Patternflow pattern =====
// Title:   Lift Bank
// Family:  liftbank
// Idea:    A tall building in cross-section, its 128 rows the floors, with a bank of lifts sliding in dark shafts and passengers coloured by where they are going waiting on every floor, so the dispatch rule you pick shows as convoys of cars in lockstep, evenly spread cars, cars in bands or cars with grouped loads.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: elevator group control (nearest car, collective selective, zoning and destination dispatch) and the bunching of buses and lifts on one route; the simulation and the drawing original, pattern round 353
// Round:   353
// ===============================
// @matrix 64x128
// @knobs Policy=0..4, Cars=1..6, Rush=0..1, Storeys=8..32
//
// Knob 1: Policy. The rule that sends cars to calls, one for each quarter of the range. 0 to 1, the opening, is nearest car: every car with room chases the closest floor with somebody waiting, so the cars bunch into a convoy that rides together. 1 to 2 is collective: each call goes to the car that would reach it soonest, the cars sweep up and down and park spread along the building when they have nothing to do. 2 to 3 is zoned: each car owns a band of floors, tinted in its shaft, and waits at the middle of it. 3 to 4 is destination: a passenger is handed a car at the door by where it is going, so a car carries riders whose floors lie close together, stops less often and waits at the lobby.
// Knob 2: Cars. How many cars run, from 1 at 1 to 6 at 6, 2 at the opening. The shafts spread across the width, so 2 cars stand far apart and 6 fill every shaft; a shaft with no car stays dark. A car taken away puts its riders back on the floor where it stands.
// Knob 3: Rush. The time of day. At 0, the opening, everyone comes in at the lobby and goes up; at 0.5 anyone goes from any floor to any other; at 1 everyone leaves for the lobby. In between the three are mixed, and how many arrive does not change.
// Knob 4: Storeys. How many floors the building has, 8 at 8, the opening, each 16 rows, down to 4 rows a floor at 32. The car shrinks with the floor, so a car is a floor tall less one row. Changing it builds a new building and runs a minute of traffic in it before the next frame, so it opens busy.
//
// The picture. A cross-section on a dark blue wall, each floor edged by a faint slab line and the lobby at the bottom a brighter band. Six shafts of eight LED each stand across the right of the panel, a dark lane with a rail on each side. A car is amber and six LED wide. The queues are on the left: a waiting passenger is a 2 by 2 LED dot in the colour of the floor it is going to, cool blue at the lobby through green and yellow to orange and magenta at the top, and a floor with somebody waiting has an orange call lamp and a warm tint along its strip that deepens as the queue grows. A car's riders are dots in the same colours, its doors are two LED at its left that open from amber to near white, and the shaft takes a soft glow from the car, tinted by the load it carries. Nothing on the panel is a letter or a number.
//
// The cars. A car's place is a whole number of 65536ths of a floor on a clock of 40 steps a second. It gains one notch of speed a step up to 32 notches, 32 rows a second, and brakes so that it stops on a floor exactly; a car already too fast to stop for a call that turned up late goes by it and comes back. The acceleration is 40 rows a second squared whatever the storeys, so a car crosses four times as many floors a second in a 32-storey building as in an 8-storey one. The doors take 8 steps to open, wait 6 steps for each rider and 16 after the last, and open again if somebody has joined the queue as they close.
//
// The crowd. With nobody waiting about 0.7 people a second come for each car, and the rate thins as the queues fill until it stops at 12 plus 2 a floor waiting in all. At most 16 wait on one floor. Each arrival draws its trip from the Rush traffic mix and takes its place at the back of the floor's queue. Every eighth step the dispatcher goes over the queues, gives each call to a car by the Policy and sets every moving car's next stop again.
//
// The device twin, lift-bank.h, draws the same frames: the model is whole numbers on the 40 steps a second clock, floors are 32-bit masks, the colour ramp is built at load by integer arithmetic, and every random number is one 32-bit draw, one a step and two more when somebody arrives, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const MAXC = 6;
const MAXS = 32;
const CAP = 8; // riders a car carries
const QMAX = 16; // waiting on one floor
const QB = 8; // a car's backlog under zoning and destination dispatch
const TICK_US = 25000;
const EPOCH = 8; // ticks between dispatch rounds
const PRE_TICKS = 2400; // 60 s of building before the first frame
const MAX_STEPS = 8;
const A_ROWS = 1638; // car acceleration, Q16 rows a tick squared (40 rows a second squared)
const NSPD = 32; // ticks of acceleration to full speed (32 rows a second)
const FU = 65536; // a floor, Q16
const DOOR_STEP = 32; // door travel a tick, of 256
const XCH_T = 6; // ticks between one rider and the next at the doors
const DWELL_T = 16; // ticks the doors wait after the last rider
const FLASH_T = 8;

const rnd32 = () => Math.floor(Math.random() * 4294967296);

const popc = (v) => {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
};
const highBit = (m) => 31 - Math.clz32(m);
const lowBit = (m) => 31 - Math.clz32(m & -m);
const above = (f) => (f >= 31 ? 0 : (~0 << (f + 1)) >>> 0); // floors above f
const below = (f) => (f <= 0 ? 0 : f >= 32 ? 0xffffffff : ((1 << f) - 1) >>> 0); // floors below f
const lowAbove = (m, f) => {
  const t = (m & above(f)) >>> 0;
  return t ? lowBit(t) : -1;
};
const highBelow = (m, f) => {
  const t = (m & below(f)) >>> 0;
  return t ? highBit(t) : -1;
};
const lowAtLeast = (m, f) => lowAbove(m, f - 1);
const highAtMost = (m, f) => highBelow(m, f + 1);

// destination colours, cool at the lobby to warm at the top: 256 steps of a ramp
const RAMP = new Uint8Array(256 * 3);
{
  const stops = [
    [0, 40, 110, 255],
    [64, 30, 215, 255],
    [118, 90, 255, 190],
    [160, 225, 250, 90],
    [208, 255, 150, 45],
    [255, 255, 50, 125],
  ];
  for (let i = 0; i < 256; i++) {
    let k = 0;
    while (k < stops.length - 2 && i > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    const t = (((i - a[0]) * 256) / (b[0] - a[0])) | 0;
    for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8);
  }
}

function newState() {
  return {
    ready: false, S: 0, C: 0, pol: -1, rush16: 0, dirty: false,
    a: 0, acc: 0, tick: 0, wcap: 0, thrBase: 0,
    slab: new Int32Array(MAXS + 1), zlo: new Uint8Array(MAXC), zhi: new Uint8Array(MAXC), rampIdx: new Uint8Array(MAXS), shaftOf: new Uint8Array(MAXC), zoneOf: new Uint8Array(MAXS), zpark: new Uint8Array(MAXC),
    qn: new Uint8Array(MAXS), qd: new Uint8Array(MAXS * QMAX), qc: new Int8Array(MAXS * QMAX),
    wait: 0, nArr: 0, nDel: 0, bk: new Int32Array(MAXC),
    pos: new Int32Array(MAXC), spd: new Uint8Array(MAXC), mdir: new Int8Array(MAXC), cdir: new Int8Array(MAXC),
    state: new Uint8Array(MAXC), tmr: new Int16Array(MAXC), dwell: new Int16Array(MAXC), doorp: new Int16Array(MAXC),
    tgt: new Int8Array(MAXC), load: new Uint8Array(MAXC), rid: new Uint8Array(MAXC * CAP), cc: new Uint32Array(MAXC),
    flash: new Uint8Array(MAXC),
    wmask: 0, m0: new Uint32Array(MAXC), mUp: new Uint32Array(MAXC), mDn: new Uint32Array(MAXC), mAny: new Uint32Array(MAXC),
    h1: new Int8Array(MAXS * 2),
    fb: new Uint8Array(W * H * 3),
  };
}

// ---- the building -----------------------------------------------------------------------------

function reset(st, S) {
  st.S = S;
  st.a = (A_ROWS * S) >> 7;
  for (let f = 0; f <= S; f++) st.slab[f] = ((f * 128) / S) | 0;
  for (let f = 0; f < S; f++) st.rampIdx[f] = ((f * 255) / (S - 1)) | 0;
  st.qn.fill(0);
  st.qc.fill(-1);
  st.wait = 0;
  st.nArr = 0;
  st.nDel = 0;
  st.bk.fill(0);
  st.h1.fill(-1);
  st.acc = 0;
  st.tick = 0;
  st.wcap = 12 + 2 * S;
  st.C = 0;
}

function zones(st) {
  const S = st.S, C = st.C;
  st.zoneOf[0] = 0;
  for (let f = 1; f < S; f++) st.zoneOf[f] = (((f - 1) * C) / (S - 1)) | 0;
  for (let k = 0; k < C; k++) {
    let lo = S, hi = 0;
    for (let f = 1; f < S; f++)
      if (st.zoneOf[f] === k) {
        if (f < lo) lo = f;
        if (f > hi) hi = f;
      }
    st.zpark[k] = (lo + hi) >> 1;
    st.zlo[k] = lo;
    st.zhi[k] = hi;
  }
}

function setCars(st, n, fresh) {
  const S = st.S;
  if (n < st.C) for (let c = n; c < st.C; c++) removeCar(st, c);
  for (let c = st.C; c < n; c++) {
    st.pos[c] = (fresh ? ((c * (S - 1)) / n) | 0 : 0) * FU;
    st.spd[c] = 0;
    st.mdir[c] = 0;
    st.cdir[c] = 0;
    st.state[c] = 0;
    st.tmr[c] = 0;
    st.dwell[c] = 0;
    st.doorp[c] = 0;
    st.tgt[c] = -1;
    st.load[c] = 0;
    st.cc[c] = 0;
    st.flash[c] = 0;
  }
  st.C = n;
  for (let c = 0; c < n; c++) st.shaftOf[c] = (((2 * c + 1) * 6) / (2 * n)) | 0;
  st.thrBase = n * 75161927; // 0.7 passengers a second a car, at 40 ticks a second
  zones(st);
  st.dirty = true;
}

// a car goes dark: its riders walk out where it stands, or back into the queue there
function removeCar(st, c) {
  const S = st.S;
  let f = (st.pos[c] + 32768) >> 16;
  if (f > S - 1) f = S - 1;
  for (let i = 0; i < st.load[c]; i++) {
    const d = st.rid[c * CAP + i];
    if (d === f || st.qn[f] >= QMAX) st.nDel++;
    else enqueue(st, f, d, -1);
  }
  st.load[c] = 0;
  st.cc[c] = 0;
  st.state[c] = 0;
  st.doorp[c] = 0;
  st.spd[c] = 0;
}

function enqueue(st, f, d, pc) {
  const i = st.qn[f]++;
  st.qd[f * QMAX + i] = d;
  st.qc[f * QMAX + i] = pc;
  st.wait++;
  if (pc >= 0) st.bk[pc]++;
}

// take the passenger at index i of floor f's queue out
function dequeue(st, f, i) {
  const base = f * QMAX;
  const pc = st.qc[base + i];
  if (pc >= 0) st.bk[pc]--;
  for (let j = i; j < st.qn[f] - 1; j++) {
    st.qd[base + j] = st.qd[base + j + 1];
    st.qc[base + j] = st.qc[base + j + 1];
  }
  st.qn[f]--;
  st.wait--;
}

// ---- who gets which car ------------------------------------------------------------------------

// destination dispatch: the car whose trip the new passenger fits, by where it stands, the floors it
// already serves and how many it is carrying; -1 when every car's backlog is full
function groupCar(st, o, d, force) {
  const S = st.S, C = st.C;
  const am = new Array(C).fill(0);
  for (let f = 0; f < S; f++)
    for (let i = 0; i < st.qn[f]; i++) {
      const pc = st.qc[f * QMAX + i];
      if (pc >= 0 && pc < C) am[pc] |= 1 << st.qd[f * QMAX + i];
    }
  let best = -1, bc = 0x7fffffff;
  for (let k = 0; k < C; k++) {
    if (!force && st.bk[k] >= QB) continue;
    const m = (am[k] | st.cc[k]) >>> 0;
    const dist = (Math.abs(((st.pos[k] + 128) >> 8) - (o << 8)) >> 8);
    let gap = (S / 3) | 0;
    if (m) {
      gap = 99;
      for (let b = 0; b < S; b++) if ((m >>> b) & 1) gap = Math.min(gap, Math.abs(b - d));
    }
    const cost = 2 * dist + 3 * gap + 4 * (st.load[k] + st.bk[k]) - ((m >>> d) & 1 ? 8 : 0);
    if (cost < bc) {
      bc = cost;
      best = k;
    }
  }
  return best;
}

function assignPax(st, o, d, force) {
  if (st.pol === 2) return st.zoneOf[o === 0 ? d : o];
  return groupCar(st, o, d, force);
}

// the time a car would take to get to a call at floor f (direction up: dirUp), Q8 floors
function eta1(st, c, f, dirUp) {
  const pf = (st.pos[c] + 128) >> 8;
  const fq = f << 8;
  const pen = st.load[c] >= CAP ? 6144 : 0;
  const m = (st.cc[c] | st.mUp[c] | st.mDn[c]) >>> 0;
  if (m === 0) return Math.abs(pf - fq) + pen;
  const topq = Math.max(highBit(m) << 8, pf);
  const botq = Math.min(lowBit(m) << 8, pf);
  let cd = st.cdir[c];
  if (cd === 0) cd = fq >= pf ? 1 : -1;
  let cost;
  const lo = Math.min(pf, fq) >> 8, hi = Math.max(pf, fq) >> 8;
  const between = popc((m & above(lo - 1) & below(hi + 1)) >>> 0);
  if (cd > 0) {
    if (dirUp) cost = fq >= pf ? fq - pf : topq - pf + (topq - Math.min(botq, fq)) + (fq - Math.min(botq, fq));
    else cost = fq <= topq ? topq - pf + (topq - fq) : fq - pf;
  } else {
    if (!dirUp) cost = fq <= pf ? pf - fq : pf - botq + (Math.max(topq, fq) - botq) + (Math.max(topq, fq) - fq);
    else cost = fq >= botq ? pf - botq + (fq - botq) : pf - fq;
  }
  return cost + between * 768 + pen + popc((st.mUp[c] | st.mDn[c]) >>> 0) * 640;
}

function dispatch(st) {
  const S = st.S, C = st.C, pol = st.pol;
  if (st.dirty) {
    st.dirty = false;
    st.h1.fill(-1);
    st.bk.fill(0);
    for (let f = 0; f < S; f++) for (let i = 0; i < st.qn[f]; i++) st.qc[f * QMAX + i] = -1;
  }
  st.wmask = 0;
  for (let f = 0; f < S; f++) if (st.qn[f] > 0) st.wmask = (st.wmask | (1 << f)) >>> 0;
  st.m0.fill(0);
  st.mUp.fill(0);
  st.mDn.fill(0);
  st.mAny.fill(0);
  if (pol === 0) {
    // no allocation: every car with room goes for the nearest floor with somebody waiting
    for (let c = 0; c < C; c++) if (st.load[c] < CAP) st.m0[c] = st.wmask;
  } else if (pol === 1) {
    for (let f = 0; f < S; f++) {
      let up = false, dn = false;
      for (let i = 0; i < st.qn[f]; i++) {
        if (st.qd[f * QMAX + i] > f) up = true;
        else dn = true;
      }
      for (let dir = 0; dir < 2; dir++) {
        const idx = f * 2 + dir;
        if (!(dir === 0 ? up : dn)) {
          st.h1[idx] = -1;
          continue;
        }
        let best = -1, bc = 0x7fffffff;
        for (let c = 0; c < C; c++) {
          const e = eta1(st, c, f, dir === 0);
          if (e < bc) {
            bc = e;
            best = c;
          }
        }
        const cur = st.h1[idx];
        if (cur >= 0 && cur < C && eta1(st, cur, f, dir === 0) <= bc + 512) best = cur;
        st.h1[idx] = best;
        if (dir === 0) st.mUp[best] |= 1 << f;
        else st.mDn[best] |= 1 << f;
      }
    }
  } else {
    for (let f = 0; f < S; f++)
      for (let i = 0; i < st.qn[f]; i++) {
        let pc = st.qc[f * QMAX + i];
        if (pc < 0 || pc >= C) {
          pc = assignPax(st, f, st.qd[f * QMAX + i], true);
          st.qc[f * QMAX + i] = pc;
          st.bk[pc]++;
        }
        st.mAny[pc] |= 1 << f;
      }
  }
  for (let c = 0; c < C; c++) {
    if (st.state[c] === 0) evalIdle(st, c);
    else if (st.state[c] === 1) retargetMoving(st, c);
  }
}

// ---- cars ---------------------------------------------------------------------------------------

// the floors a car's sweep up and sweep down stop at
function sweepMasks(st, c) {
  if (st.pol === 1) return [(st.cc[c] | st.mUp[c]) >>> 0, (st.cc[c] | st.mDn[c]) >>> 0, (st.cc[c] | st.mUp[c] | st.mDn[c]) >>> 0];
  const m = (st.cc[c] | st.mAny[c]) >>> 0;
  return [m, m, m];
}

// where an idle car at floor f goes next, or -1; settles the direction it commits to
function pickTarget(st, c, f) {
  if (st.pol === 0) {
    const m = (st.cc[c] | st.m0[c]) >>> 0;
    const u = lowAbove(m, f), d = highBelow(m, f);
    if (u < 0 && d < 0) return -1;
    if (u >= 0 && (d < 0 || u - f <= f - d)) return u;
    return d;
  }
  const [sU, sD, M] = sweepMasks(st, c);
  const cd = st.cdir[c];
  const u = lowAbove(sU, f), d = highBelow(sD, f);
  const tu = highBit0(M & above(f)), td = lowBit0(M & below(f));
  let want = cd;
  if (cd === 0) {
    if (u >= 0 && (d < 0 || u - f <= f - d)) want = 1;
    else if (d >= 0) want = -1;
    else want = tu >= 0 ? 1 : td >= 0 ? -1 : 0;
  }
  if (want >= 0) {
    if (u >= 0) {
      st.cdir[c] = 1;
      return u;
    }
    if (tu >= 0) {
      st.cdir[c] = 1;
      return tu;
    }
    if (d >= 0) {
      st.cdir[c] = -1;
      return d;
    }
    if (td >= 0) {
      st.cdir[c] = -1;
      return td;
    }
  } else {
    if (d >= 0) {
      st.cdir[c] = -1;
      return d;
    }
    if (td >= 0) {
      st.cdir[c] = -1;
      return td;
    }
    if (u >= 0) {
      st.cdir[c] = 1;
      return u;
    }
    if (tu >= 0) {
      st.cdir[c] = 1;
      return tu;
    }
  }
  st.cdir[c] = 0;
  return -1;
}
const highBit0 = (m) => ((m >>> 0) ? highBit(m >>> 0) : -1);
const lowBit0 = (m) => ((m >>> 0) ? lowBit(m >>> 0) : -1);

// a moving car's next stop: the nearest wanted floor it can still brake for, or the first floor it can
function retargetMoving(st, c) {
  const S = st.S, n = st.spd[c], md = st.mdir[c];
  const brake = (st.a * n * (n - 1)) >> 1;
  let fmin;
  if (md > 0) {
    fmin = (st.pos[c] + brake + 65535) >> 16;
    if (fmin > S - 1) fmin = S - 1;
  } else {
    fmin = (st.pos[c] - brake) >> 16;
    if (fmin < 0) fmin = 0;
  }
  let t;
  if (st.pol === 0) {
    const m = (st.cc[c] | st.m0[c]) >>> 0;
    t = md > 0 ? lowAtLeast(m, fmin) : highAtMost(m, fmin);
  } else {
    const [sU, sD, M] = sweepMasks(st, c);
    if (md > 0) {
      t = lowAtLeast(sU, fmin);
      if (t < 0) t = highBit0(M & ~below(fmin));
    } else {
      t = highAtMost(sD, fmin);
      if (t < 0) t = lowBit0(M & (below(fmin) | (1 << fmin)));
    }
  }
  st.tgt[c] = t >= 0 ? t : fmin;
}

// the floor an idle car with no work goes and waits at, or -1
function parkFloor(st, c) {
  if (st.pol === 2) return st.zpark[c];
  if (st.pol === 1) return ((c * (st.S - 1)) / st.C) | 0;
  if (st.pol === 3) return 0;
  return -1;
}

// does a car standing at floor f have a rider to put down or a passenger it may take
function hasAction(st, c, f) {
  if ((st.cc[c] >>> f) & 1) return true;
  return st.load[c] < CAP && nextBoard(st, c, f) >= 0;
}

// which way a car at floor f takes passengers: the way it is already going, or the way it turns
function boardDir(st, c, f) {
  const M = (st.cc[c] | st.mUp[c] | st.mDn[c]) >>> 0;
  const aU = (M & above(f)) !== 0, aD = (M & below(f)) !== 0;
  const cd = st.cdir[c];
  if (cd > 0 && aU) return 1;
  if (cd < 0 && aD) return -1;
  let wU = false, wD = false;
  for (let i = 0; i < st.qn[f]; i++) {
    if (st.qd[f * QMAX + i] > f) wU = true;
    else wD = true;
  }
  if (cd >= 0) {
    if (aU || wU) return 1;
    if (aD || wD) return -1;
  } else {
    if (aD || wD) return -1;
    if (aU || wU) return 1;
  }
  return 0;
}

// the first passenger at floor f this car may take, or -1
function nextBoard(st, c, f) {
  const n = st.qn[f];
  if (n === 0) return -1;
  if (st.pol === 0) return 0;
  if (st.pol === 1) {
    const bd = boardDir(st, c, f);
    for (let i = 0; i < n; i++) {
      const pd = st.qd[f * QMAX + i] > f ? 1 : -1;
      if (bd === 0 || pd === bd) return i;
    }
    return -1;
  }
  for (let i = 0; i < n; i++) if (st.qc[f * QMAX + i] === c) return i;
  return -1;
}

// one rider out, or else one passenger in
function exchange(st, c, f) {
  const base = c * CAP;
  if ((st.cc[c] >>> f) & 1) {
    let k = 0;
    while (st.rid[base + k] !== f) k++;
    for (let j = k; j < st.load[c] - 1; j++) st.rid[base + j] = st.rid[base + j + 1];
    st.load[c]--;
    st.nDel++;
    let still = false;
    for (let j = 0; j < st.load[c]; j++) if (st.rid[base + j] === f) still = true;
    if (!still) st.cc[c] = (st.cc[c] & ~(1 << f)) >>> 0;
    st.flash[c] = FLASH_T;
    return true;
  }
  if (st.load[c] < CAP) {
    const i = nextBoard(st, c, f);
    if (i >= 0) {
      const d = st.qd[f * QMAX + i];
      if (st.pol === 1 && st.cdir[c] === 0) st.cdir[c] = d > f ? 1 : -1;
      st.rid[base + st.load[c]++] = d;
      st.cc[c] = (st.cc[c] | (1 << d)) >>> 0;
      dequeue(st, f, i);
      st.flash[c] = FLASH_T;
      return true;
    }
  }
  return false;
}

// a car at rest: doors if somebody gets out or in, else on to its next stop
function evalIdle(st, c) {
  const f = st.pos[c] >> 16;
  if (hasAction(st, c, f)) {
    st.state[c] = 2;
    return;
  }
  let t = pickTarget(st, c, f);
  if (t < 0) {
    t = parkFloor(st, c);
    if (t === f) t = -1;
  }
  if (t < 0) return;
  st.state[c] = 1;
  st.tgt[c] = t;
  st.mdir[c] = t > f ? 1 : -1;
  st.spd[c] = 0;
}

function move(st, c) {
  const a = st.a, n = st.spd[c], md = st.mdir[c];
  const T = st.tgt[c] * FU;
  const rem = md > 0 ? T - st.pos[c] : st.pos[c] - T;
  let n2 = n + 1 > NSPD ? NSPD : n + 1;
  while (n2 > 0 && n2 >= n && ((a * n2 * (n2 + 1)) >> 1) > rem) n2--;
  if (n2 < 0) n2 = 0;
  const dist = n2 * a;
  if (n2 === 0 || dist >= rem) {
    st.pos[c] = T;
    st.spd[c] = 0;
    st.mdir[c] = 0;
    st.state[c] = 0;
    evalIdle(st, c);
  } else {
    st.pos[c] += md * dist;
    st.spd[c] = n2;
  }
}

function carStep(st, c) {
  if (st.flash[c] > 0) st.flash[c]--;
  const f = st.pos[c] >> 16;
  switch (st.state[c]) {
    case 1:
      move(st, c);
      break;
    case 2:
      st.doorp[c] += DOOR_STEP;
      if (st.doorp[c] >= 256) {
        st.doorp[c] = 256;
        st.state[c] = 3;
        st.tmr[c] = 0;
        st.dwell[c] = DWELL_T;
      }
      break;
    case 3:
      if (st.tmr[c] > 0) st.tmr[c]--;
      else if (exchange(st, c, f)) {
        st.tmr[c] = XCH_T;
        st.dwell[c] = DWELL_T;
      } else if (st.dwell[c] > 0) st.dwell[c]--;
      else st.state[c] = 4;
      break;
    case 4:
      if (st.load[c] < CAP && nextBoard(st, c, f) >= 0) {
        st.state[c] = 3;
        st.dwell[c] = DWELL_T;
        break;
      }
      st.doorp[c] -= DOOR_STEP;
      if (st.doorp[c] <= 0) {
        st.doorp[c] = 0;
        st.state[c] = 0;
        evalIdle(st, c);
      }
      break;
    default:
  }
}

// ---- the crowd ----------------------------------------------------------------------------------

function arrival(st) {
  const S = st.S;
  const r1 = rnd32();
  const thr = st.wait >= st.wcap ? 0 : Math.floor((st.thrBase * (st.wcap - st.wait)) / st.wcap);
  if (r1 >= thr) return;
  const r2 = rnd32();
  const r3 = rnd32();
  const rush = st.rush16;
  const pInter = rush <= 32768 ? 2 * rush : 2 * (65536 - rush);
  const cls = r2 >>> 16 < pInter ? 1 : rush <= 32768 ? 0 : 2;
  const x = ((r3 & 0xffff) * (S - 1)) >>> 16;
  let o, d;
  if (cls === 0) {
    o = 0;
    d = 1 + x;
  } else if (cls === 2) {
    o = 1 + x;
    d = 0;
  } else {
    o = (((r3 & 0xffff) * S) >>> 16);
    d = ((r3 >>> 16) * (S - 1)) >>> 16;
    if (d >= o) d++;
  }
  if (st.qn[o] >= QMAX) return;
  let pc = -1;
  if (st.pol >= 2) {
    pc = assignPax(st, o, d, false);
    if (pc < 0 || st.bk[pc] >= QB) return;
  }
  enqueue(st, o, d, pc);
  st.nArr++;
}

function tick(st) {
  arrival(st);
  if (st.tick % EPOCH === 0) dispatch(st);
  for (let c = 0; c < st.C; c++) carStep(st, c);
  st.tick++;
}

function retune(st, kv) {
  const pol = Math.max(0, Math.min(3, Math.floor(kv[0])));
  const C = Math.max(1, Math.min(MAXC, Math.floor(kv[1] + 0.5)));
  const rush = Math.max(0, Math.min(1, kv[2]));
  const S = Math.max(8, Math.min(MAXS, Math.floor(kv[3] + 0.5)));
  st.rush16 = Math.floor(rush * 65536);
  let fresh = false;
  if (S !== st.S) {
    reset(st, S);
    setCars(st, C, true);
    fresh = true;
  } else if (C !== st.C) setCars(st, C, false);
  if (pol !== st.pol) {
    st.pol = pol;
    st.dirty = true;
  }
  if (!st.ready || fresh) {
    st.ready = true;
    dispatch(st);
    for (let k = 0; k < PRE_TICKS; k++) tick(st);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  retune(st, kv);
  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= TICK_US && steps < MAX_STEPS) {
    st.acc -= TICK_US;
    tick(st);
    steps++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

// ---- the picture --------------------------------------------------------------------------------

const SH0 = 15; // first shaft's left rail
const PITCH = 8; // a shaft: rail, six LED of car, rail
const WALL = [11, 16, 36];
const LOBBY = [22, 28, 54];
const SLAB = [30, 38, 68];
const LANE = [4, 6, 13];
const RAIL = [18, 40, 68];
const TICK = [54, 100, 150];
const BODY = [214, 132, 28];
const BODY_HOT = [255, 190, 70];
const INTR = [112, 68, 13];
const DOOR = [170, 104, 20];
const OPEN = [255, 246, 212];

const put = (fb, x, y, r, g, b) => {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = (y * W + x) * 3;
  fb[p] = r;
  fb[p + 1] = g;
  fb[p + 2] = b;
};
// colour r, g, b over the LED with weight a of 256
const over = (fb, x, y, r, g, b, a) => {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = (y * W + x) * 3;
  fb[p] += ((r - fb[p]) * a) >> 8;
  fb[p + 1] += ((g - fb[p + 1]) * a) >> 8;
  fb[p + 2] += ((b - fb[p + 2]) * a) >> 8;
};
const plus = (fb, x, y, r, g, b) => {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = (y * W + x) * 3;
  fb[p] = Math.min(255, fb[p] + r);
  fb[p + 1] = Math.min(255, fb[p + 1] + g);
  fb[p + 2] = Math.min(255, fb[p + 2] + b);
};
// the dot a passenger or rider makes: 2 by 2 LED in the colour of its destination floor
const dot = (st, fb, x, y, d) => {
  const k = st.rampIdx[d] * 3;
  const r = RAMP[k], g = RAMP[k + 1], b = RAMP[k + 2];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) put(fb, x + i, y + j, r, g, b);
};

function drawBuilding(st, fb) {
  const S = st.S;
  const used = [false, false, false, false, false, false];
  for (let c = 0; c < st.C; c++) used[st.shaftOf[c]] = true;
  // wall, lobby, slabs
  for (let f = 0; f < S; f++) {
    for (let r = st.slab[f]; r < st.slab[f + 1]; r++) {
      const y = 127 - r;
      const wc = f === 0 ? LOBBY : WALL;
      const line = r === st.slab[f];
      for (let x = 0; x < W; x++) {
        if (line) put(fb, x, y, f === 0 ? 70 : SLAB[0], f === 0 ? 50 : SLAB[1], f === 0 ? 38 : SLAB[2]);
        else put(fb, x, y, wc[0], wc[1], wc[2]);
      }
    }
  }
  // shafts
  for (let j = 0; j < 6; j++) {
    const x0 = SH0 + PITCH * j;
    const k = used[j] ? 256 : 96;
    for (let f = 0; f < S; f++)
      for (let r = st.slab[f]; r < st.slab[f + 1]; r++) {
        const y = 127 - r;
        const tick = r === st.slab[f];
        for (let x = 1; x <= 6; x++) put(fb, x0 + x, y, LANE[0], LANE[1], LANE[2]);
        const rc = tick ? TICK : RAIL;
        for (const xr of [x0, x0 + 7]) over(fb, xr, y, rc[0], rc[1], rc[2], k);
      }
  }
  // zoned: each car's band of floors tinted in its shaft
  if (st.pol === 2)
    for (let c = 0; c < st.C; c++) {
      const x0 = SH0 + PITCH * st.shaftOf[c] + 1;
      const k = st.rampIdx[(st.zlo[c] + st.zhi[c]) >> 1] * 3;
      for (let r = st.slab[st.zlo[c]] + 1; r < st.slab[st.zhi[c] + 1]; r++)
        for (let col = 0; col < 6; col++) over(fb, x0 + col, 127 - r, RAMP[k], RAMP[k + 1], RAMP[k + 2], 40);
    }
  // the waiting strip
  for (let f = 0; f < S; f++) {
    const n = st.qn[f];
    const fh = st.slab[f + 1] - st.slab[f];
    const tint = Math.min(255, (n * 255) / QMAX) | 0;
    if (n > 0) {
      for (let r = st.slab[f] + 1; r < st.slab[f + 1]; r++)
        for (let x = 0; x < 12; x++) plus(fb, x, 127 - r, (tint * 70) >> 8, (tint * 26) >> 8, 0);
      // the call lamp
      const lh = fh >= 7 ? 3 : 2;
      for (let j = 0; j < lh; j++)
        for (let i = 0; i < 2; i++) put(fb, 12 + i, 127 - (st.slab[f] + 1 + j), 255, 150, 30);
    }
    const wide = fh >= 7;
    const ncol = wide ? 4 : 6;
    const rows = wide ? ((fh - 1) / 3) | 0 : 1;
    const slots = Math.min(n, ncol * rows);
    for (let s = 0; s < slots; s++) {
      const col = s % ncol, row = (s / ncol) | 0;
      const x = wide ? 10 - 3 * col : 10 - 2 * col;
      const r = st.slab[f] + 1 + 3 * row;
      dot(st, fb, x, 127 - (r + 1), st.qd[f * QMAX + s]);
    }
  }
}

function drawCar(st, fb, c) {
  const S = st.S;
  // between two ticks a moving car is carried on by its speed
  let pos = st.pos[c];
  if (st.state[c] === 1 && st.spd[c] > 0) {
    const ext = ((st.spd[c] * st.a * st.acc) / TICK_US) | 0;
    const T = st.tgt[c] * FU;
    pos += st.mdir[c] * ext;
    if (st.mdir[c] > 0 ? pos > T : pos < T) pos = T;
  }
  const i = pos >> 16, frac = pos & 0xffff;
  const r8 = st.slab[i] * 256 + (((st.slab[i + 1] - st.slab[i]) * 256 * frac) >> 16);
  const botQ = r8 + 256;
  const carH = Math.max(3, ((128 / S) | 0) - 1);
  const B = botQ >> 8, fr = botQ & 255;
  const x0 = SH0 + PITCH * st.shaftOf[c] + 1;
  const dp = st.doorp[c];
  const hot = st.flash[c] > 0;
  const bc = hot ? BODY_HOT : BODY;
  const ir0 = carH >= 5 ? 1 : 0, ir1 = carH >= 5 ? carH - 2 : carH - 2;
  const nrows = ir1 - ir0 + 1;
  const R = Math.max(1, ((nrows + 1) / 3) | 0);
  const ns = Math.min(CAP, 2 * R);
  const load = st.load[c];
  // the car lights its shaft: a soft glow above and below
  const G = Math.min(40, 12 + 2 * carH);
  let gr = 170, gg = 100, gb = 20;
  if (st.load[c] > 0) {
    let sr = 0, sg = 0, sb = 0;
    for (let q = 0; q < st.load[c]; q++) {
      const k = st.rampIdx[st.rid[c * CAP + q]] * 3;
      sr += RAMP[k];
      sg += RAMP[k + 1];
      sb += RAMP[k + 2];
    }
    const n = st.load[c], w = n * 20; // how far the glow takes the colour of the load, of 256
    gr += ((((sr / n) | 0) - gr) * w) >> 8;
    gg += ((((sg / n) | 0) - gg) * w) >> 8;
    gb += ((((sb / n) | 0) - gb) * w) >> 8;
  }
  for (let k = 1; k <= G; k++) {
    const t = G - k + 1;
    const a = (t * t * 150) / (G * G);
    for (const yy of [B - k, B + carH - 1 + k])
      for (let col = 0; col < 6; col++) over(fb, x0 + col, 127 - yy, gr, gg, gb, a | 0);
  }
  // a wake behind a car that is moving fast
  const wl = st.spd[c] >> 2;
  for (let k = 1; k <= wl; k++) {
    const y = 127 - (st.mdir[c] > 0 ? B - k : B + carH - 1 + k);
    const a = ((wl - k + 1) * 64) / (wl + 1);
    for (let col = 0; col < 6; col++) over(fb, x0 + col, y, 190, 112, 22, a | 0);
  }
  for (let j = 0; j <= carH; j++) {
    const cov = j === 0 ? 256 - fr : j === carH ? fr : 256;
    if (cov <= 0) continue;
    const br = Math.min(j, carH - 1);
    const y = 127 - (B + j);
    const frame = carH >= 5 ? br === 0 || br === carH - 1 : br === carH - 1;
    for (let col = 0; col < 6; col++) {
      let r, g, b;
      if (frame) [r, g, b] = bc;
      else if (col < 2) {
        r = DOOR[0] + (((OPEN[0] - DOOR[0]) * dp) >> 8);
        g = DOOR[1] + (((OPEN[1] - DOOR[1]) * dp) >> 8);
        b = DOOR[2] + (((OPEN[2] - DOOR[2]) * dp) >> 8);
      } else {
        r = INTR[0];
        g = INTR[1];
        b = INTR[2];
        // the dots of the riders: two columns, rows from the floor up
        const rel = br - ir0;
        if (rel >= 0 && rel % 3 < 2 && ((rel / 3) | 0) < R) {
          const s = (((rel / 3) | 0) << 1) | (col >= 4 ? 1 : 0);
          const idx = ((s * CAP) / (2 * R)) | 0;
          if (s < ns && idx < load) {
            const k = st.rampIdx[st.rid[c * CAP + idx]] * 3;
            r = RAMP[k];
            g = RAMP[k + 1];
            b = RAMP[k + 2];
          }
        }
      }
      over(fb, x0 + col, y, r, g, b, cov);
    }
  }
  // light from the open doors on the rail beside the car
  if (dp > 0)
    for (let j = 1; j < carH - 1; j++) plus(fb, x0 - 1, 127 - (B + j), (dp * 70) >> 8, (dp * 56) >> 8, (dp * 28) >> 8);
}

function drawIdleShafts(st, fb) {
  const used = [false, false, false, false, false, false];
  for (let c = 0; c < st.C; c++) used[st.shaftOf[c]] = true;
  const carH = Math.max(3, ((128 / st.S) | 0) - 1);
  for (let j = 0; j < 6; j++) {
    if (used[j]) continue;
    for (let q = 0; q < carH; q++)
      for (let col = 1; col <= 6; col++) put(fb, SH0 + PITCH * j + col, 127 - (1 + q), 34, 22, 9);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  drawBuilding(st, fb);
  drawIdleShafts(st, fb);
  for (let c = 0; c < st.C; c++) drawCar(st, fb, c);
  for (let y = 0; y < H; y++) {
    const p = y * W * 3;
    for (let x = 0; x < W; x++) display.setPixel(x, y, fb[p + x * 3], fb[p + x * 3 + 1], fb[p + x * 3 + 2]);
  }
}
