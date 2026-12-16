// ===== Patternflow pattern =====
// Title:   Looping Mill
// Family:  loopmill
// Idea:    A red-hot billet is rolled back and forth through a row of roll stands, every stand squeezing it thinner and sending it on faster than it came in, so the slack between one stand and the next lies on the floor as a glowing loop that swells and shrinks as the stands' speeds drift apart and the looper chases them, while the steel itself streams through the standing loops and stretches its own scale and cold bands longer at every pass.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the looping (Belgian) rod mill, where the bar was turned by hand or by repeater guides from one stand into the next and the speed mismatch hung as loops on the floor; constant volume flow through tandem stands, area times speed the same at every stand; original, pattern round 554
// Round:   554
// ===============================
// @matrix 64x128
// @knobs Section=-1..1, Stands=0..4, Draft=-1..1, Surge=-1..1
//
// Knob 1: Section. The shape of the bar. At -1 a round rod out of a round billet, a thin bright cord that keeps its heat; at the opening, 0, the square and oval passes of a rod mill, so the bar is wide and soft after one stand and narrow and bright after the next; at 1 a strip out of a slab, a broad face that flips edge-on and back as it runs, and with that much face to lose heat from it loses four times the rod's heat by the last stand and comes out of it orange red, red with seven stands.
// Knob 2: Stands. How many stands the bar passes: three, four, five at the opening, six, seven. Each stand is one more pass across the floor and one more loop.
// Knob 3: Draft. How much each stand takes off. At -1 light drafts, under a tenth of the area at each stand, a heavy bar that leaves the last stand barely faster than it came; at the opening a quarter; at 1 two fifths, the bar thins to wire, grows long and the last passes race.
// Knob 4: Surge. How unevenly the mill runs. At -1 a mill in tune: the stands hold their speeds, a head biting barely checks them, and every loop hangs at the same size and nearly straight; at the opening the speeds wander a few percent and each bar's loops hang their own depth and lean; at 1 a mill out of tune, the speeds lurch, the loops balloon and collapse, fling sideways and run full, so the stand feeding a full loop waits.
//
// The picture. The floor of a mill seen from above, dark iron plates lit only by the steel. Passes run up and down the panel, a roll stand across the middle of each, and the bar turns between them through loops that lie at the top and the bottom of the floor. A billet comes out of the furnace at the top left, threads the passes one after another, the loops opening as each new stand bites, and its tail whips round the loops as it runs out at the far end. Then the next billet comes. No two come out at the same heat, size or length, and the crew lets each loop hang its own depth and fall its own way, up to eight LEDs to one side, so the line looks different with every bar.
//
// The flow. A bar has the same volume going through every stand, so where a stand has taken a quarter of its area the bar runs a third faster. Each stand's speed drifts on its own slow swings, drops for a moment when a head bites, and dips while a cold band in the bar (where it lay on the furnace skids) goes through its rolls; the difference between what one stand sends and the next takes goes into the loop between them. A looper on every loop speeds the stand after it up when its loop grows and slows it when the loop shrinks, a little late, so the loops breathe and a disturbance at one stand runs down the line. A loop that is full cannot take more, so the stand feeding it waits, and the wait runs back up the bar. When a head comes within eight LEDs of the tail ahead, the stand pushing it slows until the gap holds, and past the last stand the run-out rollers carry a bar off at half again the mill's pace, so two bars never touch. The scale on the bar and its cold bands are fixed to the steel, so they stream through the loops and come out of every stand stretched.
//
// Time. The mill runs 60 ticks a second. A billet is 180 to 360 LEDs of bar and takes 14 to 29 seconds through the first stand; the furnace lets the next one go one to three and a half seconds after the last tail has left it, so a billet comes every 15 to 32 seconds. Stand speeds swing on periods between 12 and 50 seconds, each loop's depth on one between 20 and 35, its sway on one between 3 and 7. The first update runs 25 seconds so the panel opens on a threaded mill.
//
// The device twin, looping-mill.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 16667; // the mill runs 60 ticks a second
const WARM = 1500; // ticks run before the first frame
const NSM = 7; // stands at most
const NPC = 3 * NSM + 1; // pieces of path at most
const NB = 3; // billets at once at most
const YT = 40, YB = 88, YS = 64; // the guide ends at the top and the bottom, and the stands' row
const XL = 8, XR = 56; // the first and the last pass
const YIN = -14, YOUT = 142; // where the bar comes from and goes off
const A0 = 4096; // a billet's area, Q12
const QB = 218453; // the volume the first stand takes in a tick, Q20 (12.5 LEDs a second of billet)
const VB = 360 << 20; // a billet, Q20
const GW = 32, GH = 64; // the light the steel throws on the floor, two LEDs a cell

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const idiv = (a, b) => (a / b) | 0;
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];

