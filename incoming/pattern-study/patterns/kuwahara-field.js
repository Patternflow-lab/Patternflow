// ===== Patternflow pattern =====
// Title:   Kuwahara Field
// Family:  imagefilter
// Idea:    A drifting field of soft coloured light, big overlapping translucent discs and bands over a slow wash, is run through the anisotropic Kuwahara filter and lit by two wandering pools of light, so the panel shows it painted in oil: flat regions of ochre, rose, ultramarine and teal with crisp curved edges laid along the light's own contours, bright where the lamp falls and dropping through twilight to shade, and as the field moves the painted shapes swim, split and merge.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Kuwahara filter (Kuwahara, Hachimura, Eiho and Kinoshita, 1976, from memory), its generalised form with weighted overlapping sectors and the anisotropic form that bends them along the structure tensor (Kyprianidis, Kang and Doellner, 2009 and 2010, from memory), structure tensor of a colour image (Di Zenzo, 1986, from memory), original drawing, pattern round 288
// Round:   288
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Brush=0.5..4, Edge=-1..1, Light=-1..1
//
// Knob 1: Hue. Turns all four paints round the colour wheel together. At 0 the paints are ochre, rose, ultramarine and teal.
// Knob 2: Brush. 0.5 to 4, opening at 2. The radius of the filter, 3.6 LEDs at 0.5, 7.2 at the opening and 12 at 4. Small, the paint breaks into many dabs of 4 to 8 LEDs; large, a few big flat shapes and the small discs of light are painted out.
// Knob 3: Edge. -1 to 1, opening at 0. How hard the filter chooses between its eight sectors, and how far it stretches them along the contours. At -1 the sectors are blended almost evenly (q about 0.3) and the edges go soft and watery; at the opening q is 10 for a small brush and about 26 at the opening's radius, and the edges are crisp; at 1 q is 40 or more, the quietest sector takes everything and the sectors are up to 2.3 times the radius long along a contour and 2.3 times thinner across it.
// Knob 4: Light. -1 to 1, opening at 0.06. The scale and the pace of the picture the painter works from. At -1 its discs and bands are 1.7 times larger and drift at 0.4 of the opening's pace, so a few huge shapes fill the panel; at 1 they are 0.58 times the size and drift 2.1 times faster, and many small shapes crowd it. The two pools of light that fall on the painting keep their size.
//
// The model. The input is a picture on the 64 x 128 grid, the "photograph" the painter works from; it is never shown. The filter is the generalised, anisotropic Kuwahara filter. Sobel gradients of the three colour channels are summed into a structure tensor (Di Zenzo) and smoothed with a Gaussian of sigma 2 LEDs. Its eigenvectors give, at every LED, the direction of the contour (across the strongest gradient) and the anisotropy A = (l1 - l2) / (l1 + l2), 0 where the colour is flat and 1 on a straight edge. Round each LED sits an ellipse of semi-axes r (1 + g A) along the contour and r / (1 + g A) across it, r the brush radius. It is cut into eight sectors of 45 degrees. Each sector is sampled at seven points (the LED itself and six on three rings), Gaussian-weighted, and gives a mean colour and a variance, the sum of the three channel variances. The output is the mean of the eight sector means, each weighted by (1 + variance / v0)^(-q / 2): a sector that lies in one flat colour wins over a sector that straddles an edge, and the bigger q is the more completely it wins. So an edge is not blurred: the LEDs on each side take the mean of their own side, and the result is flat colour with crisp edges that follow the structure. A straight ramp of colour is a fixed point of the filter, which is why a smooth picture does not become paint by itself; the flatness comes from where the colour curves, from the texture the strokes are made of and from the steepness of the palette.
// What is in the input. A number s over the panel is the sum of a slow wash of three plane waves (wavelength 60 to 130 LEDs), eight waves of the middle scale (8 to 20 LEDs), a grain of six waves (5 to 10 LEDs), twenty-four soft discs and three soft bands. Seven discs are large (radius 11 to 25), eight of middle size (6 to 11) and nine small (2.5 to 5.5); each orbits on two sines with unrelated periods of 30 to 125 s, breathes in radius and adds or takes away 0.14 to 0.4 of s. The sum is folded into 0..1 like a ball bouncing between two walls and looked up in a palette of four paints, ochre, rose, ultramarine and teal, with the hue running the short way round between neighbours, so what lies between two of them is a clean colour and not a grey. The palette holds each paint for 84 percent of its stretch and changes in 16 percent, so the input is made of flat colours with steep edges the way a photograph of a painted wall would be. Three of the middle discs are strokes of cream light, ellipses 3.6 times longer than wide turning slowly, that mix the colour under them more than half way to off-white where the lamp falls.
// The lamp. Two pools of light, ellipses of 12 to 17 by 20 to 28 LEDs with a wobbling edge, wander over the picture on their own slow orbits. Where a pool falls the paint is shown as it is, round it in a ring about as wide as the pool is across the paint is half lit, and outside it is in shade. Each step is about one LED wide, so the lamp cuts the picture into three flat planes of tone the way a painter blocks in values, and the filter draws their edges as it draws any other. The mean of the brightest channel has to stay under 120 of 255 (the panel's power budget), and a whole panel of bright flat paint is about 230, so only a fifth of the panel is shown at full value; the measured mean is about 105. A dimmed ochre is a brown, so the paint does not just dim: in the half-lit ring its hue slips 35 degrees toward blue-violet and in shade 60 degrees, which turns a dimmed ochre into a crimson and then a wine.
// Not in the model: the whole input, which is made for the eye and not a photograph, with its palette, the fold and the cream strokes; the lamp and its three tones, which are only there to keep the mean brightness inside the power budget and to give the painting a light to be painted by; the waves of the middle scale and the grain, put in so the filter has texture to turn into dabs; the weights taken against the best sector (an exponent table) so that a large q cannot underflow; q growing with the square of r / 4.5 past a radius of 4.5, because the same q leaves a wide sector, which sees more of everything, with soft smears at the edges; a copy of the input blurred by one LED (two past a radius of 8) that the samples read from, so they stand for the area they sit in; the structure tensor recomputed every second frame; nearest-LED samples and seven of them; the ellipse axes set by g = 0.1 + 1.2 (K3 + 1) / 2; a last pass that paints over any LED that differs from seven or eight of its eight neighbours with the colour of the neighbour nearest the others, so a dab of one LED does not survive; the hue turn of the paints; the zoom and the pace of Knob 4, which scale the same input.

