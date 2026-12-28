# P36: Jc's second playtest (2026-12-28, on 0.80.0)

Four versions, in this order. Roads come before HANAMACHI, or its houses would have to be laid twice.

| Version | What | Who |
|---|---|---|
| 0.81.0 | Part A, bugs and feel | lane 1 (GPS), lane 2 (numbers, case, jingles), Claude (helicopters, EMP, oil) |
| 0.82.0 | Part B, wanted value, armed racers, loadout and shop, heat to 10, balance | lanes, Claude the numbers |
| 0.83.0 | Part C, wider roads | Claude the map, one lane the markings and audits |
| 0.84.0 | Part D, HANAMACHI (`P34-8-hanamachi.md`) | lanes the houses and the street, Claude the landmark |

**Built in 0.82.0, with these changes.** Lying low wipes the wanted value and leaves the heat (Jc, 0.65.0). A shop offer that raises a weapon costs the levels it gains, and a powerup sells by its power without steps, or buying and selling made money. Shop stock holds no OIL BURNER. Balance by `tools/balancebench.mjs`: mines weaker, RADIO BURST and SCRAP STORM stronger. Seen in the game: the loadout; not seen: a hunter at work, the racers with their new weapons, heat 6 to 10.

**What Jc decided (asked on 2026-12-28).** The wanted value: hunters pay (Part B1). Roads: town streets two lanes each way but wider, main roads three each way.

## Part A: 0.81.0

**Built in 0.81.0, with these changes.** OIL BURNER gives up to 70 %, by its power. TOTALED also shows in the slow shot of a takedown, where the rest of the HUD is hidden. Police and racers that an EMP hit come back as before (0.6 s). The row by kind over the skills stays.

**A1. Helicopter mines (Claude).** Jc: mines appear without a helicopter over them, under the road, while it flies off. Cause: in `stepHunter`, `run`, the place of the mine goes along the lane at the run's speed by itself (`hs.runS`), and the orbit's mine lies 20 m and more ahead of the player; neither asks where the helicopter is. A mine leaves the helicopter's belly or none does: only when it is within 8 m of the lane's point and within 25 m over it, else the run ends. It falls from there (x, z of the helicopter, then to the road below), and on a deck it lies on the deck.
**A2. Fuel sign (Claude).** Jc: always there. It must pulse to announce that a helicopter retires, before the next comes. Cause: `fuelWarning` says 'leaving' as long as any helicopter refuels at home. Now: 'low' pulses amber in its last 15 s, 'leaving' pulses red for the 6 s in which it turns away, then nothing.
**A3. Spike strips from the air (Claude).** The hunter lays, by turns with its mines, a strip across one side of the road ahead of the player (from heat 4), hanging under it in sight for a second before it lets go. The same flats as a roadblock's strip; a lane stays free.
**A4. EMP on the player (Claude).** Jc: feels like nothing, the car works again abruptly. 1.4 to 1.6 s and 40 % throttle now. New: 3.4 s: engine dead for 1 s with the dash dark, then coughs, then torque comes back over 1.6 s; steering heavy all along; the picture tears at each cough. TIRE CREW still shortens it. Racers and police that are hit come back the same way, not at once.
**A5. Oil poison (Claude).** The arc at the speedometer: check that it fills, fades and says what it is. New powerup OIL BURNER: the engine drinks the smoke. While poison is in it, up to 45 % more torque by the item's power and by how much there is, and the engine wears for it (never past 25 % health). It is in no box before the player had oil poison once.
**A6. Damage numbers (lane 2).** Over a police car (and a racer) the player hurts: the number of hit points flies up, sized and colored by how much, several hits within 0.4 s add up in one number; TOTALED in large letters when it is destroyed by the player.
**A7. The case shows what it holds (lane 2).** It spins as now (rarity first). When it stops, the world slows to 15 % and the item stands large in the middle: its sprite turning in its rarity's light, name, rarity, what it does with the numbers it will have, what it replaces, and the two keys. Up to 7 s; then a powerup and a weapon for an empty slot or a raise are taken by themselves, one that would push out another weapon is left. So nobody drives on with an item they forgot. A take or a leave ends it at once. In a pursuit the police are slowed with everything else.
**A8. Jingles (lane 2).** Escape, bust and race won: too loud and too long. 7 dB less, at most 1.8 s, the duck of music and engine as long as that.
**A9. The GPS (lane 1).** Jc: it leads round a needless loop. The player may turn round and may cross the middle line of a two-way road, the traffic may not: the route starts both ways (turning round costs 60 m) and ends on either side. One-way roads stay one-way. Never twice over the same piece of road.
**A10. The way on the road (lane 1).** With a goal set: a blue ribbon on the road's surface for the next 260 m, with arrows that run along it, fading out at the far end and 8 m before the car, on decks, in tunnels and over crests; and a panel at the top of the picture with the next turn like a rally's note: an arrow sprite (ahead, bear left or right, left, right, sharp left or right, turn round, ramp, goal), the meters to it, the road after it. Sprites with depth (bevel, light from above, a rim), never plain shapes. Races and the time attack keep what they have.
**A11. Marks on the minimap (lane 1).** Boxes on the road and weapon cases: a circle in their color that pulses outward, on the rim too when they are near but outside.

