# P11-1: One typeface, a curved HUD, and a HUD that feels the road (0.23.0, Helium lane 1)

Jc, after a test drive: "remove the font style text, keeping only the japan font and the Eurostile like font. On the user hud where the police count appears, utilize eurostile numbering there in bold.
Then add a fisheye like hud inward to all the hud elements, noting to add rumble during collisions on the speedometer and map along when turning heavily, etc."
Read `docs/agents/ARCHITECTURE.md` first (Conventions). Look: Need for Speed Rivals' HUD, which sits on the inside of a visor and lags the car.

## 1. Two typefaces

- Only two families stay: `Lowbeam Display` (Michroma, the Eurostile one) for everything in Latin letters and digits, and `M PLUS 1p` for Japanese. Gone everywhere: Teko, Orbitron, Share Tech Mono, DSEG7, DSEG14, Dela Gothic One.
- `src/render/fonts.js`: `FONT` keeps only `display` and `jp`; every use of `seg7`, `seg14`, `mono`, `impact`, `tech`, `race` in `src/` and `tools/*.html` becomes `display`, or `jp` where the text it draws is Japanese (shop signs, police
  signs, banners with kanji). `display`'s stack ends with the jp family, so a mixed string finds its kanji. `loadFonts` waits for those two only. The same in `style.css`: the variables `--font-display` and `--font-jp` stay, the others go.
- `assets/fonts/fonts.css` and `tools/vendor-fonts.mjs`: only M PLUS 1p stays there. Do not delete font files (list them in your report as unused).
- Michroma is about 1.45 times as wide as the faces it replaces and has one weight. Go through every place that changed and bring the size down (usually to 0.62 to 0.7 of the old one) so that nothing overflows, wraps or overlaps at 1280x720 and
  1920x1080; use `font-variant-numeric: tabular-nums` and a fixed width on numbers that count, so they do not jitter. On canvas measure with `measureText` where the old code did not and shrink to fit (`ctx.fillText(text, x, y, maxWidth)` is enough).
- **Bold.** Michroma has no bold file, so bold is drawn: in CSS `-webkit-text-stroke: 0.045em currentColor; paint-order: stroke fill`, in a class `.heavy`; on canvas a stroke of 0.045 em in the fill color under the fill. The browser's own fake bold is
  off (`font-synthesis: none` on `body`).
- **The police counts** (`src/ui/pursuit.js`: the row of unit icons at the top, and the scene, assigned and destroyed numbers on the board): Michroma `.heavy`, 24 px at 720 lines for the row (it was the tall race face), 20 px on the board, white with
  the red and blue as they are. Fix the file's comment that names the faces.

## 2. The curved HUD

Every HUD element lies on the inside of a bowl: the corners bend toward the player, the middle stays flat. No filters and no second render: CSS 3D transforms.

- `#hud`, the pursuit HUD, the weapons bar, the route text and the banners get a shared parent rule: `perspective: 900px; perspective-origin: 50% 50%`. Each block gets a class by its place, set where it is made:
  `bow-l` (left middle), `bow-r`, `bow-t`, `bow-b`, `bow-tl`, `bow-tr`, `bow-bl`, `bow-br`. Left: `rotateY(16deg)`; right: `rotateY(-16deg)`; top: `rotateX(-12deg)`; bottom: `rotateX(12deg)`; corners both at once. The transform origin is the
  side nearest the screen's edge, and that edge must come out nearer the player (larger) than the inner one: check the signs, and turn all of them round if it bows outward.
- Elements that already have a `transform` (the centered ones use `translateX(-50%)`) keep it: put the bow after it in one transform, built from custom properties (`--bow`, `--place`, `--move`) so that nothing overwrites another's.
- Lines that reach across the screen, the map screen, the menus, the garage and the pause menu stay flat.
- A toggle CURVED HUD in the SCREEN FX group of the settings (`src/ui/screen-fx.js`, on by default, id `bow`), which switches a class on `body`.

## 3. The HUD feels the car (`src/ui/hud-motion.js`, new, pure)

```js
export class HudMotion { step(dt, { lat, long, hit, rough, speed }); get(part) }   // part: 'cluster' | 'map' | 'rest' -> { x, y, roll, scale }
```

- `lat`, `long`: the car's acceleration in g, right and forward; `hit`: m/s of speed lost in a crash this frame, else 0; `rough`: 0 to 1, the wheels on gravel, grass or a curb; `speed` in m/s.
- **Lag.** A spring (natural frequency 3.2 Hz, damping 0.55) moves the parts against the acceleration: the target is x = -9 px a g of `lat`, y = 6 px a g of `long`, roll = -1.1 degrees a g of `lat`, held to 14 px and 1.8 degrees. `cluster` takes 1.0 of it, `map` 0.85, `rest` 0.35.
- **Heavy turning.** Over 0.8 g of `lat` a tremble starts: up to 2.2 px at 1.4 g, 17 Hz, on the cluster and the map only.
- **Hits.** `hit` over 2 m/s kicks: strength k = min(1, (hit - 2) / 14); a shake of 16 px x k and 3 degrees x k at about 22 Hz, dying with a time constant of 0.28 s, and a scale punch of 1 + 0.07 x k. The cluster and the map take all of it, each with its own phase, the rest 0.4.
- **Rough ground** 1.2 px x `rough` at 26 Hz on the cluster and the map, from 5 m/s up.
- At rest everything is exactly 0, and it settles in under 1.2 s after any hit. All sizes are for 720 lines and scale with the window's height.
- `Hud.motion(m)` writes the custom property `--move` on the cluster, the map slot and the rest, only when it changed by 0.05 px or more. No layout may be read or caused by it.
- Wiring in `src/drive.js`: one call in `update` next to `this.cluster.draw`, with the acceleration from the change of the car's velocity over the step (smoothed over 60 ms), and the hit where `Drive.bump(hit)` is called now. With the toggle CURVED HUD off the motion stays; a second toggle
  HUD MOTION (id `sway`) turns it off.

## Files

Yours: `src/ui/*` except `map.js` and `map-view.js` beyond the font names, `src/render/fonts.js`, `src/render/textures.js` and the `build-*` files for font names only, `style.css`, `index.html`, `assets/fonts/fonts.css`, `tools/vendor-fonts.mjs`, `tools/*.html` for font names, `src/drive.js` (the few
lines above; the orchestrator works in the same file, so touch nothing else there), tests. Not yours: `src/traffic`, `src/vehicles`, `src/police`, `src/race`, `src/world` beyond font names, the docs, version numbers.

## Checks

- `tests/hud-motion.test.mjs`: at rest zero; a steady 1 g settles at the target; a hit of 10 m/s moves the cluster over 6 px and is under 0.3 px after 1.2 s; the bounds hold for any input; frame rates of 30 and 144 agree within 10 %.
- A test that no file in `src/` or `style.css` names a removed family or a removed `FONT` key.
- Existing tests that name the old faces change with them.