const W = 64, H = 128;
const { floor, exp, log, sin, cos, sqrt, min, max, abs, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const mx = (a, b, t) => a + (b - a) * t;

const PAD = 30;                  // the filter reaches 2.3 x 12 = 28 LEDs at most
const PW = W + 2 * PAD, PH = H + 2 * PAD;
const NS = 8;                    // sectors
const NP = 7;                    // samples a sector: the centre, then six on three rings
const ND = 24;                   // discs of light
const NB = 3;                    // bands of light
const NL = 3;                    // waves of the slow wash
const NG = 6;                    // waves of the grain
const NM = 8;                    // waves of the middle scale

// the paint, as hue in degrees, saturation and value: ochre, teal, ultramarine, rose. The firmware raises saturation
// 1.62 times on the panel, so these are the paints before that.
const PAINT = [[44, 0.76, 0.96], [338, 0.58, 1.0], [230, 0.80, 0.92], [178, 0.82, 0.86]];
const PLUT = 512;
const CREAM = [1.0, 0.95, 0.84];
// The paint seen lit, half lit and in shade: how far the hue slips toward SHADE_HUE, how much saturation is added, and the value
// it is multiplied by. The panel's mean brightness has to stay under 120 of 255, so most of the panel is half lit or in shade.
const TONE = [[0, 0, 1.0], [35, 0.10, 0.62], [60, 0.12, 0.34]];
const SHADE_HUE = 255;

function hsv(h, s, v, o, i) {
  h = ((h % 360) + 360) % 360 / 60;
  const k = floor(h), f = h - k, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  let r, g, b;
  switch (k) { case 0: r = v; g = t; b = p; break; case 1: r = q; g = v; b = p; break; case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break; case 4: r = t; g = p; b = v; break; default: r = v; g = p; b = q; }
  o[i] = r; o[i + 1] = g; o[i + 2] = b;
}

// the four paints turned by hueTurn of a circle, and the run from one to the next: hue by the short way round, saturation
// and value straight, so what lies between two paints is a clean colour and not a grey (RGB mixing of two paints a third of
// the wheel apart gives olive and brown at some hue turns)
function buildPalette(lut, hueTurn, tone) {
  const n = PAINT.length - 1, T = TONE[tone];
  for (let i = 0; i < PLUT; i++) {
    const u = cl(i / (PLUT - 1) * (n + 0.84) - 0.42, 0, n - 1e-6), k = floor(u), f = cl((u - k - 0.42) / 0.16, 0, 1), e = f * f * (3 - 2 * f);
    const A = PAINT[k], B = PAINT[k + 1];
    let dh = B[0] - A[0];
    if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
    let h = A[0] + dh * e + hueTurn * 360;
    // in the shade the hue slips toward blue-violet, so a dimmed ochre is a wine and not a brown
    let ds = (SHADE_HUE + hueTurn * 0 - h) % 360;
    if (ds > 180) ds -= 360; else if (ds < -180) ds += 360;
    h += (ds < 0 ? -1 : 1) * min(abs(ds), T[0]);
    hsv(h, min(1, mx(A[1], B[1], e) + T[1]), mx(A[2], B[2], e) * T[2], lut, i * 3);
  }
}

// exp(-d) in sixteenths, for the weights of the eight sectors relative to the best of them
const S_EX = new Float32Array(1025);
for (let i = 0; i <= 1024; i++) S_EX[i] = exp(-i / 16);

function rnd(a, b) { return a + (b - a) * Math.random(); }

export function setup(params) {
  const discs = [];
  for (let i = 0; i < ND; i++) {
    discs.push({
      x0: rnd(6, 58), y0: rnd(10, 118),
      ax: rnd(6, 20), fx: rnd(0.05, 0.14) * (Math.random() < 0.5 ? -1 : 1), px: rnd(0, TAU),
      bx: rnd(3, 9), gx: rnd(0.11, 0.21), qx: rnd(0, TAU),
      ay: rnd(10, 34), fy: rnd(0.04, 0.12) * (Math.random() < 0.5 ? -1 : 1), py: rnd(0, TAU),
      by: rnd(4, 14), gy: rnd(0.09, 0.19), qy: rnd(0, TAU),
      r0: rnd(11, 25), ar: rnd(0.12, 0.25), fr: rnd(0.04, 0.11), pr: rnd(0, TAU),
      soft: rnd(2.5, 5.5), amp: (Math.random() < 0.5 ? -1 : 1) * rnd(0.14, 0.26),
    });
    // seven large ones, eight of middle size, five small: the brush decides how many of the small ones the painter keeps
    const D = discs[i];
    if (i >= 15) { D.r0 = rnd(2.5, 5.5); D.soft = rnd(1.0, 1.8); D.amp *= 1.5; D.ar = 0.15; D.ax *= 0.5; D.ay *= 0.5; }
    else if (i >= 7) { D.r0 = rnd(6, 11); D.soft = rnd(1.6, 3); D.amp *= 1.2; D.ar = 0.2; }
    D.cream = i === 8 || i === 11 || i === 13;
  }
  // two pools of light that wander over the picture, each a Gaussian wider than it is tall in LEDs-by-LEDs terms
  const pools = [];
  for (let i = 0; i < 2; i++) pools.push({ x0: rnd(22, 42), ax: rnd(10, 20), fx: rnd(0.04, 0.09), px: rnd(0, TAU), gx: rnd(0.1, 0.17), qx: rnd(0, TAU), bx: rnd(3, 7), y0: i ? rnd(80, 100) : rnd(28, 48), ay: rnd(14, 26), fy: rnd(0.03, 0.07), py: rnd(0, TAU), gy: rnd(0.08, 0.14), qy: rnd(0, TAU), by: rnd(5, 12), sx: rnd(12, 17), sy: rnd(20, 28) });
  const bands = [];
  for (let i = 0; i < NB; i++) {
    const th = rnd(0, PI);
    bands.push({ nx: cos(th), ny: sin(th), c0: rnd(-20, 20), ac: rnd(18, 42), fc: rnd(0.03, 0.09), pc: rnd(0, TAU), sg: rnd(5, 9), amp: (Math.random() < 0.5 ? -1 : 1) * rnd(0.2, 0.32) });
  }
  const mk = (n, lo, hi, flo, fhi, amp, zoomed) => {
    const w = [];
    for (let i = 0; i < n; i++) {
      const th = rnd(0, TAU), lam = rnd(lo, hi);
      w.push({ kx: TAU / lam * cos(th), ky: TAU / lam * sin(th), om: rnd(flo, fhi) * (Math.random() < 0.5 ? -1 : 1), ph: rnd(0, TAU), amp, zoomed });
    }
    return w;
  };
  // a Gaussian kernel to smooth the structure tensor, sigma 2
  const gk = new Float32Array(9);
  let gs = 0;
  for (let i = 0; i < 9; i++) { gk[i] = exp(-((i - 4) * (i - 4)) / 8); gs += gk[i]; }
  for (let i = 0; i < 9; i++) gk[i] /= gs;
  // the samples of the eight sectors in the unit disc: the sector's own axis is the direction k x 45 degrees, the
  // unit disc's x axis runs along the contour and its y axis across it
  const tx = new Float32Array(NS * NP), ty = new Float32Array(NS * NP), tw = new Float32Array(NS * NP);
  const ring = [[0.38, 0], [0.62, -0.5], [0.62, 0.5], [0.92, -0.62], [0.92, 0], [0.92, 0.62]];
  for (let k = 0; k < NS; k++) {
    const th = k * TAU / NS;
    tx[k * NP] = 0; ty[k * NP] = 0; tw[k * NP] = 0.8;
    for (let j = 0; j < 6; j++) {
      const a = th + ring[j][1] * TAU / NS, rho = ring[j][0];
      tx[k * NP + 1 + j] = rho * cos(a); ty[k * NP + 1 + j] = rho * sin(a); tw[k * NP + 1 + j] = exp(-1.6 * rho * rho);
    }
  }
  params.s = {
    T: rnd(30, 90), first: true, k: [0, 2, 0, 0.06], hue: 0, brush: 2, edge: 0, light: 0.06, lutHue: -9,
    discs, bands, waves: [...mk(NL, 60, 130, 0.03, 0.08, 0.28, true), ...mk(NM, 8, 20, 0.12, 0.4, 0.10, true), ...mk(NG, 5, 10, 0.35, 1.1, 0.045, false)], cs: new Float32Array(W), cc: new Float32Array(W), tick: 0,
    lut: new Float32Array(PLUT * 3), lutH: new Float32Array(PLUT * 3), lutS: new Float32Array(PLUT * 3), tau: new Float32Array(W * H), pools, gk, tx, ty, tw,
    inp: new Float32Array(PW * PH * 3), inb: new Float32Array(PW * PH * 3), tmq: new Float32Array(PW * PH * 3), fld: new Float32Array(W * H), hl: new Float32Array(W * H),
    gxx: new Float32Array(W * H), gxy: new Float32Array(W * H), gyy: new Float32Array(W * H), tmp: new Float32Array(W * H),
    co: new Float32Array(W * H), si: new Float32Array(W * H), an: new Float32Array(W * H),
    out: new Float32Array(W * H * 3), wlut: new Float32Array(2048), sec: new Float64Array(NS * 4), ex: S_EX,
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  const jump = S.first;
  S.first = false;
  const a = jump ? 1 : 1 - exp(-d / 0.25);
  S.hue += (S.k[0] - S.hue) * a;
  S.brush += (cl(S.k[1], 0.5, 4) - S.brush) * a;
  S.edge += (cl(S.k[2], -1, 1) - S.edge) * a;
  S.light += (cl(S.k[3], -1, 1) - S.light) * (jump ? 1 : 1 - exp(-d / 0.5));
  S.T += d * exp(0.8 * S.light) * 1.1;
}

// ---- the light under the paint: palette coordinate s over the panel, and a cream highlight
function lightField(S, t, zoom) {
  const fld = S.fld, hl = S.hl;
  const cxm = 32, cym = 64, iz = 1 / zoom;
  // the waves of the three groups, a plane at a time: sin(kx u + ky v - om t + ph) is a column table times a row table
  fld.fill(0.5);
  hl.fill(0);
  const wv = S.waves, cs = S.cs, cc = S.cc;
  for (let q = 0; q < wv.length; q++) {
    const w = wv[q], z = w.zoomed ? iz : 1, ox = w.zoomed ? cxm : 0, oy = w.zoomed ? cym : 0;
    for (let x = 0; x < W; x++) { const a = w.kx * (x + 0.5 - ox) * z; cs[x] = sin(a); cc[x] = cos(a); }
    for (let y = 0; y < H; y++) {
      const b = w.ky * (y + 0.5 - oy) * z - w.om * t + w.ph, rs = w.amp * sin(b), rc = w.amp * cos(b), o = y * W;
      for (let x = 0; x < W; x++) fld[o + x] += cs[x] * rc + cc[x] * rs;
    }
  }
  // the discs
  const dsc = S.discs;
  for (let i = 0; i < ND; i++) {
    const D = dsc[i];
    const cx = cxm + (D.x0 - cxm + D.ax * sin(D.fx * t + D.px) + D.bx * sin(D.gx * t + D.qx)) * zoom;
    const cy = cym + (D.y0 - cym + D.ay * sin(D.fy * t + D.py) + D.by * sin(D.gy * t + D.qy)) * zoom;
    const R = D.r0 * (1 + D.ar * sin(D.fr * t + D.pr)) * zoom, sf = D.soft;
    // the cream glints are strokes, ellipses turning slowly; the rest are round
    const el = D.cream ? 1.9 : 1, ext = (R + sf) * el, ca = cos(D.pr + 0.06 * t), sa = sin(D.pr + 0.06 * t);
    const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext));
    const y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (D.cream) { const ux = (dx * ca + dy * sa) / el, uy = (dy * ca - dx * sa) * el; dx = ux; dy = uy; }
      const dd = sqrt(dx * dx + dy * dy);
      let f = (R + sf - dd) / (2 * sf);
      if (f <= 0) continue;
      if (f > 1) f = 1; else f = f * f * (3 - 2 * f);
      if (D.cream) { const g = cl((f - 0.4) / 0.2, 0, 1); hl[y * W + x] += 0.56 * g * g * (3 - 2 * g); } else fld[y * W + x] += D.amp * f;
    }
  }
  // the bands
  for (let i = 0; i < NB; i++) {
    const B = S.bands[i];
    const c = (B.c0 + B.ac * sin(B.fc * t + B.pc)) * zoom, sg = B.sg * zoom, k = -0.5 / (sg * sg);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dd = ((x + 0.5 - cxm) * B.nx + (y + 0.5 - cym) * B.ny) - c;
      if (dd > 3 * sg || dd < -3 * sg) continue;
      const e = exp(k * dd * dd);
      fld[y * W + x] += B.amp * e;
    }
  }
}

