# P22 Night and Rain Audit (Kuroshio Coast)

Audited at hour `20.7` (20:42) across `tools/shots/night01.jpg` through `tools/shots/night32.jpg` (191 views, comparison day shots `tools/shots/audit*.jpg` at hour `13` from before P21) and measured with the pure probe `tools/shots/nightaudit.mjs`. Nothing in `src/` was edited.

Probe command:
```
node --import ./tools/kuroshio-hook.mjs tools/shots/nightaudit.mjs
```
Runtime: `20.46s` (ground `6.19s`, net `1.25s`, scatter `11.74s`, extra `0.32s`).

## Headline Numbers

| Metric | Value |
| --- | --- |
| Roads / total length | `332` roads, `258.00 km` |
| Roads with `def.lamps` | `8` (`c1-f`, `c2-f`, `hoshi-oki`, `shima`, `circuit`, `minori`, `unkai`, `oku`) |
| Street lamp poles / heads | `643` poles, `1286` heads (`1139` `lamp-main`, `147` `lamp-back`) |
| Total `scatter.lights` | `3974` |
| Length within 35 m of a lamp | `74.19 km` (`28.8%`) |
| Length inside any light's range | `62.52 km` (`24.2%`) |
| `nightlist` views (`191`) > 35 m from lamp | `112` (`58.6%`) |
| `nightlist` views outside every light range | `157` (`82.2%`) |
| Signalized nodes outside every light range | `425 / 429` (`99.1%`) |
| Dead-end boards outside every light range | `52 / 52` (`100.0%`) |
| Guide signs outside every light range | `12 / 15` (`80.0%`) |
| Aprons outside every light range | `18 / 71` (`25.4%`) |
| Job places dark (out of range or > 15 m) | `7 / 36` (`19.4%`) |
| `poolGrid` overflow cells (`> 12` in 24 m cell) | `23` cells, `85` dropped slots (`63` unique lights) |
| P21 `store` / `garden` / `yard` within 15 m of a light | `60/650` (`9.2%`), `6/421` (`1.4%`), `0/94` (`0.0%`) |
| Rain cover leaks (stations, plazas, lot bays, under-deck) | `0 / 6`, `0 / 1`, `0 / 226`, `0 / 5039` |

---

## Findings (Worst First)

### 1. [HIGH] Street lamps are absent from 324 of 332 roads (71.2% of map length unlit)
- **Where:** All `222` town streets (`downtown`, `oldtown`, `port`, `saka`, `gyoson`, `resort`, `hotels`), `15` of `19` arterials (`tani`, `misaki`, `hama`, `umi`, `minato`, `ohashi`, `chuo`, etc.), `6` of `8` mountain roads (plus most of `unkai` and `oku`), all `31` forest tracks, and all `48` slip ramps.
- **Count:** `324 / 332` roads have no `def.lamps`; `183.81 km / 258.00 km` (`71.2%`) is more than `35 m` from any lamp; `157 / 191` (`82.2%`) of `nightlist` shots lie outside every light's range; `425 / 429` (`99.1%`) signalized crossings and `12 / 15` (`80.0%`) guide signs lie outside every light range.
- **Three worst places:**
  1. `kuro` (`mountain`, `13.09 km`): zero lamps, `7.2%` in any light range (`night11.jpg` `kuro 1090`, `night12.jpg` `kuro 5452, 7633`).
  2. `tani` (`arterial`, `5.89 km`): zero lamps, `6.4%` in any light range; dark signalized crossing at `(480.0, 157.6, -2560.0)` is `175.3 m` from the nearest light.
  3. `umi` (`arterial`, `3.61 km`): zero lamps, `1.7%` in any light range; also `hama 2298, 3830` and `iso 1006` (`night10.jpg`), `minato 812` and `ohashi 2387` (`night08.jpg`), and `hoshimi 2191` (`night07.jpg`).
- **Breakdown by road class (measured):**
  - `expressway`: `4` roads (`2` with `def.lamps` covering both sides via median), `51.84 km`, `99.4%` within `35 m` of lamp, `83.8%` inside `22 m` light range (`c1-f` `20.7%` and `c2-f` `19.5%` centerline dark bands between 52 m median lamps).
  - `arterial`: `19` roads (`4` with `def.lamps`), `52.32 km`, `13.7%` within `35 m`, `16.8%` in any light range, `133` lamps.
  - `street`: `222` roads (`0` with `def.lamps`), `71.78 km`, `2.7%` within `35 m`, `1.1%` in any light range, `0` lamps.
  - `mountain`: `8` roads (`2` partial `def.lamps`), `35.79 km`, `1.8%` within `35 m`, `7.2%` in any light range, `15` lamps.
  - `forest`: `31` roads (`0` with `def.lamps`), `23.58 km`, `0.0%` lit.
  - `ramp`: `48` roads (`0` with `def.lamps`), `22.70 km`, `57.0%` within `35 m` of expressway lamps, `30.7%` in any light range.
- **How known:** Screenshots (`night07.jpg`, `night08.jpg`, `night10.jpg`, `night11.jpg`, `night14.jpg`, `night29.jpg`, `night32.jpg`) show near-black asphalt and unlit curves/edges beyond headlight reach; confirmed by `nightaudit.mjs`.
- **Impact:** At 200 km/h (`55.6 m/s`), drivers on unlit arterials, viaducts (`ohashi`), slip ramps, mountain curves (`shiramine`, `kuro`), and town crossings cannot read the road edge or next bend past the headlights.
- **Likely cause:** `src/world/kuroshio/layout.js` (`STREET_BASE` defines no `lamps` field) and `src/world/kuroshio/design.mjs` (only 8 roads declare `lamps`). Also `LAMP_RANGE = 22` in `src/world/scatter.js` is shorter than half of the `52 m` median spacing on `c1-f` and `c2-f`.
- **Fix:** Add default `lamps` runs by class in `src/world/kuroshio/layout.js` / `design.mjs` (e.g., `street` downtown/midtown/resort `every: 40` alternating, residential/port `every: 55`; `arterial` `every: 44`; `ramp` `every: 48` on outer edge; signalized crossings guaranteed one pole within `18 m`; mountain/forest kept unlit except villages, tunnels, and tight hairpins with retroreflective chevron posts). Raise `LAMP_RANGE` in `src/world/scatter.js` from `22` to `30` (or tighten expressway `every` from `52` to `42`) so expressway lanes have continuous illumination instead of `~20%` dark bands.

