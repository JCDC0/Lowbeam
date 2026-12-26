# P32-1: Powers with punch (Claude's design; four lanes build it)

Jc, 2026-12-26, after playing 0.67.0: "Shockwave is fine but carrying old design assets feels too clunky and roblox made when it should just be the distortion and warping, mines are only a
hassle when they should actually be a small explosion that happens when stepped on. Powerups feel useless. Design them better than simple shapes like actual sprites, and instead of all
rarities crammed into one horizontal wheel, it should first decide what the rarity is first like a ladder, then decide what kind of powerup to receive with its strength related to the rarity.
I almost mention the sound was not covered, is it covered in future plans? The escaped tune needs to be revamped, and there is no variety to explosions. Low level turbos should also emphasize
its weakness, while the three quick rpm is alright, it should reflect towards the rpm and that smoke puffs excessively."

**The measure for every part: a player who is not told about it notices it within a minute.** A change that only a test can see is not done.

Four parts, a lane each. A lane touches only the files its part names. Shared names are fixed here (section 0); use them as they stand, the other side is being built at the same time.

## 0. What the lanes agree on

- `POWER = [1, 2, 3.5, 6, 10]` in `items.js`: how much power a powerup of each rarity gives. A powerup has no rarity of its own any more: the box decides the rarity, and any powerup can come at any
  rarity. Finding one again adds its power. `run.stacks[id]` is the power owned of it (a number, maybe half), `run.found[id]` how often it was found.
- `ItemDef = { id, name, tag?, least?, from?, needs?, stat: (p) => string, more: (p) => string, set: (m, p) => void }`. `stat` is the headline with a number ("+28 % ENGINE POWER", 26 characters at most), `more` what else it does, '' for nothing (64 at most).
- `Prize = { type, id, rarity, box, heat, luck, n, was, power, before, slot, out, faces, at, off }`: for a weapon `n` is the level it will have and `was` the one it had; for a powerup `n` and `was` are how often it is found, `power` and `before` the power owned after and before. Every one of `faces` has the prize's rarity.
- Ids, also the names of the sprites. Powerups: `supercharger nitroTank slicks adrenaline afterburner armorPlate shield drone tireCrew scavenger phoenix ram tesla shrapnel amplifier battery overclock mirrorPaint magnet luckyCharm plates`. Weapons: the twelve of `WEAPON_IDS`.
- `Drive.proc(id)` says that a powerup has just worked: `this.procs[id] = this.time`. The strip on the HUD flashes its sprite.
- `audio.draft(kind, at, rarity)` gets two new kinds, `rung` (the light reaches a rung, `rarity` which) and `lock` (it stays there). `audio.blast(d, pan, kind, at, { seen, size })` gets the kind `mine`.
- `DamageFx.burst(x, y, z, kind = 'car', size = 1)` with the kinds `car`, `tank`, `heavy`, `mine`, `engine`, `shrapnel`.
- A mine no longer stuns (Part A3); its effect is `{ type: 'fx', kind: 'mine', x, z, by, to, heli? }` as before.

## Part A: The rules (Helium lane 1)

Files: `src/race/items.js`, `src/race/run.js`, `src/weapons/arsenal.js`, `levels.js`, `bridge.js`, `src/vehicles/physics.js` (one factor), `damage.js`, `nitrous.js`, `poison.js`, `src/drive.js` (only what is named below), `tools/runbench.mjs`, tests.

### A1. The powerups

`sat(max, half, p) = (max * p) / (p + half)`. No powerup has a most: `sat` is the limit. `p` is the power owned.

