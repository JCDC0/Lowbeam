# P34-7: HANBIT, the Koreatown (P34-3 Part C, for two Helium lanes and Claude, 0.80.0)

Jc, 2026-12-28: "Build HANBIT". The idea stands in `P34-3-three-towns.md`, Part C. RYUMON shows how a quarter hangs in the code (`QUARTERS`, `cityStyle`, `STYLES`, `homes.js`, `build-homes.js`, `home-atlas.js`, `kuroshio/quarter.js`, `kuroshio/ryumon.js`, `street-life.js`, `clutter.js`, `scatter.js`): do it the same way.

**Built in 0.80.0, with these changes.** The street has 95,000 triangles and not 90,000. What flies (scooters, grills, chairs) stands on the sidewalk, not at the road's edge, where the traffic ran it down. The houses got real sides (`hbSide`), since a side shows at every gap. The posts of a `sangga` are solid. A crew car that is pushed on the square finds its way to the race's own road (`laneNear`).
Nobody has driven the race by hand yet. A frame takes 8 to 10 ms in HANBIT and 9 to 10 downtown (rendered and read back, RTX 4060, 1280 by 720).

**Laid already** (do not change): the quarter `hanbit` in `design.mjs` with its polygon and the place of the house with the screen, HANBIT SQUARE (`meet-hanbit` in `APRONS`), the zone, `STYLES.hanbit` with a stand-in kind, `ROW_GAP`, `INSIDE`; the words of all signs in `kuroshio/hanbit-signs.js` and their typeface (`signFont(text, px)` in `render/fonts.js`). No Hangul may be painted that is not in `hanbit-signs.js`.

**The look.** A Korean side street of 2005 at night after rain: brick and pale tile, signs over every floor in pink, cyan, yellow and white, wires, steam, orange tents. The brightest quarter after downtown. Built like the trees and RYUMON's houses: shapes with depth and a silhouette, round or cut corners, never a box with a picture on it, no surface of one flat shade (32 by 32 texels at least). ULTRAKILL's low poly in the city of Need for Speed: Most Wanted.

## Part 1: The houses (lane 1)

Two kinds, six designs each, both ways round (`m`), in `homes.js` (pure: volumes, door, bulb) and `build-homes.js`, painted from strips of `home-atlas.js`.

- **`sangga`**, the house of shops, 4 to 6 floors of 3 m, 8 to 13 m wide, 9 to 12 deep. Ground floor of shops set back 0.8 m behind two or three round posts, glass fronts lit from within, a shop sign over them (`HANBIT_SHOP_SIGNS`). Every floor above has a window band in frames that stand out and a broad sign (`HANBIT_FLOOR_SIGNS`) under it, 0.9 m high, 0.25 m deep, with a lit face and round ends; a stairway behind glass bricks from the ground to the roof, lit; an air conditioner with its bracket and hose under most windows; a gas pipe with bends; a banner down one side; a roof with a parapet, a stair house, a round yellow or blue water tank on legs, antennas.
  Designs: `corner` (its corner cut off by a round bay with windows), `slab` (one flat front, five signs), `twin` (two houses grown together with a step between them), `terrace` (each floor from the third on 1.2 m back, with tables under a string of bulbs), `karaoke` (a bent tube of neon round the front, few windows), `clinic` (white tile, rounded corners, a green cross of tubes).
