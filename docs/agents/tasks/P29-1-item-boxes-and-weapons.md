# P29-1: Item boxes and weapons with levels (design by Claude, 2026-12-25)

Design only. No code was changed. Written against 0.60.0. Jc decides the five questions in section 9, then it gets built in the steps of section 8.
Numbers marked (code) were read in the source. Numbers marked (sim) come from two small throwaway calculations, not from the game. Numbers marked (guess) are mine and must be measured.

## 0. What Jc decided (2026-12-25). This wins over everything below

1. **A wheel, then take or reject.** Driving through a box spins a wheel; it stops on the item, the player sees what it is and takes it or rejects it. No item is forced on anybody.
2. **All five weapon slots are empty at the start of a run.** Weapons are found around the map or earned by side hustles (races, duels, courier jobs, the time attack). The pick of three cards goes: everything comes out of a box.
3. **Weapon levels end with the run**, like the items.
4. **Turbo and nitrous at their weakest leak oil from the exhaust and spew smoke that harms the player's own car like poison.** Better levels leak less, then not at all. That oil is minor: a car that drives over it is slippery for about a second.
5. **OIL TRAIL is a weapon of its own**: laid from the bumper, wide and easy to see. A car that touches it stays much more slippery and for longer, also after it has left the oil.
6. **Heat means both.** Some weapons grow with police heat. One turns engine heat into a burst of speed: it clears the heat and the slowness that comes with it, and pays with oil poison (after ULTRAKILL, where power is paid for with a harm that builds up and fades).

**How I read the word "heat".** Jc uses it for two things.

| Jc's words | I read | Why |
|---|---|---|
| "powerups ... in no way relate to heat damage" | engine temperature | They name the bonus that "reduces heat buildup". That was COLD BOTTLE |
| "top speed is nerfed for a while like temperature" | a comparison with engine temperature | A weak phase that goes away by itself. It gets its own timer and never touches the real temperature |
| "weapon types that benefit from high heat" | police heat, for four weapons | More police must also mean more fun. One extra weapon tries the other reading (engine temperature) |

---

## 1. One run, start to end

1. You leave a hideout or garage with three weapons at level 1 (EMP, SHOCKWAVE, TURBO) and two empty slots. You own no items.
2. You wreck something. A box flies out of it, forward along the road. The first wreck of a run always drops one.
3. You steer at the box and drive through it. No key, no stop, no slow motion.
4. Above your car you see three things in a row: the box opens, the color of the rarity flashes, then the item with one short line. The item works at once.
5. Items are simple: longer nitrous, stronger nitrous, a tougher car, a shield. The same item again makes it stronger.
6. Different cars drop different boxes: a brown parts box, a red toolbox from racers, a blue police locker from the strong police cars, a black case after a big escape.
7. The pick of three cards stays, but now it is only for weapons: a level for one you carry, or a new one.
8. More police heat means more boxes, better odds, and four weapons that grow with the heat.
9. After about 20 minutes you own about 18 items (sim) and one or two weapons near level 5. You are about twice as strong as at the start.
10. You bank at a hideout (F) and the run ends with a payout. A bust, or leaving a pursuit, loses the items and the weapon levels.

---

## 2. What the other games do

I read the pages behind the links, unless a line says "search extract": then I saw only the search engine's text of that page. Megabonk sources are fan sites. They do not all agree, and the game has had patches.

### Megabonk