---

### 2. [HIGH] Player headlights are wildly overbright, decay linearly (`decay = 1`), aim too high, and stay on in daylight
- **Where:** Everywhere the player drives, both night and day.
- **Count:** `100%` of shots with near trees, walls, signs, viaducts, or opposite expressway parapets; worst in `night07.jpg` (`hoshimi 2191`), `night11.jpg` (`misaki 4015`, `kuro 1090`), `night13.jpg` (`minori 619`), `night14.jpg` (`oku 2922`, `shiramine 745`), and `night32.jpg` (`x-78..x-106`), plus daytime `audit13.jpg` (`minori 619`) and `audit32.jpg` (`x-85 54`).
- **Three worst places:**
  1. `x-78 54` through `x-106 54` (`night32.jpg`): all 5 dead-end chevron boards are blown out solid white with zero red chevrons legible; concrete block walls carry a sharp white stripe.
  2. `misaki 4015` (`night11.jpg`): overhead viaduct deck beams glow bright flat cream from headlights aimed up into the bridge soffit/fascia.
  3. `hoshimi 2191` (`night07.jpg`) and `kuro 1090` (`night11.jpg`): distant tree trunks and foliage blaze bright yellow-green while the immediate foreground asphalt stays dark.
- **How known:** Screenshots (including `audit13.jpg` and `audit32.jpg` showing headlights burning at hour `13`) and exact geometry/irradiance math from `nightaudit.mjs`:
  - `SpotLight(0xfff0d8, 210, 95, 0.42, 0.45, 1)`: `aimPitch = -1.50 deg`, `halfAngle = 24.1 deg`, so `upperConeAngle = +22.57 deg`.
  - Top edge of cone reaches `y = 4.8 m` at `10 m`, `9.0 m` at `20 m`, `13.1 m` at `30 m`, `21.5 m` at `50 m`, `31.8 m` at `75 m`, and `38.1 m` at `90 m`.
  - With `decay = 1` and `exposure = 1.75`, unattenuated `2 * 210 / d * 1.75` is `73.50` at `10 m`, `36.75` at `20 m`, `24.50` at `30 m`, `14.70` at `50 m`, and `8.17` at `90 m` before angle/window falloff.
- **Impact:** Washes out dead-end boards and roadside walls, blasts opposite expressway parapets over the median barrier, illuminates treetops instead of the lane ahead, and wastes GPU/visual clarity in full daylight.
- **Likely cause:** `src/vehicles/car.js` `makeHeadlights()` (`HEAD_CANDELA = 210`, `distance = 95`, `angle = 0.42`, `penumbra = 0.45`, `decay = 1`, `target.position.set(sx * 0.4, 0, sz + 26)`) and `src/drive.js:2536` (`car.lit(s.ignition && !s.totaled)` ignores `uLamp`/`uWet`).
- **Fix:** Switch `makeHeadlights()` to `decay = 2` (or lower `HEAD_CANDELA` sharply if keeping `decay = 1`), pitch target lower (`y = -0.35` to `-0.5` at `z = sz + 26`), narrow vertical/cone spread (`angle = 0.28..0.32 rad`, `penumbra = 0.7`, `distance = 75`), and calibrate intensity (for `decay = 2`: start around `140..180` candela per lamp with `distance = 75`; for `decay = 1`: `25..40` per lamp). Gate `car.lit(...)` in `src/drive.js:2536` on `(psxUniforms.uLamp.value > 0.15 || psxUniforms.uWet.value > 0.35)` like `tailLampsOn` in `models.js`.

---

### 3. [HIGH] `wetStreak()` blows out wet reflections into flat pure-white blobs and runs on gravel shoulders
- **Where:** Every wet shot near lamps, garages, or shoulders (`night05.jpg`, `night10.jpg`).
- **Count:** `5` severe blown-out blobs visible on the 2 inspected storm-cloud sheets (`c1-start-f 12`, `c2-start-f 12`, `shima 755`, `chuo 925`, `misaki 2409`), plus broad flat glare under `c2-start-r 12` (`night05.jpg`) and `misaki 803` (`night10.jpg`).
- **Three worst places:**
  1. `c1-start-f 12` `(-3311.9, 6.0, 2732.6)` (`night05.jpg`): two overlapping `lamp-main` heads (`ahead = 16.0 m`, `left = -4.8 m` and `-9.6 m`, each `c = [5.50, 3.00, 1.10]`) create huge blinding white-cream blobs across the opposite carriageway.
  2. `c2-start-f 12` `(3239.3, 18.4, -3059.5)` (`night05.jpg`): identical twin `lamp-main` overlap producing a blown-out white patch right ahead of the car.
  3. `misaki 2409` `(2849.0, 9.8, -2175.7)` (`night10.jpg`): a single `bldg-garage` light (`d = 11.8 m`, `c = [1.50, 1.45, 1.20]`) paints a flat pure-white blob on the grass/gravel roadside shoulder (`walk = 0`). Also `shima 755` (`CIRCUIT WORKS`, `7` overlapping garage lights) and `chuo 925` (`CHUO SPEED`, `7` overlapping garage lights).
- **How known:** Direct visual comparison of `night05.jpg` and `night10.jpg` against dry shots and `audit05`/`audit10` (blobs absent by day), plus `nightaudit.mjs` math:
  - `wetStreak()` adds `col * s * uWet * 1.6 * uLamp * uLamp` after `s = floor(s * 4.0 + 0.5) / 4.0` with no upper clamp.
  - For a single `SODIUM = [5.5, 3.0, 1.1]` head at `uWet = 1`, `uLamp = 1`, `exposure = 1.75`: at `s = 1.0`, linear RGB is `[15.4, 8.4, 3.1]`; even the lowest quantized step `s = 0.25` is `[3.9, 2.1, 0.8]`. Two heads double it past `30` linear red, clipping all channels white.
  - `wetStreak()` cuts off at `range * 0.9` (`19.8 m` for `LAMP_RANGE = 22`, `13.5 m` for back head, `5.0 m` for vending) and only runs inside `poolLight()` where `d < L0.w`, so wet roads outside lamp range (`hama 2298, 3830`, `iso 1006`, `hoshi-oki 1023`) look mostly dry/dark.
