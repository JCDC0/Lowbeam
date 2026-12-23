# P6-1: One speedometer, in first person too (Claude's design; an agy lane builds it)

Jc, 2026-12-23: in first person go back to the original HUD, and scrap the speedometers made for each car: some are buggy, some are not good
enough. So the original (`classic`, `src/ui/cluster.js`) is the only one, for every car and every view, the cockpit included.

Your files: `src/ui/cluster.js`, `cluster-styles.js`, `hud.js`, `garage.js`, `src/vehicles/{cockpit,dash,instruments,screens}.js`, the `dash` field in
`src/vehicles/specs.js`, the SPEEDOMETER row in `src/ui/menus.js`, the cluster lines in `src/drive.js` and `src/main.js`, `style.css` where the
cluster is placed, `tools/` pages that show the styles, and their tests. Not yours: `src/weapons/`, `src/ui/weapons-hud.js`, `src/core/input.js`,
`src/vehicles/physics.js`, `car.js`, `src/render/`, `src/traffic/`, `src/audio/`: other lanes are in them.

1. `Cluster` draws `classic` for every car. The styles `tuner`, `twin`, `sport`, `digital` and `vfd` and everything only they use are deleted, not
   hidden. What the classic one needs from `cluster-styles.js` (the canvas size, `MAIN`, `arcSpot`, the warning symbols, the nitrous bar) moves into
   `cluster.js` and the file goes. The saved `clusterStyle` is no longer read or written; an old save must not break anything.
2. The SPEEDOMETER row in Settings, its help text and its click and key handling go; the rows below move up and keyboard, pad and mouse still
   reach each one.
3. In the cockpit the same cluster is on the screen at the same place and size as in the chase view. It is drawn once a frame in every view.
4. The cockpit's own instruments go for every car: gauges, needles, LCD and fluorescent screens, shift lamp, nitrous strip, warning lamps. What stays is
   the interior: dash, hooded binnacle (closed with a plain dark face, set as low as it is now), pillars, roof, mirrors, seats, steering
   wheel turning with the steering, and the camera exactly where it is (its solve reads the binnacle: the numbers must come out the same for all five
   cars; test it against the values of today, which you record first).
5. `dash.js`, `instruments.js` and `screens.js` are deleted when nothing uses them any more; a helper something else still uses moves next to its user.
   `src/vehicles/gauges.js` stays: the classic cluster and the sound read it.
6. Tests: those of deleted things go, those of kept behavior are kept and adapted. Add: the cluster is shown in all five views; an old save with
   `clusterStyle: 'vfd'` starts; the cockpit camera of each car is where it was.

Done when `npm run check` and `npm test` pass. Conventions of `docs/agents/ARCHITECTURE.md`: no em dashes, no single-line explanatory
comments, JSDoc types. Do not commit, bump the version, or edit the changelog. End with what you built, what differs and why, and the files changed.
