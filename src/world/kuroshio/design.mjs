/**
 * KUROSHIO COAST (黒潮海岸), the finished design as data. No imports, no code: layout.js, coast.js and
 * terrain-shape.js of this folder are built from it, and tools/kuroshio-design-check.mjs proves it.
 * How each piece becomes an engine structure: docs/agents/tasks/P1-5-design.md.
 *
 * Meters. North is -z, east is +x. Points are [x, z]. `elev` is the natural ground under a road as
 * [s, height] knots along its own length, linear between them; decks add their `lifts` on top, jumps
 * their `bumps`. Every road end lies on the centre line of the road it meets.
 */

export const MAP = { id: 'kuroshio', name: 'KUROSHIO COAST', jp: '黒潮海岸', seed: 0x51a7c0, half: 4000, waterLevel: 0 };

/** The mainland, clockwise from the north-west corner. Headlands at the interchanges, coves between. */
export const COAST = [
  [-3560, -3420], [-3690, -3240], [-3640, -3010], [-3780, -2840], [-3850, -2590], [-3770, -2380], [-3610, -2240],
  [-3650, -2010], [-3800, -1850], [-3860, -1600], [-3790, -1390], [-3830, -1170], [-3700, -1010], [-3560, -830],
  [-3600, -600], [-3750, -450], [-3840, -210], [-3800, 60], [-3650, 220], [-3680, 470], [-3820, 640], [-3850, 900],
  [-3730, 1090], [-3620, 1310], [-3700, 1540], [-3830, 1720], [-3790, 1980], [-3640, 2150], [-3600, 2380], [-3690, 2600],
  [-3640, 2830], [-3520, 3010], [-3560, 3200], [-3400, 3290], [-3130, 3290], [-3110, 3480], [-2770, 3400], [-2800, 3210],
  [-2560, 3140], [-2500, 3240], [-2330, 3180], [-2290, 3040], [-1985, 2840], [-1915, 2759], [-1894, 2671],
  [-1857, 2593], [-1821, 2535], [-1779, 2490], [-1689, 2430], [-1566, 2356], [-1430, 2289], [-1285, 2240],
  [-1244, 2235], [-1187, 2242], [-1143, 2229], [-1110, 2198], [-1086, 2146], [-1062, 2115], [-955, 2028],
  [-874, 1976], [-791, 1933], [-649, 1884], [-548, 1871], [-479, 1872], [-439, 1878], [-385, 1899],
  [-336, 1897], [-292, 1875], [-251, 1828], [-214, 1799], [-144, 1755], [-84, 1713], [5, 1665], [97, 1612],
  [189, 1558], [372, 1444], [500, 1378], [565, 1351], [610, 1316], [720, 1329], [805, 1239], [784, 1122],
  [809, 1010], [836, 909], [844, 829], [863, 768], [891, 709], [926, 653], [980, 603], [1055, 556],
  [1119, 498], [1150, 478], [1202, 460], [1235, 428], [1251, 385], [1247, 327], [1254, 287], [1311, 148],
  [1346, 78], [1394, 6], [1485, -105], [1556, -168], [1619, -218], [1653, -230], [1716, -223], [1751, -243],
  [1774, -277], [1772, -344], [1789, -380], [1841, -441], [1876, -509], [1901, -575], [1934, -632],
  [1987, -699], [2046, -764], [2099, -807], [2159, -851], [2226, -894], [2286, -944], [2320, -977],
  [2373, -1014], [2402, -1058], [2410, -1109], [2395, -1168], [2393, -1210], [2412, -1360], [2436, -1449],
  [2466, -1522], [2555, -1656], [2607, -1711], [2672, -1770], [2705, -1790], [2759, -1806], [2792, -1835],
  [2810, -1876], [2811, -1932], [2820, -1972], [2874, -2093], [2953, -2196], [3067, -2312], [3171, -2411],
  [3259, -2486], [3590, -2820], [3660, -3060], [3630, -3310], [3450, -3480], [3180, -3525], [2900, -3480],
  [2600, -3420], [2420, -3530], [2200, -3500], [2010, -3610], [1780, -3570], [1560, -3690], [1330, -3640], [1160, -3500],
  [930, -3480], [720, -3620], [470, -3710], [230, -3650], [60, -3520], [-170, -3500], [-380, -3630], [-640, -3720],
  [-900, -3680], [-1080, -3540], [-1330, -3510], [-1560, -3640], [-1820, -3740], [-2080, -3690], [-2250, -3550],
  [-2510, -3530], [-2730, -3660], [-2980, -3710], [-3200, -3600], [-3380, -3560],
];

/** Hoshi island, then the torii rock off Shirahama beach. */
export const ISLANDS = [
  [
    [1490, 1440], [1540, 1340], [1680, 1270], [1860, 1210], [2020, 1130], [2150, 1110], [2230, 1200],
    [2260, 1390], [2230, 1580], [2130, 1750], [1990, 1850], [1820, 1880], [1670, 1820], [1580, 1710],
    [1510, 1580],
  ],
  [
    [-728, 2154], [-714, 2126], [-686, 2118], [-662, 2134], [-658, 2160], [-680, 2178], [-710, 2176],
  ],
];

/**
 * The coast expressway: centre line, both carriageways made by dualCarriageway(). Starts on
 * MINATO-DORI in the port city, ends on the TOUGE PASS road at the cape, both at plain T junctions.
 */
export const EXPRESSWAY = {
  id: 'c1', name: 'KUROSHIO EXPRESSWAY', jp: '黒潮高速', cls: 'expressway', surface: 'asphalt',
  hw: 5.6, median: 3.2, lanes: 3, limit: 110, priority: 3.2, smooth: 90, maxGrade: 0.05, lines: 'lanes',
  points: [
    [-3330, 2740], [-2900, 2735], [-2350, 2590], [-1650, 2190], [-820, 1745], [-120, 1520], [540, 1040],
    [960, 330], [1420, -330], [2020, -930], [2330, -1650], [2760, -2260], [3080, -2640], [3240, -3040],
  ],
  elev: [
    [0, 6], [600, 6.5], [1000, 6.5], [1600, 7], [2230, 8], [2700, 11], [3180, 9], [3730, 13], [4280, 9],
    [4740, 13], [5200, 9], [5660, 13], [6120, 8], [6580, 11], [7050, 8], [7520, 12], [8000, 10], [8600, 15],
    [9252, 18],
  ],
  /** The city viaduct, the same lift on both carriageways. */
  lifts: [{ at: [-2350.8, 2590.3], height: 10, half: 780, flat: 900 }],
  /** Half width 5.6 to the edge of the crossing road: c1-r ends and c1-f starts there, no turnaround. */
  ends: {
    west: { road: 'minato', at: [-3330, 2740], arrive: 'c1-r', leave: 'c1-f', stub: 'c1-start-f' },
    east: { road: 'kuro', at: [3240, -3040], arrive: 'c1-f', leave: 'c1-r', stub: 'c1-start-r' },
  },
};

/**
 * `s` is on the centre line. 'diamond': the road goes over the expressway, roadgen.js diamond().
 * 'drop': the expressway is on the viaduct, the road passes under it, the same four ramps come down 10 m.
 */
export const INTERCHANGES = [
  { id: 'ic-city', road: 'hama', name: 'MINATO-CHUO', jp: '湊中央', kind: 'drop', s: 1000, at: [-2350.8, 2590.3], reach: 205, before: 270 },
  { id: 'ic-taniw', road: 'tani', name: 'SHIRAHAMA', jp: '白浜', kind: 'diamond', s: 2230, at: [-1283, 1981.4], reach: 205, before: 270 },
  { id: 'ic-tanada', road: 'tanada', name: 'TANADA', jp: '棚田', kind: 'diamond', s: 3180, at: [-408.4, 1622.6], reach: 205, before: 270 },
  { id: 'ic-ohashi', road: 'ohashi', name: 'HOSHI BRIDGE', jp: '星島大橋', kind: 'diamond', s: 4280, at: [521.6, 1059.9], reach: 205, before: 270 },
  { id: 'ic-chaya', road: 'chaya', name: 'CHAYA', jp: '茶屋', kind: 'diamond', s: 5200, at: [995.6, 274.5], reach: 205, before: 270 },
  { id: 'ic-umi', road: 'umi', name: 'UMI', jp: '海中道路', kind: 'diamond', s: 6120, at: [1544.8, -460.8], reach: 205, before: 270 },
  { id: 'ic-gyoko', road: 'tani', name: 'GYOKO', jp: '漁港', kind: 'diamond', s: 7050, at: [2137.3, -1162], reach: 205, before: 270 },
  { id: 'ic-kaze', road: 'kaze', name: 'KAZAMI', jp: '風見', kind: 'diamond', s: 8000, at: [2564.2, -2003.9], reach: 205, before: 270 },
];

