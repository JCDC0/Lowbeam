# P20: Kuroshio Coast Road and Building Audit

Audit of every road, building, and place in Kuroshio Coast (`src/world/kuroshio/design.mjs`, `src/world/kuroshio/layout.js`, and shared `src/world/` code). Nothing in `src/` was modified.

## Commands run and summary numbers

1. `node --import ./tools/kuroshio-hook.mjs tools/shots/audit.mjs` (19.7s inside script, exit 0)
   - Counts: `roads=332`, `junctions=444`, `buildings=3292`, `lamps=643`, `poles=379`, `vending=317`, `guides=15`, `gantries=31`, `rails=4028`, `barrier=4319`, `fenceSteps=83272`, `trees=534389`, `greenery=39531`, `lots=226`, `stations=6`, `aprons=71`, `pits=146`.
   - Reachability from `chuo`: `332/332` roads reached, `0` unreachable roads, `0` unreachable flats/lots.
2. `node tools/propaudit.mjs --map=kuroshio` (exit 0)
   - `44806 circles, 104289 boxes`, **`0 shapes where cars drive {}`**.
3. `node --import ./tools/kuroshio-hook.mjs tools/seamaudit.mjs --map=kuroshio` (exit 0)
   - **`18 seam faults { hole: 7, overlap: 6, walk: 4, step: 1 }`**.
4. Screenshots inspected: `tools/shots/audit01.jpg` through `tools/shots/audit32.jpg` (all 191 views listed in `tools/shots/auditlist.txt`).

---

## Findings (worst first)

### 1. [HIGH] Stale occlusion culling hides terrain, road, and junction chunks after camera jumps
- **Count:** 9 pictured shots across 3 symptoms (4 missing terrain+road/ocean voids, 1 missing road ribbon showing grass, 4 missing `junctions-*` asphalt patches exposing road lines through intersections and zebras).
- **Three worst places:**
  1. `dam s=3501` `(-466.5, 14.2, -924.6)`, `audit13.jpg`: road and terrain under the car are missing; turquoise ocean plane at `y=0` is exposed while timber fence and grass tufts float over it (818 m jump from `dam 2100`).
  2. `oku s=2922` `(-3479.3, 173.3, -1986.5)`, `audit14.jpg`: snow terrain and road ribbon are missing; white guard rails float over turquoise ocean with sun glints (1,630 m jump from `oku 974`).
  3. `sc-kamoshika s=261` `(-3468.8, 254.1, -1648.5)`, `audit26.jpg`: gravel track and snow bank under the car are missing; fence and tufts float over turquoise ocean with glints (809 m jump from `sc-karamatsu 398`).
  - Also affected: `mori s=940` `(782.0, 89.4, -1867.9)` (`audit13.jpg`, left terrain chunk missing beside visible road, 1,566 m jump), `x-85 s=54` `(1698.3, 59.8, -2749.4)` (`audit32.jpg`, road chunk missing between both block walls showing flat grass, 1,758 m jump), and `hotels-b98 s=250` `(3653.4, 9.0, 1967.7)`, `resort-a84 s=544` `(3400.5, 9.0, 1116.4)`, `resort-b77 s=369` `(3597.1, 9.0, 1323.8)` (`audit29.jpg`), plus `hoshimi s=730` `(3286.6, 15.5, 2083.7)` (`audit07.jpg`) where unchunked `road-markings` and `roads-*` show double-yellow lines through missing `junctions-*` patches and zebra gaps.
- **How known:** Picture plus measured geometry. `audit.mjs` verified all affected coordinates have valid heights and no terrain burial: `dam 3501` `ry-hf=+0.2 m`, `mori 940` `+0.2 m`, `oku 2922` `+0.2 m`, `sc-kamoshika 261` `+0.2 m`, `x-85` cross-section from `s=10..82` including bulb `hw=8.3` is `+0.25..+0.54 m` across all 5 lanes, and `hotels-b98`/`resort-a84`/`resort-b77` have `patchY=9.037` (`0.006 m` above road ribbon) and `zebra=9.045` (`0.014 m` above road ribbon).
- **Severity for a player at speed:** High. After any teleport or camera jump over 25 m (respawn, fast travel, closing the map view, leaving a garage, screenshot jump), 75% of previously hidden chunks stay invisible for 3 frames, leaving ocean voids, grass-covered roads, or broken intersections.
- **Likely cause in code:** `src/world/world.js` `World.update()` refreshes `c.hidden` only when `(i + this.turn) % 4 === 0`, ignoring camera jumps even though `Horizon.update()` in `src/world/horizon.js` resets all sectors when jumping more than `JUMP = 25` m or `|dy| > 4` m. Separately, `src/world/build-ocean.js` (`OCEAN_FRAG`) does not gate `GLINT` on `isLake < 0.5`, so inland ocean pixels sparkle underneath missing mountain chunks.
- **Suggested fix:** Return a boolean `jumped` from `Horizon.update(eye)` (when `all` is true) and, in `World.update()`, when `jumped` or transitioning out of `reach` (map view), recompute `c.hidden` for every seen chunk (and always clear `c.hidden = false` when `d - radius < 330`). In `src/world/build-ocean.js`, gate the `GLINT` block with `isLake < 0.5`.

---

