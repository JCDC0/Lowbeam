# P23-1: Three new cars, their bodies (0.46.0)

Jc wants three more popular cars. They are our own takes on legends, as the five we have are: no real name, badge or logo, but anybody who loves the original knows at once which it is. Their numbers are in `src/vehicles/specs.js` already (`hachi`, `senko`, `suzaku`); length, width, wheelbase, `cgToFront` and `wheelRadius` there are fixed. You make what one sees from outside.

| id | after | what makes it that car |
|---|---|---|
| `hachi` | Toyota Sprinter Trueno AE86, three doors, Panda | a wedge nose with pop-up lamps, raised; two-tone: paint above, `accent` below the belt line and on the bumpers' lower half, as the Panda; boxy greenhouse with a long side window and a slanted hatch; rubber lip on the hatch (a small ducktail); wide rectangular tail lamps with a garnish between them; thin black bumpers with amber corners; small round fog lamps; one modest exhaust tip on the left; eight-spoke wheels if the wheel's shape can be chosen |
| `senko` | Mazda RX-7 FD3S | low and round everywhere, not one straight line: a long low hood, pop-up lamps raised, a teardrop cabin with a double bubble roof, hips over the rear wheels, a smile for a mouth with a splitter; one dark band across the tail with three round lamps in each end, glowing through; a wing on two posts; a vented hood; twin tips on the right side |
| `suzaku` | Toyota Supra A80 | long hood, short tail, heavy round hips; the wide triangular lamp clusters with their round projectors inside; the big hoop wing that stands from the hips over the tail; four round lamps a side at the back, in two sizes; a deep front bumper with one wide mouth and an intercooler behind it; one huge tip on the right; side ducts before the rear wheels |

## How

- Read `tools/blender/hero_tsurugi.py`, `hero_hayate.py` and `smooth_car.py` first: a body is a Python script of half a car, `face` mirrors it, written to `assets/models/<name>.json`, then rounded by `smooth_car.py` into `<name>_smooth.json`. Follow the same frame, part names, wheel wells and closed floors. Names: `hachi_1600`, `senko_rs`, `suzaku_rz`; scripts `hero_hachi.py`, `hero_senko.py`, `hero_suzaku.py`.
- Blender without its window, from your folder: `"/c/Program Files/Blender Foundation/Blender 4.4/blender.exe" --background --factory-startup --python <script>`. The hero scripts say they run after `kit.py`; for a run without a window run `kit.py` in the same namespace first (a small `tools/blender/run_hero.py` that takes the names is fine).
- Budget after smoothing: 6,000 to 14,000 triangles, a file under 950 KB.
- `src/vehicles/models.js`: `HERO_BODIES`, and `BODIES` for each id. The loft's stations are not drawn but still shape the cockpit, the cameras and the lamps, so they must follow the new body (windshield base and header, belt line, roof height, half widths). `src/vehicles/exhaust-fx.js`: `TIPS` where the pipes are. If the Hikari's raised lamps need anything special (`headSpots`), do the same for the two with pop-ups.
- Do not touch `src/vehicles/cockpit.js`, `specs.js`, `src/audio`, `src/ui`, `src/traffic`, the changelog, `ARCHITECTURE.md` or `package.json`: others work there.

## Look at it

Serve your folder with `node tools/devserver.mjs 8054` and look in the built-in browser in a tab of your own (`tabs_create`; never use or close the tab `seed`, never touch ports 8040, 8041, 8050, 8052). `tools/models.html` or `tools/bodies.html` may show a car alone; otherwise the garage. See each from the front three quarters, the side, the rear three quarters and above, by day and at night with its lamps on, then once in a drive from behind. Compare with what you know of the original's proportions: the stance, how the roof falls, how much wheel fills the arch. Change it until it is that car at a glance even in the pixel picture. Check: no holes, no part that flickers or floats, the tail lamps and their light trails in the right place, the wheels inside the arches, the cockpit view free (go through the views with `drive.rig.mode`), the shadows whole.

## Tests

Whatever tests hold the five bodies to their rules also hold the three; run those files, not the whole suite. `npm run check` clean.

Commit nothing and push nothing. End with a short report: triangles and file size of each, what you changed outside the scripts, what you are not satisfied with.
