# P31-1: Weapons that bend the air, EMPs that break cars, wheels that come back (Claude's design; agy lanes build it)

Jc, 2026-12-26: "mines, emps, and shockwaves emit a warping distortion effect than a simple graphic, emps actually now cause targets to spasm their
driving out and sometimes even malfunction their brakes or engines that can either make them accelerate or stop working before restoring. Add also a
powerup that can get wheels reinflated and repaired and also better recovery time."

Two lanes. Lane A builds part A, lane B parts B and C. They touch different files; nobody edits the other's.

## Part A: the warp (lane A)

Files: `src/render/warp.js` (new, pure), `src/render/stage.js`, `src/weapons/effects.js`, `src/weapons/look.js` (numbers only), `src/drive.js` (only
`render` and the place where `weaponFx.fx` is called), `src/ui/screen-fx.js` and `src/ui/menus.js` (one toggle), `tests/warp.test.mjs` (new).

The picture itself bends: a ring runs out over road, cars and houses and shifts what is seen through it, with a little red and blue split at its edge.

**A1. `warp.js`, pure.** A `Warps` class with at most 6 at a time (`MAX_WARPS`), the weakest gives way.
`add(kind, x, y, z, o)` with `o = { size, follow }`, `step(dt)`, `clear()`, `list` of `{ x, y, z, r, width, push, split }` for the shader. By kind:

| kind | radius (m) over its life | life (s) | width (m) | push (share of the picture's height) | what it is |
|---|---|---|---|---|---|
| `shockwave` | 0 to `size` (the weapon's radius), eased out: `1 - (1 - k)^2.2` | 0.75 | 3.2 | 0.055, falls with `(1 - k)^1.3` | one hard ring; a second, half as strong, 0.12 s behind it |
| `emp` | 0 to 7 | 0.5 | 2.4 | 0.04, falls with `1 - k`, times `0.6 + 0.4 sin(90 t)` | a shivering bubble at the car that is hit |
| `mine` | 0 to `size` (its splash radius) | 0.6 | 2.6 | 0.05, falls with `(1 - k)^1.5` | as the shockwave, smaller, from the ground |
| `implode` | 5 to 0 | 0.22 | 2 | -0.03 (pulls inward) | plays right before a shockwave of the player's, and while a police Rhino winds one up |

`split` is 0.35 of `push`. A warp with `follow` keeps to that object's `x, y, z`.

**A2. `stage.js`.** New uniforms: `uWarpN` (int), `uWarpAt[6]` (vec4: x, y, z, r), `uWarpHow[6]` (vec3: width, push, split), `uEye` (vec3) and the three
vectors `uRay0`, `uRayX`, `uRayY` that give the world direction of a picture point at view depth 1 (`uRay0 + uv.x * uRayX + uv.y * uRayY`), taken from the
camera in `render()`. `setWarps(list)` fills them. In `POST_FRAG`, after `at` is known and only when `uWarpN > 0`:
the depth there (`meters(at)`, already in the shader; the sky counts as 400 m) gives the world point `p`; for each warp
`d = distance(p, center)`, `k = exp(-((d - r) / width)^2)`; and for the bubble in the air `b` = the distance of the center from the view ray, if the center
is in front of the eye and nearer than `p`: `k = max(k, 0.8 * exp(-((b - r) / width)^2))`.
Direction: from the center's place in the picture (project it; behind the eye use the picture's middle) to this point, in units where the picture's
height is 1. `at += dir * push * k` summed over all; `split` summed the same way moves the red sample out and the blue one in (two more texture reads,
only when the sum is above 0.0005). `at` stays inside 0.001 to 0.999. The squares of the pixel picture stay whole, because all of it hangs on the
square's own `at`. Do not touch how `uv`, `big` and `small` are chosen.
It must cost nothing without a warp: one `if (uWarpN > 0)`.

**A3. Where they come from.** `WeaponEffects` gets `warps` (a `Warps`) and calls `add` where it now starts the graphic: player, police and racer
shockwaves, mines going off, an EMP that hits (at the target, and at the player when they are hit). `Drive.render` calls `stage.setWarps`.
The old graphics are turned down, not removed: ring, dome and wall alpha to 35 % of today, sparks and bolts as they are. With the toggle off they are at 100 %.
CHAIN ARC gives every car it reaches an `emp` of 0.7 the push; RADIO BURST a `shockwave` of its radius with 0.6 the push.

**A4. Toggle.** `warp` in `SCREEN_FX` (`fxWarp`, on by default), label WARP, help text: "Shockwaves, mines and EMPs bend the picture."

**A5. Tests** (`tests/warp.test.mjs`): radius, push and life by kind as in the table; never more than 6; `follow`; nothing is `NaN` at `dt` 0 and 0.2; the
list is empty after the longest life; and that `POST_FRAG` names every uniform `setWarps` fills (export the string for it).

## Part B: an EMP breaks the driving (lane B)

Files: `src/traffic/spasm.js` (new, pure), `src/traffic/sim.js` (`stepStalled` and where `stallTime` is set), `src/weapons/bridge.js` (hands the time over),
`src/vehicles/physics.js` only if a throttle or brake must be forced on the player, `src/drive.js` (only the block with `stallTime`, about line 2950),
`tests/spasm.test.mjs` (new), `tests/arsenal.test.mjs` where a rule changes.

Now a stalled car only rolls out. It shall jerk about, and its machine shall do things of its own.

**B1. `spasm.js`.** `spasmFor(seed, time)` returns a list of fits that fill `time` (the stall) but for its last 0.6 s: `{ kind, from, to, steer }`. Each lasts 0.35
to 0.85 s. The kinds and how often: `dead` 35 % (no engine, rolls), `stuck` 25 % (the throttle hangs: it accelerates), `locked` 25 % (the brakes
bite), `twitch` 15 % (only the wheel). Never the same kind twice in a row, `stuck` at most twice, and a stall under 1.2 s has one fit. `steer` is -1 to 1,
at least 0.45 from zero, and changes sign from fit to fit in four of five cases. `fitAt(list, t)` gives the fit now, or `{ kind: 'back' }` in the last 0.6 s, or null.
All from a seed (`makeRng`), nothing from `Math.random`.

**B2. In the traffic** (`stepStalled`), for any car hit, police, racer or civilian: `Agent.spasm` is made when the stall begins, from its id and the time.
- `dead`: as today.
- `stuck`: `speed += 5.5 * dt` up to 1.15 times the speed it had when it was hit, and at least 14 m/s; its exhaust pops (`a.popAt` if there is such a thing, else nothing).
- `locked`: `speed -= 8.5 * dt`, `a.brake = 1` (lamps on), skid marks as any car that brakes hard.
- `twitch`: speed as `dead`.
- In every fit the aim is the lane's or the player's as today plus `steer * 0.5` rad, reached by at most 1.0 times `maxYawRate` (today half of it).
- `back`: speed holds, the wheel straightens to its aim, the light bar flickers on and off at 9 Hz (`barOn` is asked for it), then it drives on as today.
A car that leaves the road meanwhile is handled by the same rules as today. Damage it takes within 4 s counts for whoever fired (`playerHitAt` as now): check
that a car that spasms into a wall or another car is credited to the player.

**B3. The player** (hit by a police or racer EMP): milder, since losing the wheel is no fun. The throttle scale stays as it is; every 0.45 to 0.8 s
one fit of 0.25 s: `stuck` (throttle at least 0.8), `locked` (brake 0.45), or `twitch` (steer plus or minus 0.3 added to the input), never the last two
together, none in the last 0.4 s, and no `stuck` below 5 m/s or in a hiding place. Same module, its own function `playerFit(seed, t, time)`.

**B4. Tests**: the shares of kinds over 4,000 seeds (within 3 points), the rules above on order and length; a police car hit at 40 m/s ends its stall somewhere between
15 and 50 m/s and has turned at least 0.15 rad in four of five seeds; it always drives on after; nobody leaves the ground or becomes `NaN` at `dt` 1/8.

## Part C: TIRE CREW, an item (lane B)

Files: `src/race/items.js`, `src/vehicles/damage.js`, `src/drive.js` (one call beside FIELD WELDER, `stepSelf` or where `weld` is used), `src/ui/case-view.js` only if a
new icon is needed, `tests/run.test.mjs`, `tests/damage.test.mjs`.

- `tireCrew`, TIRE CREW, rarity 2 (WORKS), at most 3, tag `armor`, icon `tire`. Text: `Flat tires fill in ${[14, 9, 5][n-1]} s, lost wheels are back in ${[30, 20, 12][n-1]} s, ${12 * n}% faster recovery`
  (shorten it if it is over 64 characters: `Flats fill in 14 s, wheels back in 30 s, recovers 12% faster`).
- `mods.crew` = `{ flat, gone }` seconds or null, `mods.recover` = `1 - 0.12 * n`.
- `mendTires(s, dt, crew)` in `damage.js` (pure): each wheel has its own clock (`s.tireMend[i]`), which runs only while the car is not `totaled`; a wheel that is `gone`
  becomes `flat` first when its time is up, then fills like any other. A wheel that comes back clears its `tireRun`. It returns the wheels that changed,
  so that the Drive can say `TIRE FILLED` or `WHEEL BACK` (toast, 1.5 s) and play `audio.blip`-like feedback that exists already (`audio.ui('select')`).
- `mods.recover` shortens: how long an EMP holds the player (`playerStall`), the engine's tired time after a turbo (`_tired` when it is set) and
  the rest after a hard hit if there is one. Not the weapons' own rest.
- There are 30 items then: fix the counts in the tests (rarities 8, 7, 6, 5, 4).

## For both

Read "Conventions" and "Verification" in `docs/agents/ARCHITECTURE.md`. Your own folder only. No package files, no changelog, no ARCHITECTURE. Single test files while you
work, `npm run check` often, `npm test` once at the end. Never weaken a test to pass it. No em dashes, no comments that explain what code does.