/** Every main road except the expressway, in build order (highest priority wins at a crossing). */
export const ROADS = [
  {
    id: 'minato', name: 'MINATO-DORI', jp: '港通り', cls: 'arterial', surface: 'asphalt', walk: 3,
    hw: 6.4, lanes: 4, limit: 60, priority: 2.83, smooth: 50, maxGrade: 0.08, lines: 'lanes',
    points: [
      [-2590, 1230], [-2850, 1400], [-3110, 1690], [-3260, 2010], [-3345, 2400], [-3330, 2740],
      [-3318, 3010], [-3230, 3110], [-3060, 3115], [-2800, 3050], [-2520, 2960], [-2222, 2880],
    ],
    elev: [
      [0, 46], [311, 29], [702, 13], [1056, 7], [1797, 6], [2377, 4], [3248, 4.2],
    ],
  },
  {
    id: 'futo', name: 'FUTO-DORI', jp: '埠頭通り', cls: 'arterial', surface: 'asphalt', walk: 1.5,
    hw: 5, lanes: 2, limit: 50, priority: 2.745, smooth: 30, maxGrade: 0.07, lines: 'center',
    points: [
      [-3104.5, 3119.8], [-3098, 3170], [-3088, 3225], [-3058, 3256], [-3010, 3262], [-2940, 3262], [-2890, 3260],
      [-2850, 3240], [-2835, 3195], [-2838, 3120], [-2842.1, 3062.3],
    ],
    elev: [
      [0, 4.5], [120, 4], [400, 4], [520, 4.2],
    ],
  },
  {
    id: 'ohashi', name: 'HOSHI GREAT BRIDGE', jp: '星島大橋', cls: 'arterial', surface: 'asphalt',
    hw: 5, lanes: 2, limit: 90, priority: 2.82, smooth: 50, maxGrade: 0.075, lines: 'center',
    lifts: [
      { at: [521.6, 1059.9], height: 7.4, half: 196, flat: 36 },
      { at: [1121.5, 1455.6], height: 19, half: 480, flat: 60 },
    ],
    points: [
      [-230, -130], [-60, 190], [250, 560], [339.7, 888.3], [434.3, 977.5], [521.6, 1059.9],
      [608.9, 1142.2], [703.5, 1231.4], [870, 1330], [1120, 1455], [1360, 1530], [1580, 1535], [1770, 1500],
      [1950, 1430], [2102, 1380],
    ],
    elev: [
      [0, 14], [363, 24], [689, 37], [847, 37], [1189, 14], [1439, 9], [1690, 6], [1739, 5], [1770, 5],
      [1910, -5], [2419, -5], [2559, 5], [2829, 9], [3183, 9],
    ],
  },
  {
    id: 'tani', name: 'TANI VALLEY ROAD', jp: '谷街道', cls: 'arterial', surface: 'asphalt',
    hw: 5, lanes: 2, limit: 80, priority: 2.8, smooth: 60, maxGrade: 0.07, lines: 'center',
    lifts: [
      { at: [-1283, 1981.4], height: 7.4, half: 196, flat: 36 },
      { at: [2137.3, -1162], height: 7.4, half: 196, flat: 36 },
    ],
    bumps: [{ at: [-997, 933.2], height: 1.7, half: 22 }],
    points: [
      [-1160, 2199.1], [-1224, 2085.9], [-1283, 1981.4], [-1342, 1876.9], [-1405.9, 1763.7], [-1500, 1590],
      [-1400, 1330], [-1130, 1060], [-860, 800], [-620, 540], [-420, 190], [-230, -130], [10, -430],
      [330, -700], [700, -930], [1080, -1080], [1430, -1240], [1720, -1290], [1904.6, -1253.2],
      [2025.6, -1205.8], [2137.3, -1162], [2249.1, -1118.2], [2370.1, -1070.7],
    ],
    elev: [
      [0, 6], [250, 8], [500, 9], [700, 9], [1365, 10], [1740, 10.5], [2498, 13], [2870, 14], [3255, 15],
      [3674, 17], [4110, 19], [4519, 21], [4904, 20], [5199, 15], [5388, 11], [5638, 8], [5889, 4],
    ],
  },
  {
    id: 'umi', name: 'UMI CAUSEWAY', jp: '海中道路', cls: 'arterial', surface: 'asphalt',
    hw: 4.6, lanes: 2, limit: 90, priority: 2.79, smooth: 40, maxGrade: 0.075, lines: 'center',
    lifts: [
      { at: [1544.8, -460.8], height: 7.4, half: 196, flat: 36 },
      { at: [2083.7, 390.9], height: 5.7, half: 798, flat: 1415 },
    ],
    bumps: [{ at: [2116.9, 599.8], height: 1.8, half: 24 }],
    points: [
      [1080, -1080], [1230, -860], [1373.1, -642.4], [1462.4, -548], [1544.8, -460.8], [1627.3, -373.6],
      [1716.6, -279.1], [1905, -60], [2030, 190], [2100, 480], [2130, 780], [2120, 1040], [2106, 1240],
      [2102, 1380], [2085, 1520], [1990, 1685], [1820, 1750], [1700, 1660], [1690.3, 1519.4],
    ],
    elev: [
      [0, 21], [266, 18], [527, 10], [777, 8], [1007, 5], [1027, 5], [1097, -1.5], [2512, -1.5], [2602, 5],
      [2798, 9], [3132, 12], [3615, 8],
    ],
  },
  {
    id: 'hama', name: 'HAMA COAST ROAD', jp: '浜街道', cls: 'arterial', surface: 'asphalt',
    hw: 5, lanes: 2, limit: 70, priority: 2.78, smooth: 40, maxGrade: 0.06, lines: 'center',
    points: [
      [-2470, 1990], [-2445.4, 2358.9], [-2396.2, 2479.2], [-2350.8, 2590.3], [-2305.4, 2701.4],
      [-2261.8, 2807.8], [-2222, 2880], [-2125, 2895], [-1883.7, 2529.7], [-1754.5, 2378.9],
      [-1617.9, 2263.7], [-1466.7, 2224.5], [-1302.7, 2228.5], [-1160, 2199.1], [-1062.5, 2093.3],
      [-982.1, 1954.4], [-848.6, 1827.5], [-700.9, 1785.3], [-530.2, 1828.9], [-345.1, 1864.4],
      [-235.3, 1770.6], [-81.3, 1612.5], [53.6, 1494], [215.2, 1405], [414.6, 1358.9], [558.3, 1310],
      [703.5, 1231.4],
    ],
    elev: [
      [0, 8], [392, 6], [620, 6.5], [849, 4.5], [1054, 4], [1861, 3.6], [2329, 6], [2820, 4], [3342, 6.5],
      [3971, 5], [4597, 6],
    ],
  },
  {
    id: 'iso', name: 'ISO SHORE ROAD', jp: '磯街道', cls: 'arterial', surface: 'asphalt',
    hw: 4.6, lanes: 2, limit: 70, priority: 2.76, smooth: 40, maxGrade: 0.06, lines: 'center',
    points: [
      [703.5, 1231.4], [773, 1069.4], [799.1, 900.6], [812.9, 742.5], [875.9, 627.7], [1005.3, 551],
      [1098.7, 486.2], [1206.1, 409.4], [1233.9, 273.6], [1239.9, 136.3], [1264.8, -25.4], [1359.1, -139.7],
      [1499.3, -190.3], [1601.4, -233.7], [1716.6, -279.1],
    ],
    elev: [
      [0, 6], [567, 4.5], [1037, 7], [1528, 4.5], [2013, 5],
    ],
  },
  {
    id: 'chuo', name: 'CHUO-DORI', jp: '中央通り', cls: 'arterial', surface: 'asphalt', walk: 3,
    hw: 6.4, lanes: 4, limit: 60, priority: 2.75, smooth: 50, maxGrade: 0.06, lines: 'lanes',
    points: [
      [-3260, 2010], [-2980, 1990], [-2470, 1990], [-2060, 1880], [-1770, 1700], [-1500, 1590],
    ],
    elev: [
      [0, 7], [791, 8], [1851, 9],
    ],
  },
  {
    id: 'misaki', name: 'MISAKI CAPE ROAD', jp: '岬街道', cls: 'arterial', surface: 'asphalt',
    hw: 4.6, lanes: 2, limit: 70, priority: 2.74, smooth: 40, maxGrade: 0.07, lines: 'center',
    bumps: [{ at: [2956.9, -2374], height: 1.6, half: 22 }],
    points: [
      [1716.6, -279.1], [1773.3, -397.9], [1838, -521], [1897.8, -669.8], [2006.5, -797.7],
      [2117.6, -878.1], [2260.9, -955.9], [2370.1, -1070.7], [2370.8, -1218.3], [2334.9, -1388.1],
      [2353.5, -1555.7], [2436.1, -1673.2], [2562.2, -1741.1], [2651.9, -1783.7], [2765.1, -1855.2],
      [2801.3, -1986.2], [2843, -2154.9], [2897.9, -2307.3], [3020.7, -2425], [3212.6, -2531.4],
      [3490, -2860], [3570, -3060], [3530, -3260], [3380, -3380], [3180, -3420], [2960, -3370],
      [2790, -3250], [2690, -3095],
    ],
    elev: [
      [0, 5], [515, 3.5], [1061, 4], [1601, 5], [2077, 8], [2629, 11], [2941, 14], [3520, 18], [3797, 25],
      [4197, 26], [4819, 22],
    ],
  },
  {
    id: 'kaze', name: 'KAZE PASS ROAD', jp: '風見道', cls: 'arterial', surface: 'asphalt',
    hw: 4.4, lanes: 2, limit: 70, priority: 2.73, smooth: 36, maxGrade: 0.08, lines: 'center',
    lifts: [
      { at: [2564.2, -2003.9], height: 7.4, half: 196, flat: 36 },
    ],
    points: [
      [1720, -2700], [1800, -2520], [1990, -2430], [2090, -2270], [2363.2, -2152.7], [2467.7, -2075.3],
      [2564.2, -2003.9], [2660.7, -1932.6], [2765.1, -1855.2],
    ],
    elev: [
      [0, 58], [900, 17], [1150, 10], [1400, 8],
    ],
  },
  {
    id: 'tanada', name: 'TANADA TERRACE ROAD', jp: '棚田道', cls: 'arterial', surface: 'asphalt',
    hw: 4.4, lanes: 2, limit: 60, priority: 2.72, smooth: 36, maxGrade: 0.08, lines: 'center',
    lifts: [
      { at: [-408.4, 1622.6], height: 7.4, half: 196, flat: 36 },
    ],
    points: [
      [-860, 800], [-800, 960], [-660, 1080], [-600, 1230], [-471.7, 1380.7], [-438.8, 1506.5],
      [-408.4, 1622.6], [-378, 1738.7], [-345.1, 1864.4],
    ],
    elev: [
      [0, 10.5], [357, 24], [519, 26], [718, 15], [968, 9], [1219, 6.5],
    ],
  },
  {
    id: 'chaya', name: 'CHAYA TEA ROAD', jp: '茶屋街道', cls: 'arterial', surface: 'asphalt',
    hw: 4.4, lanes: 2, limit: 65, priority: 2.71, smooth: 36, maxGrade: 0.085, lines: 'center',
    lifts: [
      { at: [995.6, 274.5], height: 7.4, half: 196, flat: 36 },
    ],
    bumps: [{ at: [694.4, 90.2], height: 1.6, half: 22 }],
    points: [
      [330, -700], [400, -520], [330, -330], [470, -150], [620, 40], [785.2, 139.6], [894.6, 209.7],
      [995.6, 274.5], [1096.7, 339.2], [1206.1, 409.4],
    ],
    elev: [
      [0, 17], [400, 34], [631, 40], [874, 34], [1067, 15], [1317, 9], [1568, 7],
    ],
  },
  {
    id: 'kuro', name: 'TOUGE PASS', jp: '黒潮峠', cls: 'mountain', surface: 'asphalt',
    hw: 4.4, lanes: 2, limit: 60, priority: 2.7, smooth: 16, maxGrade: 0.1, lines: 'center',
    points: [
      [-2470, 1990], [-2420, 1780], [-2470, 1520], [-2590, 1230], [-2616.3, 1193.2], [-2646.2, 1159],
      [-2673.1, 1122.6], [-2698.9, 1085.4], [-2721.7, 1046.1], [-2748, 1009.3], [-2750.6, 1003.5],
      [-2750.7, 997.1], [-2748.4, 991.2], [-2743.9, 986.7], [-2738, 984.3], [-2690.4, 975.2],
      [-2641.9, 970.4], [-2594.2, 961.9], [-2546.6, 952.2], [-2499.8, 938.8], [-2452.2, 929.7],
      [-2446.7, 927.5], [-2442.6, 923.4], [-2440.3, 918], [-2440.3, 912.1], [-2442.5, 906.7],
      [-2446.7, 902.5], [-2452.1, 900.3], [-2499.8, 891], [-2548.2, 886], [-2596, 877.4], [-2643.4, 867.5],
      [-2690.2, 854], [-2737.9, 844.7], [-2743.3, 842.5], [-2747.4, 838.4], [-2749.7, 833],
      [-2749.7, 827.1], [-2747.5, 821.7], [-2743.3, 817.5], [-2737.9, 815.3], [-2690.3, 805.9],
      [-2641.9, 800.7], [-2594.1, 791.9], [-2546.7, 781.8], [-2499.9, 768.2], [-2452.3, 758.7],
      [-2447.1, 756.6], [-2443.2, 752.5], [-2441.2, 747.2], [-2441.4, 741.6], [-2443.9, 736.5],
      [-2448.1, 732.8], [-2490.1, 709], [-2534.2, 689], [-2576.5, 665.8], [-2618.2, 641.4], [-2658, 613.8],
      [-2700, 590], [-2650, 420], [-2500, 250], [-2350, 150], [-2260, 0], [-2310, -200], [-2330, -420],
      [-2369.6, -441], [-2411.2, -458.1], [-2451.1, -478.5], [-2490.4, -500.1], [-2527.9, -524.9],
      [-2567.5, -545.9], [-2572.5, -550], [-2575.4, -555.8], [-2575.8, -562.3], [-2573.6, -568.4],
      [-2569.1, -573.1], [-2563.2, -575.7], [-2520.9, -584.2], [-2477.8, -588.9], [-2435.3, -596.5],
      [-2393, -605], [-2350.9, -614.4], [-2309.3, -626.8], [-2267, -635.3], [-2261.7, -637.5],
      [-2257.6, -641.6], [-2255.3, -646.9], [-2255.3, -652.7], [-2257.4, -658.1], [-2261.4, -662.3],
      [-2266.7, -664.6], [-2309, -674.2], [-2352.2, -679.9], [-2394.8, -688.5], [-2437.1, -698],
      [-2479.3, -708.5], [-2520.7, -721.8], [-2563.1, -731.3], [-2568, -733.5], [-2571.7, -737.3],
      [-2573.7, -742.3], [-2573.7, -747.7], [-2571.7, -752.7], [-2568, -756.5], [-2563.1, -758.7],
      [-2520.7, -768.2], [-2477.5, -773.9], [-2435, -782.5], [-2392.7, -792], [-2350.5, -802.5],
      [-2309, -815.8], [-2266.7, -825.4], [-2261.3, -827.8], [-2257.3, -832.1], [-2255.2, -837.6],
      [-2255.4, -843.5], [-2257.9, -848.8], [-2262.2, -852.8], [-2299, -875.3], [-2337.9, -894.4],
      [-2375.2, -916], [-2412, -938.5], [-2448.4, -961.8], [-2483.2, -987.5], [-2520, -1010],
      [-2470, -1190], [-2320, -1390], [-2110, -1530], [-1960, -1720], [-1700, -1950], [-1480, -2210],
      [-1180, -2390], [-900, -2380], [-640, -2520], [-350, -2500], [-100, -2340], [180, -2380],
      [480, -2560], [800, -2590], [828.2, -2628.5], [853.2, -2669.3], [880.5, -2708.4], [908.7, -2746.8],
      [937.6, -2784.8], [968.9, -2821], [997.1, -2859.4], [1001.6, -2863.6], [1007.4, -2865.8],
      [1013.5, -2865.6], [1019.2, -2863.1], [1023.5, -2858.7], [1025.7, -2852.9], [1034, -2808.7],
      [1038, -2763.6], [1045.6, -2719.2], [1054.5, -2675], [1067, -2631.5], [1075.3, -2587.3],
      [1077.4, -2581.9], [1081.3, -2577.8], [1086.6, -2575.4], [1092.3, -2575.2], [1097.7, -2577.1],
      [1102, -2581], [1104.5, -2586.2], [1116.3, -2630.8], [1124, -2676.5], [1135.2, -2721.3],
      [1147.6, -2765.7], [1163.7, -2809.2], [1175.5, -2853.8], [1177.9, -2858.9], [1182, -2862.7],
      [1187.2, -2864.7], [1192.8, -2864.7], [1198, -2862.7], [1202.1, -2858.8], [1204.5, -2853.8],
      [1216.2, -2809.2], [1223.7, -2763.4], [1234.7, -2718.6], [1247, -2674.1], [1262.9, -2630.6],
      [1274.5, -2586], [1277.5, -2580], [1282.7, -2575.7], [1289.2, -2574], [1295.8, -2575.1],
      [1301.4, -2578.8], [1331.2, -2609], [1357.8, -2642.2], [1387.1, -2672.9], [1417.4, -2702.6],
      [1450.2, -2729.8], [1480, -2760], [1720, -2700], [1960, -2790], [2230, -2960], [2460, -3010],
      [2690, -3095], [2960, -3130], [3240, -3040], [3380, -2985], [3538.9, -2950.5],
    ],
    elev: [
      [0, 8], [217, 13], [482, 26], [797, 46], [2563, 150], [2972, 172], [3580, 207], [5407, 277],
      [6501, 322], [6842, 308], [7477, 252], [7775, 232], [8368, 200], [9005, 158], [9329, 134],
      [10896, 72], [11145, 58], [11723, 34], [12204, 22], [12773, 18], [13087, 18],
    ],
  },
  {
    id: 'yama', name: 'YAMA RIDGE ROAD', jp: '山麓道路', cls: 'mountain', surface: 'asphalt',
    hw: 4.4, lanes: 2, limit: 70, priority: 2.66, smooth: 36, maxGrade: 0.09, lines: 'center',
    bumps: [{ at: [-1059.8, 59.3], height: 1.7, half: 22 }],
    points: [
      [-2350, 150], [-2080, 190], [-1850, 60], [-1560, 130], [-1240, 20], [-900, 100], [-640, 60],
      [-420, 190],
    ],
    elev: [
      [0, 172], [1184, 78], [1433, 58], [1637, 48], [2058, 13],
    ],
  },
  {
    id: 'dam', name: 'DAM ROAD', jp: 'ダム道路', cls: 'mountain', surface: 'asphalt',
    hw: 4.2, lanes: 2, limit: 60, priority: 2.65, smooth: 16, maxGrade: 0.1, lines: 'center',
    points: [
      [-900, -2380], [-850, -2290], [-891.8, -2268.6], [-931.4, -2242.7], [-975.5, -2225.7],
      [-1017.3, -2204.2], [-1022.4, -2200.1], [-1025.4, -2194.3], [-1025.8, -2187.8], [-1023.6, -2181.6],
      [-1019.2, -2176.9], [-1013.2, -2174.3], [-970.9, -2165.8], [-929.3, -2153.5], [-887.2, -2144],
      [-844.9, -2135.5], [-802.4, -2127.9], [-759.3, -2123.2], [-717, -2114.7], [-711.7, -2112.5],
      [-707.6, -2108.4], [-705.3, -2103], [-705.3, -2097.2], [-707.4, -2091.9], [-711.4, -2087.7],
      [-716.8, -2085.4], [-759.1, -2076], [-800.6, -2062.8], [-842.8, -2052.4], [-885.1, -2043],
      [-927.7, -2034.6], [-970.9, -2029], [-1013.2, -2019.6], [-1018.5, -2017.3], [-1022.5, -2013.2],
      [-1024.7, -2007.9], [-1024.7, -2002.1], [-1022.5, -1996.8], [-1018.5, -1992.7], [-1013.2, -1990.4],
      [-970.9, -1981], [-929.4, -1967.8], [-887.2, -1957.4], [-844.9, -1948], [-802.3, -1939.6],
      [-759.1, -1934], [-716.8, -1924.6], [-711.5, -1922.3], [-707.5, -1918.2], [-705.3, -1912.9],
      [-705.3, -1907.1], [-707.5, -1901.8], [-711.5, -1897.7], [-716.8, -1895.4], [-759.1, -1886],
      [-800.6, -1872.8], [-842.8, -1862.4], [-885.1, -1853], [-927.7, -1844.6], [-970.9, -1839],
      [-1013.2, -1829.6], [-1018.5, -1827.3], [-1022.6, -1823.2], [-1024.7, -1817.9], [-1024.7, -1812.1],
      [-1022.5, -1806.8], [-1018.5, -1802.6], [-1013.2, -1800.3], [-970.8, -1791.1], [-929.3, -1778],
      [-887.1, -1767.8], [-844.7, -1758.6], [-802.2, -1750.3], [-759, -1744.9], [-716.6, -1735.6],
      [-710.4, -1732.8], [-706, -1727.7], [-704, -1721.2], [-705, -1714.4], [-708.7, -1708.7],
      [-714.4, -1705], [-759.5, -1688], [-802.9, -1666.6], [-848.1, -1649.6], [-894.9, -1637],
      [-940, -1620], [-1090, -1500], [-1120, -1320], [-1030, -1130], [-830, -1010], [-560, -960],
      [-300, -830], [-120, -620], [10, -430],
    ],
    elev: [
      [0, 252], [2678, 15], [3126, 14], [3401, 14], [4202, 15],
    ],
  },
  {
    id: 'mori', name: 'MORI FOREST ROAD', jp: '森林道路', cls: 'mountain', surface: 'asphalt',
    hw: 4.2, lanes: 2, limit: 65, priority: 2.64, smooth: 24, maxGrade: 0.095, lines: 'center',
    points: [
      [480, -2560], [560, -2360], [430, -2180], [560, -2000], [780, -1880], [700, -1690], [860, -1500],
      [1010, -1330], [1080, -1080],
    ],
    elev: [
      [0, 158], [1880, 21],
    ],
  },
];