### 2. [HIGH] Junction seam holes, overlaps, steps, 5-arm acute junctions, and tight non-hairpin bends
- **Count:** `seamaudit.mjs` reports **18 seam faults** (`hole: 7, overlap: 6, walk: 4, step: 1`). `audit.mjs` reports **15 acute junction angles (< 55 deg)**, **2 junctions with > 4 arms**, **4 zebra corners overlapping other carriageways**, and **25 tight bends** (of which 5 are city street bends tighter than mountain hairpins).
- **Three worst places:**
  1. `hotels-a111` / `hotels-a110` / `hotels-b100` at `(3827.0, 9.0, 2232.6)`: 5-arm junction with **`6.9 deg`** angle between `hotels-a111` and `hotels-a110`; `seamaudit` reports `hole hotels-a111 s 8-12 ... 2.75 m` and `overlap hotels-a110 s 289-289 ... 1.45 m`.
  2. `port-a42` / `port-a41` / `port-b36` at `(-2851.5, 9.0, 2888.8)`: 5-arm junction with **`0.2 deg`** angle between `port-a41` and `port-a42`; `seamaudit` reports `hole port-a42 s 6-8 ... 2.15 m`, `overlap port-a41 s 489-489 ... 0.64 m`, and `hole port-b36 s 112-112 ... 0.25 m`.
  3. `oldtown-a32` `s=470-478` `(-2589.6, 7.2, 2607.4)`: **`R = 8.0 m` (`86.2 deg / 12 m`)** tightest bend on the map, right beside acute junctions `(-2590.1, 7.8, 2578.1)` (`11.1 deg`) and `(-2587.3, 7.3, 2602.5)` (`21.8 deg` and `33.3 deg`).
  - Other seam faults: `port-a40` `(-2656.2, 7.0, 2738.0)` (`hole 1.42 m`, `overlap 0.74 m`, `step 0.19 m`), `c2-f` on `minato` `(-3336.2, 6.1, 2727.8)` (`overlap 0.78 m`), `x-43` `(1844.2, 6.0, -927.6)` (`hole 0.77 m`), `c1-r` on `minato` `(-3323.7, 6.1, 2752.2)` (`overlap 0.54 m`), `c1-f` on `kuro` `(3226.4, 18.1, -3038.7)` (`overlap 0.49 m`), `saka-a57` `(-2743.3, 8.2, 1953.3)` (`hole 0.36 m`), `x-10` `(4073.8, 9.7, 1395.8)` (`hole 0.28 m`), `walk` overlaps at `resort-a90` `(3632.5, 9.0, 1707.3)` (`0.26 m`), `oldtown-a29` `(-2945.8, 7.5, 2447.0)` (`0.20 m`), `hoshi-oki` `(2360.3, 9.0, 1329.1)` (`0.07 m`) and `(2359.7, 9.0, 1310.9)` (`0.00 m`).
  - Other tight city bends: `hotels-b95` `s=86-94` `(3345.9, 13.4, 2087.7)` `R=9.4 m`, `resort-b75` `s=110-114` `(3314.7, 9.4, 1661.5)` `R=11.0 m`, `downtown-b0` `s=58-62` `(-2400.4, 6.7, 2254.5)` `R=11.5 m`, `saka-b44` `s=214-218` `(-3157.7, 11.2, 1858.9)` `R=12.0 m`. (The 20 `kuro`/`dam` hairpins at `R=13.3-15.8 m` are intentional mountain switchbacks.)
  - Zebra overlaps: **4** corners on `hotels-a103`, worst at `(3877.7, 9.0, 1734.5)` (hits `hotels-b100`), `(3894.9, 9.0, 1736.2)` (hits `resort-b80`), `(3762.2, 9.0, 1723.9)` (hits `hotels-b99`).
- **How known:** Measured by `seamaudit.mjs` and `audit.mjs`.
- **Severity for a player at speed:** High. Holes up to 2.75 m, overlaps up to 1.45 m, a 0.19 m step, and 0.2-6.9 deg 5-arm merges disrupt driving lines, curbing, and visual continuity.
- **Likely cause in code:** `src/world/citygen.js` (`cityStreets`) and `src/world/kuroshio/layout.js` (`cutLooseEnds`, `cutForks`, `MOVES`) leave near-parallel forks (`port-a41`/`a42`, `hotels-a110`/`a111`, `oldtown-a32`/`b20`) merging into one 10 m junction radius (`MERGE = 10` in `src/world/junctions.js`). In `src/world/markings.js` `overOtherRoad()`, checking outside `patchHeight` still lets corners inside `hotels-a103` touch adjacent roads within the 0.1 m overlap threshold.
- **Suggested fix:** Trim/terminate the redundant parallel arm before the merge (or enforce a minimum fork angle of `35 deg` in `cutForks` instead of only `FLAT = 0.64` on frame tips), cap city street bend radius at `>= 16 m` during `MOVES`/`cutForks` (replace `BEND = 62` or re-route `oldtown-a32` cleanly as a T), and trim `c1`/`c2` ends by `0.5-0.8 m` where they overlap `minato` and `kuro`. In `markings.js`, increase `OVERLAP` check margin or skip zebras whose corners come within `0.3 m` of another carriageway.

---

### 3. [HIGH] Expressway exits missing overhead gantries on viaducts
- **Count:** 9 exit ramps with fewer than 2 gantries; **4 have 0 gantries**.
- **Three worst places:**
  1. `ic-hoshi-fx` `(2574.5, 20.0, 900.3)` (`c2-f`, 0 gantries).
  2. `ic-hoshi-rx` `(2544.2, 20.0, 1739.7)` (`c2-r`, 0 gantries).
  3. `ic-marina-fx` `(1367.7, 20.0, 2908.4)` (`c2-f`, 0 gantries) and `ic-shirahama-rx` `(-1500.0, 20.0, 2999.1)` (`c2-r`, 0 gantries).
  - Five more have only 1 gantry: `ic-city-fx` `(-2756.5, 16.5, 2698.0)`, `ic-city-rx` `(-1976.1, 16.8, 2402.2)`, `ic-taniw-fx` `(-1654.5, 7.3, 2177.7)`, `ic-marina-rx` `(530.4, 20.0, 2970.5)`, `ic-shirahama-fx` `(-660.0, 20.0, 3013.2)`.
- **How known:** Measured by `audit.mjs` (`EXIT RAMPS WITH <2 GANTRIES`).
- **Severity for a player at speed:** High. On `c2` viaducts players approach exits at highway speed with zero advance overhead signage.
- **Likely cause in code:** `src/world/gantries.js` `placeGantries()` `fit()` returns `null` whenever `C.lifted && C.liftAt(s) > 1.2`.
- **Suggested fix:** Allow viaduct gantries mounted directly to the deck edge/parapet and median barrier (`outer = 0.4`, `inner = 0.4`, anchored at deck height `y` instead of dropping to `ground.hf.at(x, z)`), removing the `liftAt(s) > 1.2` block when `C.def.median` is present.