// the bar's cross-section seen from above: squared distance over squared radius in Q8 to brightness 0..255
const PROF = new Int32Array(512);
for (let q = 0; q < 512; q++) PROF[q] = q < 256 ? 255 - ((q * q) >> 9) : q < 400 ? 127 - (((q - 256) * 227) >> 8) : 0;
// a radius from an area, Q8 LEDs from Q12 >> 4: 0.6 LED for a wire to 1.6 for the billet
const RAD = new Int32Array(257);
for (let i = 0; i <= 256; i++) RAD[i] = 154 + ((256 * isqrt(i << 8)) >> 8);
// the steel's colour by heat, 650 to 1350 degrees over 0..255
const PAL = new Uint8Array(256 * 3);
{
  // degrees: 650 dull red, 800 red, 900 orange red, 1000 orange, 1100 amber, 1200 yellow, 1350 near white
  const K = [[0, 70, 4, 0], [55, 150, 18, 0], [91, 215, 52, 2], [128, 255, 102, 12], [164, 255, 150, 36], [201, 255, 196, 84], [255, 255, 236, 170]];
  for (let i = 0; i < 256; i++) {
    let k = 0;
    while (k < K.length - 2 && i > K[k + 1][0]) k++;
    const a = K[k], b = K[k + 1], t = idiv((i - a[0]) * 256, b[0] - a[0]);
    for (let c = 0; c < 3; c++) PAL[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * clamp(t, 0, 256)) >> 8);
  }
}
// how much light the steel throws at a heat, 0..64
const TI = new Int32Array(256);
for (let i = 0; i < 256; i++) TI[i] = (i * i) >> 10;
// the floor's light: a 7 x 7 bell over the half-resolution grid, Q8
const GK = new Int32Array(49), GKO = new Int32Array(49), GKW = new Int32Array(49);
let NGK = 0; // the taps that are not zero, as grid offsets and weights
for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
  const d = dx * dx + dy * dy;
  GK[(dy + 3) * 7 + dx + 3] = d > 10 ? 0 : (256 * (11 - d) * (11 - d)) / 121 | 0;
  if (d <= 10) { GKO[NGK] = dy * GW + dx; GKW[NGK] = GK[(dy + 3) * 7 + dx + 3]; NGK++; }
}
// the warm light on iron, from the floor's light 0..255
const FPAL = new Int32Array(256); // red, green and blue packed in one number
for (let i = 0; i < 256; i++) FPAL[i] = clamp(4 + ((i * 230) >> 8), 0, 255) | (clamp(4 + ((i * 96) >> 8), 0, 255) << 8) | (clamp(6 + ((i * 34) >> 8), 0, 255) << 16);
// scale on the bar, a smoothed random walk the steel carries with it
const NOISE = new Uint8Array(1024);
const PLATE = new Int32Array(32); // the iron plates' shades, drawn with the first random draws

function newState() {
  return {
    init: 0, acc: 0, k1: 0, k2: 512, k3: 0, k4: 15, ga: 256, n: 0, akey: -1,
    // the stands: area after each, Q12 (AR[0] is the billet), speeds' swing phases, the looper's push, Q16
    AR: new Int32Array(NSM + 1), PH1: new Uint32Array(NSM), PH2: new Uint32Array(NSM), CF: new Int32Array(NSM), QS: new Int32Array(NSM + 1),
    // the loops: slack, Q16 LEDs, the most it may be, Q8, and the sway phase
    LS: new Int32Array(NSM), LMAX: new Int32Array(NSM), LSW: new Uint32Array(NSM),
    // the path: kind (0 straight, 1 loop), x, start y, direction, length (Q8), area (Q12), volume at its start (Q20), loop index
    PK: new Int32Array(NPC), PX: new Int32Array(NPC), PY: new Int32Array(NPC), PD: new Int32Array(NPC), PL: new Int32Array(NPC),
    PA: new Int32Array(NPC), PS: new Int32Array(NPC + 1), PJ: new Int32Array(NPC), np: 0,
    SST: new Int32Array(NSM), // the volume at each stand
    // the billets: on, reference, size, heat, the two cold bands, the stand in control
    BON: new Int32Array(NB), BR: new Int32Array(NB), BV: new Int32Array(NB), BT: new Int32Array(NB), BS: new Int32Array(NB), BC1: new Int32Array(NB), BC2: new Int32Array(NB), BK: new Int32Array(NB), BM: new Int32Array(NB), IMP: new Int32Array(NSM), LF: new Int32Array(NSM), LL: new Int32Array(NSM), LOWN: new Int32Array(NSM), LPH: new Uint32Array(NSM), BID: new Int32Array(NB), ser: 0,
    gap: 0, door: 0, R0: 0, A1: 0,
    // a loop's shape this frame
    LE: new Int32Array(NSM), LA: new Int32Array(NSM), LB: new Int32Array(NSM), LW: new Int32Array(NSM), LK: new Int32Array(NSM), LC: new Int32Array(NSM), LIE: new Int32Array(NSM), LIC: new Int32Array(NSM),
    // the frame
    CORE: new Uint8Array(NPX), HEAT: new Uint8Array(NPX), GL: new Int32Array(GW * GH), REFL: new Uint16Array(NPX), HU: new Int32Array(3 * W),
  };
}