| id | Name | tag | What it does |
|---|---|---|---|
| `supercharger` | SUPERCHARGER | speed | `power: 1 + sat(0.9, 8)`: a factor on the engine's torque in `physics.js` (beside `s.tired`) |
| `nitroTank` | NITRO TANK | speed | `n2oTime: 1 + sat(3, 8)`, `n2oPush: sat(0.5, 8)`, `scoop: 1 + sat(2, 8)`, `n2oClean: 0.4 p` |
| `slicks` | RACING SLICKS | speed | `grip: 1 + sat(0.5, 7)`, `slip: 1 / (1 + 0.3 p)` |
| `adrenaline` | ADRENALINE | speed | every near miss: a surge of `rush: sat(16, 6)` m/s2 forward for 1.2 s (`s.push`), `needle: sat(0.6, 6)` bars and 0.04 of the bottle |
| `afterburner` | AFTERBURNER | speed | while nitrous or a turbo's burst burns: police and hostile racers behind within `5 + sat(16, 6)` m and 1.6 m to each side of the car's line take `sat(120, 6)` damage a second (in steps of 0.1 s), and nitrous costs half in a turbo's burst |
| `armorPlate` | ARMOR PLATE | armor | `armor: 1 / (1 + 0.14 p)`, `heavy: 1 + min(0.4, 0.02 p)` |
| `shield` | FORCE FIELD | armor | a hard hit does nothing, every `45 / (1 + 0.25 p)` s; from power 6 on it also throws a free shockwave (`arsenal.wake()` without ending a stall) |
| `drone` | REPAIR DRONE | armor | 4 s after the last hit it mends `sat(0.03, 10)` of the hull a second, all the way to whole |
| `tireCrew` | TIRE CREW | armor | flats fill in `16 / (1 + 0.25 p)` s, wheels come back in 2.2 times that, `recover: 1 - sat(0.7, 8)`; from 3.5 on spike strips do nothing |
| `scavenger` | WRECK SCAVENGER | armor | a police car the player wrecks mends `sat(0.6, 6)` of the hull, fills as much of the bottle, and mends 1 tire (2 from 3.5, all from 10); from 6 on breakers drop a police locker and stand again sooner (`breaker`) |
| `phoenix` | PHOENIX CHASSIS | - | `least: 3`. Once a run a wreck or a bust drives on, with half the hull, from 10 on with all of it; taking another one arms it again (`run.rose = false`) |
| `ram` | BATTERING RAM | armor | `ram: 1 + sat(3, 8)`; from 6 on, over 200 km/h, the nose costs nothing (`nose`) |
| `tesla` | TESLA COIL | weapon | by itself, every `14 / (1 + 0.2 p)` s: an arc to the nearest police car that is after the player, or hostile racer, within `14 + sat(14, 8)` m in a clear line: `18 + sat(60, 8)` damage and a stall of 0.7 s; from 3.5 on it goes on to a second, from 10 on to a third, within 16 m of the one before |
| `shrapnel` | SHRAPNEL | weapon | a police car or racer the player wrecks blows up: others within `7 + sat(8, 8)` m take `sat(150, 8)` damage, falling to half at the rim, and are pushed 6 m/s away; who dies of it blows up too, 0.18 s later, credited to the player |
| `amplifier` | AMPLIFIER | weapon | `damage: 1 + sat(2, 8)` on every damage number in `Arsenal.num`, `range: 1 + sat(0.5, 8)`; from 6 on 5 % more a heat level (`enemy: 0.05`). `needs` a weapon |
| `battery` | CAPACITOR | weapon | `charge: 1 + sat(2, 8)`, one more bar from 3.5 on, two from 10; from 6 on spare nitrous becomes charge (`overflow`). `needs` a weapon |
| `overclock` | OVERCLOCK | weapon | `time: 1 + sat(1.2, 8)`, `spark: sat(0.5, 8)`. `needs` a weapon that lasts or hits |
| `mirrorPaint` | MIRROR PAINT | armor | `least: 2`, `from: 3`. A police EMP or shockwave hits its sender, every `24 / (1 + 0.15 p)` s |
| `magnet` | COIN MAGNET | - | `reach: sat(22, 6)` m for coins and boxes, `bounty: 1 + sat(1.5, 8)` |
| `luckyCharm` | LUCKY CHARM | - | `luck: 0.12 p`; from 10 on every box's rarity is drawn twice and the better one counts (`twice`) |
| `plates` | GHOST PLATES | armor | `hide: 1 + sat(2, 8)`, `bust: sat(8, 8)` s |