/**
 * Gravel. `cls: 'forest'`, `shortcut: true`, priority 2.35, smooth 20, maxGrade 0.14, limit 70, no lines.
 * Both ends stop at the edge of the asphalt they meet, so nothing is drawn twice.
 */
export const SHORTCUTS = [
  {
    id: 'sc-canal', name: 'OLD CANAL TRACK', jp: '用水路道', from: 'kuro', to: 'tani', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [-1930.0, 1446.3], height: 1.5, half: 15 }],
    points: [[-2430.6, 1646.8], [-2120, 1560], [-1800, 1380], [-1406.2, 1326]],
    elev: [[0, 19.5], [1090, 9.4]],
    why: 'dodges the CHUO x TANI crossing and the downtown lights',
  },
  {
    id: 'sc-dike', name: 'RICE DIKE TRACK', jp: '畦道', from: 'tani', to: 'yama', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [-1272.9, 546.7], height: 1.5, half: 15 }],
    points: [[-1134.8, 1055.1], [-1210, 760], [-1290, 440], [-1239.7, 25.2]],
    elev: [[0, 10], [1054, 78]],
    why: 'dodges the YAMA x TANI crossing',
  },
  {
    id: 'sc-shrine', name: 'SHRINE TRACK', jp: '参道', from: 'tanada', to: 'ohashi', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [-163.9, 914.1], height: 1.5, half: 15 }],
    points: [[-595.3, 1227.2], [-380, 1010], [-60, 860], [244.5, 562.9]],
    elev: [[0, 26], [1088, 37]],
    why: 'links two sea rungs behind the hill, dodges the OHASHI interchange',
  },
  {
    id: 'sc-kiri', name: 'KIRI CUT', jp: '霧の近道', from: 'kuro', to: 'kuro', surface: 'gravel', hw: 3.2,
    points: [[-2496.9, 1422.6], [-2400, 1240], [-2375, 1060], [-2432.4, 915]],
    elev: [[0, 32.4], [547, 82.3]],
    why: 'skips hairpins 1 and 2',
  },
  {
    id: 'sc-kiri2', name: 'KIRI UPPER CUT', jp: '霧の上道', from: 'kuro', to: 'kuro', surface: 'gravel', hw: 3.2,
    points: [[-2433.7, 745], [-2360, 620], [-2370, 420], [-2423.4, 207.1]],
    elev: [[0, 121.4], [568, 167]],
    why: 'skips hairpins 3 and 4',
  },
  {
    id: 'sc-taki', name: 'WATERFALL CUT', jp: '滝の近道', from: 'kuro', to: 'kuro', surface: 'gravel', hw: 3.2,
    points: [[-2268.2, -92.4], [-2190, -300], [-2180, -520], [-2247.5, -650]],
    elev: [[0, 187.5], [592, 231.2]],
    why: 'skips hairpins 5 and 6',
  },
  {
    id: 'sc-taki2', name: 'WATERFALL UPPER CUT', jp: '滝の上道', from: 'kuro', to: 'kuro', surface: 'gravel', hw: 3.2,
    points: [[-2247.4, -840], [-2180, -1000], [-2220, -1180], [-2396.5, -1297.3]],
    elev: [[0, 257.5], [576, 282.4]],
    why: 'skips hairpins 7 and 8',
  },
  {
    id: 'sc-rindo', name: 'WEST LOGGING ROAD', jp: '西林道', from: 'kuro', to: 'yama', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [-1879.0, -705.6], height: 1.5, half: 15 }],
    points: [[-2106.5, -1526.2], [-1900, -1220], [-1900, -780], [-1700, -320], [-1560.3, 124.5]],
    elev: [[0, 297.7], [1783, 105.1]],
    why: 'drops off the summit side to YAMA, dodges a block at the yama junction',
  },
  {
    id: 'sc-chosui', name: 'SUMMIT TRACK', jp: '山頂道', from: 'kuro', to: 'kuro', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [-1359.9, -2088.7], height: 1.5, half: 15 }],
    points: [[-1695, -1945.2], [-1540, -1950], [-1310, -2140], [-1120.3, -2389.4]],
    elev: [[0, 322], [771, 271.5]],
    why: 'past the lookout, dodges a block at the summit bends',
  },
  {
    id: 'sc-kobo', name: 'VALLEY HEAD TRACK', jp: '谷頭道', from: 'dam', to: 'tani', surface: 'gravel', hw: 3.2,
    points: [[-296.3, -834.7], [-150, -900], [30, -800], [141.3, -560.3]],
    elev: [[0, 14.4], [639, 15.9]],
    why: 'dodges the DAM x TANI crossing',
  },
  {
    id: 'sc-sugi', name: 'CEDAR LOGGING ROAD', jp: '杉林道', from: 'kuro', to: 'tani', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [51.7, -1475.1], height: 1.5, half: 15 }],
    points: [[-101.2, -2334.3], [-60, -2060], [80, -1700], [60, -1350], [380, -1120], [696.8, -936.3]],
    elev: [[0, 200], [1786, 19]],
    why: 'pass to valley between DAM and MORI',
  },
  {
    id: 'sc-kikori', name: 'WOODCUTTER TRACK', jp: '木こり道', from: 'mori', to: 'tani', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [1213.9, -1679.3], height: 1.5, half: 15 }],
    points: [[785.9, -1882.1], [1080, -1800], [1300, -1560], [1428.4, -1245.3]],
    elev: [[0, 90.4], [976, 20]],
    why: 'dodges the MORI x UMI x TANI crossroads',
  },
  {
    id: 'sc-one', name: 'RIDGE CUT', jp: '尾根の近道', from: 'kuro', to: 'kuro', surface: 'gravel', hw: 3.2,
    points: [[802.6, -2585.5], [880, -2490], [1010, -2480], [1090, -2568.3]],
    elev: [[0, 134], [379, 107.8]],
    why: 'skips hairpins 9 and 10',
  },
  {
    id: 'sc-one2', name: 'RIDGE LOWER CUT', jp: '尾根の下道', from: 'kuro', to: 'kuro', surface: 'gravel', hw: 3.2,
    points: [[1290, -2566.3], [1420, -2550], [1540, -2620], [1594, -2723.9]],
    elev: [[0, 82.6], [391, 65.2]],
    why: 'skips hairpins 11 and 12',
  },
  {
    id: 'sc-mizu', name: 'SPRING TRACK', jp: '湧水道', from: 'kuro', to: 'dam', surface: 'gravel', hw: 3.2,
    points: [[-639, -2515.2], [-600, -2380], [-600, -2210], [-698.2, -2100]],
    elev: [[0, 232], [462, 193.9]],
    why: 'skips the DAM junction and two of its hairpins',
  },
  {
    id: 'sc-kohan', name: 'LAKESIDE TRACK', jp: '湖畔道', from: 'dam', to: 'dam', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [-433.3, -1395.4], height: 1.5, half: 15 }],
    points: [[-698.4, -1720], [-540, -1660], [-450, -1480], [-430, -1230], [-500.5, -943.8]],
    elev: [[0, 71.7], [922, 14.1]],
    why: 'the far shore of the reservoir, dodges the narrow road by the dam wall',
  },
  {
    id: 'sc-cha', name: 'TEA FIELD TRACK', jp: '茶畑道', from: 'chaya', to: 'umi', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [864.4, -487.3], height: 1.5, half: 15 }],
    points: [[473.8, -153], [720, -330], [980, -620], [1225.5, -857]],
    elev: [[0, 40], [1035, 18]],
    why: 'links CHAYA and UMI behind the coast hill',
  },
  {
    id: 'sc-ryoshi', name: 'FISHERMAN TRACK', jp: '漁師道', from: 'kaze', to: 'tani', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [1768.5, -1881.6], height: 1.5, half: 15 }],
    points: [[1986.3, -2425.8], [1820, -2080], [1740, -1700], [1720.1, -1295.4]],
    elev: [[0, 39.3], [1179, 15]],
    why: 'KAZE to the fishing town, dodges the KAZE interchange',
  },
  {
    id: 'sc-kaigan', name: 'PORT BEACH RUN', jp: '港浜', from: 'hama', to: 'hama', surface: 'gravel', hw: 3.2,
    points: [[-1812.3, 2453.1], [-1697.7, 2396.9], [-1582.9, 2326.6], [-1455.6, 2264.2], [-1336.3, 2237.6]],
    elev: [[0, 3.7], [527, 5.1]],
    why: 'straight over the sand where HAMA hugs the expressway',
  },
  {
    id: 'sc-shirahama', name: 'SHIRAHAMA BEACH RUN', jp: '白浜', from: 'hama', to: 'hama', surface: 'gravel', hw: 3.2,
    points: [[-1037.6, 2069.8], [-937.1, 1978.7], [-804.6, 1901.9], [-675.8, 1859.1], [-532, 1836.9]],
    elev: [[0, 5.3], [571, 5.6]],
    why: 'straight over the sand where HAMA hugs the expressway',
  },
  {
    id: 'sc-tobi', name: 'TOBI BEACH RUN', jp: '鳶浜', from: 'hama', to: 'hama', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [162.5, 1531.4], height: 1.5, half: 15 }],
    points: [[-158, 1703.3], [-10.7, 1634.6], [170, 1526.9], [352.6, 1418.6], [477.6, 1348.9]],
    elev: [[0, 5.9], [729, 5.6]],
    why: 'straight over the sand under the toll plaza',
  },
  {
    id: 'sc-hana', name: 'HANABATAKE TRACK', jp: '花畑道', from: 'misaki', to: 'misaki', surface: 'gravel', hw: 3.2,
    points: [[2840.9, -2118.7], [2926.6, -2219], [3042.3, -2334.8], [3136.9, -2476]],
    elev: [[0, 9.5], [466, 13.1]],
    why: 'through the flower fields on the cape',
  },
  {
    id: 'sc-iso', name: 'ISO BEACH RUN', jp: '磯浜', from: 'iso', to: 'iso', surface: 'gravel', hw: 3.2,
    points: [[1243.9, 250.8], [1292.1, 112], [1364.9, -15], [1458.5, -125.3], [1558, -206.5]],
    elev: [[0, 6.2], [567, 4.8]],
    why: 'straight over the sand where ISO hugs the expressway',
  },
  {
    id: 'sc-ama', name: 'AMA BEACH RUN', jp: '海女浜', from: 'misaki', to: 'misaki', surface: 'gravel', hw: 3.2,
    points: [[2374, -1248.2], [2389.8, -1398.4], [2433.5, -1537.4], [2515.8, -1658], [2621.3, -1759.7]],
    elev: [[0, 4.3], [591, 6.9]],
    why: 'straight over the sand where MISAKI hugs the expressway',
  },
  {
    id: 'sc-todai', name: 'LIGHTHOUSE PARK TRACK', jp: '灯台公園道', from: 'kuro', to: 'misaki', surface: 'gravel', hw: 3.2,
    points: [[2868.1, -3135.2], [2905, -3240], [2962.9, -3363.4]],
    elev: [[0, 20.7], [248, 24.5]],
    why: 'cuts the cape loop, dodges a block at the expressway end',
  },
  {
    id: 'sc-misaki', name: 'CAPE TRACK', jp: '岬の近道', from: 'kuro', to: 'kaze', surface: 'gravel', hw: 3.2,
    bumps: [{ at: [2208.3, -2606.4], height: 1.5, half: 15 }],
    points: [[2232.2, -2954.5], [2230, -2700], [2093.9, -2274.5]],
    elev: [[0, 34], [703, 30.6]],
    why: 'dodges the TOUGE x KAZE junction',
  },
];