- **Impact:** Destroys night rain look with pasted-on white cutouts right in the driver's forward field, and hides real wet road sheen further down the road.
- **Likely cause:** `src/render/psx.js:169-185` (`wetStreak()` un-clamped gain `1.6`, hard 4-step quantization, `range * 0.9` cutoff inside `poolLight()`) and `src/world/build-roads.js:424` (`shoulder = psxLambert({ map: shoulderTexture(), baked: true, wet: true })`).
- **Fix:** Remove `wet: true` from `shoulder` in `src/world/build-roads.js:424`. In `wetStreak()` (`src/render/psx.js`), replace `1.6` with `0.22..0.32`, soften or raise quantization steps (`8` levels or smooth `s`), apply a soft rolloff/clamp on accumulated `gWet` (e.g., `gWet = gWet / (1.0 + gWet * 0.65)` or `min(gWet, vec3(1.2))`), and decouple streak length from `L0.w` (or extend `range` slightly for wet reflections) so reflections stretch cleanly along wet asphalt rather than turning into clipped white discs.

---

### 4. [HIGH] Dead-end chevron boards are 100% unlit by street lights and completely washed out by headlights
- **Where:** Dead-end spurs (`x-78` through `x-106`, plus all other dead-end spurs across the island).
- **Count:** `52 / 52` (`100.0%`) dead-end boards lie outside every light's range. All `5` pictured on `night32.jpg` (`x-78 54`, `x-85 54`, `x-92 54`, `x-99 54`, `x-106 54`) blow out completely white with unreadable red chevrons.
- **Three worst places:**
  1. `(961.1, 4.5, 3368.7)`: `211.1 m` from nearest light.
  2. `(473.1, 162.9, -2630.9)`: `184.9 m` from nearest light.
  3. `(1298.4, 4.8, 2087.1)`: `182.1 m` from nearest light.
  (Also pictured blown out: `x-78 54` `(1498.1, 6.7, -1001.6)` on `night32.jpg`.)
- **How known:** `night32.jpg` shows pure white horizontal bars at the end of every spur; `nightaudit.mjs` confirms `52 / 52` outside every light range.
- **Impact:** At speed on an unlit spur, the board reads as a bright white strip with no directional chevron warning until the driver is already braking on top of it.
- **Likely cause:** `src/world/build-roads.js` `deadEndMat()` (lines 553-586) uses high-albedo `#f2f2ee` white on `psxLambert` with no amber warning lamps, which clips pure white under `HEAD_CANDELA = 210` (`decay = 1`) from `src/vehicles/car.js`.
- **Fix:** Lower the headlight intensity/decay (Finding 2), tone white chevron albedo in `deadEndMat()` from `#f2f2ee` to `#c8c6be`, and optionally add small retroreflective/blinking amber end lamps (similar to breaker lot lamps in `breaker-view.js`) or subtle `lit` accent at night.

---

### 5. [HIGH] Rain streaks lag behind storm clouds by one screenshot sheet (clouds without streaks, stars with streaks)
- **Where:** Every rain sheet pair (`night05`, `night10`/`night11`, `night15`/`night16`, `night20`/`night21`, `night25`/`night26`, `night30`/`night31`).
- **Count:** `6` storm-cloud sheets (`night05`, `night10`, `night15`, `night20`, `night25`, `night30`) show overcast grey storm clouds and active `uWet` shader blobs with zero rain streaks; `5` following clear starry sheets (`night11`, `night16`, `night21`, `night26`, `night31`) show full bright white rain streaks against clear starry skies.
- **Three worst places:**
  1. `night05.jpg` (`c1-start-f 12`, `c2-start-f 12`, `shima 755`): storm clouds and wet blobs, zero streaks.
  2. `night10.jpg` (`chuo 925`, `misaki 2409`, `hama 2298`): storm clouds and wet blobs, zero streaks.
  3. `night11.jpg` (`misaki 4015`, `kaze 700`, `tanada 609`, `chaya 784`, `kuro 1090`, `kuro 3271`): clear starry sky, zero clouds, full rain streaks falling.
- **How known:** Direct inspection of `night05.jpg`, `night10.jpg`, `night11.jpg` (and sheets `15/16`, `20/21`, `25/26`, `30/31`). In code, `src/world/world.js:331` `setWeather(level)` updates `this.weather`, `this.wet`, `this.cloud`, `uWet`, fog, and sky, but does NOT call `this.rain.update(...)`; `src/render/rain.js:126` only flips `this.lines.visible = look.streaks > 0` inside `stepWeather(dt, vel, at)`.
- **Impact:** Breaks rain realism if any caller switches weather via `setWeather()` without stepping `stepWeather()` before rendering (note: could not inspect the shot capture script itself, so see "Could not check" below for whether this affects live gameplay or only the capture harness).
- **Likely cause:** `src/world/world.js:331` (`setWeather()` does not sync `this.rain.update(0, level, ...)`).
- **Fix:** Call `this.rain.update(0, level)` inside `World.applyWeather()` or `World.setWeather()` in `src/world/world.js` so rain visibility and streak uniforms stay immediately consistent with clouds and `uWet`.

---

### 6. [HIGH] `poolLight()` creates razor-sharp circular lamp-pool cutoff rings across asphalt and barriers
- **Where:** Every street lamp pool on `c1-f`, `c1-r`, `c2-f`, `c2-r`, `circuit`, `kuro 11995`, and `minori 619`.
- **Count:** Affects all `1286` street lamp heads (`643` poles) and all `4` expressway/circuit/village lit stretches; also applies the same hard floor discontinuity in `beamLight()`.
- **Three worst places:**
  1. `circuit 706` and `circuit 2117` (`night07.jpg`): giant hard-edged beige disc cutting sharply across the entire asphalt curve and kerb.
  2. `minori 619` `(-1787.2, 11.9, 1230.5)` (`night13.jpg`): sharp diagonal-curved bright pool edge bisecting the double-yellow line right in front of the car.
  3. `c1-f 2302, 5370, 8439` / `c1-r 769, 2306, 5380` / `c2-r 4163` (`night01`..`night04`): repeated sharp semicircular rings on expressway lanes and barriers.
