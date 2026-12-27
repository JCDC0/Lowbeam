# P35-1: Models without blocks (0.78.0)

Jc, 2026-12-28: "keep any models made and resolution around the same as the trees, either checking all models and see if there are simple blocky textures, otherwise improve on them, they should have a texture and resolution of at least 32x32 than its one shade style, assume gpu processing ... is at least high".

**Done with 0.77.0:** every model that brings no picture gets its surface from one tile of 256 texels over 3.2 m (`render/surface.js`: stone, painted metal, wood, cloth; chosen by the color, or by `skin` on the material). The audit had 1,039 materials without a picture, 371 with one.

**What is still a box, seen from the road (2026-12-28, contact sheets of all lots, the city, the ports):**

| Model | What is wrong | What it becomes |
|---|---|---|
| Fishing boats of GYOKO and SHIOMI (`boat-models.js`, squid boat) | the wheelhouse is a cube on a cube, bulbs in a row on a stick | a raked wheelhouse with rounded front windows, flared bow with sheer, rub rail, winch, nets, a rack of glass bulbs with shades, radar, tires along the hull |
| POLICE HQ (`police_hq.py`) | one slab with painted windows | a tower of two shifted volumes with chamfered corners, deep window bands, a cantilevered entrance roof, fins, antenna deck, vehicle ramp |
| Police stations (`police_station.py`) | a box with two flat black screens | the same language in small: a rounded corner, a lit koban lamp, blinds behind the glass, conduits and air units |
| Office and apartment blocks (`props.js`, kinds `tower`, `block`, `apartments`) | flat walls from 9 m up, corners all of 90 degrees | set backs, chamfered or round corners on one in three, balconies with depth, stair towers, cooling units, a crown with its lamps |
| Quay cranes, containers, crates on the piers | square tubes | lattice, cables, cabs with glass, ladders |
| Street furniture seen at arm's length (signals, lamps, guard rail ends, vending machines) | thin square posts | round and tapered posts, base plates with bolts, cable boxes, stickers |

**Rules.** ULTRAKILL's kind of shape (`ARCHITECTURE.md`, Conventions). A picture or a `skin` on every surface, 32 texels a side at least where the player can come within 10 m, about 60 to 80 a meter. What is far off keeps few triangles (`mainGroups`). Colliders fit the new shape. No more draw calls than now for the city; at most 25 % more triangles in a downtown view, frame time measured before and after. Contact sheets from the driver's seat at dusk, at night and in rain.

**Order.** Boats, stations and HQ first (an Opus lane), then the blocks (designed by it, built with Helium), then the furniture.

---

## Part A: city blocks, apartments and towers (Helium lane, `src/world/props.js` only)

Designed by Claude, 2026-12-28. Today `office()` draws `block` and `apartment` through `walls()`: a box with 90 degree corners, one flat roof, ledges of one size. A tower is a chamfered box with a smaller box on it. From the road a street looks like cartons.

**A1. One body for all three: `body(b, front, plan, y0, y1, ...)`.** The plan is a ring (`cornerRing`, `extrudeRing` as the tower has them), never `walls()`. Five plans, picked by `bd.seed % 5`, all inside `w` by `d` (what is solid does not change, so nothing may stand out more than 0.6 m below 4.5 m, 1.1 m above):

| Plan | Ring |
|---|---|
| 0 `cut` | all four corners cut at 45 degrees, 0.9 m |
| 1 `round` | the two front corners round, radius min(3, 0.22 w, 0.22 d), 6 steps; the back ones cut 0.5 m |
| 2 `corner` | one front corner (left or right by `seed >> 3`) round with radius min(5, 0.38 w, 0.38 d), 8 steps; the others cut 0.5 m |
| 3 `bay` | cut corners, and from the second floor up a bay in the middle of the front, 40 to 55 % of the width, 0.7 m out, its own sides at 60 degrees |
| 4 `step` | cut corners 0.6 m; the front third of one side stands back 1.2 m from 4.2 m up |

The ground floor stays on the straight part of the front (`recessedGroundFloor` between the corners). At a round corner it goes round: the same dark plinth and a band of shop glass (`shopfrontUv`) in `steps` pieces.

**A2. Set backs.** Buildings of 15 m and more: the top one or two floors stand back 1.4 m from the front (and from an open side) by `seed % 3 === 0`, with a railing on the terrace in front (three thin bars and posts every 1.5 m), a planter or two and a door of light. Towers: two set backs instead of one, at 55 % and 82 % of the height, with 0.86 and 0.7 of the plan; the plan of a tower is `cut`, `round` or six sided (cut corners of 0.3 of the smaller half), by `seed % 3`.

**A3. Windows with depth.** The picture on the wall stays. On the first four floors of the front (what one sees from the car) every bay of 3 m gets a sill (0.1 high, 0.14 deep) and two reveals, thin strips 0.1 deep left and right, in the trim's color, slightly different by building. On `round` and `corner` plans the ledges follow the ring (`ringLedge`, new: a band of `thick` by `depth` with a sloped top, along any part of a ring), also `frontLedge` everywhere a ring has round corners.