`mods` stays one object for good. `tesla`, `shrapnel`, `flame` (afterburner) are objects of their numbers in `mods`, or null. The Drive calls `this.proc(id)` whenever one works: shield, phoenix, tesla, shrapnel, adrenaline, scavenger, drone (when it begins), tireCrew (a tire or a strip), afterburner (when it burns somebody), mirrorPaint, ram (a hit of 8 m/s or more with it).

**Near misses** (`earnScene`): beside the oncoming ones, a pass at 14 m/s or more faster than a car going the same way, within 2 m side to side, once a car in 3 s. They go to `passes`; only ADRENALINE uses them (nitrous and charge earned by driving stay as they are).

**Tesla, afterburner and shrapnel** live in `Arsenal` (`_stepPowers`), give ordinary effects (`stall`, `damage`, `push`, all `by: 'player'`) and one `fx` each time: `{ kind: 'tesla', x, z, from, to }`, `{ kind: 'shrapnel', x, z }`. They never give bars back and never touch civilians. No tesla outside a pursuit unless a racer is hostile. `Arsenal.wreckedAt(x, z)` is called by the Drive for every wreck of the player's.

### A2. The box: first how good, then what

`Run.roll`: the **rarity first** (floors, luck, heat, dry spells and `twice` as now), then **what kind**, weapon or powerup, among those that may come at this rarity (`least`, `from`, `needs`), then the 42 faces, all of that rarity, no two neighbors alike, each drawn by the same rule. The seed and the number of the box decide everything, as now.
Weapons: a new one comes at level `rarity + 1`; one the player has goes up by `[1, 1, 2, 2, 3]`. The rules that nobody goes without a weapon (`ARMED`, `dry.weapon`, weapon cases) stay. There is always a powerup to give, so what dealt with an empty collection goes.
**Old saves** (`v: 2`, where `stacks` counted): each old id becomes the new one with `count * POWER[its old rarity]`: nitroTank, airScoop (0), potentRecipe (1) > nitroTank; metalPlate (0) > armorPlate; battery (0), kinetic (3) > battery; softRubber (0), rainTires (1) > slicks; coinHook, streetCut (0) > magnet; luckyCharm (0), locksmith (4) > luckyCharm; shield (1);
heavyBumper (1), batteringRam (4) > ram; darkBay, getaway (1) > plates; antenna (1), publicEnemy (4) > amplifier; longWiring, sparkReturn (2) > overclock; scavenger (2), breakerLicense (3) > scavenger; deflector, tireCrew (2) > tireCrew; fieldWelder (2) > drone; afterburner (3); needleEye (3) > adrenaline; mirrorPaint (3); phoenix (4). Saves are `v: 3` from now on.

### A3. Mines explode

`WEAPONS.mine` is `LAND MINE` ("Dropped behind you, blows up under who drives over it"): the car on it gets `push` away from the mine's middle or, on top of it, along its own way at 3 m/s, a lift like a hit of 11 m/s, `damage` 60, 70, 80, 90, 110 by level; others within the splash are pushed 7 m/s away with 25 damage. No more `slow`, no stall, no arcs.
A police, racer or helicopter mine under the player is a blast too, not a brake: `{ type: 'playerBlast', x, z, hull, by }` in `bridge.js`: 0.03 of the hull (0.018 from a helicopter) through armor, FORCE FIELD and `grace` (`blow(s, amount)` in `damage.js`), `vy` up by 2.6 m/s and the car in the air, 1.5 m/s to the side away from it, a tenth of a turn a second of spin, 94 % of the speed kept. No throttle cut.

### A4. Tests and bench

Rewrite the tests of `run.test.mjs`, `arsenal.test.mjs`, `drive.test.mjs` for the new rules, never weaker than they were. New: each powerup at power 1 changes something by 5 % or more; more power is always better; old saves; all faces of one rarity; tesla, shrapnel's chain and afterburner against real numbers; a mine under the player costs hull and no throttle. `node tools/runbench.mjs` prints odds as now.

