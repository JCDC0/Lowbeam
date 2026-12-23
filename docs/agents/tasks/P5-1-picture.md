# P5-1: The picture of Most Wanted (2005) (Claude's design; an agy lane builds it)

Jc, 2026-12-23: the design should look like Need for Speed Most Wanted (2005), the gameplay like Rivals. Most Wanted's
picture is an amber haze over everything, washed-out color, hard low sun, bright things that glow, and a smear at speed.
Today the frame is a PS1 frame: snapped vertices, dither, 15 bit color, no edge smoothing.

Your files: `src/render/stage.js`, `src/render/daylight.js`, `src/ui/screen-fx.js`, the settings row in `src/ui/menus.js`,
where they are wired in `src/main.js` and `src/drive.js`, and their tests. Do not touch `src/render/psx.js`, `textures.js`,
`src/vehicles/`, `src/traffic/`, `src/audio/` or `src/world/build-*`: other lanes are in them.

## 1. A clean frame

- The scene's target gets `samples: 4` (multisampling).
- The PS1 pass (vertex snapping, dither, 15 bit) is off by default. A toggle in SCREEN FX, "PS1 PICTURE", turns it back on,
  saved with the others. Off, the post pass adds noise of half a step of 8 bit (1/510) so the sky does not band.

## 2. Glow

Bright pass from the scene at half size: linear luminance over 0.8 with a soft knee of 0.3. Four halvings (13 taps down), back up
with a 3x3 tent, each added at 0.7 of the one below. Half float targets, linear filters, resized with the stage. Added to the frame before
the grade at `look.bloom`. Lamps, lit windows, headlights, the sun's glint on paint and the sky near the sun glow; a grey wall by
day does not. "GLOW" is a toggle in SCREEN FX, on by default; off, none of its passes run.

## 3. Grade

In the post pass, in linear light and in this order: exposure, glow, a filmic shoulder (`x(2.51x+0.03)/(x(2.43x+0.59)+0.14)`, scaled so
that 0.18 stays 0.18), saturation, split tone, contrast round 0.18, then sRGB. Split tone: multiply by a mix of `gradeLow` and
`gradeHigh` over luminance 0 to 0.6, both normalized to a luminance of 1 so the tone adds no light.

`skyLook` returns `grade: { exposure, bloom, sat, contrast, low, high }`, mixed by the same `day` and `twilight` weights as the colors:

| | exposure | bloom | sat | contrast | low | high |
|---|---|---|---|---|---|---|
| Day | 1.3 | 0.35 | 0.76 | 1.12 | 0x8c8270 | 0xfff0cc |
| Twilight | 1.75 | 0.50 | 0.90 | 1.06 | 0x7c7278 | 0xffdcac |
| Night | 1.75 | 0.50 | 0.92 | 1.02 | 0x74828c | 0xffe6c0 |

The table holds the numbers after seeing them in the game: contrast works in stops round 0.18, since a straight line crushed the night to black.
Overcast pulls `sat` down by 0.1 and `high` halfway to white. The garage and title use the night's row.

## 4. Sky and light by day (`daylight.js`)

`DAY`: zenith 0x7f98ac, mid 0xb4bab0, horizon 0xecd9a8, glow 0xf2dda6, below 0x6e6650, fog 0xcfbf98, hemiSky 0xc6bea6,
hemiGround 0x6e5c42, hemi 1.7, cloudLit 0xf4e8cc, cloudDark 0xa39880. `SUN_COLOR` 0xffdfa6, and the sun's intensity 3.2 becomes
3.8, so that the shade is soft and the sunlit side hard. `TWILIGHT`: horizon 0xf29a4a, glow 0xffa850, fog 0x7a5c50. Night's colors stay.

## 5. Speed

The blur starts at 120 km/h and is full at 260, eight taps, its center on the road ahead (0.5, 0.45) and nothing within 0.12 of it,
so the car in the chase view stays sharp: no blur in an ellipse of 0.16 by 0.14 round (0.5, 0.33) in the chase and car cameras. While the nitrous
is on it is 1.5 times as strong. The vignette stays.

## Done when

- `npm run check` and `npm test` pass; tests of the pure parts: the grade at noon, 18:00 and midnight, `low` and `high` normalized,
  the saved toggles, the blur's strength by speed and nitrous.
- With PS1 PICTURE on and GLOW off the post pass still draws the old dither and 15 bit steps.
- No new dependency. Conventions of `docs/agents/ARCHITECTURE.md`: no em dashes, no single-line explanatory comments, JSDoc types.
- Do not commit, do not bump the version, do not edit the changelog. End with a list of the files changed.