- **How known:** Screenshots (`night07.jpg`, `night13.jpg`, `night05.jpg` `c2-start-r 12`) plus exact shader math in `nightaudit.mjs`:
  - `src/render/psx.js:231-241`: `POOL_BANDS = 7`, `e = floor(e * 7.0 + 0.35) / 7.0`. At `e = 0.65 / 7 = 0.0929`, output jumps discontinuously from `0.0` to `0.1429`.
  - For `spot = 1` (`LAMP_RANGE = 22`, peak `0.62`, spill `0.12`): inside the cone the jump cuts off sharply at `17.2 m` radius; outside the cone `0.12 * 0.62 = 0.0744 < 0.0929`, so the intended faint outer spill is clipped entirely to `0`.
  - For `spot = 0` (`r = 22`): clipped sharply at `15.3 m` radius instead of fading to `22 m`.
- **Impact:** Pools read as hard geometric decals rather than light, and the dead outer spill widens the dark bands between lamps on Route 1 and Route 2 (`20.7%` and `19.5%` outside 22 m range).
- **Likely cause:** `src/render/psx.js` `poolLight()` (line 238) and `beamLight()` (line 214) using `floor(e * POOL_BANDS + 0.35) / POOL_BANDS`.
- **Fix:** Either replace the hard step with smooth attenuation (`e` directly, or blend `mix(e, banded, 0.35)`) or raise `POOL_BANDS` to `12..16` with `0.0` threshold smoothing (`e * smoothstep(0.0, 0.14, e)`) and raise outer spill on `spot = 1` from `0.12` to `0.22..0.28` so light bridges between poles.

---

### 7. [MEDIUM] `poolGrid` overflows in 23 cells, dropping 85 gas-station and toll-plaza canopy light slots
- **Where:** The toll plaza and gas stations (dense `24 x 24 m` cells exceeding `POOL_PER_CELL = 12`).
- **Count:** `23` overflow cells out of `8140` non-empty cells; `85` dropped light slots across `63` unique lights (`53` `station-canopy`, `26` `plaza-canopy`, `6` station lights `r = 10`). `0 / 146` vending lights dropped.
- **Three worst places:**
  1. Toll plaza cell `(80.0, 1424.0)`: `18` lights in cell, `6` `plaza-canopy` slots dropped (neighboring cell `(104.0, 1376.0)` has `17` lights, `5` dropped).
  2. Gas station `g4` cell `(2552.0, -3064.0)`: `18` lights in cell, `6` dropped (`station-canopy` and `r = 10` light `[0.30, 0.50, 1.00]`).
  3. Gas station `g5` cell `(-2368.0, -2680.0)` and `g6` cell `(4136.0, 2480.0)`: `18` lights each, `6` dropped (`station-canopy` and `r = 10` lights). (Also `g1` `(-2200.0, 1904.0)`: `17` lights, `5` dropped.)
- **How known:** Measured by `nightaudit.mjs` running `poolGrid(scatter.lights, WORLD_HALF + 100)`.
- **Impact:** Uneven dark patches or missing light pools under gas station forecourts and toll plaza lanes (notably `station-canopy` is dim `[0.60, 0.66, 0.74]`, so it always loses sorting priority to stronger nearby lights).
- **Likely cause:** `src/render/pool-grid.js` (`POOL_CELL = 24`, `POOL_PER_CELL = 12`), combined with `16` canopy lights per station (`96 / 6`) and `12` canopy + `2` mast lights per toll plaza overlapping nearby lamps.
- **Fix:** Increase `POOL_PER_CELL` from `12` to `16` or `20` (1 extra texel fetch in `poolLight` for `16`, 2 for `20`), or reduce redundant canopy lights in `placeStation` / `placeHighway` (e.g., `6..8` stronger wider-range canopy lights per station instead of `16` overlapping `r = 13` lights).

---

### 8. [MEDIUM] Unlit `psxBasic` materials (signs, shopfronts, vending, stations, lots, bridge cables) glow flatly at 100% day and night
- **Where:** Town shopfronts and signs, vending machines, gantries, guide signs, toll plazas, gas stations, landmark lots (`PIT IN`, `CHUO SPEED`, `CIRCUIT WORKS`), and Hoshi Great Bridge suspension cables.
- **Count:** `100%` of these materials across `44` gantries, `15` guide signs, `204` vending machines, `6` gas stations, `226` lots, `495` shops + recessed `block`/`tower`/`apartment` ground floors, and the `ohashi` cable span.
- **Three worst places:**
  1. `ohashi 2387` (`night08.jpg`): suspension cables (`psxLine({ color: 0xb8bcc0 })`) glow stark bright cream-white against the dark night sky and unlit deck.
  2. `hotels-b91 121` and `hotels-b98 250` (`night29.jpg`): bright poster-collage `shopfront` facades glow flatly with zero street light pool on the dark sidewalk in front.
  3. `shima 755` (`night05.jpg`, `CIRCUIT WORKS`) and `chuo 925` (`night10.jpg`, `CHUO SPEED`), plus `minori 619` (`night13.jpg` and `audit13.jpg`, vending machine blowing out pure white even by day!).
- **How known:** Direct code inspection:
  - `src/world/props.js:343-346`: `band`, `sign`, `shopfront`, `shopsign` omit `lit: true` (only `shop` at line 342 has `lit: true`).
  - `src/world/build-vending.js:40`: `front` omits `lit: true` (`color: 0xe6e6e6`).
  - `src/world/build-gantries.js:49`: `sign` omits `lit: true`.
  - `src/world/build-guide-signs.js:55`: `sign` omits `lit: true`.
  - `src/world/build-highway.js:470-471`: plaza `sign` and `glass` omit `lit: true`.
  - `src/world/gas-station.js:550-565`: `brandLit`, `fascia`, `red`, `yel`, `grn`, `atlas`, `shop` omit `lit: true`.
  - `src/world/build-lots.js:97-98`: `glow` and `sign` omit `lit: true`.
  - `src/world/build-harbors.js:137`: `psxLine({ color: 0xb8bcc0 })` unlit cables.
  And `src/world/buildings.js:779-789`: `light()` emits a street light for `konbini`, `garage`, `shop`, `walkup`, `parking`, some `machiya`, or `b.sign >= 0`, but NOT for `block`, `tower`, or `apartment` recessed `shopfront` facades when `b.sign < 0`.