## Part B: Sounds (Helium lane 2)

Files: `src/audio/damage-samples.js`, `damage-sounds.js`, `weapon-samples.js`, `weapon-sounds.js`, `audio.js` (not `stinger`: Claude writes that), `tools/render-weapons.mjs`, tests. House rules as in P31-2: noise shaped by time and tone, no bare waves, pure sample modules, made between frames.

### B1. Explosions that differ

Why they sounded alike: every one was crack + falling body + roll at the same moments. Now a blast is a **body** and then **what follows**, drawn anew each time.

**Bodies** (each its own shape in time; `D` decay to a third in ms):

| Body | Shape | Length |
|---|---|---|
| `snap` | HP 1500 crack A 0.2 D 10, at once a dry hard mid LP 5000 > 900 D 90, `tanh` drive 4, then nothing: it ends dead | 0.7 s |
| `whoomp` | no crack at all: LP 180 > 900 opening over 70 ms, then a rush of flame BP 300 to 1400 that flutters at 7 to 13 Hz, D 900 | 2.6 s |
| `double` | a small dry pop, a gap of 130 to 220 ms, then the big one: LP 3200 > 160 D 300, twice as loud | 2.4 s |
| `crump` | LP 420 D 260 driven hard (`tanh` 6) with a sub LP 70 D 520, pumping: 35 % quieter from 40 to 110 ms, back after | 2.2 s |
| `tear` | sheet metal torn: BP 900 > 2600 in 180 ms with roughness of 35 to 90 Hz, over LP 700 D 200 | 1.6 s |
| `boom` | far and large: LP 260 A 14 D 700, rolling away in three to five swells of random length | 4.5 s |

**What follows** (quieter by the dB given, each starts at a random time in the range):

| After | Shape | Begins | dB |
|---|---|---|---|
| `glass` | HP 4500 grains, 160 a second falling to 10, each 2 to 7 ms with N(f 3800..9000, 14) | 0.05 to 0.25 s | -9 |
| `parts` | five to nine panels and bolts landing: N(300..1800, 6), D 40 to 130, gaps that shorten as each bounces | 0.35 to 0.9 s | -8 |
| `pops` | two to five small `snap`s at 0.3 to 0.6 of its loudness and 0.8 to 1.6 of its pitch | 0.15 to 1.4 s | -7 |
| `fire` | a roar BP 250 to 900 that breathes, with crackle | 0.2 s | -13 |
| `dirt` | LP 1100 grains raining, 60 a second falling to 5 | 0.4 to 0.7 s | -12 |
| `slap` | the body again through LP 1300, 170 to 420 ms late: a town's walls | - | -9 |

**Which**: `car`: any body but `boom`, never the last two again, with two of `glass parts pops fire dirt`; `tank`: `whoomp` or `double` with `boom` 90 ms after it, `fire` and `pops`; `heavy`: `crump` and `boom` together, `parts`, `dirt`; `mine`: `snap` or `crump` at 1.35 of its pitch, `dirt`; `small`: `snap`. `slap` in town only (`opts.town`, else `boom` at -10 dB for a car). Pitch 0.82 to 1.2 each time, two takes a body. A car on the player's street must be loud: keep `LEVEL.blast` and the distance rule.
The test: for `car`, 20 blasts in a row; the envelopes (20 ms steps) of any two neighbors correlate under 0.9, and at least four of the six spectra differ by 6 dB or more in some octave.

### B2. The ladder and the reel

`rung`: a ratchet and a short steel tone, N(f, 16) with `f` 330, 415, 520, 660, 880 by rung, D 90, louder each rung (-17 to -9 dB). `lock`: a bolt slammed home, LP 300 D 110, and under it the chord of the rung's `f` with 1.5 f and 2 f (noise through resonances, D 300 to 1400 by rarity), through the room for the two rarest. The ticks of the reel stay.

### B3. The last old sounds

