// The panel's side of a pattern's .h, on a PC.
//
// tools/twin.ts turns patterns/<slug>.h into a module source the way the
// build service does (firmware/toolchain/port_preset.py), compiles it against
// the module SDK (firmware/patternflow/abi/pf_module.h) with the PC's g++, and
// links it with this file where the firmware would be. The pattern code is
// the code a .pfm would carry; only the host under it is this one.
//
//   twin <w> <h> <seed> <frames> <from> <lanes> <u0> <u1> <u2> <u3> <out> <presses>
//
// w, h      the frame the pattern says it draws (@matrix), to read it back
// seed      the seed study.ts hands Math.random for this pattern (lab.ts)
// frames    how many frames to run at 30 a second
// from      the first frame written to stdout
// lanes     0: the knobs stay where setup() put them. 1: each knob is held at
//           u0..u3 of its range through the knob lane (knobAudioActive), which
//           PFParams maps onto the range the .h gives the knob
// out       1: every frame from `from` on goes to stdout as w*h*3 bytes, in
//           the pattern's own frame. 0: nothing does, for timing
// presses   "frame:knob,frame:knob" knob presses, or "-"
//
// When the run ends a line starting "TWIN " goes to stderr, a JSON object:
// the NAME and KNOB_LABELS the module hands the loader, what it allocated in
// setup() and after, its calls into libm per frame, the time update() and
// draw() took per frame, and its frame as the canvas last mapped it.

// The standard headers first: pf_module.h defines min, max and abs as macros.
#include <chrono>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "pf_module.h"

namespace {

constexpr int PW = PANEL_RES_W;
constexpr int PH = PANEL_RES_H;

uint8_t framebuffer[PW * PH * 3];
uint8_t shown[PW * PH * 3];
bool presented = false;
// How the canvas mapped the frame when draw() presented it.
int shownW = PW, shownH = PH, shownOffX = 0, shownOffY = 0;
bool shownRotate = false, shownDirect = true;

uint32_t clockMs = 0;
uint32_t rngState = 0;
bool afterSetup = false;
long setupAllocs = 0, frameAllocs = 0;
size_t setupBytes = 0, frameBytes = 0;

float* tableR = nullptr;
float* tableTheta = nullptr;

// lab.ts: mulberry32, which stands in for Math.random while study.ts runs a
// pattern. rand32 returns the 32 bits Math.random divides by 2^32, so a .h
// that draws esp_random() in the order the JavaScript draws Math.random()
// scatters the same way.
uint32_t mulberry32() {
  rngState += 0x6d2b79f5u;
  uint32_t t = rngState;
  t = (t ^ (t >> 15)) * (t | 1u);
  t ^= t + (t ^ (t >> 7)) * (t | 61u);
  return t ^ (t >> 14);
}

void hostPresent() {
  memcpy(shown, framebuffer, sizeof(shown));
  shownW = PFCanvas::frameW;
  shownH = PFCanvas::frameH;
  shownOffX = PFCanvas::frameOffX;
  shownOffY = PFCanvas::frameOffY;
  shownRotate = PFCanvas::frameRotate;
  shownDirect = PFCanvas::frameDirect;
  presented = true;
}

void hostClear() { memset(framebuffer, 0, sizeof(framebuffer)); }

void* hostAlloc(size_t bytes) {
  if (afterSetup) {
    frameAllocs++;
    frameBytes += bytes;
  } else {
    setupAllocs++;
    setupBytes += bytes;
  }
  return calloc(1, bytes);
}

void hostLog(const char* msg) { fputs(msg, stderr); }
void hostVlogf(const char* fmt, va_list ap) { vfprintf(stderr, fmt, ap); }
uint32_t hostMillis() { return clockMs; }
uint32_t hostRand32() { return mulberry32(); }

// src/core_tables.h, the same sums.
void buildTables() {
  if (tableR) return;
  tableR = (float*)calloc(PW * PH, sizeof(float));
  tableTheta = (float*)calloc(PW * PH, sizeof(float));
  const float halfW = PW * 0.5f, halfH = PH * 0.5f, invH = 1.0f / (float)PH;
  for (int y = 0; y < PH; y++)
    for (int x = 0; x < PW; x++) {
      const float nx = ((float)x - halfW) * invH, ny = ((float)y - halfH) * invH;
      tableR[y * PW + x] = __builtin_sqrtf(nx * nx + ny * ny);
      tableTheta[y * PW + x] = __builtin_atan2f(ny, nx);
    }
}
const float* hostTablesR() { buildTables(); return tableR; }
const float* hostTablesTheta() { buildTables(); return tableTheta; }

// The frame as the pattern drew it, read back through the mapping the canvas
// applied (pf_module.h, PFCanvas::setPixel).
void readFrame(int w, int h, uint8_t* out) {
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++) {
      int px = x, py = y;
      bool inside = x < shownW && y < shownH;
      if (!shownDirect) {
        if (shownRotate) {
          px = PW - 1 - y;
          py = x;
        } else {
          px = x + shownOffX;
          py = y + shownOffY;
        }
      }
      uint8_t* o = out + (y * w + x) * 3;
      if (!inside || px < 0 || py < 0 || px >= PW || py >= PH) {
        o[0] = o[1] = o[2] = 0;
        continue;
      }
      const uint8_t* s = shown + (py * PW + px) * 3;
      o[0] = s[0];
      o[1] = s[1];
      o[2] = s[2];
    }
}

}  // namespace