- **Impact:** Flat pasted-on look at night and blown-out vending machines/signs by day; signs and shops float brightly without lighting the ground beside them.
- **Likely cause:** Missing `lit: true` on `psxBasic(...)` materials and `psxLine` for bridge cables; missing `shopfront` light in `buildings.js` `light()`.
- **Fix:** Pass `lit: true` (or switch to `psxLambert` with `baked: true` for non-backlit panels like guide signs without lamps, bridge cables, and unlit `gas-station` fascia/trim); dim `build-vending.js` `front` color from `0xe6e6e6` to `0xb4b8bc` with `lit: true`; darken `build-harbors.js:137` cables to `psxLambert`/dimmed `psxLine({ color: 0x3b424c })` or scale cable color by `uLamp`; add a soft `range = 7` warm sidewalk light for `block`/`tower`/`apartment` bays using `shopfront` when `b.sign < 0`.

---

### 9. [MEDIUM] Double-yellow center lines show straight through zebra crossings and intersections
- **Where:** Town multi-lane intersections on `night29.jpg` and `audit29.jpg`.
- **Count:** Visually confirmed at `4` pictured intersections (`oldtown-a28 198`, `resort-b77 369`, `resort-a84 544`, `hotels-b98 250`); likely affects multi-lane town junctions across all `444` junctions wherever `junctionPatch` overlaps `laneAsphaltTexture` roads.
- **Three worst places:**
  1. `hotels-b98 250` (`night29.jpg` and `audit29.jpg`): solid double-yellow line cuts directly between white zebra bars and straight through the entire crossing box.
  2. `resort-b77 369` (`night29.jpg` and `audit29.jpg`): double-yellow lines cross straight through the intersection and zebra bars right in front of the player.
  3. `resort-a84 544` (`night29.jpg` and `audit29.jpg`): same center-line bleed across crosswalk and box.
- **How known:** Visual inspection of `night29.jpg` and `audit29.jpg` plus `nightaudit.mjs` + code read:
  - `resort-b77 369`, `resort-a84 544`, `hotels-b98 250`: `rLift = 0.030..0.031 m`, `markY - roadY = +0.045 m` (`patch` is at `+0.006 m` above road, `zebra` at `+0.008 m` above patch).
  - `src/world/build-roads.js:153-157` zeroes skirts and sidewalks inside `inJunction` but keeps emitting the `surf` lane ribbon triangles underneath the patch.
  - `src/world/junctions.js:343` sets `PATCH_LIFT = 0.006` (only `6 mm`), and `junctionMat` in `src/world/build-roads.js:489` has no `polygonOffset`.
- **Impact:** Visually messy intersections at night and day; weakens the read of stop lines and crosswalk edges.
- **Likely cause:** Unclipped `surf` triangles inside `inJunction` (`src/world/build-roads.js:153-157`) paired with only `6 mm` `PATCH_LIFT` (`src/world/junctions.js:343`) and no `polygonOffset` on `junctionMat`.
- **Fix:** Raise `PATCH_LIFT` from `0.006` to `0.015` (and `marking` offset from `+0.008` to `+0.012`), add `polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2` to `junctionMat` and `-2/-4` to `markingMats()` in `src/world/build-roads.js`, and skip `surf` quads wholly inside `inJunction`.

---

### 10. [MEDIUM] Terrain and snow albedo multiplier (`1.9`) makes night snow peaks glow icy-white against the dark sky
- **Where:** High mountain peaks visible on the horizon from expressways, bridges, and mountain roads.
- **Count:** Visually obvious on `c2-f 15363`, `c2-r 1388`, `c2-r 15264`, `ohashi 796` (`night08.jpg`), `unkai 2384`, `unkai 3974`, `oku 974`, `shiramine 745`, and `shiramine 2236` (`night14.jpg`).
- **Three worst places:**
  1. `oku 974` (`night14.jpg`): bright icy-white ridge peak behind dark valley walls.
  2. `shiramine 2236` (`night14.jpg`): bright sunlit-looking blue-white snowfield above black foreground curve.
  3. `unkai 3974` (`night14.jpg`): bright snow slope left horizon (also `ohashi 796` distant snowy pyramid peak in `night08.jpg`).
- **How known:** Screenshots (`night08.jpg`, `night14.jpg`) and `nightaudit.mjs` math: `build-terrain.js:58` multiplies vertex colors by `1.9` (`build-range.js:76` by `1.55`). `SNOW = 0xb4bccd` times `1.9` produces `[1.34, 1.40, 1.53]` (above `1.0` linear before moonlight `1.7`, hemi `1.3`, and `exposure = 1.75`).
- **Impact:** Snow peaks look self-lit or daytime-bright compared to the dark `0x070a14` fog and `0x1e2540` horizon, breaking night horizon depth.
- **Likely cause:** `src/world/build-terrain.js:58` (`mat.color.setScalar(1.9)`) and `src/world/build-range.js:76` (`mat.color.setScalar(1.55)`).
- **Fix:** Clamp or lower the scalar specifically for snow vertices inside `highGround()` / the `psx-alpine-ground` patch (e.g., multiply snow albedo by `0.48..0.55` so `SNOW * 1.9 * 0.52 = ~0.70..0.80` max linear albedo, keeping night snow visibly cool-grey without clipping white), and do the same in `build-range.js`.

---

### 11. [MEDIUM] Ocean night shallow band (`#17323a`) is brighter and greener than the night sky horizon, and moon glint speckles fire at night
- **Where:** Coastal and bridge views (`ohashi 2387` `night08.jpg`; `c2-r 1388` `night04.jpg`).
- **Count:** Applies to all open sea and coastal bay views at night.
- **Three worst places:**
  1. `ohashi 2387` (`night08.jpg`): teal-blue shallow water left and right of the bridge is noticeably brighter and greener than the dark navy horizon above the land.
  2. `c2-r 1388` (`night04.jpg`): crisp bright white pixel moon-glint dots sparkle on the left sea.
  3. `c2-r 15264` (`night04.jpg`): coastal bridge water bright enough to show sharp silhouette contrast against dark shoreline trees.