---

### 4. [HIGH] Doubled highway guard rails at `c1`/`c2` joins and pinched `rail`+`net` spacing
- **Count:** **24** parallel doubled `highway.rails` pairs (`d = 0.0 m`) at **2 unique locations**; **92** `rail` + perimeter `net` pairs closer than `1.0 m` (**35 closer than `0.6 m`**).
- **Three worst places:**
  1. `(3241.9, 17.9, -3006.9)`: 12 parallel overlapping `highway.rails` pairs at `d = 0.0 m` (east end join near `kuro`).
  2. `(-3360.2, 6.1, 2753.7)`: 12 parallel overlapping `highway.rails` pairs at `d = 0.0 m` (west end join near `minato`).
  3. `(-465.4, 9.3, 1621.7)` on `c1-f`: `rail` and perimeter `net` fence only **`0.1 m`** apart (next worst: `0.4 m` at `(-3128.8, 6.2, 2729.7)` and `(1041.8, 10.0, 175.4)`).
- **How known:** Measured by `audit.mjs`.
- **Severity for a player at speed:** High for visual flicker/doubled collision surfaces at the 2 overlapping expressway rail joins; medium for the 35 pinched `rail`+`net` spots.
- **Likely cause in code:** `src/world/highway.js` `placeHighway()` generates outer guard rails independently for `c1` and `c2` (or adjacent overlapping ramp/stub segments) without deduplicating coinciding slots, and `src/world/fences.js` `buildAreaField()` uses `FENCE_MARGINS.expressway = 2.2` on a 4 m SDF grid with Chaikin smoothing, which lets `net` drift inward within `0.1-0.5 m` of `RAIL.offset`.
- **Suggested fix:** Deduplicate `rails` in `cleanRailTrack` or after merging tracks (drop segments within `0.6 m` and `cos(dyaw) > 0.9` of an existing rail). Raise `FENCE_MARGINS.expressway` and `FENCE_MARGINS.ramp` from `2.2` to `3.0` m (or enforce `>= 1.1 m` clearance from `highway.rails` inside `fences.js`).

---

### 5. [HIGH] Lit signal junctions missing signal heads, plus one pole in a police lot
- **Count:** **1 lit node with 0 signal heads**, **8 lit nodes with 1 signal head**, **1 signal pole inside a lot**, **39 signal poles offset > 0.5 m from terrain**.
- **Three worst places:**
  1. Node `314` at `(1495.5, 0.0, -1147.2)` (`gyoson-b60`, `gyoson-a67`, `x-14`): **0 signal heads**.
  2. `saka-a57` at `(-2748.0, 7.7, 2013.6)`: signal pole stands inside the `police` HQ lot.
  3. Node `26` `(2690.0, -3095.0)`, node `76` `(-2587.3, 2602.5)`, node `108` `(-2477.1, 1662.7)`: only **1 signal head** for a multi-arm lit crossing (other 5 single-head nodes: `125`, `286`, `288`, `323`, `328`). Worst terrain-offset poles: `diff = 0.8 m` on `hoshimi` `(3287.7, 15.9, 2096.1)`, `minato` `(-3007.9, 20.4, 1545.2)`, `minato` `(-2702.5, 39.1, 1289.1)`.
- **How known:** Measured by `audit.mjs`.
- **Severity for a player at speed:** High at node `314` (traffic obeys an invisible light with no heads) and medium on single-head nodes and the lot pole.
- **Likely cause in code:** `src/world/signals.js` `placeSignals()` drops a signal head when stepping back `SIGNAL.steps = 6` times by `0.6 m` fails `clear()` or `inRoad()`, leaving the node without heads rather than falling back to a longer mast arm. It also does not test `ground.lots` (`padDistance`) before placing a pole.
- **Suggested fix:** Check `ground.lots` inside `clear()` (skip or push around lots). Increase `SIGNAL.steps` to `10` (or try the near-left corner fallback with a mast arm) whenever a lit node would end up with fewer than 2 heads; extend pole base downward by `1.0 m` (`py - 1.0`) when `hf` drops away beside a sidewalk.

---

### 6. [MEDIUM] Sharp vertical grade break on `saka-a58` and extreme gravel grades
- **Count:** **112 sharp `dg` vertical breaks (> 6% over 4 m)** and **43 steep grade samples**. Many `sc-*` breaks correspond to intentional `bumps` in `src/world/kuroshio/design.mjs` (and `chaya`/`yama` steep crests match intentional `JUMPS`). Excluding designed bumps/jumps, asphalt street `saka-a58` stands out sharply.
- **Three worst places:**
  1. `saka-a58` `s=136` `(-3062.8, 19.9, 1881.3)`: **`dg = 17.2%` over 4 m** (no bump/jump entry; abrupt crest/dip on a town street).
  2. `sc-rindo` `s=904` `(-1875.6, 200.7, -696.2)`: `-26.0%` grade (on intentional bump `[-1879.0, -705.6]`, height `1.5 m`, half `15 m`).
  3. `sc-sugi` `s=904` `(50.4, 109.2, -1466.6)`: `-24.8%` grade (on intentional bump `[51.7, -1475.1]`); `sc-karamatsu` `s=408` `(-2700.5, 280.8, -1902.3)`: `-23.9%` grade (on intentional bump `[-2698, -1894]`).
- **How known:** Measured by `audit.mjs`.
- **Severity for a player at speed:** Medium. `saka-a58` at `17.2%` over 4 m causes an abrupt pitch change on a narrow residential street.
- **Likely cause in code:** `src/world/roads.js` `capStreetGrade()` iterates 8 passes holding junction heights `hard[i]` fixed; when two close junctions in `saka` force a tight elevation change across a short link, the break concentrates right next to a pinned sample.
- **Suggested fix:** Increase smoothing passes/width around pinned nodes on `saka-a58` (or adjust `saka-a58` endpoint height / raise `smooth` passes from 8 to 16 with a 2-sample vertical easing pass).