// ── libm, counted ───────────────────────────────────────────────────────
// twin.ts links with -Wl,--wrap=<name> for each of these and compiles the
// pattern with -fno-builtin-<name>, so every call the pattern makes lands
// here, the way each one is a call into the firmware's libm on the panel.
// sqrtf is among them: on the ESP32-S3 it is a call too (lab/cppPrompt.ts).
#define PF_TWIN_LIBM(X) \
  X(sinf, float, (float a), (a)) X(cosf, float, (float a), (a)) X(tanf, float, (float a), (a)) \
  X(asinf, float, (float a), (a)) X(acosf, float, (float a), (a)) X(atanf, float, (float a), (a)) \
  X(atan2f, float, (float a, float b), (a, b)) X(expf, float, (float a), (a)) \
  X(exp2f, float, (float a), (a)) X(logf, float, (float a), (a)) X(log2f, float, (float a), (a)) \
  X(log10f, float, (float a), (a)) X(powf, float, (float a, float b), (a, b)) \
  X(sqrtf, float, (float a), (a)) X(hypotf, float, (float a, float b), (a, b)) \
  X(sinhf, float, (float a), (a)) X(coshf, float, (float a), (a)) X(tanhf, float, (float a), (a)) \
  X(erff, float, (float a), (a)) X(cbrtf, float, (float a), (a)) \
  X(sin, double, (double a), (a)) X(cos, double, (double a), (a)) X(tan, double, (double a), (a)) \
  X(atan2, double, (double a, double b), (a, b)) X(exp, double, (double a), (a)) \
  X(log, double, (double a), (a)) X(pow, double, (double a, double b), (a, b)) \
  X(sqrt, double, (double a), (a)) X(fmod, double, (double a, double b), (a, b)) \
  X(floor, double, (double a), (a))

#define PF_TWIN_ENUM(name, type, params, args) LIBM_##name,
enum { PF_TWIN_LIBM(PF_TWIN_ENUM) LIBM_COUNT };
static const char* const libmNames[] = {
#define PF_TWIN_NAME(name, type, params, args) #name,
    PF_TWIN_LIBM(PF_TWIN_NAME)
};
static unsigned long long libmCalls[LIBM_COUNT];

#define PF_TWIN_WRAP(name, type, params, args)                       \
  extern "C" type __real_##name params;                              \
  extern "C" type __wrap_##name params {                             \
    if (afterSetup) libmCalls[LIBM_##name]++;                        \
    return __real_##name args;                                       \
  }
PF_TWIN_LIBM(PF_TWIN_WRAP)