**A4. Balconies of `apartment`.** Their front edge is a shallow curve or cut at both ends (0.35 m), not a square shelf: slab 0.18 thick with a drip edge, and one of three railings by building: solid with a cap that is 0.05 wider, bars every 0.35 m with a round rail (6 sides), smoked glass panes between posts. One balcony in four has something on it: an air unit (body with cut edges and a round fan of 8 sides), washing on a pole, two pots. The stair tower gets a round front (6 steps) with a strip of lit glass, and on the roof its own small cap.

**A5. The roof (`rooftop`).** Water tanks are round with ribs and a cone lid on four legs; the lift house has cut corners, a louvre and a ladder; air units stand in rows on rails with round fans; two pipes run to the edge with bends; antennas on poles with three elements. A billboard keeps its size and gets a truss behind it of thin bars. Crowns: the three designs stay but on the ring of the tower, fins tapered to 60 % at the top; the lantern is a ring of light between two cut slabs.

**A6. Fire stairs and pipes.** `hasStair`: open flights with treads (a slab each 0.6 m is enough), landings with rounded railings, a cage of three vertical bars. One downpipe a building with brackets every 3 m, six sided.

**Limits.** `BUILDING_TRIS`: `tower` 2,600, `block` 1,700, `apartment` 4,200, `shop` stays. Everything behind (no road side, `bd.sides`) stays as plain as it is. What counts from afar must stay in the main parts so that `mainGroups` still leaves out the rest: only walls, roof caps and set backs in the wall keys and `roof`; put all of A3 to A6 that is smaller than 0.5 m into the `fine` builder (`addBuilding(b, bd, fine)`, the group `plots` drawn to 280 m, as houses do), so the far city costs no more than now. All colors through `shadeRgb`; winding outward, both sides of thin things.
Tests: `tests/houses.test.mjs` holds the caps, finite numbers, that nothing reaches out of `w` by `d` by more than said above, and that each plan occurs. Report triangles for the whole town before and after (`npm run bench` prints them).

## Part B: what stands at the road (Helium lane, `build-poles.js`, `buildLamps` in `props.js`, `build-signals.js`, `build-vending.js`, `build-guide-signs.js`, `build-gantries.js`, posts of `build-highway.js` and `build-fences.js`)

Same places, same solid parts, same lit faces and pictures. Only the bodies change:

| Thing | Shape |
|---|---|
| Street lamp (`buildLamps`) | a foot with a round flange and four bolts (low, 6 sided), a hand hole cover at 0.9 m, a post tapered from 0.13 to 0.075 m with 8 sides, bent over into the arm in one curve of 5 pieces (no right angle), a head like a flat drop: 6 sided loft 0.86 long, 0.34 wide, 0.12 high, thinner at the tip, cooling ribs on its back, the lens set 1 cm in. Four designs by district, as `cityStyle` says: downtown a slim double line with a strip of light on the post, old town a bracket with a hung bell shade, port a high mast with a square cage, elsewhere the plain one. The lens stays where it is: the light pools and the glow count on it. |
| Utility pole (`buildPoles`) | tapered 0.19 to 0.11, 8 sides, yellow and black band at 0.4 to 1.6 m, step bolts in turns from 2 m up; crossarms with cut ends and a brace; insulators of three stacked bells (6 sides); the transformer a drum with cooling fins, lid, and bushings; cable drums where telephone lines end, a small street light's own bracket as it is |
| Traffic signal | post round and tapered with a base plate, the arm bent up from the post in 4 pieces, tied by a rod; heads with rounded ends (a capsule seen from the front: 6 steps at each end), hoods over each lens as half tubes (6 steps), a back plate, a cable that hangs to the head |
| Vending machine | cut edges of 3 cm, a foot with a gap, a top cap, the glass set in by 4 cm with a frame, a tray with a flap, coin plate, side vents; a waste bin with two round holes beside every third one |
| Guide sign and gantry posts | round posts with caps and base plates; the gantry's beam is a lattice of round tubes (four chords, diagonals), sign panels with a rim of 5 cm and two stiffeners behind |
| Guard rail and its ends | the profile of a W beam (6 points) instead of a flat strip, posts with a cut top, the ends turned down into the ground over 4 m with a yellow and black cap |
| Barrier (`build-highway.js`) | a New Jersey profile (6 points a side), joints every 4 m, drain slots, reflectors every 12 m |

**Limits.** A lamp 170 triangles, a pole 420 (its wires apart), a signal 380 a way in, a machine 220, a rail 26 a post length, a barrier 20 a meter. Each of these is one merged or instanced mesh a chunk as now: no new draw calls. Where a mesh is drawn beyond 280 m, keep a plain copy for the distance if the file already has one (`plainMeshOf`, `cutMesh`), else none. Materials: the metals keep `skin: 'metal'`, concrete `'stone'` (`src/render/surface.js`); lit faces stay `lit`.
Tests: one file `tests/street-furniture.test.mjs`: builds each with a mock of what its builder needs, checks triangles, finite numbers, and that no vertex leaves the old body's outline by more than 0.15 m below 4.5 m.
