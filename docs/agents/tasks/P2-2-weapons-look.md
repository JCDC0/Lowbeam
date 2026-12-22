# P2-2: Weapons, the look (Claude's design; an agy lane builds it)

What the player sees when P2-1's rules fire. Three new files and a preview page, not wired into the Drive:
`src/weapons/effects.js`, `src/ui/weapons-hud.js`, `tools/weapons.html`, and a block in `style.css` headed
`/* weapons */`. The PS1 look holds: hard edges, few triangles, flat color, additive glow, nothing smooth.

## Effects (`WeaponEffects`, three.js, every material from `psx.js`)

`fx(kind, x, y, z, opts)` starts one, `update(dt, camera, mines)` moves them all. Pools made once: 6 rings, 48
sparks, 8 mines, 6 arcs. No allocation per frame, at most 6 draw calls in all, `dispose()` frees them.

- **EMP** (`emp`, with `to: { x, y, z }`): a bolt from the car's nose to the target, a jagged strip of 9
  segments, 0.18 m wide, its points thrown 0.7 m off the line and re-thrown every 0.04 s, for 0.28 s. Color
  0x7fe4ff, core 0xffffff at 40 % width. Then for as long as the target is stalled, 3 short arcs of 0.5 to
  0.9 m crawl over it, re-thrown every 0.07 s, on one frame in two.
- **SHOCKWAVE** (`shockwave`): a ring on the road, 24 segments, growing from 1.5 m to 22 m (12 m for a Rhino's) in
  0.42 s, fast then slow (1 - (1 - t)^3). Its band is 2.2 m wide falling to 0.4, alpha 0.85 to 0. Color
  0xffb347 for the player, 0xff4a3a for the police. A second, upright ring 1.6 m high of 16 quads follows the
  first at 70 % of its radius. 16 sparks fly out at 14 to 22 m/s and fall. Camera bump 6 (return it).
- **SHOCKWAVE CHARGE** (`shockwaveCharge`, by a Rhino, 0.7 s): a ring round the Rhino closing from 5 m to 1.5 m, color
  0xff4a3a, blinking at 10 Hz, then at 20 in the last 0.25 s.
- **MINE** on the road: a flat 8-sided puck, radius 0.45, height 0.16, color 0x24272c with a yellow rim 0xd8a520, and
  a lamp on top: dark until armed, then on 0.1 s of every 0.5 s, cyan 0x40e0ff for the player's, red 0xff3020 for
  the police's, with a flare of 1.4 m. Within 60 m of a police mine a thin red circle of its 2.6 m reach shows
  on the road.
- **MINE GOING OFF** (`mine`): a dome of 5 rings by 10 sides growing 0.6 to 6 m in 0.3 s, wire only, color of its
  owner, 14 sparks, and three arcs on the car it caught for 0.8 s.
- **THE PLAYER STALLED**: the HUD part below; on the car, the same arcs as an EMP's target.

## HUD (`WeaponsHud`, DOM, made once, `update(view, dt)` writes only what changed)

- **Place:** bottom right, left of the speedometer: `right: 318px; bottom: 26px`. Two tiles side by side, 8 px
  apart, the charge under them. Hidden in the cockpit view and off the drive screen.
- **Tile:** 74 by 62 px, its left and right sides slanted by 10 px (`clip-path`), background rgba(8, 12, 20, 0.62) with
  the fishnet the other panels use, a 2 px top edge. In it the weapon's icon (inline SVG, 30 px, one
  color, drawn as strokes: EMP a bolt in a broken circle; SHOCKWAVE two arcs opening each way from a dot;
  MINE a flat puck with three short rays) and under it the name in `--font-mono`, 9 px, and the key in a
  small box at the top left.
- **States:** ready: edge and icon 0x5fe0ff at full. Too little charge: everything at 35 %, edge grey. Resting:
  a dark veil that drains downward over the rest. Locking: the edge blinks at 8 Hz and a bar along the
  bottom fills with the lock. Fired: the tile flashes white for 0.08 s and jumps 4 px up.
- **Charge:** three bars, 48 by 6 px, slanted like the tiles, filling left to right as one meter. Amber 0xffb347
  while filling, cyan once full, each full bar giving one 0.2 s pulse. When charge comes in, a word above
  the bars for 0.9 s names the best reason: DRIFT is not one of them; SPEED, ONCOMING, DRAFT, HIT, TAKEDOWN.
- **Reticle:** `reticle(x, y, progress, kind)` in screen pixels: four corner brackets closing from 90 px to 34 px
  as the lock fills, cyan, and red with LOCKED for 0.2 s when it fires. Hidden when x is null.
- **Threat:** a police lock shows two red brackets at the left and right edges of the screen, 26 % to 74 % of its
  height, moving in 40 px as the lock fills and blinking 4 to 10 Hz, with EMP LOCK in `--font-display`, 15 px,
  at 30 % from the top. A Rhino's charge says SHOCKWAVE in the same place.
- **Stalled:** for its time the whole HUD layer flickers (opacity 0.25 to 1, 18 Hz, by a fixed pattern, not random)
  and SYSTEMS DOWN shows in the middle in red. With the screen effects off, no flicker, only the words.

## Preview (`tools/weapons.html`)

A night road with street lamps, the player's Hayate, a cruiser 25 m ahead, a Rhino beside it and three mines, in
the game's own stage at native lines. Number keys 1 to 7 play each effect, H walks the HUD through its
states, T the threat, and `window.__weapons` has `play(kind)`, `hud(state)`, `time(t)` (freezes at t seconds into the
effect, for pictures) and `calls()` (draw calls of the effects).

## Done when

The type check and all tests pass, `calls()` is at most 6 with everything on screen, a small test covers the
pure helpers (ring radius over time, the blink patterns, which reason is named), and Claude has looked at every
effect.