function tables() {
  // scale: a random walk, smoothed twice, stretched to 0..255
  const raw = new Int32Array(1024);
  let v = 0;
  for (let i = 0; i < 1024; i++) { v += (rnd32() >>> 24) - 128; v -= v >> 4; raw[i] = v; }
  let lo = 1 << 30, hi = -(1 << 30);
  const sm = new Int32Array(1024);
  for (let i = 0; i < 1024; i++) {
    sm[i] = (raw[(i + 1022) & 1023] + 2 * raw[(i + 1023) & 1023] + 3 * raw[i] + 2 * raw[(i + 1) & 1023] + raw[(i + 2) & 1023]) >> 3;
    if (sm[i] < lo) lo = sm[i];
    if (sm[i] > hi) hi = sm[i];
  }
  for (let i = 0; i < 1024; i++) NOISE[i] = idiv((sm[i] - lo) * 255, hi - lo + 1);
  // the floor: iron plates a quarter of the panel wide, each a little different
  for (let i = 0; i < 32; i++) PLATE[i] = 150 + (rnd32() >>> 26);
}

// the passes, loops and stands for n stands
function layout(s) {
  const n = s.n;
  const sp = idiv((XR - XL) << 8, n - 1); // Q8
  const r0 = sp >> 1;
  const a1 = ((r0 - 256) * 3) >> 2;
  s.A1 = a1 < 1280 ? a1 : 1280;
  for (let j = 0; j < n - 1; j++) {
    // the most slack a loop may hold: enough to hang 37 LEDs deep
    s.LMAX[j] = (((54 << 8) - r0 + ((201 * s.A1) >> 8)) * 462) >> 8;
    s.LS[j] = 0;
    s.LOWN[j] = 0;
  }
  // how much of the steel's light each LED of floor gives back: iron plates with dark seams and the raised diamonds of tread plate
  const REFL = s.REFL;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let f = PLATE[(((y + 6) >> 4) * 4 + (x >> 4)) & 31];
    if ((x & 15) === 0 || ((y + 6) & 15) === 0) f = 60;
    else if (((x + y) & 3) === 0 && ((x - y) & 7) === 0) f += 30;
    REFL[y * W + x] = f;
  }
  // the stands seen from above: the top roll across the pass, hiding the bar, its two edges catching the light, and a housing post each side
  const hw = (sp >> 9) - 1 > 3 ? 3 : (sp >> 9) - 1; // the roll's half width
  for (let j = 0; j < n; j++) {
    const xc = ((XL << 8) + j * sp + 128) >> 8;
    for (let y = YS - 4; y <= YS + 4; y++) for (let x = xc - hw - 1; x <= xc + hw + 1; x++) {
      if (x < 0 || x >= W) continue;
      const post = x === xc - hw - 1 || x === xc + hw + 1;
      const roll = !post && y >= YS - 2 && y <= YS + 2;
      if (!post && !roll) continue;
      REFL[y * W + x] = post ? 230 : y === YS - 2 || y === YS + 2 ? 620 : 300;
    }
  }
}

// the path from the furnace to the run-out, with the volume of bar it holds up to each piece
function path(s) {
  const n = s.n;
  const sp = idiv((XR - XL) << 8, n - 1);
  const r0 = sp >> 1;
  const C = (r0 * 804) >> 8; // half a turn, pi r0
  let p = 0;
  const add = (k, x, y, d, l, a, j) => { s.PK[p] = k; s.PX[p] = x; s.PY[p] = y; s.PD[p] = d; s.PL[p] = l; s.PA[p] = a; s.PJ[p] = j; p++; };
  add(0, XL << 8, YIN << 8, 1, (YT - YIN) << 8, s.AR[0], -1);
  for (let j = 0; j < n; j++) {
    const x = (XL << 8) + j * sp, down = (j & 1) === 0;
    add(0, x, (down ? YT : YB) << 8, down ? 1 : -1, (YS - YT) << 8, s.AR[j], -1);
    add(0, x, YS << 8, down ? 1 : -1, (YB - YS) << 8, s.AR[j + 1], -1);
    if (j < n - 1) add(1, x, (down ? YB : YT) << 8, down ? 1 : -1, C + (s.LS[j] >> 8), s.AR[j + 1], j);
    else add(0, x, (down ? YB : YT) << 8, down ? 1 : -1, down ? (YOUT - YB) << 8 : (YT - YIN) << 8, s.AR[j + 1], -1);
  }
  s.np = p;
  s.PS[0] = 0;
  for (let i = 0; i < p; i++) s.PS[i + 1] = s.PS[i] + s.PA[i] * s.PL[i];
  for (let j = 0; j < n; j++) s.SST[j] = s.PS[2 + 3 * j];
}