---

### 7. [MEDIUM] Roads lifted over terrain without bridge entries, and `umi` deck transition gap
- **Count:** **33 stretches** hanging `> 0.8 m` over terrain without `WALL_LIFT` retaining walls, **9 spots** lifted `> WALL_LIFT` with no bridge entry, and **1 deck transition gap**.
- **Three worst places:**
  1. `umi` `s=1034.2` `(1721.5, 4.9, -273.7)`: deck transition enter gap of **`1.1 m`** (`hf=3.8 m`).
  2. `gyoson-b61` `s=76-84` `(1597.4, 12.3, -1199.6)`, `gyoson-b60` `s=100-108` `(1497.7, 12.0, -1159.0)`, and `gyoson-b62` `s=72-80` `(1704.1, 11.2, -1214.3)`: **`+1.5 m`** above terrain with `lift = 0.0`.
  3. `saka-b46` `s=556-564` `(-2874.7, 18.1, 1864.0)` and `saka-b45` `s=752-760` `(-3046.8, 8.5, 1975.4)`: **`+1.4 m`** above terrain with `lift = 0.0`.
  - Lifted samples missing bridge entries: `c1-r s=8932` `(-3032.3, 7.5, 2752.0)` (`lift=1.2`), `c2-r s=644` `(-3979.2, 9.1, 2859.9)` (`1.3`), `c2-r s=1676` `(-3805.3, 9.5, 3754.9)` (`1.3`), `c2-r s=10308` `(2757.2, 9.2, 393.5)` (`1.2`), `c2-r s=12372` `(3589.5, 8.9, -1493.0)` (`1.3`), `ohashi s=1292` `(413.4, 13.2, 959.9)` (`1.3`), `umi s=628` `(1442.2, 10.4, -568.6)` (`1.2`), `tanada s=820` `(-444.8, 13.8, 1478.9)` (`1.2`), `ic-city-rx s=444` `(-2241.5, 7.2, 2709.2)` (`1.2`).
- **How known:** Measured by `audit.mjs`.
- **Severity for a player at speed:** Medium (visual overhang/exposed `SINK` skirt edges on hills and coastal causeway transition).
- **Likely cause in code:** `src/world/roads.js` `buildProfile()` sets `lift = 0` on non-explicit lifts even when `capStreetGrade` pushes a street `1.0-1.5 m` above `hf`, and `scatter.js` bridge span detection starts slightly past `WALL_LIFT` (`1.2` vs `1.3`).
- **Suggested fix:** Extend `ribbon()` skirt drop in `src/world/build-roads.js` (or lower `WALL_LIFT` threshold for retaining walls from `1.2` to `0.8` m) so short embankment hangs have concrete retaining faces down to `hf - 0.15 m`, and ensure bridge spans start at the first sample with `lift > 0.8`. On `umi` around `s=1007..1097`, soften the `elev` ramp into the causeway cut (`1027: 5 -> 1097: -1.5`).

---

### 8. [MEDIUM] Utility poles stand 0.4 to 0.6 m from carriageway edges
- **Count:** **299 / 379 utility poles (79%)** have `< 0.6 m` edge clearance (min **`0.4 m`** after pole radius `0.18 m`); **301** have `< 0.8 m`; **18** have `dy` `0.5-1.8 m` vs terrain `hf`.
- **Three worst places:**
  1. `x-43` `(1866.4, 6.2, -1052.1)` (`walk=0.9`, `clr=0.4 m`).
  2. `saka-a59` `(-3127.1, 9.5, 1944.7)` (`walk=0.9`, `clr=0.4 m`).
  3. `saka-b44` `(-3065.7, 15.8, 1720.0)` (`walk=0.9`, `clr=0.4 m`).
  - Visually noticeable right beside the white edge line in `audit09.jpg` `tani 2208` `(-558, 445)` and `audit12.jpg` `yama 1029` `(-1386, 68)`. Worst terrain offset: `dy = 1.8 m` at `(-3023.0, 19.0, 1888.4)`.
- **How known:** Measured by `audit.mjs` and pictured (`audit09.jpg`, `audit12.jpg`).
- **Severity for a player at speed:** Medium. Clipping a curb on narrow `walk=0.9` or `1.0` streets leaves almost no mirror/body margin before hitting a solid concrete pole.
- **Likely cause in code:** `src/world/poles.js` `placePoles()` sets `off = road.hwAt(ps) + (road.walk ? road.walk - 0.3 : SKIRT + 0.6)`. When `walk` is `0.9 m` (`saka`, `gyoson`, `x-43`), the pole's inner face sits `0.9 - 0.3 - 0.18 = 0.42 m` from the lane edge.
- **Suggested fix:** Use `off = road.hwAt(ps) + Math.max(road.walk - 0.2, 0.95)` (or place poles behind the sidewalk at `hw + walk + 0.25` when `walk < 1.2`), and extend pole footings down by `Math.max(0.4, road.y - hf + 0.2)` on sloped streets.

---

### 9. [MEDIUM] Continuous fences and block walls block house, shop, and machiya entrances
- **Count:** **456 buildings** have a solid fence/wall/rail directly between their front door and the road (`451` on `walk === 0`, `5` on `walk > 0`): `house:timber 178`, `house:rail 107`, `house:wall 98`, `house:farm 30`, `machiya:wall 26`, `shop:wall 16`, `house:net 1`.
- **Three worst places:**
  1. `hama s=766` `(-2295.9, 5.2, 2725.1)`, `audit09.jpg`: pink ramen shop front and neon sign open straight into a continuous 1.5 m concrete block wall with zero opening or sidewalk.
  2. `shima` `(1422.7, 8.3, 2142.4)` (`walk=0`): house front blocked by white steel guard rail (`rail`); also seen along `shima 3774` (`audit06.jpg`).
  3. `minori s=619` `(-1787, 1230)` (`audit13.jpg`) and `kuro s=9814` `(1042, -2741)` (`audit12.jpg`): house fronts blocked by solid block walls / timber fences.
