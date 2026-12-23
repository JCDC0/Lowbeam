# P13-3: Garages, hideouts and hiding spots (0.25.0, Opus lane)

Jc: "Revamp the spike design on those too" (the spike strip) and "Lastly is buildings, furnish the interior of hideouts and garages, and to scatter them around the map more accessibly since some are difficult to go to, and add extra hiding spots instead like in most wanted that gain better escaping strength and cooldown strength if not seen, add also the ability to shutdown the engine to better hide and cool off the engine".
You design and build; read `docs/agents/ARCHITECTURE.md` (Blender, Two maps, Fences, OKUYAMA) and your own notes from P12-3. The look: Most Wanted 2005 in Japan. Kuroshio only.

**Your files:** `tools/blender/{garage,hideout,spike_strip}.py`, new scripts for the hiding spots, `assets/models/*` of those, `src/world/kuroshio/design.mjs` (`LOTS`), `src/world/lots.js`, `build-lots.js`, `scatter.js` where a lot needs it, `assets/map/kuroshio.jpg`, tests. **Not yours** (being changed now): `src/drive.js`, `src/police/*`, `src/ui/*`, `src/traffic/*`, `src/vehicles/*`, `src/render/psx.js`.

## 1. Garages: drive through, and furnished

A garage repairs a car that drives through it, in a chase too, as Rivals' does. So: a workshop with **two open ends**, one lane straight through from the forecourt at the street to a way out (behind, or round the side back to the street), at least 6.5 m clear between anything solid and 4.6 m high; no turn inside tighter than 14 m; to be taken at 60 km/h without touching a thing. Beside the lane, seen from the car: a two-post lift with a stripped car body on it, tool chests and a wall of tools, a tire rack, an engine on a stand, a compressor, drums, a welding corner with a flickering light, posters and a calendar, a sofa and a vending machine, neon on the wall, cables and lamps from the ceiling. The floor painted, stained and worn. Warm light at night that falls out on the forecourt, a sign that reads from 150 m.

## 2. Hideouts: a place to live in

A hideout is where the player stops and banks the bounty. Drive in through a wide door (7 m), stop, drive out without reversing if the lot allows it. Inside: the racers' den. Two covered cars and one half built, a loft with a bed and a railing, a table with maps and radios (a police scanner glowing), a kitchen corner, a television, string lights, a motorbike, crates, a workbench. Dim, warm, safe. From outside it looks abandoned (keep that), a thread of light under the shutters.
The model `hideout` has a black panel across its back: it goes. One interior in two outer shapes is enough (the warehouse, and a farm or boat shed for the country), or more if it comes cheap.

## 3. Hiding spots, new, 26 or more

As in Most Wanted: places just off the road where the police lose you. Small lots (`kind: 'hide'`, about 14 by 12 m, model by place), each a roofed or walled spot for one car, entered in one easy turn from a main road at 50 km/h, with something between it and the road so that a car inside is not seen from the carriageway, except through the mouth. Six models or more: a gap in a container stack, a car wash bay, a farm barn open on one side, a boat shed, a lane under a tarpaulin at a building site, a car port behind a shop, a snow shed or a timber store in the mountains, a disused petrol station.
Where: 9 in the city and the port, 6 along the expressway's exits and the coast road, 5 in the farmland, 4 in the mountains, 2 on the island. No point of a main road is farther than 900 m from one, or say where that fails and why. Each gets a dim blue lamp at the mouth, just enough to be found.

## 4. Easier to get to

There are 4 garages and 4 hideouts. Make it **10 garages and 9 hideouts**, and move the ones that are hard to reach (find out which: from the nearest main road, how long is the way, is there a turn under 12 m, a kerb, a fence, a slope over 8 %?). Every one: on a main road or one turn from it, its mouth facing the road, a drive as wide as a lane and flush with the road, seen from 120 m on both sides, on the expressway's exits too. A test drives a 1.1 m body from the road into every bay and out again (flood fill as the fence test does) and checks the slope.

## 5. The spike strip

A new `spike_strip`: 4 m wide, longer along the road than now so it is seen at 200 km/h: three rows of hollow steel spikes 9 cm high on black rubber links that zigzag, red and white reflecting end boxes with a small blinking red lamp (a material of its own, `lamp`), a cable to the side. Under 1,200 triangles.

## 6. What the rules need from you

Export from `src/world/lots.js`, pure and tested:

```js
/** The space inside each model where a car counts as in it: center, half sizes in the lot's frame, and which way is out. */
export const BAYS = { garage: { x, z, hx, hz }, hideout: {...}, hide_containers: {...}, ... };
/** The bay a car at (x, z) stands in, or null. */
export function bayAt(lots, x, z);   // -> { pad, lot, kind }
```

Roofs must count as cover: tell in your report what `heliWorld.covered` or the rain cover would need for a lot's roof, or put the roofs where those already read them.

## Limits

propaudit 0 on Kuroshio, no new seam faults, no gap in the fences (the flood test), 0 clips in the clipping bench, at most 25 draw calls more in any view and no interior drawn when its lot is over 160 m away, the world built no more than 0.6 s slower, no two lots of the same kind closer than 500 m. Look at every kind from the driver's seat by day and by night, inside and out, and drive in and out of six of them by script. Bake the map photo at the end. One browser tab of your own on port 8055, never 8040, 8041 or 8052; stop your server when done. Commit on your branch, do not push.

Report: what you made, the places with coordinates, the numbers against the limits, what the docs should say, what you did not check.
