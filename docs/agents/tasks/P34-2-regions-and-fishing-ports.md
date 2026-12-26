# P34-2: Places along the current (0.72.0 and 0.73.0)

Jc, 2026-12-27: areas of other regions than Japan, an area like a slum, and a harbor like area with several fishing ports.

**The idea.** The Kuroshio is a real current: it comes up from the Philippines past Taiwan and Okinawa to Japan. People and boats came with it. So Kuroshio Coast stays a Japanese coast and has quarters of those who came: one reason for all of them,
and each is known at a glance by its shapes, its light and its signs. All names are made up; no real town is copied. Poor does not mean ugly or a joke: TALA is the liveliest place on the map, built by people who live there.

**Sites**, measured on 0.69.0 (free ground, off every road and lot):

| Place | Where | Free | Height |
|---|---|---|---|
| **TALA** タラ, a Filipino harbor quarter, the slum | the shore south of the city, x -2800 to -2120, z 2940 to 3240, and the ground behind it, x -2200 to -1760, z 2320 to 2860 | 9.0 and 7.4 ha, 1,040 m of shore | 2 to 9 |
| **JIUWAN** 九湾, a Taiwanese hill town | the slope by MISAKI CAPE ROAD, x 2460 to 3140, z -2940 to -2160 | 13.4 ha | 9 to 26 |
| **UMINCHU** 海人, an Okinawan village, and **GATE TWO**, the American strip before a closed base | the south of Hoshi, x 1000 to 2620, z 3020 to 3560 | 42 and 12 ha, 2,100 m of shore | 3 to 26 |

**Order.** 0.72.0: Part A (ports), B (what flies when it is hit) and C (TALA). 0.73.0: D (JIUWAN) and E (UMINCHU and GATE TWO). In each version the pure work goes to Helium lanes; models come from Blender scripts with the numbers below, by a Helium lane too, and
Claude looks at every sheet. After `P34-1`, since both change `design.mjs`. The houses of 0.70.0 (`homes.js`, `plots.js`) must be merged first: C, D and E add kinds to them.

## Part A: Fishing ports as a kind of place (Helium lane 1)

GYOKO's quay is written out by hand (`QUAY`, `BREAKWATER` in `kuroshio/harbors.js`). Make it a list `PORTS` in `design.mjs`, each `{ id, name, jp, quay: [[x, z], ...], top, wall: [[x, z], ...], style, boats, stalls }`, that `harbors.js` turns into slabs, walls, bollards, lights and colliders as now. GYOKO must come out as it is (a test compares).
Every port has: a quay one drives on (6 to 14 m deep, 1.8 m over the water, a curb of 0.25 m that holds no car, so one can go into the sea), a slip into the water, a lit ice house, a shed with crates, nets on racks, fish crates in stacks, two lamps in five on poles 6 m high, boats moored that rock with the swell, a breakwater with a red and a green light.

| Port | Near | Style |
|---|---|---|
| GYOKO 漁港 | as it is | Japanese, squid boats with white lamps |
| **TALA** タラ港 | the shore of TALA, 420 m long, the largest | 26 bangka (outriggers) in bright colors, a fish market under a tin roof, a boat on blocks |
| **SHIOMI** 潮見 | the north shore by the cape, x 1760 to 3240, z -3560 to -3120, nearest place to `kuro` | small, Japanese, a slip, four boats, seaweed racks |
| **NISHIURA** 西浦 | west of the city, x -3800 to -3280, z 1280 to 2700 | trawlers, a rusty wreck, a net loft |
| **UMINCHU** 海人港 | Hoshi's south shore | sabani (narrow boats), a red lantern beacon, coral walls |

A port is a place on both maps, in the courier jobs (tuna goes from port to port), a place for one weapon case, and has 4 to 8 parked cars. Each is reached by a road of `hw` 6 off the nearest main road and has a second way out, of gravel, so that nobody is trapped there by the police.

## Part B: Things that fly when they are hit (Helium lane 2, pure rules first)

New `src/world/clutter.js` (pure) and `clutter-view.js`: light things a car drives through at no more than a scratch (hull under 0.4 %, speed minus 2 to 6 %): stall, tin sheet, crate stack, plastic chair and table, laundry line, bamboo pole, fruit cart, neon sign on a stand, trash bags, barrel. `CLUTTER[kind] = { mass, w, h, d, parts, sound }`.
Hit at 3 m/s or more it breaks into its `parts` (3 to 9), which take the car's speed times 0.4 to 1.1 and up to 6 m/s upward, turn, bounce twice, lie for 20 s and fade; the thing stands again when the player has been 300 m away. Police and traffic break it too. 4,000 places at most, asked by the collision grid's cells, 160 parts in the air at most, two draw calls a chunk.
Every tenth thing hit gives a coin. Sound: tin, wood and plastic, each noise, no sine waves, through `heardAt`. A unit that drives through three in 2 s loses 8 m/s: this is how a slum shakes off a pack.
Test: a car at 150 km/h through ten stalls keeps over 75 % of its speed and 97 % of its hull; nothing is left in the air after 25 s; a unit is slowed.

