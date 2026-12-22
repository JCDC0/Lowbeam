# P1-4: The cargo helicopter (model maker, Opus 5.6 High, version 0.13.2)

The helicopter that lowers police cars onto the road (P1-3 flies it). It needs no code from anyone, so
start at once. You are the only agent that may use Blender.

Read the Blender section of `docs/agents/ARCHITECTURE.md`, `tools/blender/kit.py` and
`tools/blender/heli.py` (the police helicopter: its script is the pattern to follow) first.

## Files

`tools/blender/heli_cargo.py` (new), `assets/models/heli_cargo.json`, `heli_cargo_rotor.json` and
`heli_sling.json` (new), and the version and changelog files. No file under `src/`.

## The models

One script makes all three, as `heli.py` does.

| Model | What | Size (w x h x l) | Triangles |
|---|---|---|---|
| `heli_cargo` | the body, no rotors | about 3.8 x 5.6 x 15.5 m | 1,600 at most |
| `heli_cargo_rotor` | one three-blade rotor, its hub at the origin, turning about y | 14 m across | 120 at most |
| `heli_sling` | the frame a car hangs in, no cables | 2.2 x 0.3 x 5.0 m | 150 at most |

- **The body:** a tandem-rotor transport in the line of the CH-47 that Japan's Self-Defense Forces fly, so
  its outline is nothing like the small police helicopter's. A long box fuselage with side sponsons, a
  glazed nose, a low front pylon and a tall rear one, a closed ramp at the back, four fixed wheels.
- **The livery:** Kurogane's police, matching `heli.py`: white over blue with its color values. No real
  force's name, crest or number.
- **The rotor:** the game places it twice, on the front and the rear mast, turning opposite ways. The
  blades must not meet the body or each other at any angle.
- **The sling:** a steel frame that sits over a car's roof, with four lifting eyes at the corners and four
  straps reaching down to the wheels. It has to fit all four police cars: up to 2.0 m wide, 4.9 m long and
  1.9 m high. Its origin is on the ground under the car's center, so the frame itself sits at about 2.2 m.
- **Lamps:** two landing lights under the nose, red and green navigation lights, a red beacon on top and
  one below. They are what the player sees first at night, so make the lower ones large enough to read
  from 300 m.

## Rules

- The nose faces +z, x is the model's left, y is up. The body's origin is the point on the ground under its
  hook when it stands on its wheels.
- Put the fixed points in the script's docstring as `MAST_FRONT`, `MAST_REAR`, `HOOK`, `LAMPS` and
  `SLING_EYES` (four). P1-3 copies them.
- The game draws helicopters with flat color only (`meshOf` in `heli-view.js` reads `color` and
  `emissive`, not `tex`), so shape and color have to do the work.
- No colliders, and no `light` markers.

## Done when

- `tools/props.html?models=heli_cargo,heli_cargo_rotor,heli_sling` loads all three and `__props.check()`
  finds no problems.
- Screenshots in `tools/shots/`: the body from the front, the side, below and behind at night and by day;
  the body beside `heli`; the sling over a Rhino and over an interceptor.
- The report lists the triangle counts, the sizes and the fixed points.
- `npm test` and `npm run check` pass.

Then stop and report. The player's cars come next, in phase 4, and their first step waits on Jc choosing
between the two Hikari bodies (`C10-hero-cars.md`).