/** Notes on the bumps above: the landing is clear and near straight for 120 m either way. */
export const JUMPS = [
  { road: 'tani', at: [-997, 933.2], height: 1.7, half: 22, landing: 120, note: 'the canal bridge on the dike straight' },
  { road: 'yama', at: [-1059.8, 59.3], height: 1.7, half: 22, landing: 120, note: 'the brow over the last terrace, valley lights ahead' },
  { road: 'umi', at: [2116.9, 599.8], height: 1.8, half: 24, landing: 120, note: 'the hump that lets fishing boats through' },
  { road: 'chaya', at: [694.4, 90.2], height: 1.6, half: 22, landing: 120, note: 'the tea hill crest, sea straight ahead' },
  { road: 'misaki', at: [2956.9, -2374], height: 1.6, half: 22, landing: 120, note: 'the old bridge on the cape straight' },
];

/**
 * The land before roads, evaluated in order from `base`. For each shape d is the distance to the point,
 * segment chain or box (0 inside `core`), w = 1 - smoothstep(core, core + fall, d), and
 * h = lerp(h, height, w). A ridge or peak only ever raises, a plain, shelf or basin moves both ways.
 * `noise` [amplitude, wavelength] is added to `height` as amplitude * fbm(x / wavelength, z / wavelength).
 * A ridge's height is interpolated along its points [x, z, height].
 */
