# P32-2: Is everything asked for noticed in play?

Stopped on 2026-12-26 before the game was opened, because the computer was being shut down. This is the list of wishes from
the owner's messages in few words, one a line; the number is the message. **No line has been looked at in the running game.**
OVERRIDDEN comes from comparing the messages with each other, not from the game.

The measure: a player who is not told about it notices it within a few minutes of ordinary play. Code or a passing test is no evidence.
Verdicts to give: SEEN, WEAK, MISSING, OVERRIDDEN, NOT TESTABLE HERE, with a picture, a measured number, or what was done.
The EMP's look, the ghost and the force field belong to P32-1 Part F and are not in this list.

To go on: serve this worktree on a free port, load `tools/shots/go68.js` (git-ignored), then before `run68` keep the real update
in `drive.__u` (the helper calls it and does not set it). Look at: town, expressway, a pursuit at heat 2 and at 5, a race, a job,
a hideout, a garage, a crash, a flat tire, a burning engine, the cockpit, the map screen. Then fix WEAK and MISSING, the most noticeable first.

| Message | Wish | Verdict | Evidence |
|---|---|---|---|
| 1 | weapons in the chase | NOT CHECKED YET | |
| 1 | helicopters drop off police cars | NOT CHECKED YET | |
| 1 | never below 720 lines (see 29: pixelated instead) | OVERRIDDEN by 29 | the picture is in squares near by and fine far off |
| 1 | cleaner ocean | SEEN (was WEAK, fixed) | was one flat blue slab from the ocean line (`sea2`); now waves, the sky on it, a moon path (`sea3`) |
| 1 | a new map, roads that do not just loop | SEEN | `map-full`: a mainland, passes, a coast, one large island; `day1`, `night1` |
| 1 | new car models | SEEN | 8 player cars (`trail1`), 22 civilian, 5 police and 20 racer bodies (`line1`) |
| 1 | better foliage and buildings, Japan kept | SEEN | maples, cedars, pines, bamboo, PIT IN, konbini, kanji signs in every drive (`day1`); the houses alone: message 57 |
| 1 | police chases extremely hectic | NOT CHECKED YET | |
| 8 | trees bigger, most of them not small | SEEN | trees 3 to 5 times a house on every country road (`day1`) |
| 8 | forest on plain flat areas | SEEN | closed woods on both sides of `hama`, `yama`, `iso` (`day1`) |
| 8 | fences round the map, offroad only on dirt tracks | SEEN | 80 rams at 140 km/h at random places: never more than 11 m past a road's edge; dirt tracks in `odd1` |
| 8 | the map screen opens with a top-down move from where the player is | SEEN | 0.1 to 1.3 s in `map1`, starts over the car |
| 8 | mark a place with the mouse, where the pointer is | SEEN | clicked at (1040, 260): pin and route there (`map-mark`) |
| 8 | no open fences, no random cutoffs in the map | SEEN | the same 80 rams, none got through; no road that just stops among those looked at (`ends1`) |
| 9 | expressway breakers | SEEN | scaffold, neon sign, water tank and logs beside `c1-f`, all fall on the road (`brk1`); 45 on the map |
| 10 | rain comes and goes at random | SEEN | an hour of the changing weather: 7 showers of 2 to 4 minutes, the first after 3, a third of the time wet |
| 11 | the city's end fixed | SEEN | both ends of the expressways run on through a crossing with lights (`ends1`) |
| 12 | street races | NOT CHECKED YET | |
| 15 | HUD sways side to side subtly, not like a windshield | NOT CHECKED YET | |
| 15 | police count does not clip when it pops | NOT CHECKED YET | |
| 15 | better helicopter icons on the minimap | NOT CHECKED YET | |
| 15 | taillight glow and red contrails match | SEEN | `trail1`, all eight cars; the Hikari's strip covered the lane and is two bands now |
| 15 | wheels of police and civilian cars spin | SEEN | spokes turn from frame to frame on six civilian kinds (`wheel1`); police not photographed, same shader |
| 15 | no uncanny turns; a stuck car reverses | SEEN | 160 s in town and country, 89,000 samples: no civilian turned faster than 1.6 rad/s but for 3 knocked by a hit; cars backed up in two of three places |
| 15 | a toppled police car is bumped up by others, burns if it takes too long | NOT CHECKED YET | |
| 15 | one helicopter chases low and drops mines | NOT CHECKED YET | |
| 15 | another drops police while moving, never standing still | NOT CHECKED YET | |
| 15 | a helicopter lowering cars with a pulley | OVERRIDDEN by 44 | |
| 15 | races and chases of others going on, heat varied, up to 5 with 30 cars | NOT CHECKED YET | |
| 15 | a mountain region | SEEN | snowy peaks, hairpins, a ski slope (`night1`, `oku` and `shiramine`) |
| 15 | farmland expanded | SEEN | rice, stubble, tea rows and barns along `tani` (`day1`, `flat1`) |
| 16 | racers are fast | NOT CHECKED YET | |
| 16 | police do not stack in a line, and are as fast | NOT CHECKED YET | |
| 16 | blown engine: flames from the exhaust, oil and smoke, slippery road | SEEN | two fireballs at the pipes, a black trail (`dmg1`); how slippery it is was not measured |
| 16 | wheels pop off and it changes the driving | SEEN | the wheel rolls away, the car sags, sparks (`flat1`, `tot3`); the pull to the side is small, 2 degrees in 1.3 s at 60 km/h |
| 16 | spike strip redesigned | SEEN | red and white ends, a lattice of spikes (`odd1`); small from 20 m, as a strip is |
| 16 | totaled cars burn, wheels off, crushed, others too | SEEN | fireball, wheels rolling, a black burning wreck (`tot3`), a rammed parked car too (`odd1`) |
| 16 | exhaust and nitrous flames are more than cones, with smoke | SEEN | `dmg1`: blue and violet jets, orange licks, puffs |
| 16 | skills as horizontal lines | NOT CHECKED YET | |
| 16 | rectangle HUD removed, one big blue circle for the cooldown | NOT CHECKED YET | |
| 16 | hideouts and garages furnished inside | SEEN | lift, tools, neon, sofa, television (`lots2`) |
| 16 | hideouts and garages spread, easy to reach | SEEN | 10 hideouts, 12 garages, 146 roadside pits over the whole map (`map-full`) |
| 16 | hiding spots that help escape and cooldown | SEEN | 51 of them (`misc1`); heat 2 cools in 5 s in the bay against 20 s in the open |
| 16 | engine can be shut off to hide and cool | NOT CHECKED YET | |
| 19 | skills wider | NOT CHECKED YET | |
| 21 | engine rougher, rpm felt at idle | NOT CHECKED YET | |
| 21 | explosions sound like explosions, not banged metal | NOT CHECKED YET | |
| 21 | spike strip: a pop and wheels that whistle | NOT CHECKED YET | |
| 21 | driving on flats rumbles less loud | NOT CHECKED YET | |
| 21 | scrap on the road is heard and is not tin cans | NOT CHECKED YET | |
| 23 | map cached in the browser | SEEN | world built behind the title, a drive starts 0.4 s after the key; about 30 s the first time |
| 23 | option to skip the cache and load the old way | SEEN | MAP LOADING: CLASSIC in the settings, tried |
| 23 | a garage every 20 seconds of travel | SEEN | 158 garages and pits, 655 m apart in the middle of all roads: 24 s at 100 km/h; on the ocean line 2 km, 35 s at 200 km/h |
| 23 | more durability, a crash costs about 10 % | NOT CHECKED YET | |
| 25 | buildings not flattened on the Tab map | SEEN | `map1`: roofs, lit walls, shadows |
| 26 | clean shadows in the world and on the map | SEEN | `day1`, `map-open` |
| 27 | headlight shadows | SEEN (was WEAK, fixed) | the beam was narrow and its shadows hid behind what threw them (`light1`); wider now, a car ahead throws its outline on the trees (`beam3`). By eye in stills, not in motion |
| 27 | taillight contrails match each car's lamps | SEEN | blocks, bars, four, six and eight rounds (`trail1`) |
| 29 | arrest message once, not twice over itself | NOT CHECKED YET | |
| 29 | proper traffic lights on all roads | SEEN | lit heads at the crossings driven through (`sig1`) |
| 29 | no abrupt three-ways, about 5 % of crossings | SEEN | 21 of 444 crossings, 4.7 % |
| 29 | interiors polished | SEEN (was WEAK, fixed) | boxes stood for the cars in garages and hideouts (`lots2`); the game's own cars and draped sheets now (`lots3`) |
| 29 | PS1 look on by default | SEEN | square texels in every picture, no setting touched |
| 29 | pixelated by lower resolution, depth kept, like Lethal Company | SEEN | blocks near the camera, far trees and signs still sharp (`day1`) |
| 29 | blacklist removed | NOT CHECKED YET | |
| 29 | more races around the map | NOT CHECKED YET | |
| 29 | police have right of way, pass slow cars | NOT CHECKED YET | |
| 29 | only SUVs and Chargers ram | NOT CHECKED YET | |
| 30 | a large loop round the whole map, highways in the ocean | SEEN, partly OVERRIDDEN by 33 | the ocean line of 16.7 km with its bridge (`sea3`, `map-full`) |
| 30 | longer view distance, no clipping | SEEN | mountains and woods to the horizon (`pop1`, `night1`) |
| 30 | culling, trees and shadows without lag | SEEN | 5 to 8 ms of processor a frame, median 10 to 16 ms with the graphics card shared by other lanes; not timed alone on it |
| 33 | trees do not pop in and out | SEEN | five roads in steps of 0.5 m: nothing appears between the two frames that differ most (`pop1`) |
| 33 | outer islands reduced to the ones circled in red | SEEN | one large island at the bottom right, small ones only under the ocean line (`map-full`); the screenshot itself was not at hand |
| 33 | HUD pixelated one step | NOT CHECKED YET | |
| 33 | passing, collision and scraping sounds revamped | NOT CHECKED YET | |
| 33 | speedometer warning icons better | NOT CHECKED YET | |
| 33 | nitrous display in a better place | NOT CHECKED YET | |
| 34 | courier jobs | NOT CHECKED YET | |
| 34 | police chase other racers while the player is at heat 5 | NOT CHECKED YET | |
| 36 | hideouts closed under pursuit, open in cooldown | NOT CHECKED YET | |
| 36 | heat 6 to 10 as the top, not the start, with color gradients | NOT CHECKED YET | |
| 44 | returning to the menu repairs and refuels for free | NOT CHECKED YET | |
| 44 | unlocks with a premium currency | see 57 and 61 | |
| 44 | helicopter carries two interceptors or four cruisers, lets go, they chase at once | NOT CHECKED YET | |
| 44 | those come in levels and varieties | NOT CHECKED YET | |
| 48 | sleek stylized loading bar | SEEN | slanted amber cells (`loading`); only the first load or CLASSIC shows it |
| 48 | main menu like ulolTris | NOT CHECKED YET | |
| 52 | taillights and exhaust flames follow the bent body | SEEN | lamps, glow and pipes moved with a dented rear (`dmg1`, `dent2`) |
| 52 | only the side that was hit is bent, under 50 % | SEEN (was WEAK, fixed) | nose and tail were plain, a door was hardly seen (`dmg1`); scratches and deeper folds now (`dent2`) |
| 53 | wheel sits neatly in the cabin | SEEN | all eight cabins (`cab1`) |
| 53 | detailed speedometers in each car (one for all on the HUD) | SEEN | eight different clusters, needles and digits live (`cab1`) |
| 53 | no blocky cars of any kind | SEEN (was WEAK, fixed) | traffic, police and racers are round (`line1`); the boxes in garages and hideouts are gone (`lots3`) |
| 55 | HUD speedometer hidden in the inside view | NOT CHECKED YET | |
| 57 | inside view shows mostly the outside, not 80 % car | SEEN | by eye some 55 to 60 % of the picture is the outside (`cab1`); 61 asked for the camera further back since |
| 57 | parks and other buildings not blocky | WEAK | parks have hedges, paths and trees; houses, walk-ups and townhouses are still boxes with flat window pictures (`town1`). A new set of building models, not begun |
| 57 | cars in car parks not blocky | SEEN | the traffic's own models (`town1`) |
| 57 | modeled parked cars around that pay when rammed | SEEN | 1,686 before, 2,001 now that most bays are taken; one rammed paid 2,000 yen (`odd1`) |
| 57 | coins instead of bills | SEEN | gold coins fly and spin (`coin1`) |
| 60 | a box shows what it is, then take or reject | NOT CHECKED YET | |
| 60 | a wheel that spins | OVERRIDDEN by 61 | |
| 60 | slots empty at the start, filled on the map or by side jobs | NOT CHECKED YET | |
| 60 | weak turbo and nitrous leak oil and smoke, hurt like poison | NOT CHECKED YET | |
| 60 | exhaust oil is minor, about a second of slipping | NOT CHECKED YET | |
| 60 | oil trail weapon: wide, contrasting, from the bumper, long slip after it | NOT CHECKED YET | |
| 60 | heat turned into a burst of speed, at the cost of oil poison | NOT CHECKED YET | |
| 60 | weapon levels reset | NOT CHECKED YET | |
| 61 | boxes do not leave a player without a weapon | NOT CHECKED YET | |
| 61 | banking keeps heat and weapons; then save and quit | NOT CHECKED YET | |
| 61 | prestige: winnings raise the cars | NOT CHECKED YET | |
| 61 | empty nitrous cannot be kept burning | NOT CHECKED YET | |
| 61 | turbo: wind-up, then a reverbed woosh | NOT CHECKED YET | |
| 61 | low turbo puffs smoke and oil, then roars with a hot flame, then fades | NOT CHECKED YET | |
| 61 | turbo as short bursts or long versions | NOT CHECKED YET | |
| 61 | no upgrades for weapons one does not have | NOT CHECKED YET | |
| 61 | briefcase opening like CS:GO | NOT CHECKED YET | |
| 61 | better loot box models, near ULTRAKILL, never blocky | NOT CHECKED YET | |
| 61 | inside camera further back, top and half of the wheel seen | SEEN | the wheel's top and upper half in all eight (`cab1`) |
| 63 | shockwave is only distortion and warping | NOT CHECKED YET | |
| 63 | mines are a small explosion when driven over | NOT CHECKED YET | |
| 63 | powerups feel useful | NOT CHECKED YET | |
| 63 | powerups drawn as sprites | NOT CHECKED YET | |
| 63 | rarity first, as a ladder, then the powerup, as strong as its rarity | NOT CHECKED YET | |
| 63 | sound covered | NOT CHECKED YET | |
| 63 | escaped tune revamped | NOT CHECKED YET | |
| 63 | explosions vary | NOT CHECKED YET | |
| 63 | weak turbo shows it: rpm jumps with the three coughs | NOT CHECKED YET | |
| 63 | weak turbo puffs a lot of smoke | NOT CHECKED YET | |