- **How known:** Measured by `audit.mjs` and pictured (`audit06.jpg`, `audit09.jpg`, `audit11.jpg`, `audit12.jpg`, `audit13.jpg`).
- **Severity for a player at speed:** Medium (immersion and street readability; shops look walled off from the road).
- **Likely cause in code:** `src/world/fences.js` `makeClassifier()` and `placeFences()` run continuous perimeter barriers along every non-paved road edge (`walk === 0`, hamlets, and city borders) without leaving gate gaps for building fronts, while `src/world/buildings.js` `placeBuildings()` spawns `house`, `shop`, and `machiya` facing those roads.
- **Suggested fix:** Pass `buildings` into `placeFences()` gap-cutting and omit fence steps spanning `2.6 m` centered in front of `house`, `townhouse`, `machiya`, `shop`, and `konbini` doorways (or keep perimeter fences off `walk === 0` village fronts within 2 m of a building front edge).

---

### 10. [MEDIUM] Buildings sunk 1.8 to 4.3 m into hillsides on their front door face
- **Count:** **178 buildings** sunk `> 1.8 m` anywhere on their footprint; **105** have their **front door face** buried `> 1.8 m`.
- **Three worst places:**
  1. `house` at `(-2810.1, 13.3, 1865.4)` (`saka`): `lo=13.6`, `hi=17.6`, **`fSink = 4.3 m`**.
  2. `walkup` at `(-2630.5, 29.3, 1400.5)` (`saka`): `lo=29.7`, `hi=33.4`, **`fSink = 4.1 m`**.
  3. `house` at `(1528.4, 7.7, -1160.5)` (`gyoson`): `lo=8.0`, `hi=11.7`, **`fSink = 4.0 m`**.
  - Next worst: `apartment` `(-3056.2, 15.9, 1744.9)` (`sink=4.3 m`), `townhouse` `(1515.2, 9.0, -1163.6)` (`fSink=3.9 m`).
- **How known:** Measured by `audit.mjs`.
- **Severity for a player at speed:** Medium (entire ground floor doors and windows buried into slopes in `saka` and `gyoson`).
- **Likely cause in code:** `src/world/buildings.js` `fits()` permits up to `hi - lo <= 4` m across a footprint and anchors the base at `b.y = lo - 0.3`, burying the uphill front face by up to `4.3 m`.
- **Suggested fix:** Add a foundation plinth down to `lo - 0.5` and set `b.y` to the front-edge midpoint height (or `Math.max(lo, frontMid - 0.3)`), and tighten front-face slope rejection to `frontHi - frontLo <= 2.2` m (skip or use smaller `house` footprints on steep lots).

---

### 11. [MEDIUM] `PIT IN` roadside garage front edge sits 0.4 m from expressway edge lines
- **Count:** **146 roadside pits**; minimum pad center offset is **`11.0 m`** (`hd = 5.0 m`, `hw = 5.6 m` on `c1`/`c2`).
- **Three worst places:**
  1. `c2-r s=12488` `(3632.3, 9.0, -1600.8)` (`audit04.jpg`), nearest pit `pit-c2-r-2` (`11.3 m` away): red-and-yellow `PIT IN` awning hangs right beside the top edge of the expressway lane at high speed.
  2. `c1-r s=6918` `(-1211.3, 8.5, 1949.5)` (`audit02.jpg`), `pit-c1-r-2` (`off=11.0 m`, `0.4 m` past white line).
  3. `misaki s=803` `(2176, -909)` (`audit10.jpg`), `pit-misaki-2` (`off=11.8 m`, `0.4 m` past white line).
- **How known:** Pictured (`audit02.jpg`, `audit04.jpg`, `audit10.jpg`) and measured (`audit.mjs`).
- **Severity for a player at speed:** Medium. At 200+ km/h on `c1`/`c2`, the `PIT IN` canopy visually encroaches over the outer white line and leaves minimal run-off.
- **Likely cause in code:** `src/world/ground.js` `makePad()` places pads at `off = road.hw + road.walk + 0.4 + hd` regardless of road class, so expressways (`walk = 0`) get only `0.4 m` setback.
- **Suggested fix:** Use a larger setback for `cls === 'expressway'` (e.g. `off = road.hw + 2.2 + hd`) or recess the `garage_pit` canopy by `1.2 m` in its Blender layout.

---

### 12. [MEDIUM] Unmarked spur dead ends, inconsistent forest sidewalks, and trees near turning bulbs
- **Count:** **52 unconnected spur turning bulbs** (0 with dead-end signs/chevrons/bollards); **26 spurs with sidewalks** vs **28 without**; **4 trees within 1.5 m** of turning bulb asphalt; **3 non-spur un-tapered open ends**.
- **Three worst places:**
  1. `x-102` `(-2848.3, 3.6, 3162.0)`: tree (`kind=7`) stands **`0.2 m`** from the widened `hw=11.5 m` turning bulb edge (`d=11.7 m`).
  2. `x-103` `(-2583.2, 43.1, 1274.7)`: tree (`kind=7`) stands **`0.6 m`** from the turning bulb edge (`d=-12.1 m`); `x-79` `(1951.8, 8.6, -1181.2)` is `1.0 m` (`d=12.5 m`) and `x-105` `(-2450.7, 19.3, 1639.8)` is `1.3 m`.
  3. `x-78 54`, `x-99 54`, `x-106 54` (`audit32.jpg`): tactile town sidewalks run straight into forest/woods dead-end bulbs with no end sign or bollards (while `x-64`, `x-71`, `x-85`, `x-92` have no sidewalk).
  - Non-spur open ends (all reachable from their other ends): `shirahama-oki` end `(-1080.0, 9.0, 3265.0)` (`60.3 m` from `ic-shirahama-fx`), `port-b36` start `(-2861.8, 6.9, 2784.6)` (`104.7 m` from `port-a42`), `hotels-a103` start `(2887.4, 9.0, 1652.3)` (`70.5 m` from `resort-b70`).