These are still bare square, triangle and sawtooth waves, or a hiss: `ui` (move, select, back, error), `cash`, `beep`, `threatTick`, `breakerHit`, the nitrous' thunk and purge, `garageBlip` stays. Give each a sample in `weapon-samples.js` in the manner of the case's: `ui` small dry relay clicks (move N(2400, 9) D 8; select two, N(1500, 8) then N(2300, 9); back the same downward; error a dull double thud), `cash` a real coin: N(3150, 40), N(4720, 38), N(7300, 34), D 120, two strikes 60 ms apart, pitch 0.94 to 1.08;
`beep` a relay with a horn of noise N(520, 30), N(1040, 26), 160 ms, and GO an octave up for 500 ms; `threatTick` a hard buzz N(1900, 14) chopped at 60 Hz, 45 ms, the second tone a fourth lower; `breakerHit` wood: three knocks N(240, 5), N(610, 6), else a steel groan N(180 > 110, 9), N(430 > 260, 8) with a crack; nitrous: a valve that slams and hisses open, N(5200, 3) over HP 2500, 90 ms, and on closing a purge that flutters shut in 300 ms.
Same loudness as today, measured. Names and arguments of the `AudioSystem` methods stay.

## Part C: What a case looks like (Opus lane 1)

Files: `tools/blender/power_sprites.py`, `assets/ui/powers.png`, `src/ui/sprites.js`, `src/ui/case-view.js`, `src/ui/powers-hud.js`, `style.css`, `src/main.js` (making the strip), `Drive.stepCase` and nothing else in `src/drive.js`, `tests/run.test.mjs` (only what tests `case-view.js`).

1. **Sprites.** 33 objects (section 0) modelled in Blender without its window and rendered to one atlas with see-through background, cells of 160 px. Not icons, things: a supercharger with its belt and scoop, a chrome bottle with straps and a burning valve, a coil with a live arc, a mine with its prongs, a repair drone with rotors and a welding spark. ULTRAKILL's manner: chunky, worn dark metal,
   chamfers, one strong light from within in the object's own color, a silhouette known at once at 48 px. Our own shapes. Three quarter view from above, a hard warm key light, a cold rim light, a dark outline, few colors a sprite, so that they stand in the game's pixel picture: draw each at 160 and check it at 48.
2. **The ladder.** The case opens and five rungs stand in it, STREET at the bottom, BLACKLINE on top, each in its color, dark. A light climbs from the bottom, a rung at a time, each a little slower than the last (0.26 s, then 0.05 more each), the rung it reaches flares up and the case takes on its color. Where it stays it locks: a slam, the other rungs fall away, the name of the rarity in large letters. The longer it climbs, the higher the hope: no fake stops, no going back.
3. **The reel.** 0.45 s after the lock the ladder shrinks to a column at the left with its one lit rung, and the row of sprites runs, all in that color, for 1.9 s, and stops. `landsAt(prize)` in seconds takes the place of `SPIN`.
4. **The slip.** The sprite large, the name, `stat` as the headline in the rarity's color, `more` under it, and when the player has some already what it was before ("+10 % > +28 %"). The keys as now. It hangs over the road, stops nothing and covers no more of the picture than now.
5. **What the player owns** (`PowersHud`): a quiet strip of small sprites on the HUD (left edge, over the map), each with a bar or a digit for its power, that flashes and jumps when its powerup works (`drive.procs`). Bowed and in squares like the rest of the HUD. Nothing while there is none. The pause screen's list gets the sprites too.

## Part D: What the weapons look like (Opus lane 2)

Files: `src/weapons/effects.js`, `look.js`, `src/render/warp.js`, `src/render/stage.js` (the warp block), `src/traffic/damage-fx.js`, `src/render/puffs.js`, `src/vehicles/exhaust.js`, `exhaust-fx.js`, `src/vehicles/physics.js` and `src/weapons/arsenal.js` (only D4), `src/drive.js` (only the `fx` loop of `stepWeapons`, `stepEngineWeapons`, the calls of `burst`), their tests.

