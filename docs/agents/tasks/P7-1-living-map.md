# P7-1: The map rises out of the drive (Claude's design; a lane builds it)

Jc, 2026-12-23: no more static map. Opening it lifts the camera from where the player is to a view from straight above, and the map is there. The mouse marks a
place, not the middle of the screen, which is buggy.

Your files: `src/ui/map.js`, new pure `src/ui/map-view.js`, the map parts of `src/main.js`, `src/render/cameras.js` (one new method), `#map` in `style.css`, `src/core/input.js`
only for map actions, `tests/map*.test.mjs`. Not yours: `src/world/`, `src/drive.js`, `src/ui/minimap.js` (read `drawRoads`, do not change it), `src/traffic/`: other lanes are in them.

## 1. Opening and closing

The world stands still, as now, and keeps being drawn. In 0.9 s (ease in and out):

- 0 to 0.65: the camera leaves the chase position, rises to 260 m straight over the car and turns to look down, north up. The path is one smooth curve, the car stays in the picture.
  In first person it starts from the driver's eye. Fog and far plane are opened for the flight and restored after it.
- 0.45 to 1: the drawn map fades in on top, at exactly the scale and place of the picture under it (`meters per pixel = 2 H tan(fov / 2) / height`), so roads lie on roads.
- Then the zoom eases out on its own to the starting scale: 1.6 km across the shorter side.

Closing plays it backward in 0.5 s and gives the drive its camera back exactly as it was. Opening while closing, and the other way, turns round from where it is. A key pressed
during the flight is not lost. With the picture flight impossible (no drive) the map just fades in.

## 2. The picture

- Ground: `assets/map/kuroshio.jpg`, a top view of the whole world (8,200 m by 8,200 m, its middle at 0, 0, north up), drawn darkened to 55 % and tinted cold (multiply with 0x5f7a96).
  Loaded once at the first opening; until it is there, or if it is missing, the land, sea and lakes are drawn as today. Claude bakes that file; you do not.
- Over it, as vectors at the screen's own resolution, never from a cached bitmap that goes soft: roads by class with a dark casing (expressway amber 0xffb43c, avenues white, streets
  grey from 0.12 px/m on, dirt tracks brown and dashed), widths `max(1.2 px, true width)`; names of roads along them from 0.25 px/m on; area names with their Japanese name.
- Everything the old map had: places as badges, the route, the waypoint, police with their flashing chevrons, helicopters with searchlights, the rally start, racers as violet
  chevrons, and the player: a chevron with a soft pulse, and a cone of view 60 degrees wide.
- Only what is in view is drawn. A frame costs at most 4 ms with the whole map in view: paths are kept as `Path2D`, one per class and 1 km cell.
- Header and footer bars as now, thinner. The legend lists only the kinds that are on this map.

## 3. The mouse, the keys, the pad

- The cursor is a crosshair of our own at the mouse's true position (`getBoundingClientRect`, any device pixel ratio). It snaps, with a small ring, to a badge within 18 px, else to the
  nearest road within 14 px. Beside it: the name of what it is on and the distance by road (`route`, at most four times a second) or as the crow flies.
- Left click (moved less than 5 px): the waypoint at the cursor's snapped place. On the waypoint itself: it is taken away. Right click takes it away anywhere.
- Drag pans one to one, the ground stays under the hand, with a short glide after it. The wheel zooms on the cursor: the point under it does not move. Range 0.08 to 3 px/m.
- WASD and arrows pan at 700 px/s (diagonal not faster), plus and minus zoom, Home returns to the car, Backspace clears. When a key or the pad moved last, the crosshair stands in the
  middle of the screen and Enter (pad A) marks there; when the mouse moved last, Enter marks at the mouse. Left stick pans, triggers zoom.
- The view stops at the edge of the world plus 300 m.
- Losing focus or releasing the button outside the window ends a drag. A drag never marks.

## Done when

`npm run check` and `npm test` pass, with tests on `map-view.js` (pure: the transforms both ways, zoom about a point, clamping, snapping, click against drag, the flight's curve: starts and ends exactly,
scale of the picture and map equal at the fade): at three sizes and two pixel ratios. Conventions of `docs/agents/ARCHITECTURE.md`: no em dashes, no single-line explanatory
comments, JSDoc types. Do not commit, bump the version, or edit the changelog. End with what you built, what differs and why, and the files changed.