export const TERRAIN = {
  base: 9,
  shapes: [
    { id: 'main-ridge', kind: 'ridge', core: 90, fall: 1250, noise: [34, 520],
      points: [[-3450, 900, 110], [-3150, 100, 270], [-3100, -1000, 370], [-2450, -2150, 430], [-1300, -2800, 390], [-200, -2950, 290], [900, -3300, 165], [2000, -3440, 60]] },
    { id: 'kuro-dake', kind: 'peak', x: -2350, z: -2250, height: 480, core: 60, fall: 520, noise: [24, 260] },
    { id: 'summit-shoulder', kind: 'peak', x: -1640, z: -1900, height: 325, core: 120, fall: 650, noise: [16, 300] },
    { id: 'taki-spur', kind: 'ridge', core: 60, fall: 460, noise: [10, 240], points: [[-2330, -200, 188], [-2410, -560, 222], [-2410, -900, 258], [-2350, -1350, 280]] },
    { id: 'dam-spur', kind: 'ridge', core: 60, fall: 520, noise: [14, 260], points: [[-1250, -2300, 285], [-1560, -1500, 200], [-1480, -900, 120], [-1300, -400, 95]] },
    { id: 'yama-spur', kind: 'ridge', core: 70, fall: 420, noise: [8, 240], points: [[-2350, 150, 176], [-1840, 90, 126], [-1240, 40, 78], [-800, 80, 44]] },
    { id: 'mori-spur', kind: 'ridge', core: 70, fall: 420, noise: [8, 240], points: [[480, -2560, 160], [520, -2060, 112], [780, -1700, 68], [980, -1350, 36]] },
    { id: 'cedar-spur', kind: 'ridge', core: 60, fall: 480, noise: [12, 240], points: [[250, -2450, 180], [250, -1950, 120], [350, -1500, 60]] },
    { id: 'valley', kind: 'plain', core: 260, fall: 420, height: 14, noise: [2, 400],
      points: [[-1350, 1350], [-420, 250], [350, -700], [1100, -1130], [1750, -1270]] },
    { id: 'rice-plain', kind: 'plain', core: 330, fall: 260, height: 10, noise: [0.6, 300], points: [[-1350, 1000], [-820, 560]] },
    { id: 'coast-hill-west', kind: 'ridge', core: 40, fall: 300, noise: [8, 180], points: [[-420, 1080, 40], [-40, 830, 56], [120, 560, 48]] },
    { id: 'tea-hill', kind: 'ridge', core: 40, fall: 280, noise: [8, 180], points: [[420, 330, 40], [560, -60, 58], [900, -420, 50]] },
    { id: 'kaze-hill', kind: 'ridge', core: 40, fall: 330, noise: [8, 200], points: [[1560, -1850, 58], [2080, -2480, 74], [2560, -2620, 48]] },
    { id: 'city-flat', kind: 'plain', core: 60, fall: 260, height: 7, points: [[-3200, 2250], [-2700, 2350], [-1900, 2150]], coreAt: 330 },
    { id: 'fishing-flat', kind: 'plain', core: 230, fall: 220, height: 6, points: [[1750, -1080], [2050, -1100]] },
    { id: 'cape-plateau', kind: 'plain', core: 240, fall: 260, height: 20, noise: [3, 200], points: [[3150, -2960], [3380, -3180]] },
    { id: 'hoshi-hill', kind: 'peak', x: 1880, z: 1610, height: 38, core: 10, fall: 170, noise: [3, 90] },
    { id: 'reservoir', kind: 'basin', x: -780, z: -1330, height: -4.5, core: 185, fall: 60 },
  ],
  /** Against the sea, by the distance inland (negative at sea), after the shapes. */
  shore: { beachHeight: 2.2, seabed: -14, seabedAt: 140, rise: 90, capeCliff: { x: 3400, z: -3150, r: 520, rise: 26 } },
  /**
   * Last, the road benches: every 10 m of every road and shortcut (its `elev`) is a sample. Within 150 m,
   * bench = sum(h / (d2 + 25)^2) / sum(1 / (d2 + 25)^2) over the samples, d2 the squared distance, and
   * h = lerp(bench, h, smoothstep(core, core + fall, nearest d)).
   */
  bench: { every: 10, core: 28, fall: 105, radius: 150 },
};