1. **The shockwave is air and nothing else.** Out with the ring, the wall, the dome, the colored sparks and the charge ring, for the player, the police, the racers, RADIO BURST and the jammer. What is left must be enough: a front that bends the picture hard, with a thin bright rim of compressed air on its leading edge and darker air behind it, all of it only refracted picture; it runs out fast and slows, a second thinner one follows, and the ground haze lifts behind it.
   The police's 0.7 s of charging becomes air sucked in toward the car, stronger until it breaks. With WARP switched off: a ring of road dust. Delete what nobody calls any more.
2. **A mine is a small explosion.** `mine` in `DamageFx.burst`: a white flash for two frames, a hard short fireball, a column of dirt and asphalt crumbs 4 m high that rains down, a low ring of dust, a scorch on the road that fades (the skid marks' or the oil's way of lying on the road), a push of warped air, a jolt of the camera by distance. No arcs. The mine itself is no hockey puck: a squat iron body with claws in the road, a dome with a glowing slit; police red, racers' violet, the player's cyan; it blinks faster when a car comes near. The wire circle on the road goes; the light on the asphalt round it says how near is too near.
3. **No two explosions alike.** `burst` draws one of these for a car, never the last again: a fireball that rolls up into a black mushroom; a flat blast that jets out of both sides low over the road; a white flash with a fountain of burning drops that fall and burn on the road for 3 s; a slow orange bloom, then a second blast 0.35 s later, higher up; mostly smoke, thick and black, with flames flickering inside. Size 0.85 to 1.25, turned at random. `tank`: twice the size, two stages, burning fuel on the road; `heavy`: three blasts along the vehicle; `engine`: flames forward and up; `shrapnel`: sparks in straight lines all round. The road and the cars nearby are lit by each for a moment. Stay within the pools (raise them if the frame time allows: 0.5 ms at most in the worst case).
4. **A weak turbo is a wreck of a turbo.** At levels 1 and 2 while it winds up: with each of the three coughs the engine **revs up**, seen on every tachometer and heard: `s.rpm` shoots to 70, 80, 90 % of the redline in 0.1 s and falls back to 25 %, while the pull drops (`COUGHS`; the clutch slips: no gear change, no wear). With each cough one great **puff** out of the pipes, a cloud wider than the car that hangs behind it and is thick enough to hide who follows, black with a flash of flame inside, three in all, over the steady smoke between them; the body shakes.
   The burst of a sick turbo is sick as well: it stutters (two gaps of 0.12 s at level 1, one at level 2), trails smoke the whole time and ends in a bang; a clean turbo (level 3 on) has none of this and must feel like another machine. At level 2 all of it at 60 %.
5. **The new powerups**: `tesla` (a thin bolt with a small warp, no rings), `shrapnel` (above), the afterburner's flame, half again as long and as wide with `run.flame`.

## Part E: Heard in a chase (Claude, after Part B is merged)

Measured on 0.67.0 in a rendered pursuit at heat 4 (engine at 82 % of the redline, three sirens, a rotor, a chase track): the whole mix gets louder by 2.8 dB when a car blows up 10 m away, by 0.7 at 40 m, by 0.1 with an EMP, 1.0 with SHIELD, and by nothing at all with the
ticks of a case or a coin. The master's compressor holds everything at one level and the bed (engine, music, sirens, wind) fills it. That is why "the sound was not covered" and "there is no variety to explosions": they were there and nobody could hear them.

1. **The bed and the front.** Everything that goes on (engine, music, sirens, rotor, traffic, road, wind, ambience, rain) goes through one `bed`, 3.5 dB lower than it was. What happens (blasts, weapons, items, the case, coins, tunes, crashes) goes past it.
2. **Room is made.** `AudioSystem.makeRoom(db, seconds, t)`: the bed steps back in 15 ms and comes back over 0.35 s. A blast 9 dB by how loud it arrives, a weapon 6, an item 5, the case's lock and stop 6, its ticks 2, a coin 1.5, a tune 12. The deepest that is asked for counts.
3. **Levels in the mix, not alone.** `tools/mix.html` renders the pursuit with and without each sound. The whole mix has to rise, or its best octave to stand out by: blast at 10 m 9 dB or more (octave), at 40 m 6, at 100 m 3 (a hidden one 1.5), every weapon 9, every item 8, the case's stop 8, its ticks 5, a coin 6, a tune 12.