- **How known:** Measured by `audit.mjs` and pictured (`audit31.jpg`, `audit32.jpg`).
- **Severity for a player at speed:** Medium (unexpected unmarked dead ends at night; trees 0.2-0.6 m from asphalt on turning bulbs).
- **Likely cause in code:** `src/world/kuroshio/layout.js` `links` copies `of.walk` whenever the parent road is a `street` without checking `cityStyle` at the spur end, and adds no dead-end props. `src/world/forest.js` `roadDistance()` (and `src/world/roads.js` `RoadNetwork.influence()`, latent) read `r.hw` instead of `r.hwAt(s)`.
- **Suggested fix:** Change `r.hw` to `r.hwAt(k * r.path.step)` in `forest.js` `roadDistance()` and `r.hwAt(h.s)` in `roads.js` `influence()`. Set `walk: 0` on spurs whose midpoint falls outside `cityStyle()`. Place a dead-end chevron or bollard arc at the back of every spur bulb (`TURN_HW = 11.5`), and verify whether `shirahama-oki`, `port-b36`, and `hotels-a103` should taper or terminate with a barrier/lot.

---

### 13. [LOW] Fence steps below water level
- **Count:** **123** fence steps with `min(ay, by) < -0.3 m`.
- **Three worst places:**
  1. `net` at `(-4121.6, -1.3, 3301.8)` (`y = -1.3 m`).
  2. `net` at `(-3744.8, -1.2, 2733.4)` (`y = -1.2 m`).
  3. `net` at `(3239.1, -1.1, -3620.9)` (`y = -1.1 m`).
- **How known:** Measured by `audit.mjs`.
- **Severity for a player at speed:** Low (edge of coast/sea bed near `c2` and cape; largely below sea level or under bridges).
- **Likely cause in code:** `src/world/fences.js` checks `SEA_DROP = 0.9` on step endpoints but allows spans crossing coastal dips up to `-1.3 m`.
- **Suggested fix:** Drop any fence step whose `min(ay, by) < WATER_LEVEL - 0.1` instead of `-0.9`, or clamp to `WATER_LEVEL` when backed by a seawall.

---

### 14. [LOW] Empty concrete blocks in `port` and smaller voids in other districts
- **Count:** `port`: **22 / 344 cells (6.4%)**, all bare `concrete`; `gyoson`: `3 / 212 (1.4%)`; `hotels`: `3 / 944 (0.3%)`; `oldtown`: `2 / 821 (0.2%)`; `downtown`: `1 / 507 (0.2%)`; `resort`: `1 / 1323 (0.1%)`.
- **Three worst places:**
  1. `port` `(-2965.0, 6.8, 2800.0)`: `79.2 m` to nearest building (bare asphalt/concrete block, visually seen in `audit28.jpg` `port-b35 101`, `port-a42 299`, and `audit08.jpg` `minato 2436`).
  2. `port` `(-2940.0, 6.9, 2800.0)`: `76.4 m` to nearest building.
  3. `hotels` `(2880.0, 9.0, 1950.0)`: `63.9 m` to nearest building (`gyoson` `(1635.0, 6.0, -900.0)` `56.3 m`).
- **How known:** Measured by `audit.mjs` and pictured (`audit08.jpg`, `audit28.jpg`).
- **Severity for a player at speed:** Low (wide flat grey asphalt expanses feel unfinished).
- **Likely cause in code:** `src/world/buildings.js` `STYLES.port` uses huge footprints (`warehouse` `w: [30, 60]`, `d: [22, 36]`, `weight: 0.66`) on a wide `port` grid (`spacing: [190, 130]` in `design.mjs`), so rejected footprints leave entire 70-80 m blocks empty.
- **Suggested fix:** Add smaller `garage`/`shed`/`container` filler footprints (`w: [12, 24]`, `d: [10, 16]`) to `STYLES.port` and try a fallback smaller lot when a large warehouse fails `fits()`, or scatter container stacks/parked trailers on empty `port` concrete cells.

---

### 15. [LOW] Giant bare walls flush to sidewalks and 12 backwards buildings
- **Count:** **64** large bare side/back walls (`>= 16 m`) flush to street sidewalks; **24** `warehouse`/`factory` fronts flush to sidewalks; **12** buildings whose back faces a road while their front sees no road (separate from 40 corner buildings facing perpendicular streets).
- **Three worst places:**
  1. `tower` (back `30.0 m`) on `resort-a88` `(3647.8, 8.4, 1572.2)` and `tower` (back `28.8 m`) `(3325.4, 8.7, 1519.3)`.
  2. `warehouse` `w=55.3 m` on `port-a42` `(-2571.9, 6.1, 2883.7)` and `(-2715.5, 8.3, 2850.1)`, plus `warehouse` left side `27.5 m` on `port-b35` `(-2994.9, 4.3, 3021.4)` (`audit28.jpg`, plus blank white wall at `x-57 227`, `audit31.jpg`).
  3. Truly backwards: `block` back to `resort-a86` `(3329.8, 8.5, 1311.9)`, `tower` back to `resort-a86` `(3392.8, 8.5, 1326.4)`, `block` back to `port-a43` `(-3081.3, 3.8, 3077.2)`.
- **How known:** Measured by `audit.mjs` and pictured (`audit28.jpg`, `audit31.jpg`).
- **Severity for a player at speed:** Low (visual monotony on port/resort sidewalks).
- **Likely cause in code:** `src/world/props.js` `shed()` puts shutters only on `+Z` and extends side ribs only `SIDE_DETAIL = 6` m from the front, leaving 16-30 m blank corrugated metal sides; `src/world/buildings.js` `placeBuildings()` places back-row buildings facing the original road even when a cross/parallel street sits behind them.
- **Suggested fix:** Set `warehouse`/`factory` back `3-5 m` from sidewalks or extend shutter/vent/rib detail down the full length of sides facing a street. For back-row buildings, re-orient `yaw` toward the nearest street within `16 m` of their footprint.

---

