# P1-1: Native resolution with the PS1 look kept (AGY 2, version 0.13.0)

Jc (2026-12-23): more than 1000 lines, never below 720, matching the screen's own resolution. The PS1
look stays.

Read `src/render/stage.js`, `src/render/psx.js` (the snap code) and `src/ui/menus.js` (every
`renderHeight`) first.

## Files

`src/render/stage.js`, `src/render/resolution.js` (new), `src/render/psx.js`, `src/render/textures.js`
(the asphalt only), `src/world/build-roads.js` (only the two textures it draws itself),
`src/traffic/damage-fx.js` and `src/vehicles/exhaust-fx.js` (the point size line only), `src/main.js`
(the `stage.configure` line), `src/ui/menus.js` (the RENDER HEIGHT row), `tests/resolution.test.mjs`
(new), and the version, changelog and guide files. Nothing in `src/police/`, `src/traffic/sim.js` or
`src/drive.js`: AGY 1 is in there.

## Why it is not one number

Today the render target's height does four jobs at once, so raising it alone breaks the look:

1. It is the picture's sharpness. This is the only part that should change.
2. `uSnap` is the vertex snap grid. At 1080 lines the wobble all but disappears.
3. The dither runs per target pixel (`px` in `POST_FRAG`). At 1080 lines it is too fine to see.
4. `uSnap.y` also sizes the smoke, fire and exhaust points (`damage-fx.js:44`, `exhaust-fx.js:66`), with
   caps of 96 and 64 px chosen for 480 lines. If you change `uSnap` and leave these, every puff shrinks.

## Part 1: the resolution

`src/render/resolution.js`, pure, no three.js:

- `MIN_LINES = 720`, `PSX_LINES = 480`.
- `RENDER_CHOICES = ['native', 1080, 720]`. `native` is the default.
- `renderLines(choice, windowHeight, pixelRatio)`: native is `round(windowHeight * pixelRatio)`. A number
  is a cap, never more than native. The result is never under `MIN_LINES`.
- `psxCell(lines)`: `max(1, round(lines / PSX_LINES))`, the size of one PS1 cell in target pixels: 2 at
  720 and 1080, 3 at 1440, 4 or 5 at 2160.
- `savedChoice(value)`: what the store holds, made valid. Players have old numbers saved (240 to 600);
  anything not in `RENDER_CHOICES` becomes `native`.

In `stage.js`:

- The canvas backing store is the window in device pixels (`innerWidth * devicePixelRatio`), or a screen
  at 150 % Windows scaling never gets its own resolution. The canvas CSS already fills the window, so
  keep `updateStyle` false.
- The target is `renderLines` high and keeps the window's aspect.
- `uSnap` becomes the target size divided by `psxCell`, and the dither uses `floor(vUv * uRes / uCell)`.
- When the target and the canvas are the same size nothing changes in the upscale. When they are not,
  filter linearly: nearest at 1.5 times gives uneven pixels. The canvas has `image-rendering: pixelated`
  in `style.css`; leave it.
- Add a shared uniform with the target's real height, use it in the two point size lines, and scale their
  caps by `lines / 480`.

The settings row reads NATIVE (with the number of lines), 1080 LINES or 720 LINES, and its hint matches.
`menus.js` steps through the heights in four places (lines 609, 670, 710 and 747 on 0.12.56) and reads
them in `sync`; use one helper instead of a fifth copy.

## Part 2: the asphalt

At 1080 lines the road reads as cobblestones: `asphaltTexture` and `laneAsphaltTexture` stretch 64 noisy
pixels over a carriageway of about 11 m, so a grain is 17 cm wide.

- Redraw both at 256 px across, with the same UV layout: `u` spans the road, the lines, dashes and tire
  bands stay where they are and as wide as they are. Lower the contrast of the grain by about half and add
  a few long, faint cracks and patches.
- Match the junction patches, `goreTexture` and `laneAddTexture` in `build-roads.js`, so no seam shows
  where they meet the road.
- Keep the filtering as it is. It should still look drawn, not photographed.

## Done when

- `tests/resolution.test.mjs` covers: native at 1080 and at 1440; pixel ratio 1.5 with a 720 px window
  gives 1080; a 600 px window gives 720; a cap never exceeds native; every old saved number gives
  `native`; `psxCell` at 720, 1080, 1440 and 2160.
- Screenshots at 1920 by 1080, before and after, of: the same downtown street at night, Route 1 at speed,
  the forest road by day, smoke from a hard slide, and the overhead wires on a residential street. Put
  them in `tools/shots/` and name them in the report.
- The wobble and the dither are visible at 1080 lines, and smoke is the same size on screen as before.
- The overhead wires are one target pixel wide (`psxLine`), so they get thinner. Do not fix that here.
  Say in the report whether they still read.
- Frame time at 1080 lines downtown, measured before and after on the same view. The review on 2026-12-23
  measured 7.5 ms at 1080 against 6.1 ms at 360 on Jc's RTX 4060; the change itself should add under 0.5
  ms.
- `npm test` and `npm run check` pass.