- **How known:** `night08.jpg` (`ohashi 2387`) and earlier `night04.jpg` check; code in `src/world/ocean.js:29` (`BAND_COLORS.night = [0x17323a, 0x0f2633, 0x0a1b2a, 0x07121e]`) and line 44 (`GLINT_COLOR.moon = 0xcfe0ff`, `GLINT_CUT = 0.965`), vs `src/render/daylight.js` `NIGHT.fog = 0x070a14`, `NIGHT.horizon = 0x1e2540`.
- **Impact:** Water looks detached/cyan-lit against the dark navy night sky and ground silhouettes.
- **Likely cause:** `src/world/ocean.js:29` (`BAND_COLORS.night` hue shifted green-teal and slightly high luminance for shallow band `0x17323a`) and bright moon glint threshold (`GLINT_CUT = 0.965`, `0xcfe0ff`).
- **Fix:** Shift `BAND_COLORS.night` closer to `NIGHT.horizon` / `NIGHT.fog` indigo (`[0x10192b, 0x0b1322, 0x080e1a, 0x050912]`) and dim moon glint color (`0x6b7fa3` or raise `GLINT_CUT` to `0.985`).

---

### 12. [MEDIUM] P21 new building kinds (`garden`, `store`, `yard`) and `fillBareBlocks` buildings add almost zero night lighting
- **Where:** Back-block residential, commercial, and port/industrial infill across the town (`build-roads` / `town` chunks).
- **Count:** `1165` P21 infill structures (`650` `store`, `421` `garden`, `94` `yard`). `yard`: `0 / 94` (`0.0%`) within `25 m` of any light. `garden`: `6 / 421` (`1.4%`) within `15 m`. `store`: `60 / 650` (`9.2%`) within `15 m`. Also `warehouse`: `0 / 29` (`0.0%`) within `15 m`.
- **Three worst places:**
  1. `port-a42 299` (`night28.jpg`): dark corrugated warehouse/yard canyon with zero lights.
  2. All `94` `yard` container lots (`0.0%` lit within `25 m`).
  3. All `421` `garden` lots (`98.6%` > `15 m` from any light) and `650` `store` sheds (`90.8%` > `15 m` from any light).
- **How known:** Measured by `nightaudit.mjs` and verified in `src/world/buildings.js:730-776` (`fillBareBlocks` sets `b.sign = -1` and never calls `light()`) and `light()` (`buildings.js:779-789`, which has no branch for `garden`, `store`, `yard`, or `warehouse`).
- **Impact:** Large black voids behind town street rows, making newly added P21 detail (containers, gardens, sheds) invisible at night.
- **Likely cause:** `src/world/buildings.js` `fillBareBlocks()` and `light()`.
- **Fix:** Add occasional dim security/flood lights on `yard` (e.g., 1 warm sodium light `range = 14`, `c = [1.0, 0.85, 0.55]` on 1 in 3 yards) and `warehouse` (1 doorway light `range = 11` on loading bays), and place small porch/lantern lights on street-facing `house` / `garden` paths once town street lamps (Finding 1) are added.

---

### 13. [MEDIUM] Floating/useless rooftop beacon lights on police lots and one buried `oku_station` light
- **Where:** `police_hq`, all `6` `police_station` lots, and upper `oku_station`.
- **Count:** `7` police rooftop lights (`1` `police_hq`, `6` `police_station`) above `max(12 m, 0.9 * range)`; `1` `oku_station` light buried below terrain.
- **Three worst places:**
  1. Upper `oku_station` at `(-2964.1, 510.0, -3092.2)`: light sits `5.65 m` under terrain (`hf = 515.7`), lighting nothing outside the ridge.
  2. `police-toge` `(-1326.5, 310.2, -2288.4)`: `model:police_station` light `18.2 m` above ground with `range = 8 m` (also `(-2662.3, 22.3, 2971.4)`, `(1563.0, 35.9, -1304.1)`, `(4083.3, 43.9, 2675.1)`, `(3076.2, 43.5, -3377.1)`, `(-3036.6, 161.6, -2677.7)`).
  3. `police` HQ `(-2707.5, 22.2, 2085.6)`: `model:police_hq` light `14.5 m` above ground with `range = 14 m`.
- **How known:** Measured by `nightaudit.mjs` checking `scatter.lights` against `ground.at(x, z, y + 1).h`. (Note: `breakwater-beacon` at `(2580.0, 4.0, -1162.0)` is `18.0 m` above the seabed `hf = -14.0`, which is expected over water.)
- **Impact:** Minor wasted `poolGrid` / light slots; `oku_station` back slope loses intended illumination.
- **Likely cause:** Exported light coordinates in `assets/models/police_station.json`, `assets/models/police_hq.json`, and `assets/models/oku_station.json` (plus steep slope cutting behind upper `oku_station`).
- **Fix:** Remove or zero-range pure beacon marker lights that illuminate no geometry (replace with `psxFlare` if meant as a visual beacon) in `police_station.json` / `police_hq.json`, and move the rear `oku_station` light outward along the station's `+z` front or raise it above `hf`.

---

### 14. [MEDIUM] Visible repetition in `shopfront` poster collages and building window textures
- **Where:** Downtown/midtown/resort avenues and mid-rise towers (`night05.jpg`, `night27.jpg`, `night29.jpg`).
- **Count:** All buildings using `shopfront` share 1 `128 x 128` tile; all buildings of each facade kind share 1 `8 x 8` bay (`24 x 24 m`) texture (`wall`, `wallBand`, `wallTile`, `wallFlat`).
- **Three worst places:**
  1. `hotels-b91 121` (`night29.jpg`): identical bright yellow/blue/red poster-collage `shopfront` repeats back-to-back on the left sidewalk.
  2. `hotels-b98 250` (`night29.jpg`): exact same `shopfront` collage on the right beside repeating cool/warm window blocks.
  3. `hoshi-oki 1023` (`night05.jpg`): horizontal lit bands (`wallBand` 2-6 bay runs) repeat sharply across multiple tall towers.
- **How known:** Direct observation on `night05.jpg` and `night29.jpg`, plus `src/render/textures.js:1171-1185` (`wallFlat` always lights stair column `i % 4 === 3` with `COOL`; `wallBand` uses a fixed seeded 8x8 sheet) and `src/world/props.js:345` (single `shopTexture()` atlas).
- **Impact:** Breaks illusion of a dense Japanese city street at night, especially along brightly lit resort/hotel strips.
- **Likely cause:** One shared `emissiveMap` per facade kind (`src/render/textures.js` `windowTextures()`) and one shared tile in `shopTexture()`.
- **Fix:** Create 3-4 distinct `shopTexture()` tiles (convenience store, izakaya warm curtains, darkened shuttered storefront, pharmacy/cafe) indexed by `bd.seed % 4` UV offset; add per-building UV `u, v` offset (`(seed % 8) / 8`) and vary `emissive` tint/intensity slightly via vertex color or a second `night` seed variant for `wallBand` and `wallFlat`.

