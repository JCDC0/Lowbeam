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