- **`villa`**, the brick house of flats, 3 to 5 floors of 2.8 m, 9 to 13 m wide, 9 to 12 deep, on posts: cars park under it (its ground volume is only the stair core, the bay is a real way in for a car, as TALA's and the carport houses have it, with `bay` set and `plot.cars` filled where `plots.js` does that for others). Red, brown or cream brick with bands of pale stone, round balconies with bent bar railings and laundry, windows in deep frames with a sill, a green painted roof with a yellow water tank, a stair house and a clothes line.
  Designs: `arch` (arched top windows), `bay` (a round tower of windows at one corner), `split` (two halves half a floor apart), `gable` (a steep little roof over the stair), `balcony` (balconies the whole width, bent), `court` (a cut in the middle with the stair in it).

`STYLES.hanbit`: 62 % `sangga`, 38 % `villa`; `FILL_STYLES.hanbit` mostly `villa`. Caps: 2,600 triangles a house, 1,900 on average. Lights as RYUMON's: one bulb a house in white, pink or cyan by its shop, and lit signs glow in the atlas' night picture. `props.js` line 407 picks RYUMON's old signs for its style: HANBIT wants neither those nor Japanese ones. A viewer `tools/hanbit.html` after `tools/ryumon.html`. Tests `tests/hanbit-houses.test.mjs` after those of `tests/houses.test.mjs` and `tests/ryumon.test.mjs`: finite vertices, inside the lot by the known overhang, outward winding, caps, solid volumes (`homeBoxes`) match what is drawn, a car fits under a `villa`, every design comes up.

## Part 2: The street (lane 2)

`src/world/kuroshio/hanbit.js` (pure, `placeHanbit(ground, buildings, into)`, exported by `kuroshio/layout.js`, `null` in `src/world/layout.js`, called in `scatter.js` right after RYUMON's), with `placeQuarter`. New kinds in `street-life.js`, drawn by `build-street-life.js`:

- **`tent`** (pojangmacha): an orange or red tent 5 by 3 m on bent poles, its roof sagging between ribs, the front side rolled up, clear plastic at the sides that shines from within, a counter with pots that steam, six stools, bulbs on a wire, one of `HANBIT_TENT_SIGNS`. On the sidewalk side where it is free, its long side along the road, at least 0.6 m from every lane; six to ten of them. Solid as a whole.
- **`hansigns`**: signs that stand out over the sidewalk, three to five one above the other from 3.2 m up to 12 m (`HANBIT_SIDE_SIGNS`), light boxes 0.8 by 1.5 m with round edges on a steel post with brackets, in pink, cyan, yellow, white, red with dark letters or the other way round; every 22 m.
- **`wires`**: a bundle over each side street (not over CHUO-DORI) every 18 m: five to seven lines that sag differently, a coil hanging at one end, a junction box.
- **`claws`**: a row of two or three claw machines with lit glass and round tops, plush toys as colored lumps inside, before shops.
- **`scooters`**: four to six delivery scooters in a slanted row at the edge of the sidewalk, each with a box on its back. They fly when they are hit (a `clutter.js` kind `scooter`), so the row is placed as clutter.
- **`arch`**: over the two side streets that begin at CHUO-DORI, a light arch from sidewalk to sidewalk, 7 m clear, of bent tubes in pink and cyan with `HANBIT_NAME` in its middle.
- Clutter that flies: `scooter`, `grill` (a round grill on a steel drum with embers), `gastank`, and the kinds there are (`stool` if there is one, else `chair`, `table`, `crate`, `trash`).

Nothing in a lane or a turn, within 11 m of a crossing, before the pit `pit-chuo-2`, on HANBIT SQUARE or within 16 m of the house with the screen (`keep`). Smoke of tents and grills as RYUMON's kitchens have it. At most 60 lights, 90,000 triangles in the whole quarter for all of it, instanced or merged as RYUMON's. A viewer page `tools/hanbit-street.html`. Tests `tests/hanbit.test.mjs`: `propaudit` rules, clear heights over the road (5.4 m), numbers of each kind, no Hangul outside of `HANBIT_TEXT`, two runs give the same, RYUMON and TALA unchanged to the last piece.

## Part 3: The landmark, the square and the race (Claude)

The house with the screen on the corner of CHUO-DORI (`src/world/kuroshio/screen.js`, `src/world/build-screen.js`): a drum of glass and steel, 26 m, on its front a bent screen of 14 by 8 m that shows drawn pictures and in a pursuit the player's car, heat and bounty. HANBIT SQUARE beside it: five racers parked under the light, and H there starts a race.

**Limits for all.** World build at most 0.5 s longer, a frame in HANBIT no more than 1 ms over downtown. Collision: everything solid is a box or a circle. Both maps must go on working.