/**
 * The pursuit breakers' lots: something tall beside the road that a car can ram, and that comes down across the road on whoever
 * follows (`breakers.js`). Straight road, no crossing within 45 m, no house on the lot.
 */
export const BREAKERS = [
  { id: 'bk-minato-80', road: 'minato', near: [-2658.1, 1272.0], side: 'left', w: 14, d: 8, breaker: 'scaffold' },
  { id: 'bk-minato-1410', road: 'minato', near: [-3340.2, 2354.1], side: 'right', w: 14, d: 8, breaker: 'sign' },
  { id: 'bk-minato-2690', road: 'minato', near: [-2757.2, 3037.2], side: 'left', w: 14, d: 8, breaker: 'scaffold' },
  { id: 'bk-chuo-1060', road: 'chuo', near: [-2207.5, 1933.7], side: 'right', w: 14, d: 8, breaker: 'sign' },
  { id: 'bk-hama-440', road: 'hama', near: [-2422.0, 2424.6], side: 'left', w: 14, d: 8, breaker: 'scaffold' },
  { id: 'bk-hama-1440', road: 'hama', near: [-1907.5, 2564.7], side: 'left', w: 14, d: 8, breaker: 'sign' },
  { id: 'bk-hama-2450', road: 'hama', near: [-1076.5, 2112.5], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-hama-3450', road: 'hama', near: [-262.0, 1798.4], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-hama-4450', road: 'hama', near: [575.7, 1302.0], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-tani-830', road: 'tani', near: [-1472.7, 1463.9], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-tani-1830', road: 'tani', near: [-796.6, 736.4], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-tani-2930', road: 'tani', near: [-195.6, -179.0], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-tani-3930', road: 'tani', near: [542.7, -842.3], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-tani-5330', road: 'tani', near: [1848.6, -1269.4], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-iso-1120', road: 'iso', near: [1228.5, 329.8], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-misaki-1160', road: 'misaki', near: [2376.6, -1168.8], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-misaki-3260', road: 'misaki', near: [3426.7, -2766.9], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-kaze-100', road: 'kaze', near: [1753.1, -2605.7], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-ohashi-1100', road: 'ohashi', near: [311.7, 804.8], side: 'right', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-kuro-1270', road: 'kuro', near: [-2570.9, 957.5], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-kuro-3270', road: 'kuro', near: [-2284.5, -116.6], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-kuro-5320', road: 'kuro', near: [-2503.5, -1109.8], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-kuro-7320', road: 'kuro', near: [-1055.8, -2388.9], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-kuro-9490', road: 'kuro', near: [890.7, -2722.5], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-mori-1250', road: 'mori', near: [758.6, -1598.4], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-dam-1180', road: 'dam', near: [-860.1, -1951.2], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-c1-f-2090', road: 'c1-f', near: [-1378.8, 2027.6], side: 'left', w: 14, d: 8, breaker: 'sign' },
  { id: 'bk-c1-f-3040', road: 'c1-f', near: [-514.9, 1642.1], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-c1-f-4140', road: 'c1-f', near: [442.6, 1128.2], side: 'left', w: 14, d: 8, breaker: 'scaffold' },
  { id: 'bk-c1-f-5060', road: 'c1-f', near: [934.5, 357.2], side: 'left', w: 14, d: 8, breaker: 'sign' },
  { id: 'bk-c1-f-5980', road: 'c1-f', near: [1465.9, -392.3], side: 'left', w: 14, d: 8, breaker: 'logs' },
  { id: 'bk-c1-f-6910', road: 'c1-f', near: [2091.0, -1071.4], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-c1-f-7860', road: 'c1-f', near: [2497.8, -1924.7], side: 'left', w: 14, d: 8, breaker: 'scaffold' },
  { id: 'bk-c1-f-8660', road: 'c1-f', near: [3002.6, -2544.4], side: 'left', w: 14, d: 8, breaker: 'sign' },
  { id: 'bk-c1-r-1120', road: 'c1-r', near: [2633.1, -2083.7], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-c1-r-2070', road: 'c1-r', near: [2179.8, -1256.1], side: 'left', w: 14, d: 8, breaker: 'scaffold' },
  { id: 'bk-c1-r-3000', road: 'c1-r', near: [1628.4, -527.2], side: 'left', w: 14, d: 8, breaker: 'sign' },
  { id: 'bk-c1-r-3920', road: 'c1-r', near: [1058.2, 190.3], side: 'left', w: 14, d: 8, breaker: 'tank' },
  { id: 'bk-c1-r-4840', road: 'c1-r', near: [595.8, 984.4], side: 'left', w: 14, d: 8, breaker: 'scaffold' },
  { id: 'bk-c1-r-5950', road: 'c1-r', near: [-310.3, 1602.5], side: 'left', w: 14, d: 8, breaker: 'sign' },
  { id: 'bk-c1-r-6890', road: 'c1-r', near: [-1185.0, 1934.9], side: 'left', w: 14, d: 8, breaker: 'logs' },
];

/** Lay-bys: a strip of asphalt beside the road, where an undercover car may wait (`undercover.js`). */
export const LAYBYS = [
  { id: 'lb-tani-1097', road: 'tani', near: [-1327.2, 1242.0], side: 'left', w: 18, d: 6, layby: true },
  { id: 'lb-tani-2650', road: 'tani', near: [-345.0, 57.9], side: 'left', w: 18, d: 6, layby: true },
  { id: 'lb-tani-4613', road: 'tani', near: [1165.0, -1119.5], side: 'left', w: 18, d: 6, layby: true },
  { id: 'lb-hama-706', road: 'hama', near: [-2318.4, 2669.7], side: 'left', w: 18, d: 6, layby: true },
  { id: 'lb-hama-1958', road: 'hama', near: [-1525.5, 2233.3], side: 'right', w: 18, d: 6, layby: true },
  { id: 'lb-hama-3750', road: 'hama', near: [-51.7, 1584.2], side: 'right', w: 18, d: 6, layby: true },
  { id: 'lb-misaki-633', road: 'misaki', near: [2031.9, -819.5], side: 'right', w: 18, d: 6, layby: true },
  { id: 'lb-misaki-3553', road: 'misaki', near: [3564.1, -3023.1], side: 'right', w: 18, d: 6, layby: true },
  { id: 'lb-ohashi-824', road: 'ohashi', near: [238.8, 540.1], side: 'left', w: 18, d: 6, layby: true },
  { id: 'lb-kuro-2167', road: 'kuro', near: [-2514.3, 698.0], side: 'right', w: 18, d: 6, layby: true },
  { id: 'lb-kuro-5889', road: 'kuro', near: [-2127.2, -1515.4], side: 'left', w: 18, d: 6, layby: true },
  { id: 'lb-kuro-10251', road: 'kuro', near: [1165.8, -2816.4], side: 'left', w: 18, d: 6, layby: true },
  { id: 'lb-iso-494', road: 'iso', near: [809.8, 754.2], side: 'left', w: 18, d: 6, layby: true },
  { id: 'lb-chaya-1008', road: 'chaya', near: [733.9, 111.2], side: 'right', w: 18, d: 6, layby: true },
  { id: 'lb-dam-2120', road: 'dam', near: [-773.9, -1681.1], side: 'left', w: 18, d: 6, layby: true },
  { id: 'lb-minato-1767', road: 'minato', near: [-3331.7, 2710.0], side: 'right', w: 18, d: 6, layby: true },
];

/** Paved ground that is no lot of its own, level with the road beside it: the container pier, open to drive on. */
export const APRONS = [
  { id: 'pier', name: 'KUROSHIO CONTAINER PIER', road: 'futo', near: [-2960, 3262], side: 'right', w: 300, d: 180.5 },
  ...BREAKERS,
  ...LAYBYS,
];

/** Water stands at sea level everywhere (one sheet), so the reservoir is a basin at the valley head. */
export const LAKES = [{ id: 'reservoir', name: 'KUROSHIO DAM', jp: '黒潮ダム', x: -780, z: -1330, r: 185 }];

/** In the form citygen.js takes; `inside` is inPolygon(polygon) and inland(x, z) > 45. */
export const DISTRICTS = [
  { id: 'downtown', name: 'MINATO CHUO', jp: '湊中央', style: 'downtown', center: [-2050, 2140], angle: -0.42, spacing: [118, 92], bend: 4, breaks: 0.2, hw: 4.6, walk: 2.2,
    polygon: [[-2440, 2030], [-2060, 1925], [-1760, 1745], [-1560, 1650], [-1500, 1790], [-1700, 2110], [-2130, 2330], [-2390, 2330]] },
  { id: 'oldtown', name: 'FURUMACHI', jp: '古町', style: 'midtown', center: [-2850, 2350], angle: 0.06, spacing: [96, 78], bend: 14, breaks: 0.4, hw: 3.6, walk: 1.2,
    polygon: [[-3235, 2045], [-2980, 2025], [-2505, 2025], [-2470, 2380], [-2480, 2580], [-2900, 2690], [-3300, 2695], [-3320, 2400]] },
  { id: 'port', name: 'KUROSHIO PORT', jp: '黒潮港', style: 'port', center: [-2850, 2900], angle: -0.1, spacing: [190, 130], bend: 2, breaks: 0.35, hw: 5.0, walk: 1.0,
    polygon: [[-3290, 2790], [-2900, 2785], [-2430, 2700], [-2330, 2860], [-2540, 2930], [-2800, 3015], [-3060, 3075], [-3200, 3065], [-3280, 2980]] },
  { id: 'saka', name: 'SAKAMACHI', jp: '坂町', style: 'residential', center: [-2780, 1720], angle: 0.5, spacing: [120, 74], bend: 18, breaks: 0.45, hw: 3.4, walk: 0.9,
    polygon: [[-3215, 1960], [-3080, 1720], [-2850, 1450], [-2640, 1300], [-2520, 1500], [-2470, 1780], [-2510, 1955]] },
  { id: 'gyoson', name: 'GYOKO FISHING TOWN', jp: '漁港町', style: 'residential', center: [1760, -1090], angle: 0.2, spacing: [92, 70], bend: 10, breaks: 0.35, hw: 3.4, walk: 0.9,
    polygon: [[1470, -1200], [1720, -1250], [1880, -1225], [1950, -1080], [1860, -930], [1640, -880], [1460, -1040]] },
];
/** The city between and round its districts: built up as midtown, inland only. */
export const CITY_HULL = [[-3340, 1940], [-2980, 1920], [-2490, 1920], [-2090, 1815], [-1805, 1640], [-1520, 1520], [-1480, 1700], [-1480, 2200], [-2200, 2800], [-2600, 3110], [-3340, 3110]];

/** Hamlets: houses along the road only, no streets of their own. `r` is how far houses stand. */
export const HAMLETS = [
  { id: 'inaho', name: 'INAHO HAMLET', jp: '稲穂', at: [-480, 300], r: 170, houses: 22 },
  { id: 'chaya', name: 'CHAYA HAMLET', jp: '茶屋', at: [420, -240], r: 130, houses: 14 },
  { id: 'hoshi', name: 'HOSHI VILLAGE', jp: '星島集落', at: [2080, 1480], r: 180, houses: 24 },
  { id: 'toge-chaya', name: 'SUMMIT TEA HOUSE', jp: '峠の茶屋', at: [-1700, -1950], r: 60, houses: 3 },
];

/** Landmark lots in the form of layout.js LOTS. The headquarters stays first. */
export const LOTS = [
  { id: 'police', kind: 'police', model: 'police_hq', name: 'KUROSHIO POLICE HQ', sign: 'KUROSHIO POLICE', road: 'chuo', near: [-2730.2, 1996], side: 'right', w: 140, d: 110 },
  { id: 'police-minato', kind: 'police', model: 'police_station', name: 'MINATO POLICE STATION', sign: 'MINATO POLICE', road: 'minato', near: [-2659.9, 3005.2], side: 'left', w: 36, d: 28 },
  { id: 'police-toge', kind: 'police', model: 'police_station', name: 'TOUGE POLICE STATION', sign: 'TOGE POLICE', road: 'kuro', near: [-1335.2, -2318.2], side: 'right', w: 36, d: 28 },
  { id: 'police-gyoko', kind: 'police', model: 'police_station', name: 'GYOKO POLICE STATION', sign: 'GYOKO POLICE', road: 'tani', near: [1560.4, -1273.2], side: 'left', w: 36, d: 28 },
  { id: 'police-misaki', kind: 'police', model: 'police_station', name: 'MISAKI POLICE STATION', sign: 'MISAKI POLICE', road: 'misaki', near: [3078.3, -3408], side: 'left', w: 36, d: 28 },
  { id: 'garage-port', kind: 'garage', model: 'garage', name: 'PORT WORKS', sign: 'PORT WORKS', road: 'minato', near: [-2918.7, 3084.6], side: 'left', w: 34, d: 32 },
  { id: 'garage-tani', kind: 'garage', model: 'garage', name: 'TANI MOTORS', sign: 'TANI MOTORS', road: 'tani', near: [554.4, -849.4], side: 'right', w: 34, d: 32 },
  { id: 'garage-kaze', kind: 'garage', model: 'garage', name: 'KAZE TUNING', sign: 'KAZE TUNING', road: 'kaze', near: [2171.9, -2224.8], side: 'left', w: 34, d: 32 },
  { id: 'hideout-dam', kind: 'hideout', model: 'hideout', name: 'DAM WORKS SHED', road: 'dam', near: [-700, -984.8], side: 'left', w: 48, d: 40 },
  { id: 'hideout-cha', kind: 'hideout', model: 'hideout', name: 'TEA FACTORY', road: 'chaya', near: [534.4, -61], side: 'left', w: 48, d: 40 },
  { id: 'hideout-hoshi', kind: 'hideout', model: 'hideout', name: 'HOSHI BOATHOUSE', road: 'umi', near: [2106.5, 1230], side: 'right', w: 48, d: 40 },
];
/** Gas stations in the form of layout.js STATIONS. */
export const STATIONS = [
  { id: 'g1', name: 'KITSUNE OIL MINATO', brand: 'kitsune', road: 'chuo', near: [-2198.2, 1930.9], side: 'left', w: 54, d: 36 },
  { id: 'g2', name: 'HOSHI GAS TANI', brand: 'hoshi', road: 'tani', near: [177.7, -582.8], side: 'right', w: 54, d: 36 },
  { id: 'g3', name: 'KITSUNE OIL HAMA', brand: 'kitsune', road: 'hama', near: [-654.9, 1790.9], side: 'left', w: 54, d: 36 },
  { id: 'g4', name: 'HOSHI GAS MISAKI', brand: 'hoshi', road: 'kuro', near: [2559, -3047.3], side: 'left', w: 54, d: 36 },
];
/** One plaza across both carriageways, between the TANADA and HOSHI BRIDGE interchanges. */
export const TOLLS = [{ id: 'toll-kuroshio', name: 'KUROSHIO TOLL', jp: '黒潮料金所', road: 'c1', s: 3730, at: [92.1, 1401], fee: 600 }];

/** Places without a lot. Greybox: a plain box or nothing; the models come in phase 3. */
export const LANDMARKS = [
  { id: 'bridge-tower-w', name: 'HOSHI BRIDGE WEST TOWER', at: [936.9, 1366.3], height: 58, note: 'H frame, both legs outside the deck, red lights on top' },
  { id: 'bridge-tower-e', name: 'HOSHI BRIDGE EAST TOWER', at: [1315.7, 1521.1], height: 58, note: 'the same' },
  { id: 'container-port', name: 'CONTAINER PIER', at: [-2940, 3340], size: [330, 170], height: 40, note: 'three gantry cranes on the seaward edge, stacks five high' },
  { id: 'lighthouse', name: 'KUROSHIO LIGHTHOUSE', jp: '黒潮岬灯台', at: [3600, -3190], height: 34, note: 'white tower, beam once every 8 s, seen from GYOKO on' },
  { id: 'cedar-shrine', name: 'SUGI SHRINE', jp: '杉神社', at: [250, -1010], note: 'stone steps, a red torii on the TANI road at [430, -775], cedars 30 m tall round it' },
  { id: 'torii-rock', name: 'TORII ROCK', jp: '鳥居岩', at: [-694.2, 2148.3], height: 12, note: 'a torii on the rock, lit at night, seen from HAMA and the expressway' },
  { id: 'rice-terraces', name: 'TANADA RICE TERRACES', jp: '棚田', at: [-540, 1330], size: [260, 200], note: 'eight steps of 2.5 m, water in each, facing the sea' },
  { id: 'rice-plain', name: 'INAHO RICE PLAIN', jp: '稲穂平野', at: [-1080, 800], size: [620, 640], note: 'flat paddies in 40 by 90 m plots, dikes 0.6 m, no trees' },
  { id: 'tea-terraces', name: 'CHAYA TEA ROWS', jp: '茶畑', at: [640, -140], size: [300, 320], note: 'hedge rows 1 m high along the contours, wind fans on poles' },
  { id: 'dam-wall', name: 'KUROSHIO DAM', jp: '黒潮ダム', at: [-790, -1075], size: [210, 14], height: 16, note: 'concrete, south shore of the reservoir, beside the DAM road' },
  { id: 'fishing-harbor', name: 'GYOKO HARBOR', jp: '漁港', at: [2402.7, -1058], size: [260, 60], note: 'quay 1.8 m over the water, two breakwaters, squid boats with white lamps' },
  { id: 'summit-lookout', name: 'KUROSHIO LOOKOUT', jp: '黒潮展望台', at: [-1640, -1890], note: 'gravel pull-off on the valley side of the summit' },
];

export const ZONES = [
  { id: 'city', name: 'MINATO CITY', jp: '湊市', kind: 'city', rect: { x0: -3350, x1: -1550, z0: 1450, z1: 3120 } },
  { id: 'port', name: 'KUROSHIO PORT', jp: '黒潮港', kind: 'harbor', rect: { x0: -3400, x1: -2300, z0: 2780, z1: 3480 } },
  { id: 'shirahama', name: 'SHIRAHAMA BEACH', jp: '白浜', kind: 'coast', circle: { x: -800, z: 1960, r: 420 } },
  { id: 'rice', name: 'INAHO RICE PLAIN', jp: '稲穂平野', kind: 'forest', rect: { x0: -1450, x1: -250, z0: 150, z1: 1450 } },
  { id: 'forest', name: 'CEDAR FOREST', jp: '杉の森', kind: 'forest', rect: { x0: -100, x1: 1650, z0: -2250, z1: -700 } },
  { id: 'reservoir', name: 'KUROSHIO DAM', jp: '黒潮ダム', kind: 'lake', circle: { x: -780, z: -1330, r: 380 } },
  { id: 'tea', name: 'CHAYA TEA HILLS', jp: '茶屋の丘', kind: 'forest', rect: { x0: 250, x1: 1000, z0: -600, z1: 300 } },
  { id: 'hoshi', name: 'HOSHI ISLAND', jp: '星島', kind: 'coast', circle: { x: 1880, z: 1500, r: 460 } },
  { id: 'fishing', name: 'GYOKO FISHING TOWN', jp: '漁港町', kind: 'harbor', circle: { x: 1950, z: -1100, r: 430 } },
  { id: 'cape', name: 'LIGHTHOUSE CAPE', jp: '黒潮岬', kind: 'coast', circle: { x: 3250, z: -3100, r: 520 } },
  { id: 'pass', name: 'TOUGE PASS', jp: '黒潮峠', kind: 'mountain', rect: { x0: -2900, x1: 1650, z0: -3000, z1: 1200 } },
];
/** The city box code reads as CITY. */
export const CITY = { x0: -3350, x1: -1500, z0: 1450, z1: 3120 };

/**
 * The sea must stay open here: nothing taller than 1.5 m inside the wedge from `at` toward `yaw`
 * (0 is +z, south, a quarter turn is +x, east), `half` radians each side, for `reach` meters.
 */
export const VISTAS = [
  { id: 'v-viaduct', road: 'c1', at: [-1914, 2348.3], yaw: 0.5, half: 0.6, reach: 1200, note: 'the viaduct comes down and the whole bay opens on the right' },
  { id: 'v-shirahama', road: 'c1', at: [-865.9, 1765], yaw: 0.4, half: 0.7, reach: 1200, note: 'torii rock' },
  { id: 'v-toll', road: 'c1', at: [-55, 1486], yaw: 0.9, half: 0.6, reach: 1600, note: 'both bridge towers over the toll roofs' },
  { id: 'v-crest', road: 'ohashi', at: [250, 560], yaw: 0.6, half: 0.5, reach: 1800, note: 'top of the hill: bridge, island and sea at once' },
  { id: 'v-causeway', road: 'umi', at: [2112, 559.7], yaw: 1.57, half: 1.4, reach: 2000, note: 'water on both sides, 4 m under the road' },
  { id: 'v-iso', road: 'c1', at: [1244.2, -100.6], yaw: 1.0, half: 0.6, reach: 1400, note: 'the causeway from the side' },
  { id: 'v-harbor', road: 'c1', at: [2137.3, -1162], yaw: 1.2, half: 0.4, reach: 1000, note: 'squid boat lamps' },
  { id: 'v-cape', road: 'c1', at: [2842.2, -2357.6], yaw: 1.3, half: 0.7, reach: 1600, note: 'the last bend, lighthouse ahead on the right' },
  { id: 'v-summit', road: 'kuro', at: [-1700, -1950], yaw: 0.75, half: 0.5, reach: 900, note: 'the whole map: valley, city glow, sea' },
];

/** The time attack runs the pass from the last house of SAKAMACHI to the KAZE junction. */
export const RALLY = { id: 'kuroshio', name: 'KUROSHIO PASS TIME ATTACK', road: 'kuro', start: [-2612.2, 1198.3], finish: [1636.7, -2714.4], checkpoints: 6 };