| What it does | Source | Lesson for us |
|---|---|---|
| About 85 items in four rarities. Commons are plain: damage +10 %, luck +10 %, speed +15 %, max health +25. Legendaries change the rules: one saves you from a deadly hit, one lets weapon upgrades roll an extra stat | [bloxodes](https://bloxodes.com/wiki/megabonk/items) | Low rarities: one plain number. High rarities: a new way to play |
| 84 of 87 items have no cap. Only three do | [Fextralife](https://megabonk.wiki.fextralife.com/Megabonk_Banish,_Toggle_and_Stacking) | We cap everything. A car on a road breaks sooner than an arena |
| Chests cost gold and the price rises with each one. Some are free, some come from a won challenge | [bloxodes](https://bloxodes.com/wiki/megabonk/items), [Vortex](https://vortexgaming.io/en/postdetail/553524) | Our boxes are always free. Yen never buys a roll |
| Fan model of the chest odds: 75.7 / 16.2 / 6.5 / 1.6 % with no luck, 62.4 / 20.4 / 12.4 / 4.7 % at 100 % luck, and 32.7 % legendary at 1000 % luck. Not from the developer | [megabonkinfo](https://www.megabonkinfo.org/player-stats/luck), [gamertools](https://gamertools.net/megabonk/luck-calculator) | Luck without a ceiling makes the top rarity normal. Ours stops at 2.5 (code) |
| You start with 2 weapon and 2 tome slots, and can unlock 4 of each | [Game Rant](https://gamerant.com/megabonk-how-get-more-weapon-tome-slots/), [sabo.gg](https://sabo.gg/en/guides/megabonk/unlocks/) | Empty slots are a goal. We start with two empty |
| A weapon upgrade raises one or two stats of that weapon. Rarity multiplies it: 1, 1.2, 1.4, 1.6, 2 times. A tome raises one stat for all weapons | [Guru Gamer](https://gurugamer.com/pc-console/megabonk-complete-weapon-and-tome-upgrades-guide-25658) | We use fixed levels, not random stats: at 200 km/h nobody compares two random numbers |
| Weapon level cap 40, tome cap 99 (search extract, unconfirmed) | [TV Tropes](https://tvtropes.org/pmwiki/pmwiki.php/VideoGame/Megabonk) | Five levels are enough for a 20 minute run |
| Shrines: stand in a circle and choose one of three stats. One shrine makes the game 5 % harder. A Moai offers items | [megabonk.org](https://megabonk.org/guides/mechanics/shrines/) | Standing still is wrong for us. "Harder, but richer" is what police heat already does |

What players say:
- **Praise:** easy to start, feels good, many builds ([review summary](https://vaporlens.app/app/3405340/megabonk)).
- **Chest time:** one player finds 3 to 5 seconds a chest off-putting. Others answer with ways to skip it ([Steam](https://steamcommunity.com/app/3405340/discussions/0/600790523214561824/)). *Lesson: our reveal never stops the game.*
- **A bad start kills the run:** many restart until the first rolls are good ([Steam](https://steamcommunity.com/app/3405340/discussions/0/600792156684254926/)). *Lesson: a sure first box, a rule against dry spells, and items that are all useful alone.*
- **Too much useless stuff:** players use up levels to remove things they do not want ([Steam](https://steamcommunity.com/app/3405340/discussions/0/598540711281844144/)). *Lesson: 29 items, not 85, and no duds.*
- **Luck as a must:** one player calls the luck and XP tomes nearly mandatory ([Steam review](https://steamcommunity.com/id/UseAlready/recommended), search extract). *Lesson: luck gets a low cap.*

### Others

| Game | What it does | Lesson for us |
|---|---|---|
| Risk of Rain 2 | Small chest 79.2 / 19.8 / 0.99 %. A large chest never holds a common item ([wiki](https://riskofrain2.wiki.gg/wiki/Chests)) | Different boxes, different floors: our police locker has no STREET |
| Risk of Rain 2 | Two ways to stack: linear `1 + a x`, and `1 - 1 / (1 + a x)`, which never reaches 100 % ([wiki](https://riskofrain2.wiki.gg/wiki/Item_Stacking)) | Linear for simple items, the second one for armor |
| Risk of Rain 2 | A printer swaps a random item for a known one ([Gamepur](https://www.gamepur.com/guides/what-does-the-scrap-machine-do-in-risk-of-rain-2), search extract) | Nice, but it needs a stop. Not now |
| Vampire Survivors | Weapons have 8 levels. At the top, with the right partner item, a boss chest turns them into something new ([Digital Trends](https://digitaltrends.com/gaming/vampire-survivors-evolution-guide/)) | Our level 5 always brings something new, with no recipe to learn |
| Need for Speed Rivals | Two gadgets at a time ([Wikipedia](https://en.wikipedia.org/wiki/Need_for_Speed_Rivals)). Four levels each. The turbo has a build-up time that gets shorter at levels 3 and 4 ([fan wiki](https://nfs.fandom.com/wiki/Need_for_Speed:_Rivals/Pursuit_Tech), search extract, no seconds given) | This is close to Jc's turbo: charge first, then go |
| Mario Kart 8 | Drive through a box, no key. What you get depends on how far behind you are ([Super Mario Wiki](https://www.mariowiki.com/Item_Box)) | Pick up by driving. Danger should pay better |
| Blur | Holds three power-ups; you switch, use or drop them ([Wikipedia](https://en.wikipedia.org/wiki/Blur_(video_game))) | Managing a bag while driving is work. Our items need no managing |
| Split/Second | Its few numbers sit right behind the car, and the speedometer and map are gone ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)) | Show the item just above the car, where the eyes already are |
| Twisted Metal | Weapon pickups lie all over the arena ([GameRevolution](https://www.gamerevolution.com/guides/40114-twisted-metal-head-on-extra-twisted-edition-faq-walkthrough), search extract). How they come back: unconfirmed | On a big open map, boxes must come to the player, not wait in a corner |

---

## 3. Boxes

### The four kinds

All are about 1.1 m wide, turn slowly, and have a thin white light above them, 6 m high. The kind can be seen from far away. The rarity cannot: that is the surprise.

| Box | Look | What is inside |
|---|---|---|
| PARTS BOX | brown crate, white tape | any item, normal odds |
| TOOLBOX | red metal, chrome handle | normal odds; speed items twice as likely |
| POLICE LOCKER | white and black, small blue lamp | never STREET; armor and weapon items twice as likely |
| BLACK CASE | black, gold edges, gold light | PROTOTYPE or BLACKLINE |

### Who drops them

| Source | Chance | Box |
|---|---|---|
| Cruiser wrecked by the player | 20 % | parts box |
| Unmarked car | 30 % | parts box |
| Charger | 45 % | police locker |
| Interceptor | 50 % | police locker |
| Rhino | always | police locker |
| Street racer wrecked by the player | 60 % | toolbox |
| Street race won, duel won | always, on the road ahead | toolbox |
| Pursuit breaker brought down in a pursuit | always, on the player's side of the rubble | parts box |
| Courier job with 80 % of the cargo left (`JOB.clean`, code) | always, at the ring | parts box |
| Jump of 1 s or more, landed upright | 50 %, one a place and run | parts box |
| Parked car wrecked | 4 %, one every 90 s at most | parts box |
| Escape at heat 4 or more | always, on the road ahead | black case |

- A **supply box** stands on the road ahead if a pursuit gives no box for a while: 90, 80, 70, 60 and 50 s at heat 1 to 5. It stands 4 s of driving ahead (120 m at least), on the player's side of the road.
- Never two boxes within 12 s. A drop inside that time is left out; the coins still fly.
- Parked cars get so little because there are about 1,700 of them (architecture guide). Else ramming parked cars would be the best way to play.

### How many a minute

| Police heat | none | 1 | 2 | 3 | 4 | 5 | 10 (later) |
|---|---|---|---|---|---|---|---|
| Boxes a minute | 0.5 | 0.9 | 1.0 | 1.2 | 1.5 | 1.7 | 2.2 at most |

Heat 0 to 5 is (sim): 20,000 runs with 1, 1.5, 2, 2.5 and 3 police cars wrecked a minute at heat 1 to 5. Those wreck rates are a (guess). A 20 minute run that spends 14 of them in a pursuit gives 18 items on average, and 15 to 21 in most runs, if the player catches 4 boxes of 5.

### Picking up at 200 km/h

- The coins' physics are reused (`race/cash.js`): they fall, bounce, stand, bounce off rails and stay on their deck.
- A box is thrown forward at 1.35 times the car's speed, up to 3 m to a side. So it lands ahead of the player and they meet it about 1.5 s after the crash, at any speed (sim). Coins lose speed too fast for this, so boxes need less drag: 0.25 instead of 0.9.
- Reach: 4.5 m to each side (coins have 3.4 m, code). That is a bit more than one lane. One small steer is enough.
- A box stays 25 s and has a small square on the minimap. 12 boxes at most lie around.
- A missed box is no disaster: the supply timer does not start again until a box is picked up.
- **Nobody else can take a box.** Racers and police still take coins. A pack 20 m behind you would eat every box you miss, and that feels unfair, not exciting.

### The reveal

| Time | What you see and hear |
|---|---|
| 0.00 s | the box pops open just above the car. The item already works |
| 0.25 s | a flash in the rarity's color, with the rarity's sound (`audio.draft`, code: five sounds exist) |
| 0.70 s | icon, name and one line: `NITRO TANK  +20 % NITROUS TIME`, and `x 2` if you own one |
| 2.70 s | gone |

- One glance is enough: color first, then a big icon. Nobody has to read the line, since there is nothing to decide.
- No reel, no near miss, no "almost gold". It is a present, not a slot machine.
- In a pursuit it is the same, at the same place. Nothing slows down. A second box cuts the first reveal short.
- The pause screen lists everything: all items, luck, the exact odds and how far away the next sure rarity is.

### Rarity odds

The five rarities, their names and colors stay as they are (`RARITIES`, code). The weights change a little, because one box is one roll and not three cards: 54, 26, 13, 5.8, 1.2 (today 54, 26, 12.5, 5.5, 2). The luck formula stays: `G = luck + 0.06 a police heat level above 1`, 2.5 at most (code).

| | STREET | TUNED | WORKS | PROTOTYPE | BLACKLINE |
|---|---|---|---|---|---|
| Parts box, heat 1 | 54.0 % | 26.0 % | 13.0 % | 5.8 % | 1.2 % |
| Parts box, heat 5 | 50.6 % | 26.4 % | 14.4 % | 7.1 % | 1.6 % |
| Parts box, heat 10 | 46.9 % | 26.8 % | 15.8 % | 8.4 % | 2.1 % |
| Parts box, luck at its cap | 31.6 % | 28.6 % | 21.9 % | 14.0 % | 3.9 % |
| Police locker, heat 5 | 0 | 53.4 % | 29.1 % | 14.3 % | 3.3 % |
| Black case, heat 5 | 0 | 0 | 0 | 81.4 % | 18.6 % |

**No long dry spells**, counted in opened boxes and kept from run to run: WORKS or better by the 8th box, PROTOTYPE or better by the 20th. After 40 boxes without a BLACKLINE its weight grows by 0.5 a box, and the 60th is one for sure.
Result (sim): a 20 minute run gives 6.6 STREET, 5.4 TUNED, 3.1 WORKS, 2.2 PROTOTYPE and 0.65 BLACKLINE. That is two BLACKLINE an hour, inside Jc's "one or two an hour".

### Reload

- An item is saved the moment it is picked up.
- The roll comes from the run's seed and the number of the box, as the cards do today. A reload cannot change it.
- Boxes that lie on the road are gone after a reload, like coins. The dry spell counters are saved.
- Leaving or reloading in a pursuit still counts as a bust (0.52.4), so the items are lost then, as today.

---

## 4. The 29 items

"Now" is the value today (code). Everything hangs on `Run.mods`, as the bonuses do; `CARS`, `UPGRADES` and `WEAPONS` never change. "new" means the value does not exist yet. **No item reads or changes the engine's temperature** (see the note on NITRO TANK).

### STREET: simple, seen often

| Item | One line in the game | Stacks | Changes |
|---|---|---|---|
| NITRO TANK | +20 % nitrous time | adds up, 4 at most (+80 %) | `nitrous.js`: a full bottle, now 8 s |
| METAL PLATE | 9 % less damage, 3 % heavier in a crash | `1 / (1 + 0.1 n)`, 8 at most (44 % less, 24 % heavier) | `damage.js` `crash` (armor); `contact.js` `bodyOf` (mass) |
| SPARE BATTERY | +12 % weapon charge | adds up, 6 at most (+72 %) | `drive.js`: `mods.charge` |
| SOFT RUBBER | +2 % grip | adds up, 5 at most (+10 %) | `physics.js`: `muF`, `muR` (new factor) |
| AIR SCOOP | +15 % nitrous earned by driving | adds up, 4 at most (+60 %) | `bridge.js` `applyEarn`: `amount` (new factor) |
| COIN HOOK | coins and boxes from 1 m farther | adds up, 4 at most (+4 m) | `cash.js`: `CASH.reach`, now 3.4 m; `BOX.reach` (new) |
| LUCKY CHARM | +0.1 luck | adds up, 6 at most (+0.6) | `run.js`: `odds` |
| STREET CUT | +15 % bounty | adds up, 4 at most (+60 %) | `pursuit.js`: `bountyScale` |

### TUNED: still simple, a bit more

| Item | One line in the game | Stacks | Changes |
|---|---|---|---|
| POTENT RECIPE | nitrous pushes 8 points harder | adds up, 4 at most (45 to 77 %) | `nitrous.js`: `NITROUS.torque`, now 45 % of peak torque |
| SHIELD | one hard hit does nothing, back after 45 s | 8 s sooner each, 4 at most (21 s) | `damage.js` `crash` (new): only a hit that would cost 2 % hull or more, about 16 m/s |
| HEAVY BUMPER | your rams hurt 12 % more | adds up, 5 at most (+60 %) | `sim.js`: `unitDamage` of the player's hits (new factor) |
| RAIN TIRES | 31 % less grip lost on wet road and oil | `1 / (1 + 0.45 n)`, 3 at most (57 % less) | `mods.slip` |
| DARK BAY | hiding works 35 % faster | adds up, 2 at most (+70 %) | `mods.hide` |
| QUICK GETAWAY | the police need 1 s longer to bust you | adds up, 4 at most (5 to 9 s) | `pursuit.js`: `BUST_TIME`, now 5 s |
| WIDE ANTENNA | weapons reach 6 % farther | adds up, 4 at most (+24 %) | `arsenal.js`: `range`, `radius` (new factor) |

### WORKS: a clear step

| Item | One line in the game | Stacks | Changes |
|---|---|---|---|
| LONG WIRING | weapon effects last 10 % longer | adds up, 3 at most (+30 %) | `arsenal.js`: stall, turbo, jammer, decoy, flame times (new factor) |
| WRECK SCAVENGER | a wrecked police car gives 12 % hull and a tire | adds up, 3 at most (36 %, 2 tires) | `mods.heal`, `mods.mend` |
| SPIKE DEFLECTOR | spike strips do nothing | 1 | `mods.deflect`; from heat 3, as today |
| SPARK RETURN | a weapon that hits gives 0.2 bar back | adds up, 2 at most (0.4) | `arsenal.js` `earn` (new, once a shot) |
| FIELD WELDER | not hit for 10 s: hull mends 0.4 % a second, up to 60 % | adds up, 3 at most (1.2 % a second) | `s.hull` in `drive.js` (new) |

### PROTOTYPE: changes how you play

| Item | One line in the game | Stacks | Changes |
|---|---|---|---|
| KINETIC CAPACITOR | +1 weapon bar; nitrous you cannot hold becomes charge | 2 at most (3 to 5 bars) | `mods.bars`, `mods.overflow` |
| AFTERBURNER | the turbo burst burns free nitrous | 1 | `mods.burner`, at normal strength (see section 5) |
| NEEDLE'S EYE | a near miss with oncoming traffic gives 0.2 bar | adds up, 2 at most (0.4) | `bridge.js` `earnScene`: `nearMisses` (new) |
| BREAKER LICENSE | breakers drop a police locker too, and stand again after 120 s | 1 | `breakers.js`: `FALL.back`, now 240 s |
| MIRROR PAINT | a police EMP or shockwave hits its sender, every 20 s | 12 s with two, 2 at most | `arsenal.js` `_stepPolice` (new) |

### BLACKLINE: the run is about this now

| Item | One line in the game | Stacks | Changes |
|---|---|---|---|
| PHOENIX CHASSIS | once a run, a wreck or a bust drives on | 1 | `mods.phoenix` |
| LOCKSMITH | every box rolls twice and keeps the better | 1 | `run.js` box roll (new) |
| PUBLIC ENEMY | weapons do 8 % more damage a police heat level | 1 (+40 % at 5, +80 % at 10) | `arsenal.js` damage (new) |
| BATTERING RAM | over 200 km/h, hits with your nose cost no hull and hurt 50 % more | 1 | `damage.js` `crash`, `sim.js` (new) |

**A maxed item** leaves the boxes. If a rarity has nothing left, the box gives the next lower one that has something, as `resolveRarity` does today (code).

**NITRO TANK and the engine.** Until 0.60.0 nitrous heated the engine by 2.6 degrees a second while it flows (code). A full 8 s bottle adds about 21 degrees, before cooling. With four tanks it flows 14.4 s and would add about 37. From 108 degrees the engine loses power, up to 30 % (code). So the tank would cook the engine and cancel itself. **Fix: heat and wear are counted a bottle, not a second.** A full bottle then costs the engine the same with or without tanks, and the item has nothing to do with heat.
Done in 0.60.1: COLD BOTTLE is NITROUS TANK, +20 % a stack, heat and wear a bottle.

**Toughness needs help.** In 742 scripted chases no run ended with a wreck (architecture guide). Players lose by a bust. So METAL PLATE also makes the car heavier, so that police push it around less, and QUICK GETAWAY protects against what really ends runs.

### Three builds that come together

| Build | Pieces | What happens |
|---|---|---|
| **Long night** | NITRO TANK x2, POTENT RECIPE, AIR SCOOP, AFTERBURNER, TURBO level 4 | 11.2 s of nitrous at 53 % extra torque, and a 6.4 s burst with free nitrous. Nobody stays behind you, but one wall hurts |
| **Snow plow** | METAL PLATE x3, HEAVY BUMPER x2, SHIELD, WRECK SCAVENGER, BATTERING RAM | Over 200 km/h a 20 m/s hit costs a cruiser about 86 of its 100 points instead of 46. Every wreck mends you |
| **Loud and wanted** | SPARE BATTERY x3, SPARK RETURN, KINETIC CAPACITOR, PUBLIC ENEMY, CHAIN ARC level 3, RADIO BURST level 2 | At heat 5 one CHAIN ARC hits five cars for 45 each. You want the police to come |

---

## 5. Today's 12 bonuses

| Today | What happens | Why |
|---|---|---|
| COLD BOTTLE | becomes NITRO TANK, the heat part is gone | Jc's words |
| QUICK CAPACITOR | becomes SPARE BATTERY, 12 % instead of 15 % | simple and good; it can stack to 6 now |
| STREET CUT | kept as an item | simple and clear |
| LONG BURN | gone | turbo levels and LONG WIRING do this now |
| SLICK TIRES | becomes RAIN TIRES, same numbers | slicks are bad in rain; the name was wrong |
| DARK BAY | kept as an item | the only help for players who hide |
| WRECK SCAVENGER | kept as an item | feels good, belongs to ramming |
| EMP OVERCHARGE | gone | EMP levels 3 to 5 and SPARK RETURN do this now |
| SPIKE DEFLECTOR | kept as an item | plain and strong |
| KINETIC CAPACITOR | kept as an item | changes how one plays |
| AFTERBURNER | kept, but normal nitrous strength, not double | the burst lasts 4 to 7.2 s now instead of 2.6 |
| PHOENIX CHASSIS | kept as an item | the best BLACKLINE we have |

The bank pays 5 % more a bonus today, 50 % at most. With 18 items that would always be full. New: 2 % an item, still 50 % at most.

---

## 6. Weapons

### Carrying, choosing, swapping

- Five slots on the five keys, as today. A run starts with **EMP (1), SHOCKWAVE (2), TURBO (4)** at level 1. Slots 3 and 5 are empty.
- A **weapon pick** is the pick of three that exists today: same cards, same slow motion, same keys (1, 2, 3, R once a run, Backspace for 5,000 yen and some luck). In a pursuit it still opens only with U.
- Picks are earned as today: a good escape, each new highest heat of the run, every tenth police car, a race or duel won, a clean job. That is about 8 picks in 20 minutes (guess).
- A card is one of two things: `EMP LV 2 > 3` with what gets better, or `NEW: CHAIN ARC`. While a slot is empty, one card is always new. One card is always a level for a weapon you carry.
- With all five slots full, a new weapon takes the place of the one with the lowest level, and the card says so: `REPLACES JAMMER LV 1`. It starts one level lower than the old one had, 1 at least.
- Card colors: TUNED gives 1 level, PROTOTYPE 2, BLACKLINE 3 (level 5 at most). Shares without luck: 93, 5.8 and 1.2 %. The pick for reaching heat 5 has a PROTOTYPE, as today. The dry spell rule of the cards stays.
- 8 picks cannot max everything (that needs about 22). So the player decides: one weapon at level 5, or four at level 2 and 3.
- Levels are for the run only. The garage part SKILLS stays as it is.

### Stay, change, new

| Weapon | | Role |
|---|---|---|
| EMP | stays | one car, far ahead |
| SHOCKWAVE | stays | everything close, all round |
| STUN MINE | stays | behind you |
| JAMMER | stays | get lost |
| TURBO | **changes** | charge, oil, long burst, then weak |
| CHAIN ARC | new, police heat | many cars in a group |
| RADIO BURST | new, police heat | a big circle when it is worst |
| GHOST SIGNAL | new, police heat | sends the police after nothing |
| SCRAP STORM | new, police heat | pays for a wreck streak |
| BACKFIRE | new, engine temperature | flame to the rear from a hot engine |

Level 1 of the four that stay is exactly today's weapon (code), so nothing gets weaker.

### TURBO, as Jc described it

You press the key. The engine winds up and **leaks oil behind the car**. Then it bursts forward and stays fast much longer than today. Then the car is tired: its top speed is lower for a while.

| | Today | Level 1 | Level 2 | Level 3 | Level 4 | Level 5 |
|---|---|---|---|---|---|---|
| Charge time | none | 1.8 s | 1.5 s | 1.2 s | 0.9 s | 0.6 s |
| Oil slick radius | none | 0.8 m | 1.0 m | 1.2 m | 1.4 m | 1.6 m |
| Burst time | 2.6 s | 4.0 s | 4.8 s | 5.6 s | 6.4 s | 7.2 s |
| Speed limit, over the car's own top | none | +16 m/s | +19 m/s | +22 m/s | +25 m/s | +28 m/s |
| Then: top speed left | 100 % | 80 % | 83 % | 86 % | 89 % | 92 % |
| Then: for | none | 8 s | 7 s | 6 s | 5 s | 4 s |
| Hayate, fastest (sim, own top 203 km/h) | 279 | 259 | 269 | 280 | 290 | 300 km/h |
| Hayate, meters won by the end of the burst (sim) | 41 | 64 | 89 | 118 | 150 | 186 m |

- **What each level improves:** everything a little. 2: longer burst. 3: the charge is short enough to use in a chase. 4: the weak phase hardly hurts. 5: **the oil burns** for 3 s: 15 damage to each police car that drives through.
- The push stays at 14 m/s² (`TURBO_PUSH`, code), so it still kicks. New is the speed limit: the push fades out in the last 4 m/s before it. Without a limit 7 s of push would be far too fast.
- The oil leaks for 1.8 s from the key press at every level, also into the burst. That is about 100 m at 200 km/h, one slick every 1.3 m (`OIL_STEP`, code). It uses the slicks we have: police and traffic that hit them spin, and a wreck counts as yours (code). They dry in 55 s. Your own car slips too if you turn back.
- "Tired" is a new number of the turbo itself. It works like flat tires do (`tireTop`, code), plus a pull of 3.5 m/s² until the car is down at the lower top speed. Drag alone is too slow: the Hayate was still over its own top speed 4 s later (sim). **It never touches the engine's temperature.** A small bar under the turbo's line shows it running out.
- The turbo rests until the tired phase is over. An EMP hit during the charge ends it. It costs 1 bar, as today.
- **In play:** two cruisers on your bumper before a tunnel. You press turbo. For two seconds nothing happens, except that one cruiser is spinning in your oil. Then the tunnel lights become a line. At the other end you have 60 m more, but you need a corner or a hiding spot soon, because now you are slow.

### The four that stay, by level

| | 1 (today) | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| **EMP** lock time | 0.9 s | 0.85 | 0.75 | 0.7 | 0.6 |
| stall time | 3.5 s | 3.8 | 4.2 | 4.6 | 5.0 |
| damage | 30 | 38 | 46 | 55 | 65 |
| bars back on a hit | 0 | 0 | 0.25 | 0.25 | 0.5 |
| **SHOCKWAVE** radius | 22 m | 23.5 | 25 | 27 | 30 |
| push close by | 14 m/s | 15 | 16 | 17.5 | 19 |
| damage close by | 45 | 52 | 60 | 70 | 80 |
| **STUN MINE** a press | 1 | 1 | 1 | 2 | 2 |
| on the road at most | 4 | 4 | 5 | 6 | 6 |
| damage | 35 | 42 | 50 | 55 | 65 |
| blast radius | 6 m | 6.5 | 7 | 7.5 | 8 |
| **JAMMER** time | 9 s | 10.5 | 12 | 14 | 16 |
| police see less far by | 60 % | 62 | 65 | 68 | 70 |

Level 5 of the JAMMER also keeps police mines within 25 m from going off.

### Four weapons that love police heat

"Heat" here is the police heat level, 1 to 5 now and up to 10 later. At heat 1 they are weaker than EMP and SHOCKWAVE. From heat 4 on they are better.

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| **CHAIN ARC** (1 bar) cars hit: one a heat level, at most | 3 | 4 | 5 | 6 | 8 |
| damage to each | 25 | 28 | 32 | 36 | 40 |
| stall | 1.5 s | 1.7 | 1.9 | 2.1 | 2.4 |
| jumps from car to car up to | 16 m | 17 | 18 | 20 | 22 |
| **RADIO BURST** (1.5 bars) radius | 10 m + 2 a heat level | 11 + 2 | 12 + 2 | 13 + 2 | 14 + 2 |
| damage | 15 + 6 a heat level | 17 + 7 | 19 + 8 | 22 + 9 | 25 + 10 |
| **GHOST SIGNAL** (1 bar) time | 5 s | 6 | 7 | 8 | 10 |
| cars fooled: one a heat level, plus | 0 | 1 | 1 | 2 | 3 |
| **SCRAP STORM** (1 bar) damage | 15 + 8 a wreck | 17 + 8 | 19 + 9 | 22 + 9 | 25 + 10 |
| wrecks counted, at most | 4 | 5 | 6 | 7 | 8 |

- **CHAIN ARC.** Locks like the EMP (0.9 s, 70 m), then jumps from car to car. *In play: heat 5, five units in a row behind a roadblock. One shot at level 3, five cars roll with dead engines, and the gap in the middle is yours. At heat 1 with one cruiser it is a weak EMP.*
- **RADIO BURST.** Turns the police radio against them. Every unit in the circle takes damage and brakes for 1.5 s. Counts heat up to 8. *In play: heat 5, boxed in by Rhinos, the bust bar rises. Level 3 hits everything within 22 m for 59. The box opens for a moment. Go.*
- **GHOST SIGNAL.** A false car appears on their radar and drives on along the road you just left. Fooled units chase it and cannot bust you. From level 4 helicopters believe it too. *In play: heat 5, level 1. You turn off the expressway and fire. Five cars go straight on behind nobody. The rest lose sight of you at the next corner.*
- **SCRAP STORM.** Your car pulls in scrap from every police car you wrecked in the last 20 s and shoots it forward, 40 m far, 15 degrees to each side. *In play: a breaker crushes four cruisers. You load all four and clear the roadblock ahead: 47 damage to each car at level 1. With no wrecks it is only 15.*

### One weapon that uses the engine's temperature

**BACKFIRE** (0.5 bar): flames from the exhaust, straight back. "Hot" goes from 0 at 90 degrees to 1 at 112.

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Length | 6 m + 6 hot | 6.5 + 7 | 7 + 8 | 7.5 + 9 | 8 + 10 |
| Damage a second | 20 + 30 hot | 22 + 33 | 25 + 37 | 27 + 41 | 30 + 45 |
| Time | 1.5 s | 1.75 | 2 | 2.25 | 2.5 |

- At full speed the engine sits near 93 degrees (sim from `thermal.js`), so the flame is short. After a long hold of nitrous it gets close to 110. There the engine starts to lose power (8 % at 112, code). That is the bet: a hot car is slower, but its tail burns.
- It only **reads** the temperature. It never cools or heats the engine. So Jc's rule for items is not broken: this is a weapon, and one nobody has to take.
- *In play: a Rhino pushes from behind while your nitrous is empty and the needle is near the red. You fire. At level 3 and full heat it takes 124 of its 260 points.*
- If Jc wants no engine heat at all in the roguelike layer, we drop BACKFIRE and nothing else changes.

### Police and racers

Nothing changes for them in this task. Police: EMP from heat 3, mines from heat 4, Rhino shockwave from heat 5 (`POLICE_WEAPONS`, code). Racers: one of EMP, shockwave or mine for life (`RACER_WEAPONS`, code). They have no levels, no items and no new weapons. The JAMMER still blocks them. New police weapons belong to the task that brings heat 6 to 10.

---

## 7. Balance

**Strength budget** (guess). One point is about 2 % more strength.

| Piece | Points each | In a 20 minute run | Points |
|---|---|---|---|
| STREET | 1 | 6.6 | 7 |
| TUNED | 1.5 | 5.4 | 8 |
| WORKS | 2.5 | 3.1 | 8 |
| PROTOTYPE | 4 | 2.2 | 9 |
| BLACKLINE | 7 | 0.65 | 4 |
| Weapon pick | 2 | 8 | 16 |
| **Sum** | | | **52: about twice as strong** |

The police go from 3 cars on the scene at heat 1 to 14 at heat 5, with stronger kinds (`roster`, code). So a full build is clearly stronger, but not stronger than the growth of the police.
**What keeps the danger:** no item makes a car's own top speed higher, and an interceptor does 340 km/h (code). The bust bar still fills when you stand. Weapons cost bars. The turbo has a weak phase.
**Target to measure:** with a 20 minute build, the bust rate at heat 5 must be at least half of the rate without items. If it is lower, cut numbers, not police.

| What could break the game | Cap |
|---|---|
| Armor: METAL PLATE x8 on a car with full garage armor (0.55, code) | damage never under 25 % of normal; this stack gives 31 % |
| SHIELD all the time | never sooner than 21 s, one hit, never against a bust |
| Endless weapons: SPARK RETURN, EMP level 5, KINETIC CAPACITOR | a shot gives back half of its cost at most, all sources together |
| Charge: SPARE BATTERY x6 with the garage part SKILLS (1.5, code) | 2.5 times normal at most (without a cap 2.58) |
| Ram damage: HEAVY BUMPER x5 and BATTERING RAM | 2.5 times at most; this gives 2.4 |
| Weapon damage: PUBLIC ENEMY | 2 times at most |
| Radius: RADIO BURST or SHOCKWAVE with WIDE ANTENNA x4 | 36 m at most |
| Nitrous without end | none is earned while it burns (code). Longest bottle: garage level 3 and 4 tanks, 23.4 s |
| POTENT RECIPE over-revs the engine sooner in a low gear | test in every car; if it blows engines, cap it at 3 |
| Luck: LUCKY CHARM, LOCKSMITH, black cases | effective luck 2.5 at most (code); LOCKSMITH once |
| Waiting at heat 1 to collect | about half the boxes a minute, no lockers, no black case |
| Turbo speed: the Tsurugi at level 5 reaches 422 km/h (sim), today 388 | drive it on Route 1 before release: walls, traffic, map loading |

---

## 8. Building it in steps

Each step leaves a game that can be played. Order matters: Jc sees boxes early.

| Step | What | Files | Tests |
|---|---|---|---|
| **1. No more heat** (done, 0.60.1) | NITRO TANK with heat and wear a bottle | `race/run.js`, `vehicles/nitrous.js` | `run`, `nitrous`: a full bottle heats the same with 0 and 4 tanks |
| **2. Boxes** | Drops, physics, pickup, supply timer, reveal, minimap square. At first they give today's bonuses, so the game works | new `race/boxes.js` (pure), `race/box-view.js`, `ui/item-reveal.js`; `drive.js`, `ui/minimap.js` | new `boxes.test.mjs`: chances, 12 s gap, timer by heat, reach at 70 m/s, first wreck sure, parked car limit, nobody else takes one |
| **3. The 29 items** | New item list and hooks, box odds, dry spells, the pause list, the bank's 2 % | `race/run.js`, `vehicles/nitrous.js`, `damage.js`, `contact.js`, `physics.js`, `traffic/sim.js`, `race/pursuit.js`, `race/cash.js`, `world/breakers.js`, `weapons/bridge.js` | `run`: every item, cap and text; each hook with and without the item; the sum caps of section 7; **no item changes `s.temp`** |
| **4. Weapon levels** | Levels 1 to 5 for the old five, three at the start, empty slots, the cards become weapon picks | `weapons/arsenal.js`, `ui/weapons-hud.js`, `ui/draft.js`, `race/run.js`, `drive.js` | `arsenal`: level 1 equals today to the last digit; slots, swap, level 5 cap; `draft` |
| **5. The new turbo** | Charge, oil, burst with a limit, tired | `weapons/arsenal.js`, `vehicles/physics.js`, `drive.js`, `audio/audio.js` | `arsenal`, `physics`: speeds of all eight cars; temperature untouched |
| **6. New weapons, one by one** | CHAIN ARC, RADIO BURST, SCRAP STORM, BACKFIRE, then GHOST SIGNAL | `weapons/arsenal.js`, `weapons/bridge.js`, `weapons/effects.js`, `weapons/look.js`; GHOST SIGNAL also `traffic/sim.js` | `arsenal`: heat 1, 5 and 10 |
| **7. Measure** | Scripted runs with and without builds; the wreck rates I guessed; then change numbers | `tools/runbench.mjs`, `tools/chasebench.mjs` | the bust target of section 7 |

**Reused**
- Coin physics and pickup (`race/cash.js`), its one-mesh drawing (`cash-view.js`): 4 box kinds, 4 draw calls at most.
- The roll code of `Run`: seeds, `odds`, `resolveRarity`, dry spells, `save`.
- `DraftView` with its slow motion, keys and five sounds, for weapon picks.
- `applyEffects` and the pooled bolts and rings of `weapons/effects.js`. CHAIN ARC is the EMP bolt several times.
- `OilSlicks` and the `leak` helper in `drive.js` for the turbo.
- `Agent.playerEst` in `sim.js`, the place where a police car thinks the player is: GHOST SIGNAL moves it.

**Removed:** `coldBottle`, `longBurn` and `empCharge` with their mods (`turboTime`, `empBack`, `empDamage`); item cards in the draft.

**Look out for**
- `riseAgain` (PHOENIX) fires slot 1 as the shockwave. With free slots that may be another weapon or none. It needs a free shockwave of its own.
- `PLAYER_SLOTS` is a fixed list used in `drive.js`, `bridge.js` and `weapons-hud.js`. The slots must come from `arsenal.slots`.
- The words for the keys (`SKILL 1  EMP` in `input.js`), the first messages, the help and the main menu say "skills" and "bonuses".
- A box view needs its line in `world.shadows.movers`, like the coins.

**Save data** (`run` in the store, gets `v: 2`)
- Old items move over: `coldBottle` to NITRO TANK, `capacitor` to SPARE BATTERY, `slickTires` to RAIN TIRES. Caps are checked, as today.
- `longBurn` and `empCharge` become +0.1 luck each.
- An open offer of the old kind is dropped, and its pick goes back in the queue.
- Weapon slots and levels are new. Missing ones mean the three starting weapons at level 1.
- The box counters start at 0. Money, upgrades and the bounty at risk are not touched.

---

## 9. Questions for Jc

1. **Boxes give the item at once, and the pick of three is only for weapons. Good?** My advice: yes. Items need no decision at 200 km/h, and a weapon is worth a decision.
2. **Start a run with three weapons and two empty slots, or with all five?** My advice: three (EMP, SHOCKWAVE, TURBO). An empty slot makes the first new weapon exciting. The price: no mine and no jammer at the start.
3. **Is the turbo's oil a weapon that grows, or a fault that goes away with levels?** Your sentence can mean both. My advice: a weapon. It starts at level 1 and burns at level 5.
4. **"High heat": four weapons use police heat and one (BACKFIRE) reads the engine's temperature. Right?** My advice: yes. If engine heat should be out completely, BACKFIRE goes.
5. **Do weapon levels end with the run?** My advice: yes, like the items. The garage keeps what is for ever. Else heat 5 gets easier every evening until it is boring.