// the areas after each stand for the draft
function areas(s) {
  const key = s.k3 * 8 + s.n;
  if (key === s.akey) return false;
  s.akey = key;
  const keep = 65536 - 15729 - ((s.k3 * 10500) >> 8); // the area a stand leaves, Q16: 0.92 to 0.60
  s.AR[0] = A0;
  for (let j = 0; j < s.n; j++) s.AR[j + 1] = (s.AR[j] * keep) >> 16;
  return true;
}

function spawn(s) {
  for (let b = 0; b < NB; b++) {
    if (s.BON[b]) continue;
    s.BON[b] = 1;
    s.BID[b] = ++s.ser;
    s.BM[b] = 0;
    s.BV[b] = VB - rndi(180) * 1048576; // 180 to 360 LEDs
    s.BR[b] = s.BV[b];
    s.BT[b] = 185 + rndi(60); // 1160 to 1320 degrees
    s.BS[b] = 192 + rndi(115); // each billet rolled to its own size, 0.75 to 1.2 of the knob's
    s.BC1[b] = idiv(s.BV[b], 3) + (rnd32() >>> 10);
    s.BC2[b] = idiv(s.BV[b] * 2, 3) + (rnd32() >>> 10);
    s.door = 150;
    return;
  }
}

function reset(s) {
  s.BON.fill(0);
  s.BM.fill(0);
  s.IMP.fill(0);
  s.CF.fill(0);
  s.gap = 0;
  layout(s);
  areas(s);
  path(s);
  spawn(s);
}