## Part C: TALA (Helium lane 3 for the ground and streets, then Helium lane 2 for the models)

1. **Streets.** Main street TALA AVENUE through the inland ground from HAMA COAST ROAD (`hama`) to the port, `hw` 6, two lanes and the rest stalls. From it alleys (`cls: 'street'`, `hw` 3.4, one lane, gravel or broken concrete), 28 to 45 m apart, bent, no two parallel, every third one ending on a neighbor and not blind; 1.6 km in all. Units of the class Rhino do not go into an alley; helicopters lose the car under the tin roofs (cover as under a deck for 40 % of the length).
   Over the water in front: 300 m of plank ways on piles (`deck` at 1.9 m, `hw` 2.8, surface `wood`, a rattle), a ring with two ways ashore. There is no rail: the sea is the wall.
2. **Houses** (kinds `shanty`, `stilt`, `blockhouse`, `sari` in `homes.js`, six designs each): one or two floors, 4 to 7 m wide, close together or wall on wall, the upper one of wood and out over the street by 0.6 m; bare hollow block below, painted planks and plywood above, tin roofs in rust, blue and green, each a little askew, held by tires and stones; window grilles; satellite dishes; water barrels; outside stairs; a wire for everything. No straight row and no two roofs at the same height. `stilt` stands on piles over the water with a ladder and a boat under it. `sari` is the corner shop: a grille, sachets in strips, a painted sign, a bench.
3. **What makes it alive.** Banderitas (strings of small flags) over the main street every 14 m; laundry across the alleys; a basketball half court with a lit hoop on the open place, `[-1980, 2600]`; a small church with a blue neon cross, the landmark one sees from the expressway; a fish market; jeepneys (a new traffic kind: long nose, chrome, eight colors, painted slogans, a horse on the hood; 9 seconds to 60, stops anywhere) and tricycles (motorbike with a sidecar, light, thrown far, never spawned outside TALA); roosters are not to be hit.
4. **Light.** Bare warm bulbs at 2.6 m under the roofs, one street lamp in four at work, green and pink tubes at the shops, the blue cross, welding sparks at the boat yard. Darker than the city, more colorful.
5. **Signs.** Latin letters in Michroma, hand painted look: MABUHAY, TINDAHAN, ISDA, VULCANIZING, LOAD DITO, BIDA. `M PLUS 1p` for the Japanese names under them.
6. **Rules.** One hideout (in a boat yard, tin door), one garage (VULCANIZING: tires for half the price), four hiding spots between houses. Heat falls as in a yard while the car is in an alley with no unit in sight. A race of the street kind through it, `RACE` class `alley`.

## Part D: JIUWAN (0.73.0)

On the slope, five terraces 6 m apart, joined by a road of six bends (`hw` 5) and a straight steep one (14 %, `hw` 3.2) that cuts through all of it with a jump at each terrace. Houses of 3 and 4 floors with an arcade along the street (the ground floor set back 2.4 m behind square pillars, so the sidewalk is roofed), tiles in cream, green and oxblood,
window cages, shop signs that stand out over the street one above the other, red lanterns in strings over the steep street (the landmark: seen from the sea bridge as a red line up the hill), a temple with swallowtail roof ridges on the top terrace, scooters in rows (clutter), a night market with stalls. Signs in traditional characters: **use only characters `M PLUS 1p` has; a test checks every sign text against the font**, as for the Japanese ones.

## Part E: UMINCHU and GATE TWO (0.73.0)

UMINCHU, 26 houses: one floor, wide, hipped roofs of red tiles with white mortar and a shisa on top, walls of coral stone 1.4 m high, fukugi trees in rows, hibiscus, white sand lanes. Quiet, few lamps, the sea behind.
GATE TWO: a strip of 700 m, four lanes and a middle lane, `hw` 9, flat and straight: a drag race place. Low buildings of concrete with large neon: diner, bowling, tire shop, motel with a pool, pawn shop, records, in English; pylon signs 12 m high; wide car parks with American cars (Rampart's body in civil paint among the parked ones). At its end a closed gate with a guard house, a fence and an old jet on a pole. The base behind it is only fence, lights and dark.

## For every part

`npm test`, `npm run check`, propaudit, seamaudit, clipbench; four-lane rule does not hold for alleys (say so in `net.js` by class). World build at most 1.5 s longer in all, downtown's frame time is the limit in TALA too. New models after Jc's rule: close to ULTRAKILL, never blocky. Bake the map photo. Contact sheets by dusk, night and rain from the car, and one heat 4 chase through each place.

**For Jc to change if it is not what you meant:** the regions (Philippines, Taiwan, Okinawa with an American strip). Each part stands alone: another region can take a site without touching the rest.