### 16. [LOW] Repetitive building runs and abrupt height jumps
- **Count:** **60 runs** of 4 or more identical building kinds in a row; **8 extreme height jumps** (`> 40 m` beside `< 9 m` within `35 m`).
- **Three worst places:**
  1. `shima` `house x21` near `(923.0, 7.9, 2531.8)` and `house x18` near `(569.4, 7.5, 2936.3)` (`misaki` `house x15` twice at `(2343.1, 4.7, -1569.4)` and `(2066.3, 3.2, -826.5)`).
  2. `downtown-a9`: `konbini (4.2 m)` next to `tower (80.0 m)` at `(-1770.8, 8.4, 1786.4)`.
  3. `resort-b73`: `tower (71.3 m)` next to `shop (9.0 m)` at `(3255.2, 8.5, 1331.5)` (`resort-b76`: `tower 52.7 m` next to `shop 8.3 m` at `(3490.1, 8.5, 1484.3)`).
- **How known:** Measured by `audit.mjs`.
- **Severity for a player at speed:** Low (cosmetic skyline/variety).
- **Likely cause in code:** `src/world/buildings.js` `STYLES.country` contains only `house`, and `pickType()` / `heightFor()` do not avoid repeating the previous lot's kind or limit neighbor height ratios.
- **Suggested fix:** Add `barn`/`shed`/`machiya` options (weights ~0.15 each) to `STYLES.country`, and in `placeBuildings()` reroll once if `type.kind === prevKind` on consecutive non-country lots. Clamp `height` on `tower` lots adjacent to `konbini`/`shop` (e.g. `<= 32 m`).

---

### 17. [LOW] Lonely vending machines on empty sidewalks
- **Count:** **130 / 317 vending machines (41%)** have no building within ~12 m behind them (**24** on `x-*` link roads).
- **Three worst places:**
  1. `x-15 s=59` `(3272.5, 13.2, 2036.7)`, `audit30.jpg`: green vending machine standing alone on a link-road sidewalk with empty woods behind it.
  2. `(-2365.0, 8.3, 1997.5)` (`behind=concrete`).
  3. `(-2303.0, 7.2, 2183.5)` (`behind=concrete`).
- **How known:** Measured by `audit.mjs` and pictured (`audit30.jpg`).
- **Severity for a player at speed:** Low.
- **Likely cause in code:** `src/world/vending.js` `placeVending()` places clusters on every `cls === 'street' && road.walk` road inside `cityStyle()` without checking for a building behind the sidewalk.
- **Suggested fix:** Pass `buildings` into `placeVending()` and require a non-`parking` building within `8 m` behind the machine (keeping the hamlet fallback intact).

---

### 18. [LOW] Grass tufts on asphalt edges/gores and on high-alpine snow
- **Count:** **182 grass tufts** within `0.8 m` of a carriageway edge; **2,490 tufts** in the NW alpine snow zone (`y > 190`, `x < -1900`, `z < -1200`).
- **Three worst places:**
  1. `c1-f s=5370` `(1102.0, 10.8, 96.4)`, `audit01.jpg`: grass tufts poke through the left gore/edge strip beside the ramp (`carriageway(0.8)` hits include tufts near `c1-f` at `(-206.0, 10.4, 1543.5)` and `(-1470.9, 7.5, 2071.5)`).
  2. `x-64 s=54` `(1509.4, 9.0, 2330.7)`, `x-71 s=54` `(-879, 749)` (`audit31.jpg`), and `x-92 s=54` `(-3371, -1079)` (`audit32.jpg`): tufts encroach onto outer asphalt/skirt edges.
  3. `oku s=974` `(-2000, -2671)`, `audit14.jpg`: small green grass tufts growing directly out of snow banks beside the guard rail.
- **How known:** Pictured (`audit01.jpg`, `audit14.jpg`, `audit31.jpg`, `audit32.jpg`) and measured (`audit.mjs`).
- **Severity for a player at speed:** Low.
- **Likely cause in code:** `src/world/greenery.js` tuft placement does not reject points on gore wedges or inside `snowAt(x, z, h, slope) > 0.3`, and uses coarse road clearance near ramps/bulbs.
- **Suggested fix:** Skip `tuft` placement where `snowAt(x, z, h, slope) > 0.25` and require `carriageway(x, z, 1.0, y) === false` (checked against every road, including adjacent ramps/gores).

---

### 19. [LOW] Double-yellow lane markings lead directly into one-way `circuit`
- **Count:** 1 road (`paddock`, length `158.8 m`).
- **Place:** `paddock s=79` `(1421.7, 8.8, 2229.8)`, `audit07.jpg`: `paddock` has `lines: 'lanes'`, `oneway: false`, `lanes: 4` (double-yellow centerline) running straight into one-way `circuit` (`lines: 'none'`, `oneway: true`, `lanes: 3`).
- **How known:** Pictured (`audit07.jpg`) and measured (`audit.mjs`).
- **Severity for a player at speed:** Low.
- **Likely cause in code:** `src/world/kuroshio/design.mjs` sets `lines: 'lanes'` on `paddock` without tapering or switching to `lines: 'none'` / `'center'` at the pit-entry/track mouth.
- **Suggested fix:** Change `paddock` to `lines: 'none'` (or terminate the double-yellow line `20 m` before joining `circuit`) and add a checkered/pit-entry bar if desired.

---

### 20. Unclear visual observations (not confirmed as defects)
- `shiramine s=745` `(-2872.5, 277.6, -1983.1)` (`audit14.jpg`): bright horizontal white glare streak directly behind the car's wing and a smudge in the top-right sky. Unclear whether specular reflection/bloom, skybox/cloud seam, or distant alpine snow geometry.
- `kuro s=3271` `(-2284.9, 189.4, -117.5)` (`audit11.jpg`): bright flat white patch behind the left log breaker stack. Unclear whether sun reflection on snow/apron or missing texture.
- `x-8 s=57` `(3934, 1130)` and `x-22 s=37` `(3659, 932)` (`audit30.jpg`): bright white patch along the top of the concrete block wall. Looks like sun glare, unclear.
- `downtown-b0 s=55` `(-2407, 2254)` (`audit27.jpg`): bright glare on ground-floor facade.
- `unkai s=2384` `(-3524, -494)` (`audit14.jpg`): shrub/treetop visible just outside the left cliff edge; could be anchored down-slope.