// one tick of the mill
function tick(s) {
  const n = s.n;
  if (areas(s)) {
    // the draft changed: keep the steel at each billet's controlling stand where it is
    const old = new Int32Array(NSM);
    for (let j = 0; j < n; j++) old[j] = s.SST[j];
    path(s);
    for (let b = 0; b < NB; b++) if (s.BON[b]) { const k = s.BK[b] < n ? s.BK[b] : n - 1; s.BR[b] += old[k] - s.SST[k]; }
  }
  path(s);
  const SST = s.SST;
  // the looper's target and its grip, and how unevenly the mill runs
  const sl = 271, kp = 556, ga = s.ga;
  // which stands each billet is in
  const eng = new Int32Array(NB);
  for (let b = 0; b < NB; b++) {
    if (!s.BON[b]) continue;
    const lo = -s.BR[b], hi = s.BV[b] - s.BR[b];
    let m = 0, k = -1;
    for (let j = 0; j < n; j++) if (SST[j] >= lo && SST[j] <= hi) { m |= 1 << j; if (k < 0) k = j; }
    if (k < 0) k = hi < SST[0] ? 0 : n; // before the first stand the pusher feeds it at the first stand's pace; past the last, the run-out rollers carry it
    // a head entering a stand knocks its speed down for a moment
    const fresh = m & ~s.BM[b];
    for (let j = 0; j < n; j++) if ((fresh >> j) & 1) s.IMP[j] = -((6500 * ga) >> 8);
    s.BM[b] = m;
    eng[b] = m;
    s.BK[b] = k;
  }
  // the stands' speeds: their own swings, a dip for a cold band in the rolls, and the looper's push
  for (let j = 0; j < n; j++) {
    s.PH1[j] = (s.PH1[j] + 3600000 + j * 397000) >>> 0;
    s.PH2[j] = (s.PH2[j] + 1430000 + j * 151000) >>> 0;
    s.IMP[j] -= s.IMP[j] >> 7;
    let d = ((((sinq(s.PH1[j] >>> 22) * 2600 + sinq(s.PH2[j] >>> 22) * 2200) >> 14) * ga) >> 8) + s.IMP[j];
    for (let b = 0; b < NB; b++) {
      if (!((eng[b] >> j) & 1)) continue;
      const m = s.BR[b] + SST[j];
      const c1 = m - s.BC1[b], c2 = m - s.BC2[b];
      if ((c1 > -(3 << 20) && c1 < (3 << 20)) || (c2 > -(3 << 20) && c2 < (3 << 20))) d -= (5000 * ga) >> 8;
    }
    s.QS[j] = QB + (((QB >> 4) * (d + s.CF[j])) >> 12);
  }
  s.QS[n] = (QB * 3) >> 1;
  // the interlock: when a bar's head comes within 8 LEDs of billet of the tail ahead, the stand pushing that head slows until the gap holds
  for (let b = 0; b < NB; b++) {
    if (!s.BON[b]) continue;
    const head = s.BV[b] - s.BR[b];
    let gv = 1 << 30;
    for (let a = 0; a < NB; a++) if (a !== b && s.BON[a] && s.BR[a] < s.BR[b] && -s.BR[a] - head < gv) gv = -s.BR[a] - head;
    if (gv < 8 << 20) {
      const f = s.BM[b] ? 31 - Math.clz32(s.BM[b]) : s.BK[b];
      const q = s.QS[f] - (((8 << 20) - gv) >> 4);
      s.QS[f] = q < QB >> 1 ? QB >> 1 : q;
    }
  }
  // a full loop cannot take more: the stand feeding it waits for the one after, and that wait runs back up the bar
  for (let j = n - 2; j >= 0; j--) {
    let own = 0;
    for (let b = 0; b < NB; b++) if (s.BON[b] && ((eng[b] >> j) & 3) === 3) own = 1;
    if (!own) continue;
    const dq = (((s.LMAX[j] << 8) - s.LS[j]) >> 8) * s.AR[j + 1];
    if (s.QS[j] - s.QS[j + 1] > dq) s.QS[j] = s.QS[j + 1] + dq;
  }
  // the loops
  for (let j = 0; j < n - 1; j++) {
    let owner = -1;
    for (let b = 0; b < NB; b++) if (s.BON[b] && ((eng[b] >> j) & 3) === 3) owner = b;
    let target = 0;
    if (owner >= 0) {
      // a new bar in the loop: how much slack the crew lets this one hang, 0.4 to 1.6 of the mill's at the opening and all alike in a mill in tune, and which way it falls, up to eight LEDs either side at the opening
      if (s.LOWN[j] !== s.BID[owner]) { s.LOWN[j] = s.BID[owner]; s.LF[j] = 250 + (((rndi(300) - 150) * (ga < 256 ? ga : 256)) >> 8); s.LL[j] = rndi(4097) - 2048; }
      const l0 = s.LS[j] >> 8;
      s.LS[j] += idiv((s.QS[j] - s.QS[j + 1]) * 256, s.AR[j + 1]);
      s.LS[j] = clamp(s.LS[j], 0, s.LMAX[j] << 8);
      // a bar held by a stand past this loop keeps its place when the loop takes up or lets out slack
      const dv = s.AR[j + 1] * ((s.LS[j] >> 8) - l0);
      if (dv) for (let b = 0; b < NB; b++) if (s.BON[b] && s.BK[b] > j) s.BR[b] -= dv;
      // and the crew lets it out and takes it in again over half a minute or so
      const lb = (154 * ga) >> 8, lf = (s.LF[j] * (256 + ((sinq(s.LPH[j] >>> 22) * (lb < 230 ? lb : 230)) >> 14))) >> 8;
      let want = 512 + ((((sl * ((s.LMAX[j] * 218) >> 8)) >> 9) * lf) >> 8); // Q8
      if (want > s.LMAX[j] - 256) want = s.LMAX[j] - 256;
      // the looper pushes in proportion, and much harder when the loop is far off, so a new loop forms in a few seconds
      const err = (s.LS[j] >> 8) - want;
      target = ((kp * err) >> 8) + ((err * (err < 0 ? -err : err)) >> 12);
      target = clamp(target, -30000, 30000);
    } else {
      // an empty loop springs back to the guides; the steel past it keeps its place
      const i = 3 * j + 3;
      const lo = s.PS[i], hi = s.PS[i + 1];
      let empty = 1;
      for (let b = 0; b < NB; b++) if (s.BON[b] && -s.BR[b] < hi && s.BV[b] - s.BR[b] > lo) empty = 0;
      if (empty && s.LS[j]) {
        const dv = s.PA[i] * (s.LS[j] >> 8);
        for (let b = 0; b < NB; b++) if (s.BON[b] && -s.BR[b] >= hi) s.BR[b] += dv;
        s.LS[j] = 0;
      }
    }
    s.CF[j + 1] += (target - s.CF[j + 1]) >> 6;
    s.LSW[j] = (s.LSW[j] + 10226000 + j * 1700000) >>> 0;
    s.LPH[j] = (s.LPH[j] + 2050000 + j * 250000) >>> 0;
  }
  // the billets move with the stand that holds them
  for (let b = 0; b < NB; b++) {
    if (!s.BON[b]) continue;
    s.BR[b] -= s.QS[s.BK[b]];
    if (-s.BR[b] > s.PS[s.np]) s.BON[b] = 0;
  }
  // the next billet leaves the furnace a few seconds after the last one's tail
  let last = -1;
  for (let b = 0; b < NB; b++) if (s.BON[b] && (last < 0 || s.BR[b] > s.BR[last])) last = b;
  if (last < 0 || -s.BR[last] > 0) {
    if (s.gap === 0) s.gap = 60 + rndi(150);
    else if (--s.gap === 0) spawn(s);
  }
  if (s.door > 0) s.door--;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  // how unevenly the mill runs, Q8: a tenth of the opening's swings at -1, two and a half times at 1
  s.ga = s.k4 <= 15 ? 26 + idiv((s.k4 + 256) * 230, 271) : 256 + idiv((s.k4 - 15) * 384, 241);
  const n = 3 + ((s.k2 + 128) >> 8);
  if (!s.init) {
    s.init = 1;
    tables();
    for (let j = 0; j < NSM; j++) { s.PH1[j] = rnd32() >>> 0; s.PH2[j] = rnd32() >>> 0; s.LSW[j] = rnd32() >>> 0; s.LPH[j] = rnd32() >>> 0; }
    s.n = n;
    reset(s);
    for (let t = 0; t < WARM; t++) tick(s);
  } else if (n !== s.n) {
    s.n = n;
    s.akey = -1;
    reset(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// the loops' shapes for this frame: leg length, the turn's half width and depth, the sway, and two reciprocals
function shapes(s) {
  const n = s.n;
  const sp = idiv((XR - XL) << 8, n - 1);
  const r0 = sp >> 1;
  const C = (r0 * 804) >> 8;
  s.R0 = r0;
  for (let j = 0; j < n - 1; j++) {
    const l = s.LS[j] >> 8; // Q8
    // the turn widens as the legs grow, up to a quarter short of the next loop on its side and five LEDs at most
    const a1 = s.A1, wa = (l * 46) >> 8;
    const a = r0 + (wa < a1 ? wa : a1), b = r0 + (l >> 2);
    const arc = (804 * (a + b)) >> 9; // half an ellipse, pi (a + b) / 2
    s.LA[j] = a;
    s.LB[j] = b;
    s.LC[j] = arc;
    s.LE[j] = (C + l - arc) >> 1;
    if (s.LE[j] < 0) s.LE[j] = 0;
    // the loop's lean at its far end, full once it holds 16 LEDs, and a slow sway of up to two LEDs
    const sw = (idiv(l, 10) * s.ga) >> 8;
    let w = (sinq(s.LSW[j] >>> 22) * (sw < 512 ? sw : 512)) >> 14;
    w += (((s.LL[j] * s.ga) >> 8) * (l < 4096 ? l : 4096)) >> 12;
    // kept on the panel, clear of the loop two back on the same side, and off the bar coming down from the furnace or going out to the run-out
    const xc = (XL << 8) + j * sp + r0;
    let wlo = (2 << 8) - (xc - a), whi = (61 << 8) - (xc + a);
    const D = s.LE[j] + b;
    if (j >= 2) {
      // both sides lean in straight lines, so the two loops clear each other, three LEDs centre to centre, if they clear at the shorter one's depth
      const D2 = s.LE[j - 2] + s.LB[j - 2], dm = D < D2 ? D : D2;
      const X = (XL << 8) + (j - 2) * sp + r0 + s.LA[j - 2] + ((s.LK[j - 2] * dm) >> 8) + 768 - (xc - a);
      const e2 = idiv(X * D, dm);
      if (e2 > wlo) wlo = e2;
    }
    if (j === 1) { const e2 = (XL << 8) + 768 - (xc - a); if (e2 > wlo) wlo = e2; }
    if (j === n - 3) { const e2 = (XL << 8) + (n - 1) * sp - 640 - (xc + a); if (e2 < whi) whi = e2; }
    s.LW[j] = wlo > whi ? (wlo + whi) >> 1 : w < wlo ? wlo : w > whi ? whi : w;
    // the lean grows with the depth, so the legs run straight and slanted
    s.LK[j] = idiv(s.LW[j] << 8, D);
    s.LIE[j] = s.LE[j] > 0 ? idiv(65536, s.LE[j]) : 0;
    s.LIC[j] = idiv(512 << 14, arc);
  }
}

// a point of the path: piece i at u along it, Q8; sets PXo, PYo
let PXo = 0, PYo = 0;
function point(s, i, u) {
  if (s.PK[i] === 0) { PXo = s.PX[i]; PYo = s.PY[i] + s.PD[i] * u; return; }
  const j = s.PJ[i], sg = s.PD[i];
  const x0 = s.PX[i], y0 = s.PY[i];
  const e = s.LE[j], a = s.LA[j], b = s.LB[j], k = s.LK[j], C = s.LC[j];
  const r0 = s.R0;
  const xc = x0 + r0;
  if (u < e) {
    // the legs leave the guide straight and meet the turn straight, an S between
    const f = (u * s.LIE[j]) >> 8; // Q8
    const g = (f * f * (768 - 2 * f)) >> 16;
    PXo = x0 + (((r0 - a) * g) >> 8) + ((k * u) >> 8);
    PYo = y0 + sg * u;
  } else if (u < e + C) {
    const t = ((u - e) * s.LIC[j]) >> 14; // 0..512
    const dep = e + ((b * sinq(t)) >> 14);
    PXo = xc - ((a * cosq(t)) >> 14) + ((k * dep) >> 8);
    PYo = y0 + sg * dep;
  } else {
    const v = clamp(u - e - C, 0, e);
    const f = 256 - ((v * s.LIE[j]) >> 8);
    const g = (f * f * (768 - 2 * f)) >> 16;
    PXo = x0 + 2 * r0 + (((a - r0) * g) >> 8) + ((k * (e - v)) >> 8);
    PYo = y0 + sg * (e - v);
  }
}

// one dot of bar: core into CORE and HEAT by the brightest, light onto the floor grid
function dot(s, x, y, r, br, ht, glow, core) {
  const CORE = s.CORE, HEAT = s.HEAT;
  if (r < 150) r = 150;
  const r2 = (r * r) >> 8, lim = r2 + ((r2 * 9) >> 4);
  const inv = idiv(1 << 24, r2);
  const reach = (r * 320) >> 8; // the profile ends at a radius and a quarter
  let x0 = (x - reach + 128) >> 8, x1 = (x + reach - 128) >> 8, y0 = (y - reach + 128) >> 8, y1 = (y + reach - 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  if (!core) y1 = y0 - 1;
  for (let py = y0; py <= y1; py++) {
    const dy = (py << 8) + 128 - y;
    const dy2 = (dy * dy) >> 8;
    if (dy2 >= lim) continue;
    const row = py * W;
    for (let px = x0; px <= x1; px++) {
      const dx = (px << 8) + 128 - x;
      const d2 = ((dx * dx) >> 8) + dy2;
      if (d2 >= lim) continue;
      const q = (d2 * inv) >> 16;
      const v = (PROF[q] * br) >> 8;
      if (v > CORE[row + px]) { CORE[row + px] = v; HEAT[row + px] = ht; }
    }
  }
  if (glow) {
    const gx = x >> 9, gy = y >> 9;
    const g = (TI[ht] * br * 33) >> 10;
    const GL = s.GL;
    if (gx >= 3 && gx < GW - 3 && gy >= 3 && gy < GH - 3) {
      const base = gy * GW + gx;
      for (let t = 0; t < NGK; t++) GL[base + GKO[t]] += (g * GKW[t]) >> 8;
    } else {
      for (let dy = -3; dy <= 3; dy++) {
        const yy = gy + dy;
        if (yy < 0 || yy >= GH) continue;
        for (let dx = -3; dx <= 3; dx++) {
          const xx = gx + dx;
          if (xx < 0 || xx >= GW) continue;
          GL[yy * GW + xx] += (g * GK[(dy + 3) * 7 + dx + 3]) >> 8;
        }
      }
    }
  }
}

// the bar's look at a sample: its radius factor and brightness factor for the section, Q8
let SF = 256, SG = 256;
function section(k1, j, m) {
  // before the first stand: a round billet for rod, a square one at the opening, a broad slab for strip
  if (j === 0) { SF = 256 + ((k1 * 90) >> 8); SG = 256; return; }
  // round: a thin bright rod; oval and square: wide and soft after an odd stand, narrow and bright after an even one; flat: a strip that twists edge-on and back
  const ov = j === 0 ? 256 : (j & 1) ? 350 : 200, og = j === 0 ? 256 : (j & 1) ? 205 : 256;
  const c = cosq((m >> 14) & 1023);
  let ac = c < 0 ? -c : c; // Q14
  ac = ac > 10923 ? 16384 : (ac * 3) >> 1; // the face stays broad most of the turn and flips edge-on quickly
  const ff = 50 + ((ac * 370) >> 14), fg = 255 - ((ac * 80) >> 14);
  if (k1 <= 0) {
    const t = k1 + 256;
    SF = 210 + (((ov - 210) * t) >> 8);
    SG = 340 + (((og - 340) * t) >> 8);
  } else {
    SF = ov + (((ff - ov) * k1) >> 8);
    SG = og + (((fg - og) * k1) >> 8);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  path(s);
  shapes(s);
  const CORE = s.CORE, HEAT = s.HEAT, GL = s.GL;
  CORE.fill(0);
  GL.fill(0);
  const n = s.n;
  // a strip has more face to lose heat from than a rod: 4 to 20 heat steps a stand
  const CR = s.k1 <= 0 ? 1792 + ((s.k1 * 1024) >> 8) : 1792 + ((s.k1 * 3328) >> 8);
  // a crowded mill rolls thinner bar: 0.89 at seven stands, 1.33 at three
  const TS = idiv((idiv((XR - XL) << 8, n - 1) + (24 << 8)) << 8, 36 << 8);
  for (let b = 0; b < NB; b++) {
    if (!s.BON[b]) continue;
    const R = s.BR[b], V = s.BV[b];
    // the tail waits in the air while the head is rolled, so a bar is 55 degrees colder at its tail than at its head
    const rdk = idiv(20 << 16, V >> 12);
    const lo = -R, hi = V - R;
    for (let i = 0; i < s.np; i++) {
      const S0 = s.PS[i], S1 = s.PS[i + 1];
      if (S1 <= lo || S0 >= hi) continue;
      const A = s.PA[i];
      const ua = lo > S0 ? idiv(lo - S0, A) : 0;
      const ub = hi < S1 ? idiv(hi - S0, A) : s.PL[i];
      // the stand this piece comes after, for heat and section
      const j = i === 0 ? -1 : idiv(i - 1, 3) + ((i - 1) % 3 === 0 ? -1 : 0);
      const pass = j + 1; // stands passed
      const rad = (((RAD[A >> 4] * s.BS[b]) >> 8) * TS) >> 8;
      const cool = ((pass * CR) >> 8) + ((4096 - A) >> 8);
      // a dot every 0.6 to 1 LED, closer on thin bar, and floor light every 4 LEDs of path
      const step = clamp((rad * 230) >> 8, 154, 256);
      let u = idiv(ua + step - 1, step) * step;
      for (; u <= ub; u += step) {
        point(s, i, u);
        // a loop hanging past the panel's edge is not drawn, nor lights the floor
        if (PYo < -(4 << 8) || PYo > ((H + 4) << 8)) continue;
        const m = R + S0 + A * u; // the steel here, Q20 from the tail
        // scale on the surface
        const nz = m >> 21;
        const sc = NOISE[nz & 1023] + (((NOISE[(nz + 1) & 1023] - NOISE[nz & 1023]) * ((m >> 13) & 255)) >> 8);
        let br = 150 + ((sc * 105) >> 8);
        let ht = s.BT[b] - cool - ((((V - m) >> 12) * rdk) >> 16);
        if (sc < 80) { br -= ((80 - sc) * 5) >> 2; ht -= (80 - sc) >> 2; }
        // the cold bands, and the cooler crop at the head and the tail
        const c1 = m - s.BC1[b], c2 = m - s.BC2[b];
        const cb = (c1 < 0 ? -c1 : c1) < (c2 < 0 ? -c2 : c2) ? (c1 < 0 ? -c1 : c1) : (c2 < 0 ? -c2 : c2);
        if (cb < (3 << 20)) ht -= 26 - idiv((cb >> 17) * 26, 24);
        const tail = m, head = V - m;
        const end = tail < head ? tail : head;
        let rr = rad;
        if (end < (3 << 20)) { const f = end >> 12; ht -= (768 - f) >> 4; rr = (rr * (192 + (f >> 4))) >> 8; }
        section(s.k1, pass, m);
        rr = (rr * SF) >> 8;
        br = (br * SG) >> 8;
        // a broad face needs a dot only every second or third step, each no further than its radius from the last
        const k = idiv(rr, step);
        dot(s, PXo, PYo, rr, clamp(br, 0, 255), clamp(ht, 0, 255), idiv(u, 1024) !== idiv(u - step, 1024), k <= 1 || idiv(u, step) % k === 0);
      }
    }
  }
  // the furnace mouth at the top left, brighter while a billet comes out
  {
    const g = 900 + s.door * 18;
    const gx = XL >> 1;
    for (let dy = 0; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const xx = gx + dx;
      if (xx < 0 || xx >= GW) continue;
      GL[dy * GW + xx] += (g * GK[(dy + 3) * 7 + dx + 3]) >> 8;
    }
  }
  // the floor and the stands lit by the steel, the steel over them; the light is spread to full size a grid row at a time
  const REFL = s.REFL, HU = s.HU;
  const hrow = (k, o) => {
    const gr = k * GW;
    let left = GL[gr], cur = GL[gr];
    for (let gx = 0; gx < GW; gx++) {
      const right = gx + 1 < GW ? GL[gr + gx + 1] : cur;
      HU[o + 2 * gx] = 3 * cur + left;
      HU[o + 2 * gx + 1] = 3 * cur + right;
      left = cur;
      cur = right;
    }
  };
  // three rows of the grid at a time, the one above, this one and the one below
  let ra = 0, rb = W, rc = 2 * W;
  hrow(0, ra);
  hrow(0, rb);
  hrow(1, rc);
  for (let y = 0; y < H; y++) {
    const k = y >> 1;
    if (y > 1 && (y & 1) === 0) {
      const t = ra;
      ra = rb;
      rb = rc;
      rc = t;
      hrow(k + 1 < GH ? k + 1 : k, rc);
    }
    const o2 = (y & 1) ? rc : ra;
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = row + x;
      const rf = REFL[p];
      // iron plate takes the light by its texture, the housing a little more, the roll's bright edges most
      let q = ((3 * HU[rb + x] + HU[o2 + x]) * rf) >> 14;
      if (q > 255) q = 255;
      const fl = FPAL[q];
      let r = fl & 255, gg = (fl >> 8) & 255, bb = fl >> 16;
      const c = rf >= 300 ? 0 : CORE[p];
      if (c) {
        const h = HEAT[p] * 3;
        r += (PAL[h] * c) >> 8; gg += (PAL[h + 1] * c) >> 8; bb += (PAL[h + 2] * c) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, bb > 255 ? 255 : bb);
    }
  }
}