// The light that falls on the picture: two pools, each an ellipse that wobbles a little, a lit core, a half-lit ring round it and
// shade outside. tau is 2 where it is lit, 1 where half lit and 0 in shade, with an edge about a LED wide, so the light cuts the
// picture into flat planes of tone the way a painter blocks in values.
function lampField(S, t) {
  const tau = S.tau, P = S.pools;
  for (let k = 0; k < 2; k++) {
    const L = P[k];
    L.cx = L.x0 + L.ax * sin(L.fx * t + L.px) + L.bx * sin(L.gx * t + L.qx);
    L.cy = L.y0 + L.ay * sin(L.fy * t + L.py) + L.by * sin(L.gy * t + L.qy);
  }
  const A = P[0], B = P[1];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let m = 1e9;
      for (let k = 0; k < 2; k++) {
        const L = k ? B : A;
        const ex = (x + 0.5 - L.cx + 3.2 * sin(0.19 * y + 0.43 * t + L.px)) / L.sx, ey = (y + 0.5 - L.cy + 3.6 * sin(0.23 * x - 0.37 * t + L.py)) / L.sy;
        const d = ex * ex + ey * ey;
        if (d < m) m = d;
      }
      const q = sqrt(m);
      const f1 = cl((q - 0.64) / 0.08, 0, 1), f2 = cl((q - 1.45) / 0.08, 0, 1);
      tau[y * W + x] = 2 - f1 * f1 * (3 - 2 * f1) - f2 * f2 * (3 - 2 * f2);
    }
  }
}

