// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Headwind
// Author:  patternflow-lab
// Lineage: original, pattern round 455; the thin-shell bow shock of a star moving through the interstellar medium as Francis Wilkin solved it (1996), R(theta) = R0 csc(theta) sqrt(3 (1 - theta cot theta)), the infrared arcs round runaway stars such as zeta Ophiuchi, and the dust waves of Bram Ochsendorf and colleagues (2014), where radiation pressure turns small grains on repulsive Kepler paths whose envelope is a paraboloid with the star at its focus, all from memory
// Twin:    incoming/pattern-study/patterns/headwind.js (the JavaScript is the source of truth)
//
// The device's copy of Headwind, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. Nothing is integrated: each grain keeps one number for where it is
// along its shell, and a step adds the shell's flow there to it. The shells
// are two tables of 129 rows, worked out once from Wilkin's formula and the
// paraboloid and written in below. A grain in a frame reads five or seven
// rows with a linear step between two, does some twenty multiplies to place
// it in the view and to weigh its light by distance and by how edge-on the
// shell is there, and shares the light between four LEDs and four cells of a
// half-size grid. A grain that finishes its shell samples the cloud's value
// noise (eight hashes) once. A frame then runs over every LED, adds the half
// grid's light from its four nearest cells, and puts each lit LED through one
// divide for the colour and one 4096-step tone table. The grains (64 KB) and
// the light (80 KB) are allocated once in setup(), which also builds the sine,
// tone and colour tables. No libm call runs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Headwind {
const char* NAME = "Headwind";
const char* const KNOB_LABELS[4] = {"Heading", "Wind", "Clumps", "Grains"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int HW = W >> 1;
constexpr int HH = H >> 1;
constexpr int NB = 2000;  // large grains, which ride into the bow
constexpr int NV = 1000;  // small grains, which the starlight turns into the dust wave
constexpr int N = NB + NV;
constexpr int NU = 128;                    // rows in the shell tables
constexpr int32_t UEND = (NU - 1) << 8;    // a grain's place along its shell, in 256ths of a row, ends here
constexpr int32_t TICK = 33333;            // microseconds a step
constexpr int32_t VSTAR = 5;               // the star's speed through the cloud, LEDs a second
constexpr int32_t VQ = 43;                 // and a step, in 256ths of an LED
constexpr int32_t DV = 24 << 8;            // how many rows before the point where it touches the dust wave a small grain starts
constexpr int32_t DMAX = 24;               // and how many rows after it the grain has drifted too far out to see
constexpr int32_t DW2 = 24 * 24;           // the square of DV and DMAX in rows, over which a small grain's light rises and falls
constexpr int32_t WARM = 450;              // steps run before the first frame
constexpr int32_t FLOOR = 60;              // taken off every LED's light, so the sky stays black
constexpr int32_t GB = 36;                 // one large grain's light, 256ths
constexpr int32_t GV = 70;                 // one small grain's light, 256ths
constexpr int32_t HMAX = 819;              // the steepest heading, 72 degrees in 4096ths of a turn

float headingK = 0.0f, windK = 2.0f, clumpsK = 0.0f, grainsK = 0.06f;  // where the Lab opens them

// The shells, NU + 1 rows each. B is the bow: Wilkin's thin shell, R(theta) = R0 csc(theta) sqrt(3 (1 - theta cot theta)),
// theta from the nose to 2.75 rad. V is the dust wave: the paraboloid r = 2D / (1 + cos psi) with the star at its focus,
// the envelope of repulsive Kepler paths, psi from the vertex to 2.6 rad. A and P are the distance ahead of the star and
// the distance from the axis, RS the distance from the star, all in 1024ths of R0 (B) or D (V). RT is how many 256ths
// of a row a grain moves in a step at a speed-to-size ratio of one a second: along the bow the gas slides at
// 0.85 sin(theta / 2) + 0.04 of the star's speed, along the wave the grains at sqrt(1 - D / r) + 0.05 of it. NA and NP
// are the shell's outward normal in Q14. Worked out once from those formulas and kept as integers, so both copies read
// the same numbers.
static const int16_t BA[129] = {
  1024, 1024, 1023, 1023, 1022, 1020, 1019, 1017, 1015, 1012, 1010, 1007, 1003, 1000, 996, 992,
  987, 982, 977, 972, 966, 960, 954, 947, 940, 933, 925, 917, 909, 900, 891, 881,
  871, 861, 851, 840, 828, 816, 804, 791, 778, 765, 751, 736, 722, 706, 690, 674,
  657, 639, 621, 603, 583, 564, 543, 522, 500, 478, 455, 431, 406, 381, 355, 328,
  300, 271, 242, 211, 179, 146, 113, 78, 42, 4, -34, -74, -116, -158, -203, -249,
  -296, -346, -397, -450, -505, -563, -622, -684, -749, -816, -887, -960, -1036, -1116, -1199, -1287,
  -1378, -1474, -1574, -1680, -1791, -1908, -2031, -2161, -2298, -2444, -2597, -2761, -2934, -3119, -3316, -3526,
  -3751, -3993, -4252, -4532, -4834, -5161, -5517, -5904, -6328, -6792, -7304, -7870, -8499, -9200, -9988, -10877,
  -11888,
};
static const int16_t BP[129] = {
  0, 22, 44, 66, 88, 110, 132, 154, 176, 198, 220, 242, 265, 287, 309, 331,
  353, 376, 398, 420, 443, 465, 488, 510, 533, 555, 578, 601, 624, 647, 669, 692,
  716, 739, 762, 785, 809, 832, 856, 879, 903, 927, 951, 975, 999, 1023, 1048, 1072,
  1097, 1122, 1147, 1172, 1197, 1222, 1248, 1273, 1299, 1325, 1351, 1378, 1404, 1431, 1458, 1485,
  1513, 1540, 1568, 1596, 1624, 1653, 1682, 1711, 1740, 1770, 1800, 1831, 1861, 1892, 1924, 1956,
  1988, 2020, 2053, 2087, 2121, 2155, 2190, 2226, 2262, 2298, 2336, 2373, 2412, 2451, 2491, 2532,
  2573, 2615, 2659, 2703, 2748, 2794, 2841, 2890, 2940, 2991, 3043, 3097, 3153, 3210, 3269, 3330,
  3393, 3459, 3526, 3597, 3670, 3747, 3827, 3910, 3998, 4090, 4187, 4289, 4398, 4513, 4636, 4767,
  4909,
};
static const int16_t BRS[129] = {
  1024, 1024, 1024, 1025, 1026, 1026, 1027, 1029, 1030, 1032, 1034, 1036, 1038, 1040, 1043, 1046,
  1049, 1052, 1055, 1059, 1063, 1067, 1071, 1076, 1081, 1086, 1091, 1096, 1102, 1108, 1114, 1121,
  1128, 1135, 1142, 1150, 1157, 1166, 1174, 1183, 1192, 1202, 1212, 1222, 1232, 1243, 1255, 1266,
  1279, 1291, 1304, 1318, 1331, 1346, 1361, 1376, 1392, 1409, 1426, 1444, 1462, 1481, 1501, 1521,
  1542, 1564, 1587, 1610, 1634, 1660, 1686, 1713, 1741, 1770, 1801, 1832, 1865, 1899, 1935, 1971,
  2010, 2050, 2091, 2135, 2180, 2228, 2277, 2329, 2383, 2439, 2498, 2560, 2625, 2693, 2765, 2840,
  2919, 3002, 3090, 3182, 3280, 3383, 3493, 3609, 3731, 3862, 4001, 4149, 4307, 4475, 4656, 4850,
  5058, 5282, 5524, 5786, 6070, 6378, 6714, 7082, 7485, 7929, 8419, 8963, 9569, 10248, 11011, 11876,
  12862,
};
static const int32_t BRT[129] = {
  4067, 4995, 5921, 6844, 7764, 8679, 9589, 10493, 11391, 12281, 13162, 14034,
  14897, 15748, 16589, 17417, 18232, 19034, 19821, 20593, 21350, 22090, 22814, 23520,
  24207, 24876, 25526, 26156, 26765, 27354, 27921, 28467, 28990, 29491, 29969, 30424,
  30855, 31261, 31644, 32002, 32336, 32645, 32928, 33187, 33420, 33628, 33810, 33967,
  34098, 34204, 34284, 34339, 34369, 34374, 34353, 34308, 34239, 34145, 34028, 33886,
  33721, 33533, 33323, 33090, 32836, 32560, 32263, 31946, 31609, 31252, 30877, 30484,
  30073, 29645, 29201, 28741, 28266, 27777, 27275, 26759, 26231, 25692, 25143, 24584,
  24015, 23439, 22854, 22264, 21667, 21066, 20460, 19851, 19240, 18626, 18012, 17398,
  16785, 16173, 15563, 14957, 14355, 13757, 13166, 12580, 12001, 11431, 10868, 10315,
  9772, 9239, 8718, 8208, 7711, 7226, 6755, 6298, 5855, 5428, 5015, 4618,
  4237, 3873, 3525, 3194, 2880, 2583, 2303, 2040, 1796,
};
static const int16_t BNA[129] = {
  16384, 16383, 16379, 16372, 16362, 16350, 16335, 16317, 16297, 16274, 16248, 16220, 16189, 16155, 16119, 16080,
  16038, 15994, 15947, 15898, 15846, 15791, 15734, 15674, 15612, 15548, 15481, 15412, 15340, 15266, 15189, 15110,
  15029, 14946, 14860, 14773, 14683, 14590, 14496, 14400, 14301, 14201, 14098, 13994, 13888, 13779, 13669, 13557,
  13443, 13328, 13211, 13092, 12971, 12849, 12726, 12601, 12474, 12346, 12216, 12086, 11953, 11820, 11685, 11550,
  11413, 11275, 11136, 10996, 10854, 10713, 10570, 10426, 10282, 10136, 9990, 9844, 9697, 9549, 9401, 9252,
  9103, 8954, 8804, 8654, 8503, 8353, 8202, 8051, 7900, 7749, 7598, 7447, 7296, 7146, 6995, 6845,
  6695, 6545, 6395, 6246, 6097, 5949, 5801, 5654, 5507, 5361, 5215, 5070, 4926, 4782, 4639, 4497,
  4355, 4215, 4075, 3936, 3797, 3660, 3523, 3388, 3253, 3119, 2986, 2854, 2722, 2592, 2462, 2334,
  2207,
};
static const int16_t BNP[129] = {
  0, 211, 422, 633, 844, 1055, 1266, 1476, 1686, 1895, 2105, 2313, 2522, 2730, 2937, 3143,
  3349, 3555, 3759, 3963, 4166, 4368, 4569, 4769, 4969, 5167, 5364, 5560, 5755, 5949, 6142, 6333,
  6523, 6712, 6900, 7086, 7270, 7454, 7635, 7816, 7994, 8171, 8347, 8521, 8693, 8864, 9033, 9200,
  9365, 9529, 9691, 9851, 10009, 10165, 10319, 10472, 10622, 10771, 10918, 11062, 11205, 11346, 11484, 11621,
  11755, 11888, 12018, 12146, 12273, 12397, 12519, 12639, 12756, 12872, 12986, 13097, 13206, 13314, 13419, 13522,
  13622, 13721, 13818, 13912, 14005, 14095, 14183, 14269, 14354, 14436, 14516, 14594, 14670, 14744, 14816, 14886,
  14954, 15020, 15084, 15147, 15207, 15266, 15323, 15378, 15431, 15482, 15532, 15580, 15626, 15671, 15713, 15755,
  15794, 15833, 15869, 15904, 15938, 15970, 16001, 16030, 16058, 16084, 16110, 16134, 16156, 16178, 16198, 16217,
  16235,
};
static const int16_t VA[129] = {
  1024, 1024, 1024, 1023, 1022, 1021, 1020, 1019, 1017, 1015, 1013, 1011, 1009, 1006, 1003, 1000,
  996, 993, 989, 985, 981, 976, 971, 966, 961, 955, 949, 943, 937, 930, 923, 915,
  908, 900, 891, 883, 874, 865, 855, 845, 835, 824, 813, 801, 789, 776, 763, 750,
  736, 722, 707, 691, 675, 659, 642, 624, 606, 587, 567, 546, 525, 503, 480, 457,
  432, 407, 380, 353, 325, 295, 265, 233, 200, 165, 130, 93, 54, 14, -28, -72,
  -117, -165, -214, -266, -320, -376, -435, -497, -561, -628, -699, -773, -851, -933, -1019, -1109,
  -1204, -1304, -1409, -1520, -1638, -1762, -1893, -2032, -2180, -2336, -2503, -2680, -2868, -3070, -3285, -3514,
  -3761, -4025, -4309, -4615, -4945, -5302, -5688, -6108, -6564, -7062, -7606, -8203, -8859, -9582, -10383, -11272,
  -12263,
};
static const int16_t VP[129] = {
  0, 21, 42, 62, 83, 104, 125, 146, 167, 188, 209, 230, 251, 272, 293, 314,
  336, 357, 379, 400, 422, 444, 465, 487, 509, 531, 554, 576, 599, 621, 644, 667,
  690, 713, 737, 760, 784, 808, 832, 856, 881, 906, 931, 956, 981, 1007, 1033, 1059,
  1086, 1113, 1140, 1167, 1195, 1223, 1251, 1280, 1309, 1339, 1368, 1399, 1429, 1461, 1492, 1524,
  1557, 1590, 1624, 1658, 1692, 1728, 1764, 1800, 1837, 1875, 1914, 1953, 1993, 2034, 2076, 2119,
  2162, 2207, 2252, 2299, 2346, 2395, 2445, 2496, 2548, 2602, 2657, 2713, 2771, 2831, 2892, 2956,
  3021, 3088, 3157, 3228, 3302, 3378, 3457, 3538, 3623, 3710, 3801, 3895, 3993, 4095, 4201, 4312,
  4427, 4548, 4674, 4806, 4945, 5090, 5243, 5405, 5575, 5755, 5945, 6148, 6362, 6591, 6835, 7097,
  7377,
};
static const int16_t VRS[129] = {
  1024, 1024, 1024, 1025, 1026, 1027, 1028, 1029, 1031, 1033, 1035, 1037, 1039, 1042, 1045, 1048,
  1052, 1055, 1059, 1063, 1067, 1072, 1077, 1082, 1087, 1093, 1099, 1105, 1111, 1118, 1125, 1133,
  1140, 1148, 1157, 1165, 1174, 1183, 1193, 1203, 1213, 1224, 1235, 1247, 1259, 1272, 1285, 1298,
  1312, 1326, 1341, 1357, 1373, 1389, 1406, 1424, 1442, 1461, 1481, 1502, 1523, 1545, 1568, 1591,
  1616, 1641, 1668, 1695, 1723, 1753, 1783, 1815, 1848, 1883, 1918, 1955, 1994, 2034, 2076, 2120,
  2165, 2213, 2262, 2314, 2368, 2424, 2483, 2545, 2609, 2676, 2747, 2821, 2899, 2981, 3067, 3157,
  3252, 3352, 3457, 3568, 3686, 3810, 3941, 4080, 4228, 4384, 4551, 4728, 4916, 5118, 5333, 5562,
  5809, 6073, 6357, 6663, 6993, 7350, 7736, 8156, 8612, 9110, 9654, 10251, 10907, 11630, 12431, 13320,
  14311,
};
static const int32_t VRT[129] = {
  5377, 6469, 7557, 8642, 9721, 10794, 11861, 12918, 13967, 15005, 16031, 17044,
  18045, 19030, 20000, 20953, 21888, 22805, 23703, 24581, 25437, 26272, 27083, 27872,
  28636, 29375, 30088, 30776, 31437, 32070, 32675, 33253, 33801, 34320, 34810, 35270,
  35699, 36099, 36467, 36805, 37112, 37388, 37632, 37846, 38029, 38180, 38301, 38391,
  38451, 38480, 38479, 38449, 38389, 38300, 38183, 38037, 37864, 37664, 37436, 37183,
  36905, 36602, 36274, 35923, 35550, 35154, 34737, 34300, 33843, 33367, 32874, 32363,
  31836, 31293, 30736, 30166, 29582, 28987, 28382, 27766, 27141, 26509, 25869, 25223,
  24572, 23917, 23258, 22597, 21934, 21271, 20608, 19946, 19286, 18628, 17974, 17325,
  16681, 16043, 15411, 14787, 14171, 13564, 12966, 12378, 11800, 11234, 10679, 10137,
  9607, 9091, 8587, 8098, 7623, 7162, 6716, 6285, 5869, 5468, 5083, 4713,
  4359, 4021, 3698, 3391, 3100, 2824, 2563, 2317, 2088,
};
static const int16_t VNA[129] = {
  16384, 16383, 16381, 16376, 16370, 16363, 16354, 16343, 16330, 16316, 16300, 16282, 16262, 16241, 16219, 16194,
  16168, 16140, 16111, 16080, 16047, 16013, 15977, 15939, 15900, 15859, 15816, 15772, 15726, 15678, 15629, 15579,
  15526, 15472, 15417, 15360, 15301, 15241, 15179, 15115, 15050, 14984, 14916, 14846, 14775, 14702, 14628, 14553,
  14475, 14397, 14317, 14235, 14152, 14067, 13981, 13894, 13805, 13714, 13623, 13530, 13435, 13339, 13242, 13143,
  13043, 12942, 12839, 12735, 12630, 12523, 12415, 12306, 12195, 12084, 11971, 11856, 11741, 11624, 11506, 11387,
  11267, 11146, 11023, 10899, 10775, 10649, 10522, 10394, 10264, 10134, 10003, 9871, 9737, 9603, 9468, 9331,
  9194, 9056, 8917, 8777, 8636, 8494, 8351, 8208, 8063, 7918, 7772, 7625, 7477, 7329, 7180, 7030,
  6879, 6728, 6576, 6423, 6269, 6115, 5961, 5805, 5650, 5493, 5336, 5178, 5020, 4862, 4702, 4543,
  4384,
};
static const int16_t VNP[129] = {
  0, 166, 333, 499, 665, 832, 998, 1164, 1330, 1496, 1661, 1827, 1992, 2157, 2322, 2486,
  2651, 2815, 2979, 3142, 3305, 3468, 3630, 3792, 3954, 4115, 4276, 4437, 4597, 4756, 4915, 5074,
  5232, 5389, 5546, 5702, 5858, 6013, 6167, 6321, 6474, 6627, 6779, 6930, 7080, 7230, 7379, 7527,
  7675, 7821, 7967, 8112, 8256, 8399, 8542, 8683, 8824, 8964, 9103, 9241, 9377, 9513, 9648, 9782,
  9915, 10047, 10178, 10308, 10437, 10565, 10691, 10817, 10941, 11065, 11187, 11308, 11428, 11546, 11664, 11780,
  11895, 12009, 12121, 12233, 12343, 12452, 12559, 12665, 12770, 12874, 12976, 13077, 13176, 13275, 13372, 13467,
  13561, 13654, 13745, 13835, 13923, 14010, 14096, 14180, 14263, 14344, 14423, 14502, 14578, 14653, 14727, 14799,
  14870, 14939, 15007, 15073, 15137, 15200, 15261, 15321, 15379, 15436, 15491, 15544, 15596, 15646, 15695, 15742,
  15787,
};
static const int16_t IL[256] = {
  4095, 4095, 4095, 4095, 4095, 4095, 4095, 4095, 4095, 4095, 4095, 4095, 4095, 4095, 4095, 4095,
  3818, 3572, 3352, 3155, 2978, 2818, 2672, 2540, 2418, 2306, 2203, 2108, 2020, 1939, 1863, 1792,
  1726, 1663, 1605, 1551, 1499, 1451, 1405, 1361, 1320, 1282, 1245, 1210, 1176, 1144, 1114, 1085,
  1058, 1031, 1006, 982, 959, 937, 915, 895, 875, 856, 838, 821, 804, 787, 772, 756,
  742, 728, 714, 701, 688, 676, 664, 652, 641, 630, 619, 609, 599, 589, 580, 571,
  562, 553, 544, 536, 528, 520, 513, 505, 498, 491, 484, 478, 471, 465, 459, 453,
  447, 441, 435, 430, 424, 419, 414, 409, 404, 399, 394, 389, 385, 380, 376, 372,
  368, 363, 359, 355, 352, 348, 344, 340, 337, 333, 330, 326, 323, 320, 317, 313,
  310, 307, 304, 301, 298, 296, 293, 290, 287, 285, 282, 279, 277, 274, 272, 269,
  267, 265, 262, 260, 258, 256, 254, 251, 249, 247, 245, 243, 241, 239, 237, 235,
  234, 232, 230, 228, 226, 225, 223, 221, 219, 218, 216, 215, 213, 211, 210, 208,
  207, 205, 204, 202, 201, 200, 198, 197, 195, 194, 193, 191, 190, 189, 187, 186,
  185, 184, 183, 181, 180, 179, 178, 177, 176, 174, 173, 172, 171, 170, 169, 168,
  167, 166, 165, 164, 163, 162, 161, 160, 159, 158, 157, 156, 155, 154, 154, 153,
  152, 151, 150, 149, 148, 148, 147, 146, 145, 144, 144, 143, 142, 141, 140, 140,
  139, 138, 137, 137, 136, 135, 135, 134, 133, 133, 132, 131, 131, 130, 129, 129,
};
static const uint8_t TT[256] = {
  255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 245, 234, 225, 216, 208, 201, 194, 188, 182, 177, 172, 168, 164, 160, 156, 152, 149, 146, 143, 140, 137, 134,
  132, 129, 127, 125, 123, 121, 119, 117, 115, 113, 111, 110, 108, 107, 105, 104, 102, 101, 99, 98, 97, 96, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85,
  84, 83, 82, 81, 80, 79, 78, 78, 77, 76, 75, 75, 74, 73, 72, 72, 71, 70, 70, 69, 68, 68, 67, 66, 66, 65, 65, 64, 63, 63, 62, 62,
  61, 61, 60, 60, 59, 59, 58, 58, 57, 57, 56, 56, 55, 55, 54, 54, 54, 53, 53, 52, 52, 51, 51, 51, 50, 50, 50, 49, 49, 48, 48, 48,
  47, 47, 47, 46, 46, 46, 45, 45, 45, 44, 44, 44, 43, 43, 43, 42, 42, 42, 41, 41, 41, 41, 40, 40, 40, 39, 39, 39, 39, 38, 38, 38,
  38, 37, 37, 37, 37, 36, 36, 36, 36, 35, 35, 35, 35, 34, 34, 34, 34, 33, 33, 33, 33, 33, 32, 32, 32, 32, 32, 31, 31, 31, 31, 31,
  30, 30, 30, 30, 30, 29, 29, 29, 29, 29, 28, 28, 28, 28, 28, 27, 27, 27, 27, 27, 27, 26, 26, 26, 26, 26, 26, 25, 25, 25, 25, 25,
  25, 24, 24, 24, 24, 24, 24, 23, 23, 23, 23, 23, 23, 23, 22, 22, 22, 22, 22, 22, 22, 21, 21, 21, 21, 21, 21, 21, 20, 20, 20, 20,
};
static const int16_t RB[128] = {
  6654, 6654, 6654, 6654, 6654, 6154, 5774, 5470, 5221, 5010, 4828, 4670, 4530, 4405, 4292, 4190,
  4096, 4010, 3931, 3857, 3788, 3724, 3664, 3607, 3554, 3504, 3456, 3411, 3367, 3326, 3287, 3250,
  3214, 3179, 3146, 3114, 3084, 3054, 3026, 2999, 2972, 2947, 2922, 2898, 2875, 2852, 2830, 2809,
  2788, 2768, 2749, 2730, 2711, 2693, 2676, 2659, 2642, 2626, 2610, 2594, 2579, 2564, 2550, 2535,
  2521, 2508, 2494, 2481, 2468, 2456, 2444, 2431, 2420, 2408, 2396, 2385, 2374, 2363, 2353, 2342,
  2332, 2322, 2312, 2302, 2292, 2283, 2274, 2264, 2255, 2247, 2238, 2229, 2221, 2212, 2204, 2196,
  2188, 2180, 2172, 2164, 2157, 2149, 2142, 2135, 2127, 2120, 2113, 2106, 2099, 2093, 2086, 2079,
  2073, 2066, 2060, 2054, 2048, 2041, 2035, 2029, 2023, 2018, 2012, 2006, 2000, 1995, 1989, 1984,
};
static const int16_t LIMB[257] = {
  1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792,
  1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792, 1792,
  1792, 1792, 1792, 1792, 1792, 1771, 1725, 1680, 1638, 1598, 1560, 1524, 1489, 1456, 1425, 1394,
  1365, 1337, 1311, 1285, 1260, 1237, 1214, 1192, 1170, 1150, 1130, 1111, 1092, 1074, 1057, 1040,
  1024, 1008, 993, 978, 964, 950, 936, 923, 910, 898, 886, 874, 862, 851, 840, 830,
  819, 809, 799, 790, 780, 771, 762, 753, 745, 736, 728, 720, 712, 705, 697, 690,
  683, 676, 669, 662, 655, 649, 643, 636, 630, 624, 618, 612, 607, 601, 596, 590,
  585, 580, 575, 570, 565, 560, 555, 551, 546, 542, 537, 533, 529, 524, 520, 516,
  512, 508, 504, 500, 496, 493, 489, 485, 482, 478, 475, 471, 468, 465, 462, 458,
  455, 452, 449, 446, 443, 440, 437, 434, 431, 428, 426, 423, 420, 417, 415, 412,
  410, 407, 405, 402, 400, 397, 395, 392, 390, 388, 386, 383, 381, 379, 377, 374,
  372, 370, 368, 366, 364, 362, 360, 358, 356, 354, 352, 350, 349, 347, 345, 343,
  341, 340, 338, 336, 334, 333, 331, 329, 328, 326, 324, 323, 321, 320, 318, 317,
  315, 314, 312, 311, 309, 308, 306, 305, 303, 302, 301, 299, 298, 297, 295, 294,
  293, 291, 290, 289, 287, 286, 285, 284, 282, 281, 280, 279, 278, 277, 275, 274,
  273, 272, 271, 270, 269, 267, 266, 265, 264, 263, 262, 261, 260, 259, 258, 257,
  256,
};
// IL is the starlight a grain gets at a distance of q / 2 LEDs, 4096 at seven and a half, falling as the distance to
// the 1.3 (the bow's column through the limb thickens down the wings, which the plain inverse square leaves out). TT is
// the dust's warmth for the colour at that distance, 0 to 255, falling as the distance to the 0.42. RB is how far the bow stands off at
// a density of q / 16 against the cloud's mean, (q / 16) to the -0.35, Q12. LIMB is how much brighter an optically thin
// shell looks where its normal is at |cos| = k / 256 from your line of sight, 1 / |cos| capped at 7, Q8.

// the star, 5 by 5 LEDs round it
static const int16_t STAR[25] = {
    0,  60,  110, 60,   0,    //
    60, 300, 620, 300,  60,   //
    110, 620, 2600, 620, 110,  //
    60, 300, 620, 300,  60,   //
    0,  60,  110, 60,   0,
};

static int16_t SIN[4096];
static int16_t GS[256];
static int16_t FADE[256];
static uint8_t TONE[4096];
static uint8_t RR[256], RG[256], RBL[256];
static int32_t JB[257], JV[257];
static uint8_t QN[1024];  // q for TT from an LED's squared distance d2 to the star, for d2 under 1024
static uint8_t QF[256];   // and by d2 / 64 past it
static int32_t WT[256];

static int32_t* gu = nullptr;   // where along its shell, 256ths of a row; a small grain below zero is on the far side
static int32_t* gj = nullptr;   // where a small grain touches the dust wave (NV of them)
static int16_t* gc = nullptr;   // cosine and sine of its angle round the axis, Q14
static int16_t* gs = nullptr;
static int16_t* gd = nullptr;   // how far in or out of the shell's middle, -255..255
static int16_t* gf = nullptr;   // the phase of the shell's ripple where it rides
static uint8_t* gw = nullptr;   // how dense the cloud was where it came from, 0..255
static int32_t* LB = nullptr;   // light
static int32_t* HB = nullptr;   // the soft half of the light, on a grid of 2 by 2 LEDs
static int32_t* HU = nullptr;   // the half grid spread along its rows to the LEDs' columns

static uint32_t seed = 1, es = 1;
static int32_t wk = -99999;
static int32_t T = 0;            // steps since the start
static int32_t dm = 0;           // how far the star has come through the cloud, 256ths of an LED
static int32_t rsm = 64 << 8;    // the cloud's density at the nose, smoothed, Q6 in 256ths
static bool cl = false;          // a cloudlet on the star's path
static int32_t clx = 0, clz = 0, cly = 0;
static int32_t clt = 64, cll = 64;  // its radius across and along the path, LEDs
static int32_t cla = 0;             // how dense, 0..255
static int32_t ncl = 0;             // the step when the next one is put ahead
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;
// the shells' sizes and the flow along them, from the knobs and the cloud
static int32_t r0V = 1920, ddV = 4340, vbV = 170, vvV = 75;

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
// the cloud's own stream for the cloudlets, so a knob does not reshuffle them
static inline uint32_t nextE() {
  uint32_t s = es;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  es = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextE() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t lerp16(const int16_t* T_, int32_t i, int32_t f) { return T_[i] + (((T_[i + 1] - T_[i]) * f) >> 8); }

static inline int32_t hash3(int32_t x, int32_t y, int32_t z) {
  uint32_t h = ((uint32_t)x * 73856093u) ^ ((uint32_t)y * 19349663u) ^ ((uint32_t)z * 83492791u);
  h ^= h >> 13;
  h *= 1274126177u;
  h ^= h >> 16;
  return (int32_t)(h & 255u);
}
// value noise 0..255 at a point given in 256ths of a cell
static int32_t vnoise(int32_t x, int32_t y, int32_t z) {
  const int32_t ix = x >> 8;
  const int32_t iy = y >> 8;
  const int32_t iz = z >> 8;
  const int32_t fx = FADE[x & 255];
  const int32_t fy = FADE[y & 255];
  const int32_t fz = FADE[z & 255];
  const int32_t c000 = hash3(ix, iy, iz);
  const int32_t c100 = hash3(ix + 1, iy, iz);
  const int32_t c010 = hash3(ix, iy + 1, iz);
  const int32_t c110 = hash3(ix + 1, iy + 1, iz);
  const int32_t c001 = hash3(ix, iy, iz + 1);
  const int32_t c101 = hash3(ix + 1, iy, iz + 1);
  const int32_t c011 = hash3(ix, iy + 1, iz + 1);
  const int32_t c111 = hash3(ix + 1, iy + 1, iz + 1);
  const int32_t a0 = c000 + (((c100 - c000) * fx) >> 8);
  const int32_t a1 = c010 + (((c110 - c010) * fx) >> 8);
  const int32_t a2 = c001 + (((c101 - c001) * fx) >> 8);
  const int32_t a3 = c011 + (((c111 - c011) * fx) >> 8);
  const int32_t b0 = a0 + (((a1 - a0) * fy) >> 8);
  const int32_t b1 = a2 + (((a3 - a2) * fy) >> 8);
  return b0 + (((b1 - b0) * fz) >> 8);
}

// twice the square root of n, rounded down, by integers
static int32_t isqrt2(int32_t n) {
  int32_t r = 0;
  while ((r + 1) * (r + 1) <= 4 * n) r++;
  return r;
}

// where along a shell a grain first touches it, for a distance from the axis of k / 256 of the shell's last row (the
// wave), or a squared distance (the bow, where the grains come evenly over the area ahead): built once from P by
// walking the rows. The wave's grains are spread evenly in distance instead, so more of them touch near its vertex,
// where the panel shows it
static inline int32_t jm(int32_t v, bool lin) { return lin ? v >> 2 : (v >> 2) * (v >> 2); }
static void joins(const int16_t* P, int32_t* J, bool lin) {
  const int32_t top = jm(P[NU - 1], lin);
  int32_t i = 0;
  for (int32_t k = 0; k <= 256; k++) {
    const int32_t want = (k * top) / 256;
    while (i < NU - 2 && jm(P[i + 1], lin) < want) i++;
    const int32_t a = jm(P[i], lin);
    const int32_t b = jm(P[i + 1], lin);
    int32_t f = b > a ? ((want - a) * 256) / (b - a) : 0;
    if (f < 0) f = 0;
    if (f > 255) f = 255;
    J[k] = (i << 8) + f;
  }
}

static bool ready() { return gu && gj && gc && gs && gd && gf && gw && LB && HB && HU; }

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)-SIN[j];
  }
  {
    int32_t e = 4096;
    for (int q = 0; q < 256; q++) {
      GS[q] = (int16_t)e;
      e = (e * 3971) >> 12;
    }
  }
  for (int32_t t = 0; t < 256; t++) FADE[t] = (int16_t)((t * t * (768 - 2 * t)) >> 16);
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)((i * 235) / (i + 200));
  {
    // the dust's colour by warmth: deep red where it is cool, through amber and gold to a warm white at the nose
    static const int16_t K[6][4] = {
        {0, 120, 14, 4}, {70, 190, 40, 10}, {130, 235, 105, 30}, {185, 250, 170, 80}, {225, 255, 215, 150}, {255, 255, 240, 205},
    };
    for (int s = 0; s < 5; s++) {
      const int32_t t0 = K[s][0], r0 = K[s][1], g0 = K[s][2], b0 = K[s][3];
      const int32_t t1 = K[s + 1][0], r1 = K[s + 1][1], g1 = K[s + 1][2], b1 = K[s + 1][3];
      for (int32_t t = t0; t <= t1; t++) {
        RR[t] = (uint8_t)(r0 + ((r1 - r0) * (t - t0)) / (t1 - t0));
        RG[t] = (uint8_t)(g0 + ((g1 - g0) * (t - t0)) / (t1 - t0));
        RBL[t] = (uint8_t)(b0 + ((b1 - b0) * (t - t0)) / (t1 - t0));
      }
    }
  }
  joins(BP, JB, false);
  joins(VP, JV, true);
  for (int32_t d = 0; d < 1024; d++) QN[d] = (uint8_t)isqrt2(d);
  for (int32_t j = 0; j < 256; j++) QF[j] = (uint8_t)imin(255, isqrt2(j * 64 + 32));
  if (!gu) {
    gu = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    gj = (int32_t*)PFMem::alloc(NV * sizeof(int32_t));
    gc = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    gs = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    gd = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    gf = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    gw = (uint8_t*)PFMem::alloc(N);
    LB = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    HB = (int32_t*)PFMem::alloc(HW * HH * sizeof(int32_t));
    HU = (int32_t*)PFMem::alloc(HH * W * sizeof(int32_t));
  }
  inited = false;
  wk = -99999;
  T = 0;
  dm = 0;
  rsm = 64 << 8;
  cl = false;
  tacc = 0;
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(headingK * 4096.0f), 0, 4096);
  k2V = clampI(PFMath::ifloor(windK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(clumpsK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(grainsK * 4096.0f), -4096, 4096);
}

// a grain's weight by the density n of the cloud it came from: at Clumps -1 all the same and a little above the mean,
// at 0 a base with the densest quarter of the cloud lifted, at 1 nothing but the densest two fifths, lit so brightly
// that the panel holds as much light as at 0
static void weights() {
  const int32_t k = k3V;
  if (k == wk) return;
  wk = k;
  const int32_t thr = 150 - ((22 * (k > 0 ? k : 0)) >> 12);
  const int32_t base = k < 0 ? 51 - ((29 * k) >> 12) : 51 - ((51 * k) >> 12);
  const int32_t gain = k < 0 ? (96 * (4096 + k)) >> 12 : 96 + ((304 * k) >> 12);
  for (int32_t n = 0; n < 256; n++) {
    const int32_t e = n > thr ? (gain * (n - thr)) / 64 : 0;
    WT[n] = imin(511, base + e);
  }
}

// how dense the cloud is at (x, z) across the star's path, 256ths of an LED, where the star is now
static int32_t density(int32_t x, int32_t z) {
  const int32_t y = dm;
  const int32_t n1 = vnoise((x >> 3) + 40000, y >> 4, (z >> 3) + 40000);
  const int32_t n2 = vnoise((x >> 2) + 90000, (y >> 3) + 7777, (z >> 2) + 60000);
  int32_t n = (n1 * 171 + n2 * 85) >> 8;
  if (cl) {
    const int32_t dx = (x - clx) >> 4;
    const int32_t dz = (z - clz) >> 4;
    const int32_t dy = (y - cly) >> 4;
    const int32_t lim = clt << 6;
    const int32_t liml = cll << 6;
    if (dx < lim && dx > -lim && dz < lim && dz > -lim && dy < liml && dy > -liml) {
      const int32_t q = (((dx * dx + dz * dz) * (8192 / (clt * clt))) >> 16) + ((((dy * dy) >> 8) * (8192 / (cll * cll))) >> 8);
      if (q < 256) n += (GS[q] * cla) >> 12;
    }
  }
  return n > 255 ? 255 : n;
}

static void geo() {
  const int32_t r0 = 1024 + ((k2V * 448) >> 12);
  const int32_t w = rsm >> 10;
  r0V = (r0 * RB[w > 127 ? 127 : w]) >> 12;
  const int32_t ratio = 5120 + (((k4V + 4096) * 3891) >> 12);
  ddV = (r0 * ratio) >> 12;
  vbV = (VSTAR * 65536) / r0V;
  vvV = (VSTAR * 65536) / ddV;
}

static void spawnB(int32_t i) {
  const uint32_t r = nextR();
  const int32_t k = (int32_t)(r >> 24);
  const int32_t u = JB[k] + (((JB[k + 1] - JB[k]) * (int32_t)((r >> 16) & 255u)) >> 8);
  gu[i] = u;
  const uint32_t r2 = nextR();
  const int32_t ph = (int32_t)(r2 & 4095u);
  gc[i] = SIN[(ph + 1024) & 4095];
  gs[i] = SIN[ph];
  gd[i] = (int16_t)((int32_t)((r2 >> 12) & 255u) + (int32_t)((r2 >> 20) & 255u) - 255);
  gf[i] = (int16_t)((ph * 3 + (int32_t)(r2 >> 28) * 64) & 4095);
  const int32_t b = (lerp16(BP, u >> 8, u & 255) * r0V) >> 10;
  gw[i] = (uint8_t)density((b * gc[i]) >> 14, (b * gs[i]) >> 14);
}

static void spawnV(int32_t i) {
  const uint32_t r = nextR();
  const int32_t k = (int32_t)(r >> 24);
  const int32_t u = JV[k] + (((JV[k + 1] - JV[k]) * (int32_t)((r >> 16) & 255u)) >> 8);
  gj[i - NB] = u;
  gu[i] = u - DV;
  const uint32_t r2 = nextR();
  const int32_t ph = (int32_t)(r2 & 4095u);
  gc[i] = SIN[(ph + 1024) & 4095];
  gs[i] = SIN[ph];
  gd[i] = 0;
  gf[i] = 0;
  const int32_t b = (lerp16(VP, u >> 8, u & 255) * ddV) >> 10;
  gw[i] = (uint8_t)density((b * gc[i]) >> 14, (b * gs[i]) >> 14);
}

static void step() {
  T++;
  dm = (dm + VQ) & 0x3fffffff;
  // a cloudlet now and then, put on the star's path ahead of it
  if (cl && dm - cly > cll << 10) cl = false;
  if (!cl && T >= ncl) {
    cl = true;
    clt = 9 + rndInt(7);
    cll = 14 + rndInt(15);
    clx = (rndInt(13) - 6) << 8;
    clz = (rndInt(13) - 6) << 8;
    cly = dm + ((cll * 3 + 20 + rndInt(40)) << 8);
    cla = 150 + rndInt(91);
    ncl = T + 30 * (70 + rndInt(71));
  }
  const int32_t want = WT[density(0, 0)] << 8;
  rsm += (want - rsm) >> 5;
  geo();
  for (int32_t i = 0; i < NB; i++) {
    const int32_t u = gu[i] + ((BRT[gu[i] >> 8] * vbV) >> 16);
    if (u >= UEND) spawnB(i);
    else gu[i] = u;
  }
  for (int32_t i = NB; i < N; i++) {
    const int32_t g = gu[i];
    const int32_t a = g < 0 ? -g : g;
    const int32_t u = g + ((VRT[a >> 8] * vvV) >> 16);
    if (u >= UEND || u - gj[i - NB] > DMAX << 8) spawnV(i);
    else gu[i] = u;
  }
}

static void initWorld() {
  seed = rnd32() | 1u;
  es = rnd32() | 1u;
  ncl = 30 * (40 + rndInt(60));
  weights();
  geo();
  for (int32_t i = 0; i < NB; i++) {
    spawnB(i);
    const uint32_t left = (uint32_t)(UEND - 1 - gu[i]);
    gu[i] += (int32_t)((left * (nextR() >> 16)) >> 16);
  }
  for (int32_t i = NB; i < N; i++) {
    spawnV(i);
    const int32_t room = imin(DV + (DMAX << 8), UEND - 1 - gu[i]);
    gu[i] += (int32_t)(((uint32_t)room * (nextR() >> 16)) >> 16);
  }
  for (int32_t k = 0; k < WARM; k++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &headingK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &windK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &clumpsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &grainsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  weights();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// light L at (x, y) in 256ths of an LED: sh 256ths of it shared between the four LEDs round it, the rest between the
// four cells round it on the half grid, which the frame spreads over 4 by 4 LEDs
static inline void splat(int32_t x, int32_t y, int32_t L, int32_t sh) {
  const int32_t fx = x & 255;
  const int32_t fy = y & 255;
  const int32_t o = (y >> 8) * W + (x >> 8);
  const int32_t c = (L * sh) >> 8;
  if (c > 0) {
    const int32_t l00 = (c * ((256 - fx) * (256 - fy))) >> 16;
    const int32_t l10 = (c * (fx * (256 - fy))) >> 16;
    const int32_t l01 = (c * ((256 - fx) * fy)) >> 16;
    const int32_t l11 = (c * (fx * fy)) >> 16;
    LB[o] += l00;
    LB[o + 1] += l10;
    LB[o + W] += l01;
    LB[o + W + 1] += l11;
  }
  const int32_t hx = (x - 128) >> 1;
  const int32_t hy = (y - 128) >> 1;
  if (hx < 0 || hy < 0 || hx >= (HW - 1) << 8 || hy >= (HH - 1) << 8) return;
  const int32_t gx = hx & 255;
  const int32_t gy = hy & 255;
  const int32_t h = (hy >> 8) * HW + (hx >> 8);
  const int32_t s = L - c;
  const int32_t m00 = (s * ((256 - gx) * (256 - gy))) >> 16;
  const int32_t m10 = (s * (gx * (256 - gy))) >> 16;
  const int32_t m01 = (s * ((256 - gx) * gy)) >> 16;
  const int32_t m11 = (s * (gx * gy)) >> 16;
  HB[h] += m00;
  HB[h + 1] += m10;
  HB[h + HW] += m01;
  HB[h + HW + 1] += m11;
}

constexpr int32_t XMAX = (W - 1) << 8;
constexpr int32_t YMAX = (H - 1) << 8;
constexpr int32_t CL = 160 << 8;

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  geo();
  // the view: the heading from the knob with a slow wander, and the path's slow roll in the sky
  int32_t h = ((k1V * HMAX) >> 12) +
              ((SIN[((int32_t)((uint32_t)T * 5u) >> 4) & 4095] * 44 + SIN[(((int32_t)((uint32_t)T * 3u) >> 3) + 1500) & 4095] * 26) >> 14);
  if (h < 0) h = 0;
  if (h > 900) h = 900;
  const int32_t rl =
      (SIN[((int32_t)((uint32_t)T * 7u) >> 4) & 4095] * 70 + SIN[(((int32_t)((uint32_t)T * 11u) >> 5) + 2000) & 4095] * 40) >> 14;
  const int32_t ch = SIN[(h + 1024) & 4095];
  const int32_t sh = SIN[h & 4095];
  const int32_t cr = SIN[(rl + 1024) & 4095];
  const int32_t sr = SIN[rl & 4095];
  const int32_t AX = (sr * ch) >> 14;
  const int32_t AY = (cr * ch) >> 14;
  const int32_t CX = cr;
  const int32_t CY = -sr;
  const int32_t QX = (sh * sr) >> 14;
  const int32_t QY = (sh * cr) >> 14;
  const int32_t SX = 32 << 8;
  const int32_t SY = (46 << 8) + ((k1V * 14) >> 4);
  // how the light splits between the bow and the dust wave: past the opening the wave takes over faster and the bow
  // behind it dims
  const int32_t k4 = k4V;
  const int32_t s = k4 <= 245 ? ((k4 + 4096) * 1229) / 4341 : 1229 + ((k4 - 245) * 2253) / 3851;
  const int32_t up = s > 1229 ? s - 1229 : 0;
  const int32_t kB = 4096 - ((s * 3) >> 2) - (up >> 1);
  const int32_t kV = s * 2 + up * 2;
  for (int32_t i = 0; i < NPIX; i++) LB[i] = 0;
  for (int32_t i = 0; i < HW * HH; i++) HB[i] = 0;
  const int32_t r0 = r0V;
  const int32_t dd = ddV;
  const int32_t fl = (int32_t)((uint32_t)T * 7u) & 4095;
  // the bow
  for (int32_t i = 0; i < NB; i++) {
    const int32_t u = gu[i];
    const int32_t ri = u >> 8;
    const int32_t f = u & 255;
    int32_t a = lerp16(BA, ri, f);
    int32_t p = lerp16(BP, ri, f);
    int32_t rs = BRS[ri];
    const int32_t sc = 4096 + ((gd[i] * (96 + 2 * ri) * 5) >> 12) + ((((ri * 180) >> 7) * SIN[(gf[i] + ri * 12 - fl) & 4095]) >> 14);
    a = (a * sc) >> 12;
    p = (p * sc) >> 12;
    rs = (rs * sc) >> 12;
    const int32_t aL = (a * r0) >> 10;
    const int32_t pL = (p * r0) >> 10;
    if (aL < -CL || pL > CL) continue;
    const int32_t P = (pL * gc[i]) >> 14;
    const int32_t Q = (pL * gs[i]) >> 14;
    const int32_t x = SX + ((aL * AX) >> 14) + ((P * CX) >> 14) + ((Q * QX) >> 14);
    const int32_t y = SY - (((aL * AY) >> 14) + ((P * CY) >> 14) + ((Q * QY) >> 14));
    if (x < 0 || y < 0 || x >= XMAX || y >= YMAX) continue;
    int32_t q = (rs * r0) >> 17;
    if (q > 255) q = 255;
    // an optically thin shell is brighter where you look along it: the path through it is 1 / |cos| of the angle
    // between its normal and your line of sight
    const int32_t mu = ((BNA[ri] * sh) >> 14) - ((((BNP[ri] * gs[i]) >> 14) * ch) >> 14);
    int32_t k = (mu < 0 ? -mu : mu) >> 6;
    if (k > 256) k = 256;
    int32_t L = (((((((IL[q] * WT[gw[i]]) >> 6) * kB) >> 12) * GB) >> 8) * LIMB[k]) >> 8;
    if (L > 32767) L = 32767;
    if (L > 0) splat(x, y, L, 128);
  }
  // the dust wave
  if (kV > 0) {
    for (int32_t i = NB; i < N; i++) {
      const int32_t g = gu[i];
      const bool neg = g < 0;
      const int32_t u = neg ? -g : g;
      const int32_t ri = u >> 8;
      const int32_t f = u & 255;
      const int32_t dq = (g - gj[i - NB]) >> 8;
      // the paths of the small grains crowd where they touch the paraboloid, which is what shows as the dust wave:
      // a grain is brightest there and fades toward both ends of the stretch the panel follows it over
      const int32_t cw = 256 - (dq * dq * 256) / DW2;
      if (cw <= 0) continue;
      const int32_t off = (dq * dq * 683) >> 10;
      const int32_t nA = lerp16(VNA, ri, f);
      const int32_t nP = lerp16(VNP, ri, f);
      const int32_t a = lerp16(VA, ri, f) + ((off * nA) >> 14);
      const int32_t p = lerp16(VP, ri, f) + ((off * nP) >> 14);
      const int32_t rs = VRS[ri] + off;
      const int32_t aL = (a * dd) >> 10;
      const int32_t pL = (p * dd) >> 10;
      if (aL < -CL || aL > CL || pL > CL || pL < -CL) continue;
      const int32_t gcc = neg ? -gc[i] : gc[i];
      const int32_t gss = neg ? -gs[i] : gs[i];
      const int32_t P = (pL * gcc) >> 14;
      const int32_t Q = (pL * gss) >> 14;
      const int32_t x = SX + ((aL * AX) >> 14) + ((P * CX) >> 14) + ((Q * QX) >> 14);
      const int32_t y = SY - (((aL * AY) >> 14) + ((P * CY) >> 14) + ((Q * QY) >> 14));
      if (x < 0 || y < 0 || x >= XMAX || y >= YMAX) continue;
      int32_t q = (rs * dd) >> 17;
      if (q > 255) q = 255;
      const int32_t mu = ((nA * sh) >> 14) - ((((nP * gss) >> 14) * ch) >> 14);
      int32_t k = (mu < 0 ? -mu : mu) >> 6;
      if (k > 256) k = 256;
      int32_t L = (((((((((IL[q] * WT[gw[i]]) >> 6) * kV) >> 12) * GV) >> 8) * LIMB[k]) >> 8) * cw) >> 8;
      if (L > 32767) L = 32767;
      if (L > 0) splat(x, y, L, 0);
    }
  }
  // the star
  const int32_t cx = SX >> 8;
  const int32_t cy = SY >> 8;
  for (int32_t j = -2; j <= 2; j++) {
    for (int32_t k = -2; k <= 2; k++) {
      const int32_t v = STAR[(j + 2) * 5 + k + 2];
      const int32_t o = (cy + j) * W + cx + k;
      LB[o] += v;
    }
  }
  // each LED: its own light and the half grid's, 9:3:3:1 from the four nearest cells, and the warmth of dust at its
  // distance from the star on the panel. No dust lies nearer the star than the bow's nose, so outside the star's own
  // glow that distance is never taken under the standoff. The 9:3:3:1 goes as 3:1 along each row of cells into HU,
  // then 3:1 down
  const int32_t s2 = (r0 * r0) >> 16;
  for (int32_t r = 0; r < HH; r++) {
    const int32_t a = r * HW;
    const int32_t u = r * W;
    for (int32_t kx = 0; kx < HW; kx++) {
      const int32_t c3 = HB[a + kx] * 3;
      HU[u + 2 * kx] = c3 + HB[a + (kx > 0 ? kx - 1 : 0)];
      HU[u + 2 * kx + 1] = c3 + HB[a + (kx < HW - 1 ? kx + 1 : HW - 1)];
    }
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t ky = y >> 1;
    int32_t ny = (y & 1) ? ky + 1 : ky - 1;
    if (ny < 0) ny = 0;
    if (ny >= HH) ny = HH - 1;
    const int32_t ka = ky * W;
    const int32_t na = ny * W;
    const int32_t o = y * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t L = LB[o + x] + ((HU[ka + x] * 3 + HU[na + x]) >> 4);
      if (L <= FLOOR) continue;
      const int32_t dx = x - cx;
      const int32_t dy = y - cy;
      int32_t d2 = dx * dx + dy * dy;
      if (d2 < s2 && (dx > 2 || dx < -2 || dy > 2 || dy < -2)) d2 = s2;
      const int32_t t = TT[d2 < 1024 ? QN[d2] : QF[d2 >> 6 > 255 ? 255 : d2 >> 6]];
      int32_t e = L - FLOOR;
      if (e > 4095) e = 4095;
      const int32_t v = TONE[e];
      PFCanvas::setPixel(x, y, (uint8_t)((RR[t] * v) >> 8), (uint8_t)((RG[t] * v) >> 8), (uint8_t)((RBL[t] * v) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace Headwind