**A12. Coins fly to the car (Claude; Jc, 2026-12-28).** A coin the player picks up shoots up about 5 m, hangs a moment turning, then flies in a bend into the player's car, however fast that goes, one after the other so that one hears and sees each. The money counts when it arrives. Coins others pick up fly to them the same way, lower and quicker.
**A13. The police's numbers are back (lane; Jc, 2026-12-28).** Beside the kills in their red hexagon, in the same line and the same make: cars ON SCENE and cars READY (the pool, `assigned`), each in a hexagon of its own (blue, white) with its icon and count, and the REINFORCEMENTS clock with how many come, when it runs. They pop as the kills do when they change. The row by kind over the skills stays only if it does not say the same twice.

## Part B: 0.82.0

**B1. The wanted value.** What the pursuit earns (`pursuit.bounty`) is no money any more. It is a price on the player's head: `BountyBank` becomes the wanted value. It goes up as the bounty did, stays after an escape, and nothing at a hideout pays it out: lying low there (F) wipes it, and the heat with it. A bust takes the fine as now and wipes it.
While it is over 20,000 yen racers hunt the player: one at a time, two from 100,000, three from 250,000, the more often the higher it is. A hunter comes from behind or ahead out of sight, wears a red mark and a name, uses its weapons and rams. Wrecked by the player it drops a quarter of the value as coins, 60,000 at most, and the value goes down by that. If it totals the player's car it takes all of the value; the player still gets the tow.
The HUD says WANTED and not PURSUIT BOUNTY, the end card and the menus' words follow, an old save's sum at risk becomes the wanted value. Races, jobs, duels, coins and hunters are what earns money: check with `tools/runbench.mjs` that an hour earns about what it did.
**B2. Racers have all weapons.** `racerKit(id)` gives every racer two different ones for life, by id, so that all of them are about equally common: `emp`, `shockwave`, `mine` as they are, and