function paintInput(S) {
  const inp = S.inp, lut = S.lut, lutH = S.lutH, lutS = S.lutS, fld = S.fld, hl = S.hl, tau = S.tau;
  for (let y = 0; y < H; y++) {
    let o = ((y + PAD) * PW + PAD) * 3;
    for (let x = 0; x < W; x++, o += 3) {
      const s = fld[y * W + x];
      let u = s - 2 * floor(s * 0.5);
      if (u > 1) u = 2 - u;
      const li = ((u * (PLUT - 1)) | 0) * 3;
      const tt = tau[y * W + x];
      let r, g, b, vk;
      if (tt >= 1) {
        const f = tt - 1;
        r = lutH[li] + (lut[li] - lutH[li]) * f; g = lutH[li + 1] + (lut[li + 1] - lutH[li + 1]) * f; b = lutH[li + 2] + (lut[li + 2] - lutH[li + 2]) * f;
        vk = mx(TONE[1][2], 1, f);
      } else {
        r = lutS[li] + (lutH[li] - lutS[li]) * tt; g = lutS[li + 1] + (lutH[li + 1] - lutS[li + 1]) * tt; b = lutS[li + 2] + (lutH[li + 2] - lutS[li + 2]) * tt;
        vk = mx(TONE[2][2], TONE[1][2], tt);
      }
      // a highlight shows only where the light falls
      const h = min(0.7, hl[y * W + x]) * cl(tt - 1, 0, 1);
      r += (CREAM[0] * vk - r) * h; g += (CREAM[1] * vk - g) * h; b += (CREAM[2] * vk - b) * h;
      inp[o] = r; inp[o + 1] = g; inp[o + 2] = b;
    }
  }
  // replicate the edge into the margin
  for (let y = PAD; y < PAD + H; y++) {
    const row = y * PW * 3, l = row + PAD * 3, rr = row + (PAD + W - 1) * 3;
    for (let x = 0; x < PAD; x++) { const a = row + x * 3, b = row + (PAD + W + x) * 3; inp[a] = inp[l]; inp[a + 1] = inp[l + 1]; inp[a + 2] = inp[l + 2]; inp[b] = inp[rr]; inp[b + 1] = inp[rr + 1]; inp[b + 2] = inp[rr + 2]; }
  }
  const top = PAD * PW * 3, bot = (PAD + H - 1) * PW * 3, rowLen = PW * 3;
  for (let y = 0; y < PAD; y++) { inp.copyWithin(y * rowLen, top, top + rowLen); inp.copyWithin((PAD + H + y) * rowLen, bot, bot + rowLen); }
}

