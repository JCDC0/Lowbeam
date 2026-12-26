# P32-2: Is everything asked for noticed in play?

Looked at in the running game on 2026-12-27 for 0.68.0, 127 wishes from the owner's messages in few words, one a line; the number is the message.
Two agents did it: an Opus lane the world, the cars and the cabins, the orchestrator the chases, weapons, boxes, HUD and menus. Everything was driven by script
through the real frame loop and judged from pictures and traces: **nobody has played it by hand, and nobody has listened to it.** Pictures named here are not in the repo.

The measure: a player who is not told about it notices it within a few minutes of ordinary play. Code or a passing test is no evidence.
Verdicts to give: SEEN, WEAK, MISSING, OVERRIDDEN, NOT TESTABLE HERE, with a picture, a measured number, or what was done.
The EMP's look, the ghost and the force field belong to P32-1 Part F and are not in this list.

What is left: heat 6 to 10 (MISSING), the houses, the sea from the coast roads and the first weapon (`P33-1-what-the-playtest-left.md`), and whatever only an ear or a hand at the wheel can tell.

| Message | Wish | Verdict | Evidence |
|---|---|---|---|
| 1 | weapons in the chase | SEEN | EMP, shockwave, mine, both turbos, oil, heat dump, ghost and radio fired today; chain arc by its strip; scrap storm and jammer not today |
| 1 | helicopters drop off police cars | SEEN | `AIR DROP INBOUND, 4 PATROL CARS` at 36 s of a heat 4 chase; heli.png |
| 1 | never below 720 lines (see 29: pixelated instead) | OVERRIDDEN by 29 | the picture is in squares near by and fine far off |
| 1 | cleaner ocean | SEEN (was WEAK, fixed) | was one flat blue slab from the ocean line (`sea2`); now waves, the sky on it, a moon path (`sea3`) |
| 1 | a new map, roads that do not just loop | SEEN | `map-full`: a mainland, passes, a coast, one large island; `day1`, `night1` |
| 1 | new car models | SEEN | 8 player cars (`trail1`), 22 civilian, 5 police and 20 racer bodies (`line1`) |
| 1 | better foliage and buildings, Japan kept | SEEN | maples, cedars, pines, bamboo, PIT IN, konbini, kanji signs in every drive (`day1`); the houses alone: message 57 |
| 1 | police chases extremely hectic | SEEN, was WEAK, fixed now | at heat 1 and 2 a police car was in the picture 13 % of the time at 209 km/h, now about 60 %; heat 3: up to six at once; heat 5: 13 within 40 m |
| 8 | trees bigger, most of them not small | SEEN | trees 3 to 5 times a house on every country road (`day1`) |
| 8 | forest on plain flat areas | SEEN | closed woods on both sides of `hama`, `yama`, `iso` (`day1`) |
| 8 | fences round the map, offroad only on dirt tracks | SEEN | 80 rams at 140 km/h at random places: never more than 11 m past a road's edge; dirt tracks in `odd1` |
| 8 | the map screen opens with a top-down move from where the player is | SEEN | 0.1 to 1.3 s in `map1`, starts over the car |
| 8 | mark a place with the mouse, where the pointer is | SEEN | clicked at (1040, 260): pin and route there (`map-mark`) |
| 8 | no open fences, no random cutoffs in the map | SEEN | the same 80 rams, none got through; no road that just stops among those looked at (`ends1`) |
| 9 | expressway breakers | SEEN | scaffold, neon sign, water tank and logs beside `c1-f`, all fall on the road (`brk1`); 45 on the map |
| 10 | rain comes and goes at random | SEEN | an hour of the changing weather: 7 showers of 2 to 4 minutes, the first after 3, a third of the time wet |
| 11 | the city's end fixed | SEEN | both ends of the expressways run on through a crossing with lights (`ends1`) |
| 12 | street races | SEEN | `H JOIN THE STREET RACE, 3 RACERS` met without looking for one |
| 15 | HUD sways side to side subtly, not like a windshield | SEEN | in every capture at speed; how it feels needs a hand at the wheel |
| 15 | police count does not clip when it pops | SEEN | counts of 3 to 5 popping, whole, at 1280 by 720 |
| 15 | better helicopter icons on the minimap | SEEN | two rotors for the carrier, one for the others, on the minimap at heat 4 |
| 15 | taillight glow and red contrails match | SEEN | `trail1`, all eight cars; the Hikari's strip covered the lane and is two bands now |
| 15 | wheels of police and civilian cars spin | SEEN | spokes turn from frame to frame on six civilian kinds (`wheel1`); police not photographed, same shader |
| 15 | no uncanny turns; a stuck car reverses | SEEN | 160 s in town and country, 89,000 samples: no civilian turned faster than 1.6 rad/s but for 3 knocked by a hit; cars backed up in two of three places |
| 15 | a toppled police car is bumped up by others, burns if it takes too long | SEEN in part | units on their roofs burning (p2.png); a colleague bumping one up was not met |
| 15 | one helicopter chases low and drops mines | SEEN | `HELICOPTER MINES` banner and the mines on the road |
| 15 | another drops police while moving, never standing still | SEEN | heli.png: over the player at 231 km/h with its cars |
| 15 | a helicopter lowering cars with a pulley | OVERRIDDEN by 44 | |
| 15 | races and chases of others going on, heat varied, up to 5 with 30 cars | SEEN | `POLICE CHASE, HEAT 2, 6 UNITS` and `THE POLICE ARE AFTER A RACER TOO, HEAT 4` within two minutes; one with 30 not met today |
| 15 | a mountain region | SEEN | snowy peaks, hairpins, a ski slope (`night1`, `oku` and `shiramine`) |
| 15 | farmland expanded | SEEN | rice, stubble, tea rows and barns along `tani` (`day1`, `flat1`) |
| 16 | racers are fast | SEEN | racers pass at 198 km/h; a chased one at 270 |
| 16 | police do not stack in a line, and are as fast | SEEN, was WEAK, fixed now | first two at the doors, the others spread; they keep up from heat 1 |
| 16 | blown engine: flames from the exhaust, oil and smoke, slippery road | SEEN | two fireballs at the pipes, a black trail (`dmg1`); how slippery it is was not measured |
| 16 | wheels pop off and it changes the driving | SEEN | the wheel rolls away, the car sags, sparks (`flat1`, `tot3`); the pull to the side is small, 2 degrees in 1.3 s at 60 km/h |
| 16 | spike strip redesigned | SEEN | red and white ends, a lattice of spikes (`odd1`); small from 20 m, as a strip is |
| 16 | totaled cars burn, wheels off, crushed, others too | SEEN | fireball, wheels rolling, a black burning wreck (`tot3`), a rammed parked car too (`odd1`) |
| 16 | exhaust and nitrous flames are more than cones, with smoke | SEEN | `dmg1`: blue and violet jets, orange licks, puffs |
| 16 | skills as horizontal lines | SEEN | every capture |
| 16 | rectangle HUD removed, one big blue circle for the cooldown | SEEN | p1: ring round the minimap; blue in the cooldown |
| 16 | hideouts and garages furnished inside | SEEN | lift, tools, neon, sofa, television (`lots2`) |
| 16 | hideouts and garages spread, easy to reach | SEEN | 10 hideouts, 12 garages, 146 roadside pits over the whole map (`map-full`) |
| 16 | hiding spots that help escape and cooldown | SEEN | 51 of them (`misc1`); heat 2 cools in 5 s in the bay against 20 s in the open |
| 16 | engine can be shut off to hide and cool | SEEN | `HIDE NOW, ENGINE OFF (G)`; the effect by numbers (12.5 s against 20 s) |
| 19 | skills wider | SEEN | half of the picture wide; at level 6 their names ran into each other, fixed now |
| 21 | engine rougher, rpm felt at idle | NOT TESTABLE HERE | nobody listened; Jc called it good on 2026-12-24 |
| 21 | explosions sound like explosions, not banged metal | NOT TESTABLE HERE | measured over a chase, not listened to |
| 21 | spike strip: a pop and wheels that whistle | NOT TESTABLE HERE | measured, not listened to |
| 21 | driving on flats rumbles less loud | NOT TESTABLE HERE | measured, not listened to |
| 21 | scrap on the road is heard and is not tin cans | NOT TESTABLE HERE | measured, not listened to |
| 23 | map cached in the browser | SEEN | world built behind the title, a drive starts 0.4 s after the key; about 30 s the first time |
| 23 | option to skip the cache and load the old way | SEEN | MAP LOADING: CLASSIC in the settings, tried |
| 23 | a garage every 20 seconds of travel | SEEN | 158 garages and pits, 655 m apart in the middle of all roads: 24 s at 100 km/h; on the ocean line 2 km, 35 s at 200 km/h |
| 23 | more durability, a crash costs about 10 % | SEEN | two minutes of heat 4 and three crashes: hull 1.00 to 0.56 |
| 25 | buildings not flattened on the Tab map | SEEN | `map1`: roofs, lit walls, shadows |
| 26 | clean shadows in the world and on the map | SEEN | `day1`, `map-open` |
| 27 | headlight shadows | SEEN (was WEAK, fixed) | the beam was narrow and its shadows hid behind what threw them (`light1`); wider now, a car ahead throws its outline on the trees (`beam3`). By eye in stills, not in motion |
| 27 | taillight contrails match each car's lamps | SEEN | blocks, bars, four, six and eight rounds (`trail1`) |
| 29 | arrest message once, not twice over itself | SEEN | two busts, one banner each; the fine as a toast after it |
| 29 | proper traffic lights on all roads | SEEN | lit heads at the crossings driven through (`sig1`) |
| 29 | no abrupt three-ways, about 5 % of crossings | SEEN | 21 of 444 crossings, 4.7 % |
| 29 | interiors polished | SEEN (was WEAK, fixed) | boxes stood for the cars in garages and hideouts (`lots2`); the game's own cars and draped sheets now (`lots3`) |
| 29 | PS1 look on by default | SEEN | square texels in every picture, no setting touched |
| 29 | pixelated by lower resolution, depth kept, like Lethal Company | SEEN | blocks near the camera, far trees and signs still sharp (`day1`) |
| 29 | blacklist removed | SEEN | nowhere in the menus or on the map |
| 29 | more races around the map | SEEN | a race or a chase met in each drive of over a minute |
| 29 | police have right of way, pass slow cars | SEEN | traces: units at 240 km/h through traffic |
| 29 | only SUVs and Chargers ram | NOT CHECKED TODAY | held by a test; no ram was watched |
| 30 | a large loop round the whole map, highways in the ocean | SEEN, partly OVERRIDDEN by 33 | the ocean line of 16.7 km with its bridge (`sea3`, `map-full`) |
| 30 | longer view distance, no clipping | SEEN | mountains and woods to the horizon (`pop1`, `night1`) |
| 30 | culling, trees and shadows without lag | SEEN | 5 to 8 ms of processor a frame, median 10 to 16 ms with the graphics card shared by other lanes; not timed alone on it |
| 33 | trees do not pop in and out | SEEN | five roads in steps of 0.5 m: nothing appears between the two frames that differ most (`pop1`) |
| 33 | outer islands reduced to the ones circled in red | SEEN | one large island at the bottom right, small ones only under the ocean line (`map-full`); the screenshot itself was not at hand |
| 33 | HUD pixelated one step | SEEN | every capture |
| 33 | passing, collision and scraping sounds revamped | NOT TESTABLE HERE | measured, not listened to |
| 33 | speedometer warning icons better | SEEN | six symbols at the top right of the dials |
| 33 | nitrous display in a better place | SEEN | up the right rim of the speedometer |
| 34 | courier jobs | SEEN | tuna to the tea factory: ring, prompt, panel, route |
| 34 | police chase other racers while the player is at heat 5 | SEEN | `THE POLICE ARE AFTER A RACER TOO` in the player's own chase |
| 36 | hideouts closed under pursuit, open in cooldown | SEEN | `SHUT WHILE THEY ARE ON YOU`; the shutter itself in 0.51.0 |
| 36 | heat 6 to 10 as the top, not the start, with color gradients | MISSING | only the ten colors are laid out; heat ends at 5 |
| 44 | returning to the menu repairs and refuels for free | SEEN | hull 1.00 and a full tank after each new start |
| 44 | unlocks with a premium currency | see 57 and 61 | |
| 44 | helicopter carries two interceptors or four cruisers, lets go, they chase at once | SEEN | `4 PATROL CARS`; units with a drop chase at once |
| 44 | those come in levels and varieties | NOT CHECKED TODAY | one load met, four patrol cars; the others in 0.49.0 |
| 48 | sleek stylized loading bar | SEEN | slanted amber cells (`loading`); only the first load or CLASSIC shows it |
| 48 | main menu like ulolTris | SEEN | picture of 0.68.0 |
| 52 | taillights and exhaust flames follow the bent body | SEEN | lamps, glow and pipes moved with a dented rear (`dmg1`, `dent2`) |
| 52 | only the side that was hit is bent, under 50 % | SEEN (was WEAK, fixed) | nose and tail were plain, a door was hardly seen (`dmg1`); scratches and deeper folds now (`dent2`) |
| 53 | wheel sits neatly in the cabin | SEEN | all eight cabins (`cab1`) |
| 53 | detailed speedometers in each car (one for all on the HUD) | SEEN | eight different clusters, needles and digits live (`cab1`) |
| 53 | no blocky cars of any kind | SEEN (was WEAK, fixed) | traffic, police and racers are round (`line1`); the boxes in garages and hideouts are gone (`lots3`) |
| 55 | HUD speedometer hidden in the inside view | SEEN | cockpit capture in a chase |
| 57 | inside view shows mostly the outside, not 80 % car | SEEN | by eye some 55 to 60 % of the picture is the outside (`cab1`); 61 asked for the camera further back since |
| 57 | parks and other buildings not blocky | WEAK | parks have hedges, paths and trees; houses, walk-ups and townhouses are still boxes with flat window pictures (`town1`). A new set of building models, not begun |
| 57 | cars in car parks not blocky | SEEN | the traffic's own models (`town1`) |
| 57 | modeled parked cars around that pay when rammed | SEEN | 1,686 before, 2,001 now that most bays are taken; one rammed paid 2,000 yen (`odd1`) |
| 57 | coins instead of bills | SEEN | gold coins fly and spin (`coin1`) |
| 60 | a box shows what it is, then take or reject | SEEN | RACING SLICKS, U TAKE, J LEAVE IT |
| 60 | a wheel that spins | OVERRIDDEN by 61 | |
| 60 | slots empty at the start, filled on the map or by side jobs | SEEN, was WEAK | the first weapon came after 109 s; one in the first minute is P33-1 Part C |
| 60 | weak turbo and nitrous leak oil and smoke, hurt like poison | SEEN | t1.png and `OIL POISON` |
| 60 | exhaust oil is minor, about a second of slipping | NOT CHECKED TODAY | the drip is seen (t1.png), the slipping not measured today |
| 60 | oil trail weapon: wide, contrasting, from the bumper, long slip after it | SEEN | a1.png, first row |
| 60 | heat turned into a burst of speed, at the cost of oil poison | SEEN, was WEAK, fixed now | 198 to 287 km/h in 2 s but nothing to see; now a flame and a cloud (a2.png) |
| 60 | weapon levels reset | SEEN | `RUN OVER, 2 WEAPONS LOST` after a bust |
| 61 | boxes do not leave a player without a weapon | SEEN | three first boxes, three weapons |
| 61 | banking keeps heat and weapons; then save and quit | SEEN | `HOLD F TO SAVE AND QUIT`; the bank by its tests |
| 61 | prestige: winnings raise the cars | NOT CHECKED TODAY | seen in 0.65.0 |
| 61 | empty nitrous cannot be kept burning | NOT CHECKED TODAY | by its tests |
| 61 | turbo: wind-up, then a reverbed woosh | NOT TESTABLE HERE | the acts are seen, the sound measured, not listened to |
| 61 | low turbo puffs smoke and oil, then roars with a hot flame, then fades | SEEN | t1.png |
| 61 | turbo as short bursts or long versions | SEEN | T-SHOT took the car to 303 km/h, TURBO is the long one |
| 61 | no upgrades for weapons one does not have | NOT CHECKED TODAY | held by a test; no such box was met |
| 61 | briefcase opening like CS:GO | SEEN | the ladder, then the cards run past the marker |
| 61 | better loot box models, near ULTRAKILL, never blocky | SEEN, was WEAK, fixed now | the models are good but were a dot on the road; larger, lit, and the one that is taken leaps up |
| 61 | inside camera further back, top and half of the wheel seen | SEEN | the wheel's top and upper half in all eight (`cab1`) |
| 63 | shockwave is only distortion and warping | SEEN | q2.png, heli.png |
| 63 | mines are a small explosion when driven over | SEEN | Part D strips; none was driven over in the four seconds of today's pictures |
| 63 | powerups feel useful | NOT TESTABLE HERE | measured: a full build takes three times as many police cars; the feeling is Jc's to judge |
| 63 | powerups drawn as sprites | SEEN | every capture with items |
| 63 | rarity first, as a ladder, then the powerup, as strong as its rarity | SEEN | ladder capture |
| 63 | sound covered | NOT TESTABLE HERE | every sound measured over a heat 4 chase, not listened to |
| 63 | escaped tune revamped | NOT TESTABLE HERE | not listened to |
| 63 | explosions vary | SEEN | pictures of five shapes in Part D; bursts differ in p2 |
| 63 | weak turbo shows it: rpm jumps with the three coughs | SEEN | needle 4,400, 4,100 and 5,500 with 1,600 between |
| 63 | weak turbo puffs a lot of smoke | SEEN | t1.png: three clouds that swallow the car |