int main(int argc, char** argv) {
  if (argc != 13) {
    fprintf(stderr, "usage: twin w h seed frames from lanes u0 u1 u2 u3 out presses\n");
    return 2;
  }
  const int w = atoi(argv[1]), h = atoi(argv[2]);
  rngState = (uint32_t)strtoul(argv[3], nullptr, 10);
  const int frames = atoi(argv[4]), from = atoi(argv[5]);
  const bool lanes = atoi(argv[6]) != 0;
  float u[4];
  for (int i = 0; i < 4; i++) u[i] = strtof(argv[7 + i], nullptr);
  const bool out = atoi(argv[11]) != 0;
  int pressFrame[16], pressKnob[16], presses = 0;
  for (const char* p = argv[12]; *p && *p != '-' && presses < 16;) {
    pressFrame[presses] = (int)strtol(p, (char**)&p, 10);
    if (*p == ':') p++;
    pressKnob[presses] = (int)strtol(p, (char**)&p, 10);
    presses++;
    if (*p == ',') p++;
  }

  static PFHostAPI api;
  api.abi_version = PF_ABI_VERSION;
  api.panel_w = PW;
  api.panel_h = PH;
  api.framebuffer = framebuffer;
  api.present = hostPresent;
  api.clear = hostClear;
  api.alloc = hostAlloc;
  api.log = hostLog;
  api.vlogf = hostVlogf;
  api.millis = hostMillis;
  api.rand32 = hostRand32;
  api.tables_r = hostTablesR;
  api.tables_theta = hostTablesTheta;

  const PFPatternModule* module = pf_module_entry(&api);
  if (!module) {
    fprintf(stderr, "TWIN {\"error\":\"pf_module_entry refused the host\"}\n");
    return 3;
  }
  module->setup();
  afterSetup = true;

  static uint8_t logical[PW * PH * 3];
  double* ms = (double*)calloc(frames > 0 ? frames : 1, sizeof(double));
  int unpresented = 0;
  for (int f = 0; f < frames; f++) {
    PFInputFrame input;
    memset(&input, 0, sizeof(input));
    clockMs = (uint32_t)((f + 1) * 1000.0 / 30.0);
    input.now = clockMs;
    for (int i = 0; i < 4; i++) {
      input.knobAudioActive[i] = lanes;
      input.knobAudioValue[i] = u[i];
    }
    for (int k = 0; k < presses; k++)
      if (pressFrame[k] == f && pressKnob[k] >= 0 && pressKnob[k] < 4) input.btnPressed[pressKnob[k]] = true;
    presented = false;
    const auto started = std::chrono::steady_clock::now();
    module->update(1.0f / 30.0f, &input);
    module->draw();
    ms[f] = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - started).count();
    if (!presented) unpresented++;
    if (out && f >= from) {
      readFrame(w, h, logical);
      fwrite(logical, 1, (size_t)w * h * 3, stdout);
    }
  }
  fflush(stdout);

  // The median frame, and the slowest.
  for (int i = 1; i < frames; i++)
    for (int j = i; j > 0 && ms[j] < ms[j - 1]; j--) {
      const double t = ms[j];
      ms[j] = ms[j - 1];
      ms[j - 1] = t;
    }
  fprintf(stderr, "TWIN {\"name\":\"%s\",\"labels\":[", module->name ? module->name : "");
  for (int i = 0; i < 4; i++)
    fprintf(stderr, "%s\"%s\"", i ? "," : "", module->knob_labels && module->knob_labels[i] ? module->knob_labels[i] : "");
  fprintf(stderr, "],\"frame\":[%d,%d],\"setupAllocs\":%ld,\"setupBytes\":%zu,\"frameAllocs\":%ld,\"frameBytes\":%zu,\"unpresented\":%d,",
          shownW, shownH, setupAllocs, setupBytes, frameAllocs, frameBytes, unpresented);
  fprintf(stderr, "\"msMedian\":%.4f,\"msMax\":%.4f,\"frames\":%d,\"libm\":{", frames ? ms[frames / 2] : 0.0,
          frames ? ms[frames - 1] : 0.0, frames);
  bool first = true;
  for (int i = 0; i < LIBM_COUNT; i++)
    if (libmCalls[i]) {
      fprintf(stderr, "%s\"%s\":%llu", first ? "" : ",", libmNames[i], libmCalls[i]);
      first = false;
    }
  fprintf(stderr, "}}\n");
  return 0;
}