// a box blur of radius rho on the padded picture, so the few samples of a wide sector stand for the area they sit in
function blurred(S, rho) {
  const src = S.inp, dst = S.inb, tm = S.tmq, n = 2 * rho + 1, inv = 1 / n, row = PW * 3;
  dst.set(src);
  tm.set(src);
  for (let y = 0; y < PH; y++) for (let c = 0; c < 3; c++) {
    const b = y * row + c;
    let acc = 0;
    for (let x = 0; x < n; x++) acc += src[b + x * 3];
    for (let x = rho; x < PW - rho; x++) { tm[b + x * 3] = acc * inv; if (x + rho + 1 < PW) acc += src[b + (x + rho + 1) * 3] - src[b + (x - rho) * 3]; }
  }
  for (let x = 0; x < PW; x++) for (let c = 0; c < 3; c++) {
    const b = x * 3 + c;
    let acc = 0;
    for (let y = 0; y < n; y++) acc += tm[b + y * row];
    for (let y = rho; y < PH - rho; y++) { dst[b + y * row] = acc * inv; if (y + rho + 1 < PH) acc += tm[b + (y + rho + 1) * row] - tm[b + (y - rho) * row]; }
  }
  return dst;
}

// Sobel on the three channels, summed (Di Zenzo), then a Gaussian: contour direction and anisotropy of every LED
function structure(S) {
  const inp = S.inp, gxx = S.gxx, gxy = S.gxy, gyy = S.gyy, tmp = S.tmp, gk = S.gk;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = ((y + PAD) * PW + x + PAD) * 3;
      let a = 0, b = 0, c = 0;
      for (let ch = 0; ch < 3; ch++) {
        const p = o + ch;
        const nw = inp[p - PW * 3 - 3], n = inp[p - PW * 3], ne = inp[p - PW * 3 + 3], w = inp[p - 3], e = inp[p + 3], sw = inp[p + PW * 3 - 3], s = inp[p + PW * 3], se = inp[p + PW * 3 + 3];
        const gx = (ne + 2 * e + se) - (nw + 2 * w + sw), gy = (sw + 2 * s + se) - (nw + 2 * n + ne);
        a += gx * gx; b += gx * gy; c += gy * gy;
      }
      const i = y * W + x;
      gxx[i] = a; gxy[i] = b; gyy[i] = c;
    }
  }
  for (const arr of [gxx, gxy, gyy]) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -4; k <= 4; k++) { let xx = x + k; xx = xx < 0 ? 0 : xx >= W ? W - 1 : xx; s += gk[k + 4] * arr[y * W + xx]; }
      tmp[y * W + x] = s;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -4; k <= 4; k++) { let yy = y + k; yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy; s += gk[k + 4] * tmp[yy * W + x]; }
      arr[y * W + x] = s;
    }
  }
  const co = S.co, si = S.si, an = S.an;
  for (let i = 0; i < W * H; i++) {
    const a = gxx[i], b = gxy[i], c = gyy[i], tr = a + c, dx = a - c, L = sqrt(dx * dx + 4 * b * b);
    let c2 = 1, s2 = 0;
    if (L > 1e-9) { c2 = dx / L; s2 = 2 * b / L; }
    const cp = sqrt(0.5 * (1 + c2)), sp = (s2 < 0 ? -1 : 1) * sqrt(0.5 * (1 - c2));
    // the gradient points along (cp, sp); the contour runs across it
    co[i] = -sp; si[i] = cp;
    an[i] = (L / (tr + 1e-3)) * (tr / (tr + 0.06));
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const zoom = exp(-0.55 * S.light);
  if (S.lutHue !== S.hue) { buildPalette(S.lut, S.hue, 0); buildPalette(S.lutH, S.hue, 1); buildPalette(S.lutS, S.hue, 2); S.lutHue = S.hue; }
  lightField(S, S.T, zoom);
  lampField(S, S.T);
  paintInput(S);
  if ((S.tick++ & 1) === 0) structure(S);  // the contours move slowly: every second frame is enough

  // the sharpness table: weight of a sector from the spread of its colours
  const u = (S.edge + 1) / 2, rad = 3.6 + (S.brush - 0.5) * (8.4 / 3.5), gain = 0.1 + 1.2 * u;
  // a wide sector sees more of everything, so the same q would leave a wide brush soft: q grows with the radius
  const rr = max(1, rad / 4.5), q = (0.3 + 40 * u * u) * rr * rr, v0 = 0.004, wl = S.wlut, WN = wl.length;
  for (let i = 0; i < WN; i++) { const sg = i / 2560, vr = sg * sg; wl[i] = -0.5 * q * log(1 + vr / v0); }
  const inp = blurred(S, rad < 8 ? 1 : 2), tx = S.tx, ty = S.ty, tw = S.tw, co = S.co, si = S.si, an = S.an, sec = S.sec, ex = S.ex, out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const k = gain * an[i], a = rad * (1 + k), b = rad / (1 + k);
      const m00 = co[i] * a, m10 = si[i] * a, m01 = -si[i] * b, m11 = co[i] * b;
      const bx = x + PAD + 0.5, by = y + PAD + 0.5;
      let emax = -1e30;
      for (let s = 0; s < NS; s++) {
        let sw = 0, sr = 0, sg = 0, sb = 0, sq = 0;
        const base = s * NP;
        for (let j = 0; j < NP; j++) {
          const cx = tx[base + j], cy = ty[base + j], w = tw[base + j];
          const ix = (bx + m00 * cx + m01 * cy) | 0, iy = (by + m10 * cx + m11 * cy) | 0;
          const p = (iy * PW + ix) * 3, r = inp[p], g = inp[p + 1], bl = inp[p + 2];
          sw += w; sr += w * r; sg += w * g; sb += w * bl; sq += w * (r * r + g * g + bl * bl);
        }
        const iw = 1 / sw, mr = sr * iw, mg = sg * iw, mb = sb * iw;
        let vr = sq * iw - (mr * mr + mg * mg + mb * mb);
        if (vr < 0) vr = 0;
        let ti = (sqrt(vr) * 2560) | 0;
        if (ti >= WN) ti = WN - 1;
        const e = wl[ti], o = s * 4;
        sec[o] = mr; sec[o + 1] = mg; sec[o + 2] = mb; sec[o + 3] = e;
        if (e > emax) emax = e;
      }
      let wsum = 0, R = 0, G = 0, B = 0;
      for (let s = 0; s < NS; s++) {
        const o = s * 4, dd = (emax - sec[o + 3]) * 16;
        const wt = dd >= 1024 ? 0 : ex[dd | 0];
        wsum += wt; R += wt * sec[o]; G += wt * sec[o + 1]; B += wt * sec[o + 2];
      }
      const iw = 1 / wsum;
      R *= iw; G *= iw; B *= iw;
      out[i * 3] = R < 0 ? 0 : R > 1 ? 1 : R; out[i * 3 + 1] = G < 0 ? 0 : G > 1 ? 1 : G; out[i * 3 + 2] = B < 0 ? 0 : B > 1 ? 1 : B;
    }
  }
  despeckle(out);
  for (let i = 0; i < W * H; i++) display.setPixel(i % W, (i / W) | 0, (out[i * 3] * 255) | 0, (out[i * 3 + 1] * 255) | 0, (out[i * 3 + 2] * 255) | 0);
}

