# P34-3: Chinatown, Koreatown and an old Japanese town (0.75.0)

Jc, 2026-12-27: "three regions like chinatown, koreatown, and a japan style town".

**Built so far:** RYUMON in 0.75.0, HANBIT in 0.80.0 (`P34-7-hanbit.md`). HANAMACHI is left.

**The idea.** Three quarters inside MINATO CITY, each known from 200 m away by one landmark, one light color and one kind of roof. The city has the streets already: a quarter is a polygon with its own houses (`QUARTERS` in `design.mjs`, `cityStyle`), so **no road, junction or lane changes**. That keeps traffic, races and the audits as they are, and is why these three come before JIUWAN, UMINCHU and GATE TWO (`P34-2`, Parts D and E), which need new ground.

All names are made up and no real street is copied. JIUWAN stays apart from the Chinatown: that one is a hill town with terraces and an arcade, this one is flat, red and gold, with gates.

**Sites**, measured on 0.73.0:

| Quarter | Where | Polygon | Streets | Height | Lots inside |
|---|---|---|---|---|---|
| **RYUMON** 龍門街, Chinatown | the south east of FURUMACHI, beside the port and at the foot of the MINATO-CHUO exit | [-2700, 2300], [-2455, 2290], [-2455, 2560], [-2490, 2600], [-2700, 2610] | 1.6 km, 10 crossings | 7 to 9 | none |
| **HANBIT** 한빛거리, Koreatown | the east of MINATO CHUO, along `chuo` | [-1850, 1740], [-1700, 1650], [-1570, 1640], [-1560, 1800], [-1700, 1960], [-1850, 1990] | 1.5 km, 7 crossings | 7 to 11 | `pit-chuo-2` |
| **HANAMACHI** 花町, the old Japanese town | the west of FURUMACHI, below the expressway | [-3330, 2235], [-3035, 2215], [-3035, 2650], [-3310, 2690] | 3.2 km, 19 crossings | 6 to 9 | none |

## Part A: What all three need (first, one builder)

1. `QUARTERS` takes an entry without roads and more than one of them. `placeTala` finds TALA by `QUARTERS[0]` and by `tight` roads; find it by id instead. The keep discs of each quarter hold its landmark.
2. Three styles in `STYLES` and `FILL_STYLES` (`buildings.js`), house kinds in `homes.js` with volumes, doors and lights, drawn by `build-homes.js`, in the way TALA's kinds are. **The bodies are shaped, never a box with a picture on it** (Jc: near ULTRAKILL, never blocky): eaves that curve, balconies, cut corners, pipes and boxes on the roof.
3. One pure `placeQuarter(ground, buildings, quarter, into)` for what hangs and stands in the street, out of `tala.js`: strings across a street every n meters, things on the sidewalk that fly (`clutter.js`), nothing within 11 m of a crossing and 50 m of a lot.
4. **Fonts.** M PLUS 1p has no Hangul. Add one Korean face under the OFL through `tools/vendor-fonts.mjs`, only the pieces with the characters on the signs, for signs only: the HUD keeps its two typefaces (Jc). Chinese signs use only characters M PLUS 1p has. A test checks every sign text against the vendored ranges.
5. Zone entry with its name in both scripts, a tint of its own on both maps.

## Part B: RYUMON

- **Landmark:** four gates (paifang) over the streets where they come into the quarter: four red posts, three roofs with turned up corners in green tiles, gold board with 龍門街, 9 m high, 5.5 m clear, the posts on the sidewalks. And a temple with a gold roof and a dragon on its ridge in a keep disc in the middle.
- **Houses** (`tang`, six designs): 3 or 4 floors, 6 to 9 m wide, wall on wall, red posts, a balcony with a lattice, eaves of green or gold tiles, shop front open to the street with a counter and steamers.
- **Street:** strings of red lanterns every 16 m, signs that stand out over the sidewalk one above the other, in red and gold, steam from kitchens (the smoke the game has), crates of vegetables, stools and roast duck carts that fly.
- **Light:** red and gold, warm. **To do there:** strings of firecrackers across four streets: drive through one and it goes off for 3 s with smoke that takes the police's sight as a tunnel's bend does.

## Part C: HANBIT

- **Landmark:** a corner building with a screen of 14 by 8 m on its rounded front. It shows drawn pictures, and in a pursuit the player's car, heat and bounty.
- **Houses** (`villa`, `sangga`, six designs each): 4 to 6 floors, 8 to 14 m wide. `sangga` has a sign on every floor, a stairway in the middle, an air conditioner to every window; `villa` is of brick with round balconies on posts, cars under it, a green roof with a yellow water tank.
- **Street:** orange tents with stools and a lit pot (pojangmacha), grills with smoke, claw machines, scooters in rows, a wire bundle over every side street.
- **Light:** pink, cyan and white, the brightest quarter after downtown. **To do there:** a meeting place of street racers: the parked cars at the screen are racers, and a race can be started there with the key that joins one.

## Part D: HANAMACHI

- **Landmark:** a pagoda of five roofs, 31 m, in a keep disc by the west side, seen from the expressway; a castle wall of slanted stone with a corner tower at the north end if there is room beside the street.
- **Houses** (`ochaya`, `kura`, `sakagura`, six designs each): the wooden town as it was before the city: two floors, lattice fronts, a low upper floor, black tiles with a round end, a short curtain (noren) at the door; storehouses in white plaster with black slats; a sake brewery with a chimney and a ball of cedar.
- **Street:** paper lanterns at the doors, stone lanterns and willows at the corners, no wires and no vending machines, sidewalks of stone, a red bridge railing where a ditch runs along a street. Barrels, umbrellas and benches that fly.
- **Light:** few and low, warm paper light, the darkest quarter in the city. **To do there:** two hiding spots, in the brewery's yard and behind the pagoda, since it is dark.

## For every part

`npm test`, `npm run check`, propaudit, seamaudit, clipbench. The number of civilians, races and patrols elsewhere does not move. World build at most 1.0 s longer for all three; a frame in each costs no more than downtown (12.1 ms on 0.73.0). Everything solid is a collider. Contact sheets from the car at dusk, at night and in rain, and one heat 4 chase through each. Bake the map photo.

**Order.** 0.75.0: Part A, then B, C and D beside each other. Jc's opinion on TALA from the playtest of 0.74.0 comes first: what does not work there is not built three more times. Then `P34-2`, Parts D and E.
