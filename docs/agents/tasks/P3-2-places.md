# P3-2: Fill the new map's city and valley (Claude's design)

Seen on 2026-12-23: Kuroshio's avenues have no sidewalks, bare grass lies between the city's streets and under
the viaduct, and the valley is empty lawn. The old island must build exactly as before.

## 1. The city

- CHUO-DORI and MINATO-DORI get `walk: 3` in `src/world/kuroshio/design.mjs` (or where the layout turns a design
  road into a road). With it the street trees, planters, vending machines and poles come by themselves.
- A `CITY_HULL` polygon in the design round the four city districts and the ground between them (about
  [-3340, 1980] to [-1480, 3110], inland of 40 m, not over the hill north of SAKAMACHI). `cityStyle` returns
  the district's style first, then `midtown` inside the hull. Result: buildings along every city road, asphalt
  ground, no lawns.
- Under the expressway viaduct inside the hull the ground is asphalt with white parking bays drawn as the existing
  coin parking does, one patch of 30 by 12 m every 60 m, clear of piers, ramps and streets.

## 2. Hamlets

`HAMLETS` are circles whose roads are lined with houses: 0.7 of the plots within `r` of `at`, houses and machiya
only, one shophouse in ten, poles on one side, hedges and pots as on residential streets, one vending machine
each. The ground stays grass. Count as `houses` says, give or take a third.

## 3. Fields (`src/world/fields.js` pure, `src/world/build-fields.js`)

Read from the landmarks `rice-plain`, `rice-terraces` and `tea-terraces`; no such entries, no fields.

- **Rice:** plots of 40 by 90 m on a grid turned to the road beside it, draped on the terrain (a grid of 10 m, 6 cm over
  it), each one of: flooded (0x3a5560, a flat mirror tint of the sky's horizon color if that is one line, else
  the color), young (0x7fa64a) or ripe (0xc9a748), weights 30, 40, 30, seeded. Between plots a dike 0.8 m wide and
  0.35 m high in 0x6b5f42. Young and ripe plots carry rows of rice, crossed blades 0.5 m high every 1.2 m along rows
  2 m apart, instanced per 100 m chunk, hidden past 120 m. The terraces are the same with 14 by 60 m plots.
- **Tea:** rounded hedge rows, a 5 sided prism 1.6 m wide and 0.9 m high, 0x2f5a2c with a lighter top 0x5b8a3c, 2.6 m
  apart, along the contour in 6 m pieces following the terrain; every 60 m a wind fan on a 6 m pole.
- Nothing within 5 m of a road's edge, 4 m of a building or on a slope over 25 % (tea 35 %). Dikes, rice and hedges are
  not solid; fan poles are.
- Trees, tufts and houses of the scatter keep out of the plots.

## Limits

Build at most 1.5 s longer; 30 draw calls and 150 k triangles more in any view; `node tools/propaudit.mjs --map=kuroshio`
finds nothing new.