// An LED that differs from seven or eight of its eight neighbours is a speck, not paint: it takes the colour of the
// neighbour that is nearest the others (the medoid), so a lone dab of one LED is painted over and an edge is not touched.
const NBR = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
const FIX = new Int32Array(1024);
function despeckle(o) {
  let nf = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, r = o[i * 3], g = o[i * 3 + 1], b = o[i * 3 + 2];
      let same = 0;
      for (let k = 0; k < 8; k++) {
        const j = (i + NBR[k]) * 3, dr = o[j] - r, dg = o[j + 1] - g, db = o[j + 2] - b;
        if (dr * dr + dg * dg + db * db < 0.0625 && ++same > 1) break;
      }
      if (same > 1 || nf >= 1024) continue;
      let best = 0, bd = 1e9;
      for (let a = 0; a < 8; a++) {
        const ja = (i + NBR[a]) * 3;
        let sd = 0;
        for (let c = 0; c < 8; c++) {
          const jc = (i + NBR[c]) * 3, dr = o[ja] - o[jc], dg = o[ja + 1] - o[jc + 1], db = o[ja + 2] - o[jc + 2];
          sd += dr * dr + dg * dg + db * db;
        }
        if (sd < bd) { bd = sd; best = a; }
      }
      FIX[nf++] = i * 8 + best;
    }
  }
  for (let k = 0; k < nf; k++) {
    const i = (FIX[k] >> 3), j = (i + NBR[FIX[k] & 7]) * 3;
    o[i * 3] = o[j]; o[i * 3 + 1] = o[j + 1]; o[i * 3 + 2] = o[j + 2];
  }
}
