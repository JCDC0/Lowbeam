# P13-1: The HUD without boxes, and five skills (0.25.0, Helium lane 1)

Jc drew the HUD (described below, measure for measure) and said: "skills should be horizontal lines than squares, and remove the rectangle hud system, following the new design with my screenshot, note that for the cooldown, its one big blue circle covering the busted and escaping status."
Read `docs/agents/ARCHITECTURE.md` first (Conventions, Verification, the HUD parts of Police and UI). The design is settled here: build it, do not redesign it. Everything below is at 1280 by 720; use the units the present HUD uses so it scales as it does now.

**Your files:** `src/ui/{pursuit,weapons-hud,minimap,map,hud}.js`, `style.css`, `src/weapons/{arsenal,look,bridge,effects}.js`, `src/core/input.js` (keys only), `src/ui/weapons-mock` pages in `tools/` if you need one, and their tests. **Not yours** (the orchestrator is changing them now): `src/drive.js`, `src/main.js`, `src/vehicles/*`, `src/traffic/*`, `src/police/*`. Where you need a call there, write the exact lines in your report and make your side work with the value missing.

## 1. No boxes

No element on the drive screen has a filled or bordered rectangle behind it any more: not the pursuit board, the skill tiles, the detection bar, the prompt, the resupply group, the race and duel panels or the result card. Text stands on the picture with a dark halo (`text-shadow: 0 0 3px #000c, 0 1px 2px #000c`), lines are 2 to 4 px with the same halo as `filter: drop-shadow`. Banners (`bannerer`) lose their fill too: the word between two thin rules that fade out at both ends. The fishnet effect goes with the panels it covered; its toggle too, if nothing else uses it. The menus keep their look.

## 2. Bottom left: the map and what happens to you

The minimap stays where it is, its size as now. Round it, from the inside out:

| Ring | Radius (from the map's rim) | What |
|---|---|---|
| Heat | 0, 4 px | the amber arc of progress to the next level, as now. The label `N HEAT` (the level, a space, HEAT) in amber at the lower left outside the ring, where the flame and "x N" are now: those go |
| Status | +8 px, 5 px wide | two halves with a gap of 4 degrees at the top and at the bottom |

- **Left half, red: BUSTED.** Fills from the bottom up with `bust` (0 to 1). The label BUSTED in red at the upper left outside the ring. Unfilled part: the same red at 18 %.
- **Right half, green: ESCAPE.** Fills from the bottom up with `evade`. The label ESCAPE in green at the lower right outside the ring.
- **Cooldown:** both halves, both labels and the gaps are covered by **one whole blue ring**, 9 px wide, over where the two halves were, which fills clockwise from the top with `cooldown`; its unfilled part is the same blue at 22 %. The label COOLDOWN in blue at the upper left in place of BUSTED. It comes in over 0.35 s (width from 5 to 9 px, opacity) and goes the same way. While `view.hide?.strength > 1` the ring breathes slowly (opacity 0.75 to 1, 1.6 s) and the label reads `HIDDEN xN` (N = strength, one decimal, no trailing zero).
- **Before a pursuit**, the detection is the same ring: white to amber, both halves filling from the bottom to the top at once with `detect.level`, no label but WATCHED in amber over 0.66.
- Draw the status ring as SVG beside the canvas (or on a larger canvas), not cut off by anything. The labels are bold Michroma, 13 px. A half that has just reached 1 flashes white once.

## 3. Right: the money, the kills, the time

Above the speedometer's small gauges, right-aligned at the speedometer's right edge, three lines, only in a pursuit:

1. `¥ 1,234,567` in white, 24 px bold, and PURSUIT BOUNTY under it in 9 px at 60 %. It counts up as the present one does.
2. The kills: the number in red, 30 px bold, then a red **hexagon** outline (3 px, 34 px wide, flat sides left and right, a point at the top and one at the bottom, as Jc drew) with the crashed car icon inside. A kill makes the hexagon burst: a second outline grows to 1.7 times and fades in 0.4 s, the number pops.
3. The time of the chase as `MM:SS:CC` (minutes, seconds, hundredths), 18 px, tabular.

The money and AT RISK lines at the top right stay when there is no pursuit; in one they fade out, since these three take their place.

## 4. Bottom center: the police over the skills

- **The skills are lines.** Five skills on one shallow arc: a curve 500 px wide, centered, its middle 26 px higher than its ends (a circle's arc; Jc's drawing has the top over Skill 3). The curve is cut into five segments of equal length with gaps of 10 px. Each segment **is** the skill: 4 px thick, 22 % white when it cannot be used, bright (its color: EMP cyan `#38e1ff`, shockwave violet `#b48cff`, mine amber `#ffb43c`, turbo `#ff6a3d`, jammer green `#59e08a`) for the part that is loaded. It fills from the left while the skill rests or while the charge for it is still being earned; full and ready it glows (a second, wider, blurred stroke at 45 %). Fired: the segment flashes white and drains to the left in 0.18 s.
  Under each segment, following the arc and turned with it (at most 6 degrees): the key as a small bold number and the name (EMP, SHOCK, MINE, TURBO, JAMMER), 11 px; no icons, no frames. A segment that locks on a target shows the lock's progress as a bright dot running along it.
- The shared charge (three bars today) is one thin line (2 px) 9 px over the arc, the same curve, divided in three.
- **The police** stand above that, 46 px over the arc's top: the row of kinds and counts that is at the top of the screen now, unchanged in behavior (fade in when seen, pop, glitch, leave at 0), icon over number, no box. When the resupply clock runs, its bar is a thin red line over this row that closes to the middle, the time beside it at the right, REINFORCEMENTS under 9 px letters. **Nothing of the pursuit is left at the top of the screen.**
- The prompt (`#hud .prompt`) sits above the police row when there is one, otherwise 40 px over the skills. In the cockpit view everything keeps its place; check that the steering wheel does not make it unreadable.
- The result (BUSTED / ESCAPED) is a banner like the others, the fine or the bounty under it.

## 5. The car's state

`hud.status({ hull, tires, engine })`: `hull` 1 whole to 0 totaled, `tires` four of `'ok' | 'flat' | 'gone'` (front left, front right, rear left, rear right), `engine` `'on' | 'off' | 'dead'`.

- An arc round the **left** side of the big speedometer dial, outside it, 4 px, from the bottom to the top: white over 0.6, amber to 0.3, red and blinking (2 Hz) under it, only drawn under 0.98. Under 12 px bold at its lower end: the percent.
- Four short strokes as a car seen from above (two by two, 14 by 20 px) beside the percent when any tire is not ok: a flat one amber, one that is gone an empty outline in red.
- `off`: ENGINE OFF in blue at the dial's middle under the speed; `dead`: ENGINE DEAD in red.

## 6. Two more skills

`PLAYER_SLOTS` becomes `['emp', 'shockwave', 'mine', 'turbo', 'jammer']`, everything that is written for three goes by its length (view, `fired`, keys, `HUD`). Keys: `weapon4: ['Digit4', 'KeyB']`, `weapon5: ['Digit5', 'KeyT']`, `engine: ['KeyG', '']` with the label ENGINE ON / OFF; a pad: whatever is free, or none. `WeaponId` for the player only: police and racers never draw the two new ones (`racerWeaponOf`, the police rules).

- **turbo**: cost 1, lasts 2.6 s, rest 2.0 s. While it runs the arsenal's orders carry `playerBoost: 1` easing in over 0.12 s and out over 0.5 s (0 otherwise). The orchestrator turns that into a push. No target.
- **jammer**: cost 1, lasts 9 s, rest 4 s. While it runs the orders carry `jam: 1` and the view `jamming: left / 9` (its segment drains with it). It also breaks every police lock on the player at once and stops new ones, and blinds helicopters within 260 m for its time (the way the EMP's `heliBlind` does). A ring of green static goes out from the car once when it starts (`effects.js`, reuse the shockwave's mesh, no light), and a faint green flicker sits round the car while it runs.

## 7. Hiding spots on the maps

`world.ground.lots` will hold lots of a new kind, `'hide'`. On the minimap and the map screen they are a small blue ring with a car's roof in it (`drawPoiIcon(g, 'hide', ...)`), on the minimap only while the police are after the player or he has heat, larger and pulsing in a cooldown, held at the rim (the nearest two) when out of its range. Garages and hideouts keep their icons and are held at the rim the same way during a pursuit (the nearest one of each).

## Done when

- `tests/pursuit-hud.test.mjs`, `arsenal`, `weapons-*` updated and passing with new cases for: five slots, turbo and jammer over their time, the ring's fill maths, the kills and `MM:SS:CC`, the detection ring. The pure layout (`layoutPursuit`, a new `skillArc(n, width, rise, gap)` returning each segment's points and angle) is tested without a DOM.
- `npm test` and `npm run check` pass. Do not commit. Write a report: what you did, what differs from this and why, the exact lines you need in files that are not yours.