## Part F: The EMP, the ghost and the shield, seen (Opus lane 2, second round)

Jc, 2026-12-26: "Is a visual design change covered for emps, shockwaves, mines? Also since a ghost weapon was added, design that to actually see a ghost and to add a visual shield as well." Shockwaves and mines are in Part D, the EMP was not.

1. **EMP.** Not a laser with zigzags any more. It is told apart from a shockwave at once: a shockwave bends the air, an EMP **breaks the picture**. From the shooter a pulse runs to the target in 0.12 s: a thin, branching, white-hot filament that is there for three frames, with the air round it torn sideways. Where it arrives a sphere of interference opens round the target car (4 m, 0.5 s, then a weak flicker as long as it stalls):
   inside it the picture tears in horizontal blocks, loses its color and gets lines of noise, in the post pass beside the warps and in the game's big pixels. The car itself: arcs that crawl over its body from edge to edge (on its surface, not in a circle round it), its lamps flare and die, sparks and a cough of smoke from under the hood, and it comes back with a stutter of its lamps. CHAIN ARC is the same with a filament from car to car, smaller. The colors: white core, cold blue for the player, red for the police, violet for racers.
   When it hits the player the whole picture tears for 0.25 s and a few lines after that, with the HUD's flicker that is there. The lock before it: a thin trembling filament that reaches from the player's nose toward the target, longer with the lock. Out with the old pooled bolts and stall arcs that nothing uses after this.
2. **GHOST SIGNAL shows a ghost.** The car that the police chase is there to be seen: the player's own car (its model, its paint gone) as a phantom. A see-through body, brightest at its edges against the eye, pale cold blue, darker inside, with scan lines that crawl through it, that flickers and now and then slips sideways for a frame like a bad signal; two weaker copies of it hang 1.5 and 3 m behind; its tail lamps leave pale trails, its wheels leave no marks and it throws no shadow.
   It **peels off the player's car**: for the first 0.5 s it lies over it and then pulls away ahead. It drives where `Drive.ghost` says (`traffic.ghost`: x, y, z, yaw, speed), leaning in bends, and lights the road round it faintly. When its time is over, or a police car drives into it, it breaks up into horizontal slices that drift apart and go out in 0.6 s. The player's own car is a little see-through for the police's benefit as long as it lasts: a faint shimmer on its paint, so that one sees that it works. On both maps the ghost has a mark of its own, pale and blinking.
3. **FORCE FIELD is seen.** A skin of energy a hand's breadth over the body, in the shape of the car and not a ball: six-sided cells with thin bright edges, seen mostly at the rim against the eye, faint and calm while it is ready, with a slow wave of light that runs through it from front to back every few seconds. A hit that it takes flares up from the place of the contact (`Drive`'s `playerAt`, the mine's place), runs over the cells as a ripple and then the skin **shatters**: the cells fly off as thin glowing shards that fade in 0.7 s.
   While it charges again (`s.shieldIn` against `run.mods.shield`) nothing is there at first, then the cells come back one after the other from the ground up, the last ones with a flash as it is ready. The higher its power the denser and brighter; from power 6 on it breaks with the shockwave's front. From the cockpit: the cells show at the edges of the windshield only. MIRROR PAINT while it is ready: the paint gets a chrome sheen that slides over it, and a police EMP that it throws back leaves the car as a filament toward its sender.
4. The same measure as for the rest: strips of pictures by night and by day, from the chase camera at speed; at most 0.3 ms of script a frame for all three together, no allocation a frame, no shader compiled in the middle of a chase (warm them up with the others).

## Afterwards (Claude)

The escape's tune and the bust's; merging; the game driven and looked at with every part in; an independent review; and the list of everything Jc has asked for since 0.60, checked in the running game for whether one notices it.