| Weapon | When | What |
|---|---|---|
| turbo | more than 40 m behind who it hunts, duels or races, on 200 m of road without a bend under 150 m | 1.2 s of wind-up with smoke from the pipe, then 3 s at 1.35 times its pace with the player's flame, then 5 s at 0.9; again after 18 s |
| oil | the player 8 to 35 m behind it, within 4 m to the side | a trail of 1.6 s in its lane through the Drive's oil (`OilSlicks`), that holds a tire for 3 s; again after 16 s |
| jammer | the player locks on to it, or a police car does | breaks the lock and holds every lock off it for 6 s; the player's minimap rushes while it is within 80 m; again after 22 s |
| chain | the player within 45 m, any side | locks for 1.4 s (seen as the EMP's lock is), stalls 1.2 s and jumps to one more car within 14 m; again after 18 s |
| scrap | the player 6 to 25 m ahead within 20 degrees | 0.8 s of rattle that is heard and seen, then a fan of steel: 5 % hull and a push; again after 16 s |

They use them on the player only when hostile, in a duel or hunting, on rivals in their own race, and on the police behind them. One attack at a time charges at the player, from all together, and `hitPeace` holds as now. `racerWeaponOf(id)` stays as the first of the two. The tag over the car names the one that is ready, else the first. FORCE FIELD, MIRROR PAINT and GHOST SIGNAL answer the new ones as they do the old.
**B3. Loadout.** The key I (`loadout`, can be rebound; on a pad the left stick pressed) opens it while the car stands in a garage's lane, a pit, or a hideout, with no pursuit on; the prompt names it. The world stands still as in the pause. The camera glides in 0.7 s from where it was to the car's front quarter, 5.5 m off, low, the car in the left third of the picture, and glides back on closing.
On the right the cards: WEAPONS (five slots, empty ones too) and POWERUPS (all owned), each with its sprite, name, rarity color, level or power, its headline (`stat`) and what else it does (`more`, `text`) with the numbers of now. They slide in one after the other (40 ms), the one in focus comes forward, its sprite turns and lights up, and on the car the place it belongs to glows (weapons at the nose, engine things at the pipe, armor on the doors: a light, no new models). Arrow keys, mouse and pad. X or a button sells: it asks once, in the card. A sold powerup is gone with all of its power.
In a hideout a third row, FOR SALE: four things by the hideout and the number of the day (`run.day`, one more after each pursuit, race or job), never better than PROTOTYPE, never two of a kind, one of them a weapon at least. What they are and cost stands there before anybody pays: yen buys no chance (Jc, 0.50.0). A bought weapon goes into an empty slot, raises one that is there, or asks which one goes.
Prices: 12,000, 25,000, 55,000, 120,000, 260,000 yen by rarity (a weapon by its level); selling pays a quarter. A powerup's worth when sold goes by its power: as the rarity whose power is next below. Pure rules in `src/race/loadout.js`, the screen in `src/ui/loadout.js`.
**B4. Heat to 10.** `HEAT_MAX` 10; colors are laid out (`heatColor`). 6: two Rhinos in front, 7: roadblocks with strips on both sides, 8: three hunters and a carrier every 25 s, 9: every unit armed, 10: BLACKLINE, all of it and units that come back at once. It climbs above 5 only in one unbroken pursuit; an escape brings it back to 5 at most. Every place that clamps to 5 is listed in `grep -rn "5)" src/police src/race`: tables get rows, not formulas.
**B5. Balance.** Measure first (`tools/runbench.mjs`, scripted chases with each weapon and each powerup alone at heat 3 and 5: seconds lived, cars taken down, uses a minute), then bring every weapon within a factor of 1.6 and every powerup to an effect one can name after a minute of driving.

## Part C: 0.83.0

**Built in 0.83.0, with these changes.** MINORI FARM ROAD stays at two lanes each way (its wide junction made YAMA RIDGE ROAD too steep), SAKAMACHI, GYOKO and Hoshi's towns at 6 m a side. Mountain roads and ports are as they were. Known: 6 small seams, 1.8 m of curb that reach 0.6 m into MINATO-DORI at CHUO-DORI, and a car may wait two rounds of the lights at the great bridge.

Town streets: two lanes each way of 3.5 m (`hw` 7), main roads three each way (`hw` 10.2), alleys, tracks, passes with cliffs, tunnels and the expressway as they are. All that knows lanes: `net.js` (`turnLane`, lights, `noRight`), markings, zebras, signals' arms, the police's slots, roadblocks (more cars), gantries, bridges' decks, pits (`near` places move), quarters' `keep`, the drum in HANBIT, `crossings.js` anew, all audits, the photo.