---

## Checked and found right

- **Collisions in driving lanes (`propaudit.mjs`):** `0 shapes where cars drive` across `44,806` circles and `104,289` boxes.
- **Underwater roads and river clearance:** `0` road samples below `WATER_LEVEL + 0.3 m`; `0` river hits (`road < river + 1.5 m`).
- **Terrain over asphalt:** `0` buried asphalt samples (`> 0.02 m`) across all 332 roads, and `0` buried edges on widened bulbs/toll plazas.
- **Gravel track end joins:** `0` `GRAVEL TRACK END GAPS` (`d <= hw + 4 m`, `|dy| <= 0.4 m`). Shortcut perimeter fences are consistent (`2,172` `farm` vs `27` `wall`, `3` `timber`, `1` `rail`).
- **Stop lines and guide signs:** `0` stop lines on other carriageways; `0` guide sign pole issues. `0` gantry outer-post issues (for the 31 gantries that exist).
- **Signal poles in buildings:** `0`.
- **Vending machines in buildings:** `0`.
- **Median barrier gaps on `c1-f` and `c2-f`:** `0` outside the toll plaza.
- **Fence steps on carriageways and bridge pier clearances:** `0` fence steps within `0.3 m` of a carriageway; `0` bridge pier clearance issues.
- **Buildings placement sanity:** `0` in carriageways, `0` in sidewalks, `0` in water (`< 0.1 m`), `0` overlapping each other, `0` inside landmark lots/stations, `0` floating (`> 0.2 m`).
- **Reachability and bay access:** `332/332` roads reachable from `chuo`; `0` unreachable flats/lots; `0` bay obstructions; `0` place/lot/station mouth blockers or height steps `> 0.5 m`.
- **Intentional design features confirmed (not bugs):**
  - `ic-city-rn` end connects cleanly to elevated `c1-r` (`edge=0.1 m`, `dy=0.0 m`, `lift=10.0 m`) above `x-39`.
  - `kuro_torii_road` at `(432.3, 17.6, -771.6)` sits centered (`d=0.0 m`) on `tani` as the intended shrine gate.
  - `kuro_bridge_tower`s at `(936.9, 0.0, 1366.3)` and `(1315.7, 0.0, 1521.1)` sit centered (`0.0 m`) as H-frames straddling `ohashi`.
  - The 3 lamps flagged near `c2` (`(2560.0, 20.0, 1325.5)`, `(948.0, 20.0, 2950.2)`, `(-1077.7, 20.0, 3000.0)`) are at `d=-7.2 m` from both `c2-f` and `c2-r` (`hw=5.6 m`), centered in the 3.2 m median (`propaudit` reports 0 lane intrusions).
  - `c2-f 6983` and `c2-r 4163` parapet openings correspond to intentional slip-ramp openings (`openR=true` at `c2-r s=4250`, `c2-f s=12408`).
  - `yama 1029` dark horizontal bar at top center of `audit12.jpg` is the bottom edge of the overhead signal head `3.4 m` ahead (`y=95.6 m`).
  - Clean views noted across sheets: `c1-f 767, 2302, 3836, 6905, 8439`, `c1-r 769, 2306, 3843, 5380, 8455`, `c1-start-f/r`, `c2-start-f/r`, `c2-f 1397, 4190, 12570, 15363`, `c2-r 1388, 9713, 15264`, `hoshi-oki 1023`, `shima 755, 2264, 5284`, `marina 367`, `hoshimi 2191`, `circuit 706, 2117`, `shirahama-oki 541`, `minato 812`, `futo 273`, `ohashi 796, 2387`, `tani 736, 3680`, `umi 904, 2711`, `hama 2298, 3830`, `iso 1006`, `chuo 925`, `misaki 2409, 4015`, `kaze 700`, `chaya 784`, `kuro 1090, 5452, 7633, 11995`, `dam 700, 2100`, `minori 1856`, `unkai 795, 3974`, `shiramine 2236`, all `ic-*` ramps pictured on `audit15-22`, gravel tracks `sc-canal` through `sc-karamatsu` (except `sc-kamoshika`), `downtown-b7`, `oldtown-b14`, `oldtown-a21`, `saka-a49`, `saka-a56`, `gyoson-b63`, `resort-b77` (aside from missing junction patch), `hotels-b91`, `hotels-a105`, `x-1`, `x-29`, `x-36`, `x-50`.

---

## Could not check

- **Live WebGL rendering and screenshot script wait frames:** No browser or shot runner could be executed under the allowed command list. Thus, we proved `World.update()` keeps 75% of hidden chunks stale for 3 frames after jumps > 25 m, and proved the underlying geometry is valid at all 9 affected shots, but could not directly verify how many frames the screenshot script waited before capturing `audit01-32.jpg` or whether any separate GPU/shader issue exists.
- **Nighttime lighting, wet-road reflections, and lamp glare:** All 32 sheets are daytime; light pools, emissive windows, vending glows, headlight beams, and puddles were not visually audited.
- **Dynamic traffic, police AI, and audio:** Not exercised in pure static probes (`TrafficNet` node count and signals were inspected, but lane-change/yield behavior and turn-radius feel at speed were not driven).
- **Exact `garage_pit` canopy mesh overhang:** `audit.mjs` inspected `garage_pit.json` metadata (`colliders=5`) and pad placement (`off=11.0 m`, `0.4 m` past road edge), but the custom JSON layout did not expose simple `bounds`/`parts` arrays in the probe, so exact overhanging awning vertex projection beyond the pad edge was not measured numerically.
- **Unpictured stretches:** Only 191 views were captured across 332 roads; findings outside those viewpoints rely on numeric checks in `audit.mjs`, `seamaudit.mjs`, and `propaudit.mjs`.