---

### 15. [MEDIUM] Rear license plate and exhaust tips blow out white under street lamps
- **Where:** Directly underneath sodium lamps and at night start points.
- **Count:** Visually confirmed across `c1-start-f/r`, `c2-start-r 12` (`night05.jpg`), `circuit 706, 2117` (`night07.jpg`), `misaki 803` (`night10.jpg`), `kuro 3271` (`night11.jpg`), `minori 619` (`night13.jpg`), and `x-78 54` (`night32.jpg`).
- **Three worst places:**
  1. `circuit 706` and `circuit 2117` (`night07.jpg`): `TG 31-77` plate and quad exhaust chrome glow stark white-yellow.
  2. `c2-start-r 12` (`night05.jpg`): entire rear bumper/diffuser and exhaust tips overexposed in the flat yellow lamp pool.
  3. `minori 619` (`night13.jpg`) and `misaki 803` (`night10.jpg`): plate clipped solid white while surrounding car body sits dark.
- **How known:** Direct observation on `night05.jpg`, `night07.jpg`, `night10.jpg`, `night11.jpg`, `night13.jpg`, `night32.jpg`.
- **Impact:** Distracting highlight clipping on the player car right at center screen whenever passing under a lamp.
- **Likely cause:** High `SODIUM = [5.5, 3.0, 1.1]` (`src/world/scatter.js`) fed into `uLocalColor` + `exposure = 1.75` (`src/render/daylight.js` `NIGHT_GRADE`) and bloom threshold `0.8` (`src/render/stage.js:35`).
- **Fix:** Soft-clamp `uLocalColor` on the player car in `src/world/world.js` (e.g., cap luminance or multiply `sampleLight` by `0.45..0.6` when feeding `uLocalColor`) and drop `SODIUM` from `[5.5, 3.0, 1.1]` to `[3.2, 1.8, 0.7]` (with `LAMP_RANGE` raised per Finding 1 so roads stay well lit).

---

### 16. [LOW] Gaps in the 8 roads that already declare street lamps
- **Where:** `unkai`, `hoshi-oki`, `shima`, `oku`, `minori`, `c1-f`, `c2-f`.
- **Count:** `19` gaps `> 40 m` on lamp-equipped roads (`4` partial-run end gaps plus internal gaps caused by junctions/`clearOfRoads`/`onDeck` skips).
- **Three worst places:**
  1. `unkai` (`runs: [-2992,-1746] to [-2846,-1734]`, `every: 28`): only `2` poles actually placed, spaced `112.0 m` apart (4x the requested spacing).
  2. `shima` (`runs: [4180,2360] to [2860,1250]`, `every: 40`): actual median spacing `80.0 m`, p90 `120.0 m`, max `320.0 m` (gaps `s = 7640..7800` `180 m` at `(3812.4, 9.0, 1060.1)` and `s = 7120..7240` `140 m` at `(4099.9, 10.1, 1484.6)`).
  3. `hoshi-oki` (`all: true`, `every: 36`): actual median spacing `72.0 m`, p90 `144.0 m`, max `180.0 m`.
- **How known:** Measured by `nightaudit.mjs` comparing requested `run.every` against actual placed `scatter.lamps` spacing.
- **Impact:** Sporadic unlit black pockets on roads intended to be lit (especially `unkai` shrine approach and `hoshi-oki`).
- **Likely cause:** `placeLamps()` in `src/world/scatter.js` skips a slot completely whenever `onDeck && !(median && road.def.median)`, `spans` (+/- `6 m`), `!clearOfRoads`, or `hidesLot`, without trying +/- `4..8 m` offsets along `s` or swapping to the opposite side.
- **Fix:** In `placeLamps()`, when a candidate fails `spans` or `clearOfRoads`/`hidesLot`, retry shifts `[4, -4, 8, -8]` and the opposite `side` before dropping the pole.

---

### 17. [LOW] Dark job pickup/drop aprons and rural lay-bys
- **Where:** `7` open aprons serving courier jobs (`jobPlaces`) and `18` aprons/lay-bys across rural and mountain roads.
- **Count:** `7 / 36` (`19.4%`) job places are `> 15 m` from or outside the range of every light; `18 / 71` (`25.4%`) aprons have their center outside every light's range.
- **Three worst places:**
  1. `lb-chaya-1008` `(729.4, 22.0, 119.9)`: `190.7 m` from nearest light (also `lb-dam-2120` `(-769.4, 64.8, -1672.4)` at `139.0 m`, `lb-misaki-3553` `(3573.7, 18.9, -3020.9)` at `133.8 m`).
  2. Job apron `pier` (`KUROSHIO CONTAINER PIER`, `(-2959.7, 4.0, 3275.7)`): `25.1 m` from nearest light (`inRange = false`).
  3. Job aprons `ap-lodge` (`(-2148.1, 200.1, -2676.5)`, `18.8 m`, `inRange = false`) and `ap-market` (`(-650.6, 11.5, 598.3)`, `17.9 m`, `inRange = false`).
- **How known:** Measured by `nightaudit.mjs` importing `jobPlaces()` from `src/race/job.js`.
- **Impact:** Players stopping to pick up/drop cargo or duck into rural lay-bys pull into dark bays.
- **Likely cause:** No dedicated yard lamp at `ap-*` aprons or `pier` entrance; lay-bys have no pole light.
- **Fix:** Add 1 pole light (`range = 22`, `c = [2.2, 1.8, 1.2]`) at the front corner of each `ap-*` job apron and the `pier` entrance, and a subtle dim lantern/reflector post on `layby` P-signs.

---

