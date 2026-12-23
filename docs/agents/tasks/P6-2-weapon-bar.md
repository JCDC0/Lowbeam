# P6-2: A numbered weapon bar, and racers with weapons (Claude's design; an agy lane builds it)

Jc, 2026-12-23: the weapons sit at the bottom of the screen like a skill bar with numbers, and the other cars have weapons of their own too, not only the
player. The play is Need for Speed Rivals; the look is Most Wanted (2005).

Your files: `src/weapons/{arsenal,bridge,look,effects}.js`, `src/ui/weapons-hud.js` and its part of `style.css`, `src/core/input.js`, the WEAPONS row of the
pause menu and the key help in `src/ui/menus.js`, `stepWeapons`, `weaponsHudView`, `setWeapons`, `resetWeapons` and the reticle in `src/drive.js`,
the weapon lines in `src/main.js`, `#pursuit-hud .ph-bottom` in `style.css` (its position only), and their tests. Not yours: `src/ui/cluster*.js`,
`hud.js`, `garage.js`, `src/vehicles/`, `src/render/`, `src/audio/`, `src/traffic/sim.js`: other lanes are in them.

## 1. All three weapons, on 1, 2 and 3

- The player always carries EMP (1), SHOCKWAVE (2) and STUN MINE (3). `Arsenal.slots` is the three; `fire`, the slot state, the views and `fired` are arrays of
  three. The pairs, `savedSlots`, the pause menu's WEAPONS row and the saved `weapons` go; an old save must not break anything.
- Keys: `weapon1` Digit1 or KeyZ, `weapon2` Digit2 or KeyX, `weapon3` Digit3 or KeyV. Pad: D-pad up, down and right; while driving the D-pad no longer
  steers (the stick does), in menus it works as before. Controls list, labels and pause help follow.
- Costs, damage, charge and rests stay as they are.
- The player's EMP also locks street racers, the duel's rival first when he is in the cone.

## 2. The bar

Bottom center, 18 px from the edge, in every view, the cockpit included. Three slots 76 by 76 px, 8 px apart, cut corners as the tiles have now, dark
glass (rgba(8,10,14,.72)), a 1 px border of rgba(255,214,140,.35).

- The number in a small amber tab at the slot's top left (Teko, 20 px, dark on 0xffb43c). If the player bound another key, the tab shows that key.
- The icon in the middle, 40 px. The name under it, 10 px Michroma. The cost at the bottom right as filled pips: two for a whole bar, one for half.
- Ready: icon and border amber. Not enough charge: all at 35 %, no color. Resting: a dark clock wipe over the slot that runs out clockwise, the seconds left in
  the middle with one decimal when over 0.3 s. Locking: a cyan ring fills round the icon. Fired: a white flash of 120 ms and the slot dips 3 px.
- Above the slots the three charge bars, as wide as the bar, 6 px high, 4 px apart; the earn word above them as now.
- The pursuit board and the detection bar move up to stand 12 px above the charge bars. At 1280 by 720 nothing overlaps the minimap, the speedometer or the
  prompt; under 1000 px wide the slots shrink to 60 px.

## 3. Racers' weapons (pure rules in `arsenal.js`, `RACER_WEAPONS`)

Each street racer carries one weapon for life: `['emp', 'shockwave', 'mine'][id % 3]`.

A racer is hostile to the player while they are in a duel, and for 25 s after the player hit him with a weapon or rammed him at 4 m/s or more. Otherwise
he leaves the player alone. Nothing is used in a rally, and in the first 3 s of a duel.

| | when | then | rest |
|---|---|---|---|
| EMP | the player 8 to 55 m ahead of him, within 14 degrees, clear line, held 1.6 s | player stall 1.4 s (as the police EMP) | 14 s |
| Shockwave | the player within 10 m; charges 0.6 s | push 6 m/s away, none if the player got out of 12 m | 16 s |
| Mine | the player 30 to 120 m behind him, going his way | dropped 4 m behind, as a police mine, life 20 s, 2 at most from all racers | 10 s |

- One attack at a time charges at the player, from police and racers together, and nobody starts one within 5 s of a hit (`hitPeace`, shared).
- The player's shockwave breaks a racer's EMP lock, as it does the police's.
- Racers and police fight each other too. A racer with a unit chasing or tailing him within the ranges above uses his weapon on it: EMP stalls it 2.5 s, the
  shockwave pushes every unit within 12 m by 8 m/s, a mine slows the unit that drives over it (keep 0.35, spin 4). An unmarked unit
  tailing a racer stalls him 2 s with its EMP by the police rules. None of this pays or credits the player or adds heat.
- `scene` gets `duel` (the rival's id or null) and `duelTime`, the cars get `hostile` (seconds left) and `quarry`/`chasedBy` ids from the agents, set in `bridge.js`.
  Hostility comes from `applyEffects` and from `TrafficSim.playerHits` or the contact list, whichever names the racer; if neither does, measure it in
  `drive.js` from the contact the frame it happens. Same steps with the same `rand` give the same result, as now.
- Effects carry `by: 'player' | 'police' | 'racer'`; the racer's bolts, rings and mines are violet (0xb060ff) where the police's are blue and red.

## 4. Seeing who is armed

- Over every armed car within 70 m that is hostile (a chasing unit whose weapon its heat has unlocked, a hostile racer): a tag of 26 px over the roof, its weapon's
  icon in a dark disc, blue for police, violet for racers, a ring round it that fills while it charges and blinks in the last 0.4 s. The five nearest
  only. Projected like the reticle, hidden behind the camera, faded from 50 to 70 m, not drawn through a wall (`clear`).
- The threat brackets and their label name the attacker: POLICE EMP, RACER EMP, SHOCKWAVE.

## Done when

`npm run check` and `npm test` pass, with tests for: three slots and keys; each racer weapon's when, then and rest; hostility starting and ending; one attack at a
time across police and racers; no weapon in a rally or the first 3 s; no pay or heat from racers and police fighting; an old save with `weapons` starts.
Conventions of `docs/agents/ARCHITECTURE.md`: no em dashes, no single-line explanatory comments, JSDoc types. Do not commit, bump the version, or
edit the changelog. End with what you built, what differs and why, and the files changed.
