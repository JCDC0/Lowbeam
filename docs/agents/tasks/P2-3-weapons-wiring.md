# P2-3: Weapons wiring (Claude's design; AGY 1 builds it)

Phase 2 integration: wires P2-1 (`src/weapons/arsenal.js`), P2-2 (`src/weapons/effects.js`,
`src/ui/weapons-hud.js`, `src/weapons/look.js`) and `src/vehicles/nitrous-earn.js` into the Drive,
input, pause menu, audio and debug handle.

## Design

1. Pure module `src/weapons/bridge.js` (no three.js, no DOM, no clock, no randomness):
   - `buildScene(state)` converts game state into `ArsenalScene` with every non-wreck, non-barrier,
     non-faded agent within 130 m, `slot` from `SWARM_SLOTS[a.slotId].role` (or null), and airborne
     helicopters with clear-line checks.
   - `earnScene(state)` converts game state into `NitrousEarn`'s `Scene`: `fill` and `burning` from
     the bottle (`state.n2o`, `state.n2oOn`), `oncoming` from the lane under the car on two-way roads
     only (lane tangent dot car heading < 0), `nearMisses` for oncoming driving agents passing within
     2 m side to side at over 30 m/s closing (once per agent per 3 s via `nearMissLog`), `draft` from
     the nearest same-direction driving agent ahead in line (`|offset| < 1.5`), and `hits`/`takedowns`
     from the player's own events.
   - `applyEarn(res, playerState, arsenal)` adds `res.amount` to `playerState.n2o` (never while
     burning, capped at 1) and `res.charge` to `arsenal.earn`.
   - `applyPlayerMotion(playerState, effect)` applies `playerPush` and `playerSlow` without leaving
     `NaN` or non-finite values on `vx`, `vz`, `yawRate` or `speed`.
   - `applyEffects(effects, sim, playerState, helis)` applies `stall`, `push`, `slow`, `damage`
     (always setting `playerHitAt = sim.time` and calling `sim.hurt()`, destroying via `sim.destroy()`
     so kills credit the player), `heliBlind`, `playerStall`, `playerPush` and `playerSlow`, and
     returns `{ fx }`.
   - `WEAPON_PAIRS`, `PAIR_LABELS`, `savedSlots`, `pairIndex`, `pairLabel` and `nextWeaponPair` for
     the three loadout pairs (`EMP + SHOCKWAVE`, `EMP + MINE`, `SHOCKWAVE + MINE`).
2. `NitrousEarn` integration:
   - `TrafficSim` records individual closing speeds (`>= PLAYER_CREDIT_MIN_HIT`) of player hits on
     live police units in `playerHits`, returned and cleared by `takeEvents()`.
   - `takedowns` uses `happened.destroyed.length` (the player-only takedown rule from 0.13.5).
3. Input (`src/core/input.js`):
   - `weapon1` (`KeyZ`, pad `12`, label `WEAPON 1`) and `weapon2` (`KeyX`, pad `13`, label
     `WEAPON 2`), listed in `CONTROL_ACTIONS`, `ACTION_LABELS`, `PAD_LABELS` and `PAD`, rebindable
     like the rest. Pad buttons 12 and 13 remain menu `up` and `down` in menus. Fire on press only.
   - Pause menu key help gains `Z / X weapons`.
4. Stepping each frame after traffic and `collideWithPlayer`:
   - `arsenal.step(dt, buildScene(...))` and `applyEffects(...)`.
   - `stall`: `a.stallTime` keeps a unit coasting (no throttle, no brake, half its turn rate) with
     `barOn(a)` false and `sirenVoices` silent until the timer ends.
   - `push` and `slow`: velocity and yaw rate adjusted, agent goes `'knocked'`; a pursuing police
     unit returns to the chase (`mode = 'drive'`, `free = true` if off-lane or facing away) once it
     settles.
   - `damage`: routed through `sim.hurt()` with `playerHitAt = sim.time` so deaths credit the player.
   - `heliBlind`: `Heli.blindTime` keeps `spot.sees` false for the duration.
   - `playerStall`: `s.stallTime` scales throttle to `POLICE_WEAPONS.emp.throttleScale` (0.4) and
     forces `nitrous: false`, leaving steering and brakes untouched.
   - `fx`: forwarded to `WeaponEffects.fx()` with origin/target positions and follow references; any
     camera bump returned goes to `rig.bump()`.
5. Visuals and HUD:
   - `WeaponEffects` is created once in `Drive` on `world.root`, updated each frame with the camera
     and ground-height mines, and cleared on `start` and bust.
   - `WeaponsHud` is created once in `main.js` on the HUD root, shown only on `drive` and not in the
     cockpit, with tile keys from `keyLabel()`.
   - Lock reticle projects the locked agent's or helicopter's midpoint through the camera and hides
     when behind the camera.
   - `SCREEN FX` `net` toggle off passes `fx: false` to `WeaponsHud` (no flicker).
6. Audio (`src/audio/audio.js`):
   - All weapon sounds route through `effects` (`bus.view`, `bus.modeFx`, `bus.ui`).
   - `emp`: 0.25 s falling sawtooth (1400 to 90 Hz) with crackle noise.
   - `shockwave`: 0.5 s low sine thump (70 to 30 Hz) with noise burst.
   - `mineDrop`: 0.06 s click.
   - `mine`: 0.3 s crack burst.
   - Player lock ticks: 6 Hz rising to 14 Hz as lock progress fills.
   - Police EMP lock warning: alternating 880 / 660 Hz tones, 4 Hz rising to 10 Hz as lock fills.
7. Persistence and menus:
   - `arsenal.reset()` at the start of a drive and after a bust.
   - Slots saved in `store` under `'weapons'`, default `['emp', 'shockwave']`.
   - Pause menu gains one row `WEAPONS` stepping through `EMP + SHOCKWAVE`, `EMP + MINE`,
     `SHOCKWAVE + MINE`.
   - Player weapons work with or without a chase; police weapons operate only inside a chase.
8. Debug handle:
   - `window.__lowbeam.weapons = { arsenal, fire(slot), charge(bars) }`.

## Readings chosen

- Near miss "within 2 m side to side": measured edge-to-edge (`|lat| - (playerWidth + agentWidth) / 2 <= 2`),
  matching `NEAR_MISS.range` (3.8 m center-to-center) in `src/police/director.js`. Longitudinal window
  is `|along| <= (playerLength + agentLength) / 2`.
- `oncoming` lane: picks the candidate lane from `net.lanesAt(..., reach = 0)` nearest to the car's
  position, rejects `lane.oneway`, and checks `tx * hx + tz * hz < -1e-9`.
- `SCREEN FX` off: tied to `fxOn('net')`, since `WeaponsHud`'s `.no-fx` flag controls both the panel
  fishnet and stall flicker while `vignette` and `blur` are post-pass speed effects.
- `window.__lowbeam.weapons.charge(bars)`: sets `arsenal.bars` clamped to `[0, MAX_BARS]` so tests
  can set both low-charge (e.g. `0`, `0.4`) and full (`3`) states directly.
- Stalled unit drag: gentle coasting deceleration (`0.35 + 0.0005 * v^2` m/s^2) with `brake = 0` and
  half of `latGrip / max(1, speed)` yaw rate.