### 18. [LOW] Storm-cloud dome shows dark oval holes in overcast weather
- **Where:** Storm-cloud sheets `night20.jpg` (`ic-hoshi-*`), `night25.jpg` (`sc-ryoshi 592`), `night30.jpg` (`x-15 59`, `x-29 67`), and subtly `night05.jpg` (`c1-start-r 12`).
- **Count:** Visible on at least `4` storm sheets (`5`+ panels).
- **Three worst places:**
  1. `c1-start-r 12` (`night05.jpg` top-right): dark horizontal oval pocket in upper-left storm clouds.
  2. `ic-hoshi-fx/fn/rx/rn` (`night20.jpg`): dark oval cloud gap overhead.
  3. `sc-ryoshi 592` (`night25.jpg`): dark hole against overcast cover.
- **How known:** Visual observation (`night05.jpg` re-checked directly; `night20`/`night25`/`night30` logged in initial pass).
- **Impact:** Minor sky artifact during storms.
- **Likely cause:** `src/render/sky.js:87-96` (`DOME_FRAG` uses `t = mix(0.7, 0.2, uCloud)` and `shade = clamp(1.0 - smoothstep(t, t + 0.35, n) * 0.7 + (n - nSun) * 2.5, 0.0, 1.0)`), where low `fbm` pockets stay uncovered against `uZenith`/`uMid` black or hit `uCloudDark = 0x0a0e1a`.
- **Fix:** Lower overcast threshold `t` to `0.05..0.1` when `uCloud > 0.8` and raise `uCloudDark` slightly from `0x0a0e1a` to `0x161c2a` so thick storm cover reads evenly dark grey rather than black holes.

---

## Unclear Visual Observations (Did Not Invent Causes)

1. **Tall glowing amber-gold vertical spire (`night07.jpg` `circuit 2117`, `night08.jpg` `minato 2436`, `night08.jpg` `ohashi 2387`, `night14.jpg` `oku 974`, `night32.jpg` `x-78 54`, plus `sc-kaigan 266`, `sc-iso 286`):** Absent in `audit07.jpg` (`circuit 2117`) and `audit32.jpg` (`x-78 54`). `nightaudit.mjs` checked bearings from all 6 shots against all `scatter.landmarks`, `harbors.gates`, `harbors.masts`, `resort.wheel`, and `breaker-sign` breakers; none matched a single tall vertical needle across those divergent directions (`circuit 2117` looks west, `minato 2436` looks east, `oku 974` looks west). Could not inspect the shot capture script or run WebGL to isolate which mesh draws it. Needs a live scene-graph toggle check.
2. **Cyan rounded dome/arch over the left corner at `resort-b77 369` (`night29.jpg`):** Not present in `audit29.jpg`. `nightaudit.mjs` found two nearby signals (`d = 3.3 m`, `4.3 m`, `yRel = 5.3 m`), a third ahead on the left (`d = 15.8 m`, `ahead = 6.9 m`, `left = 14.2 m`), and a `block` building with cyan `sign = 1` (`[0.30, 0.90, 1.00]`) further down (`ahead = 29.1 m`, `left = 26.7 m`). Unclear from the static image whether this is an additive `psxFlare` from the green traffic signal (`FLARE_SIZE = 1.1`, pulled `size * 1.2` toward the camera in `src/render/psx.js:569`) overlapping the building or a separate night-only emissive mesh.
3. **Two dark triangular silhouettes on the right at `sc-hana 236` (`night25.jpg`):** `nightaudit.mjs` found six `tree kind=7` instances (`ahead = 7.7..29.0 m`, `left = -16.6..-26.4 m`) and no buildings or landmarks within `150 m`; most likely dark pine/cypress silhouettes, though not fully clear against the dark storm horizon.

---

## Checked and Found Right

- **P20 ocean/road voids confirmed fixed:** `dam 3501`, `mori 940` (`night13.jpg`), `oku 2922` (`night14.jpg`), and `x-85 54` (`night32.jpg`) all have solid terrain and road surfaces where P20 saw cyan voids.
- **Rain cover (`src/world/rain-cover.js`):** `524` roofs checked (`6` stations, `1` plaza, `517` lot roofs). `0` uncovered station centers, `0` uncovered plaza centers, `0` uncovered lot bay centers, `0 / 5039` uncovered under-deck samples, and `0` expressway median `CoverGrid` leaks.
- **Lamp/light collision hygiene:** `0` lamp heads within `2.2 m` of a tree trunk, `0` lamp poles inside buildings, `0` non-deck lamp bases off ground by `> 0.6 m` (`280` median lamps sit cleanly on decked expressways where `ground.at()` misses the median slab), `0` lamp poles `< 8 m` apart, `0` lights strictly inside building boxes, and `1286 / 1286` expected lamp heads accounted for (`1139` `lamp-main` + `147` `lamp-back`).
- **Landmark lots, stations, and gantries lit:** All `226` lots (`12` `garage`, `146` `garage_pit`, `10` `hideout`, `51` `hide`, `7` `police`) have model lights (`maxDist <= 5.0 m` for garages/pits/hideouts/hides), all `6` stations have lights (`1.6 m` from center), and `44 / 44` overhead gantries lie within light range.
- **Expressway/scenic highlights that look good at night:** Red torii shrine lit vividly against snow (`unkai 3974`, `night14.jpg`), `kuro 3271` log breaker hazard lighting (`night11.jpg`), `c1-r 5380` toll plaza canopy, and `hotels-a105 208` Ferris wheel glow.
- **Traffic signal heads:** Clearly readable at night (`minato 812` `night08.jpg`, `hoshimi 730` `night07.jpg`, `resort-b70/b77/a84` `night29.jpg`).

---

## Could Not Check

- **Live WebGL / driving at 200 km/h:** Only static screenshots and pure Node geometric/shader checks were allowed; could not check frame-rate stability, motion blur, bloom pulsing, light-trail smears at speed, or eye adaptation across dusk-to-night transitions.
- **Shot capture script:** Cannot inspect or run the capture harness that produced `night01..32.jpg`, so could not verify whether the rain-streak lag (Finding 5) comes from `setWeather()` alone in the harness or also during runtime weather transitions.
- **Dynamic night lights:** Traffic headlights/tail lights, police lightbars, helicopter searchlight, breaker collapse sparks, welder flicker, and lighthouse rotating beam are not captured reliably in static frames or pure `scatterWorld` checks.
- **Unidentified vertical golden spire and `resort-b77 369` cyan dome:** Require a live browser/Three.js scene-graph inspection to hide meshes one by one.
- **Rain audio and wiper/spray cues:** Out of scope for static screenshots and pure modules.
