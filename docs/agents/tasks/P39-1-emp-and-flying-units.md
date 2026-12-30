# P39-1: One EMP for everything electric, helicopters that come down (0.96.0)

State: done in 0.96.0 (Part A Neon XHigh, B and C Claude; 13 faults of a review fixed).

Jc, 2026-12-31: "Build all three, then keep polishing. For attacking flying units, let emps allow targeting and they either spiral and lose control at lower levels, or at higher levels, allow them to destroy the helicopter, cause them to spiral and fall. Remove also the arc and lightning weapons and include them as part of emp instead or give them a variation than just arc". The three: a result list after a grid race, fewer civilians in the field of 16, a way to shoot the gunship down (this is it).

## Part A: The EMP takes the lightning in (Neon lane, worktree `opus2`)

Files of this part: `src/weapons/*`, `src/race/items.js`, `run.js`, `loadout.js`, `src/ui/weapons-hud.js`, `src/ui/sprites.js`, the `fx` cases of `src/drive.js` that draw and sound these weapons, `src/audio/weapon-sounds.js`, `weapon-samples.js`, `audio.js`, and their tests. **Not** `src/police/heli*.js`, `hunter.js`, `gunship.js`, `carrier.js`, `src/race/grid*.js`, `street-race.js` nor any other place in `drive.js`: Claude works there.

1. **CHAIN ARC (`chain`) goes** as a weapon of the player and of racers: `WEAPONS.chain`, its level row, card, icon, `RACER_WEAPONS.chain` and all code only they used (`_racerChain*`, `_racerUnitChains`, `_fireRacerChain`...). **TESLA COIL (`tesla`) goes** as a powerup, with its code, fx, sound and sprite entry (the picture sheet itself stays as it is). A saved run that has one of them: `chain` becomes `emp` at the same level (if the run has `emp` already, the higher level of the two and the slot becomes empty), `tesla` becomes `amplifier` with the same power; test both.
2. **The EMP spreads.** New fields a level: `spread: [0, 1, 2, 3, 5]` more cars, `spreadRange: [0, 15, 17, 19, 22]` m from car to car, each for `spreadShare: 0.6` of the stall and the damage. At the same time as the first one, not one after the other. Cars of the police and hostile racers only, with a clear line from the car before.
3. **It looks like a burst of static, not like a bolt**: where it hits, a flat ring of broken blocks and scan lines runs out over the road to `spreadRange` and each car it reaches flickers (the distortion EMP has now, `warpScale` 0.6). No jagged line from car to car any more, for nobody. Look at `effects.js` and `src/render/warp.js`; add what is missing there, no picture files.
4. **RAIJIN and SHOGUN** keep their short lock all round (`POLICE_WEAPONS.chain`), renamed `burst` everywhere, name on the HUD `POLICE EMP`, drawn as in 3 with the ring round the player. It jumps on to racers as before.
5. **EMP on flying units.** `scene.helis` entries stay `{ id, x, z, y?, clear, state... }`. `_pickEmpTarget`: a car in the cone goes first as now; but when `this.airLock` is set (a gunship aims or its missile flies) the helicopter `airLock.from` goes first; and with no car in the cone the nearest helicopter with a clear line is taken **all round**, not only in the cone (they fly behind the player), from heat 3 on. `heliRange: [120, 130, 140, 155, 175]`. The lock on one never needs the cone either. When it completes, instead of `heliBlind` push `{ type: 'heliHit', id, time, kill, by: 'player' }` with `time` from `heliSpin: [2.5, 3, 3.6, 4.2, 5]` (s out of control) and `kill` true from level 4 on (`heliKill: [0, 0, 0, 1, 1]`), and the `emp` fx with `heli: true`. JAMMER and the MIRROR SHIELD keep `heliBlind`. `applyEffects` in `bridge.js` calls `h.hit?.(e.time, e.kill)` on the helicopter with that index (`id`), nothing else (Claude writes `Heli.hit`). Card text names it: "Lock 0.9 s, stall 3.5 s, damage 30, helicopters spin 2.5 s" and from level 4 "brings helicopters down".
6. Tests for 1 to 5; `tests/arsenal.test.mjs`, `run.test.mjs`, `loadout.test.mjs`, `police-high.test.mjs` adapted, none removed but those of CHAIN ARC and TESLA themselves. No comment that only says what the code does, no em dash.

## Part B: Flying units come down (Claude, `agy2`)

`Heli.hit(time, kill)`: out of control it turns on its own axis, drifts and sinks, smokes, attacks nobody; then it catches itself. A second hit while it still spins, or `kill`, and it goes on down: it spirals, burns, hits the ground or a roof and blows up. Bounty, coins, the counter of wrecks, a banner. The next one comes 45 s later. The carrier: a hit sends it home with its cars, `kill` brings it down with them.

## Part C: Grid races (Claude, `agy2`)

The first five and the player for 6 s after the finish, with times and gaps; the traffic target sinks by one civilian for each racer over 6, to 14 at least.
