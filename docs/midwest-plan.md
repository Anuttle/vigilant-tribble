# Plan: the whole Midwest

## Which Midwest

The US Census Bureau's Midwest Region, the usual official definition: **12 states**.

| Division | States |
|---|---|
| East North Central | Illinois, Indiana, Michigan, Ohio, Wisconsin |
| West North Central | Iowa, Kansas, Minnesota, Missouri, Nebraska, North Dakota, South Dakota |

That is about 2.1 million km² including water, and 69 million people (2020 census). Lakes Superior, Michigan, Huron and Erie touch it; Lake Ontario does not. We would still draw all five lakes and their Canadian shores, so the map doesn't stop mid-water.

## The approach: three levels of detail

One-metre blocks everywhere would mean about 2 trillion columns. Duluth's 1.4 km² takes 170 KB, so the region at that rate would be up to roughly 270 GB (less in practice, since farmland compresses far better than downtown). Nobody can download that, and most of it is fields. Instead:

| Level | Block size | Covers | Size | Made |
|---|---|---|---|---|
| **Region** | about 1 km | all 12 states and the lakes | est. 2–4 MB | once, shipped with the game |
| **Town** | 1 m | a 1–2 km² centre | 170–335 KB each | ahead of time, loaded when opened |
| **Anywhere** | 1 m | any spot you pick | 170–335 KB each | on request (needs a server) |

You start above the region, pick a town, and drop in. Traveling between towns is a trip on the region map, not a walk.

## Stages

*Progress: stages 0 and 1 are done. Three towns are playable: Duluth, St. Louis and Dubuque.*

### 0. Duluth — done
One-metre blocks from real data, people living in real buildings, streets used for routes, a working Lift Bridge, and a converter that takes any town's settings file.

### 1. Prove it on two very different towns — done
- **St. Louis, MO**: the Arch, a big river, taller buildings, a denser centre.
- **Dubuque, IA**: steep bluffs, a small centre, the Mississippi.

What this should flush out: water level found automatically (Duluth's is typed in), towns without a lake, landmarks that aren't buildings, thin data in smaller places, and much larger towers.
*Result:* both pass the map tests, and adding a town now takes only a settings file. The converter learned to find the water level itself, keep ponds above river level, put piers under long bridges, and place landmarks that aren't buildings (the Arch, a cable railway, a river tow). Shorelines agree 90% in St. Louis and 96% in Dubuque.
*Learned:* towns take 170–335 KB rather than 175 KB, mostly because of wooded hills and mapped trees.

### 2. The region map
Land height, lakes, major rivers, state borders, main highways and railways, and cities sized by population, in the same block style. Towns you can visit are marked; clicking one flies the camera down.
*Done when:* all 12 states are recognisable and every finished town opens from the map.

### 3. One town per state

| State | Town | What it adds |
|---|---|---|
| Minnesota | Duluth | done |
| Missouri | St. Louis | done |
| Iowa | Dubuque | done |
| Illinois | Chicago, the Loop | skyscrapers, moving river bridges |
| Wisconsin | Milwaukee | lakefront, Third Ward |
| Michigan | Marquette | ore dock, Lake Superior |
| Ohio | Cincinnati | hills, Roebling Bridge |
| Indiana | Indianapolis | Monument Circle, flat grid |
| Nebraska | Omaha | Old Market, Missouri River |
| Kansas | Wichita | river confluence, prairie |
| South Dakota | Deadwood | gulch, old main street |
| North Dakota | Fargo | flat Red River valley, railway |

These are suggestions; each swap costs one settings file. Chicago comes last because it is the heaviest to draw.

### 4. People who belong to the region
Families keep relatives in other towns, can move or commute between them, and send news. Only the town you are in runs in full detail; the others move ahead in simple daily steps. Local jobs, weather and seasons differ by place: ore docks, grain elevators, dairy, car plants.

### 5. Open the whole map
A small service runs the converter for any place someone picks and stores the result. This is the only stage that needs hosting and has running costs, and the current private page can't do it. Until then, more towns can simply be added ahead of time: 100 towns is roughly 17–34 MB, loaded one at a time.

### Alongside: digging, falling and collapse
Craters already remove real blocks. Next: dig and place blocks, structures that fall when nothing holds them up, and simple flowing water. Only disturbed areas are simulated. It works for every town once built.

## Order and rough cost

Tokens are for new writing only, like the earlier estimates; total use counts several times higher because code gets re-read.

| Stage | New tokens (rough) |
|---|---|
| 1. Two test towns | done |
| 2. Region map | 80,000–150,000 |
| 3. Nine more towns | 45,000–180,000 |
| 4. Linked towns | 60,000–120,000 |
| 5. Any place on request | 60,000–120,000, plus hosting |
| Digging and collapse | 60,000–120,000 |

Every stage leaves a playable game, so we can stop after any of them.

## Data and credits

| Layer | Source | Terms |
|---|---|---|
| Height | US Geological Survey 3DEP | public domain |
| Buildings, streets, water, parks | Overture Maps (largely OpenStreetMap) | ODbL: visible credit, and changed map data must be shared under the same terms |
| Borders, city populations | US Census Bureau | public domain |
| Canadian shore and lake beds | to be chosen in stage 2 | to check |

## Checks for every town

1. Shorelines in the two data sources agree (the converter stops below 85%; Duluth scores 98%). Towns without much water need a different check, such as street slope.
2. Every door is outside, on dry land and reachable by street.
3. Routes don't pass through walls.
4. Preview reviewed against a real map before release.
5. Frame rate tried on an ordinary laptop, not only on test software.

## Known limits and risks

- **Building heights** are often missing in small towns. We estimate them from type and size.
- **Interiors are invented.** Map data has no floor plans, and shouldn't: these are real people's homes. Families in the game are fictional, and homes carry their names, never addresses.
- **Business names** can go out of date, and real companies shouldn't appear to endorse the game. Private businesses get invented names; public landmarks keep their real ones.
- **Older eras.** The land and rivers can be reused, but an English village of 1350 never stood here. An honest 1350 Midwest is Native: Cahokia near St. Louis was one of the largest cities north of Mexico, then in decline. That deserves its own era, researched with Native sources, rather than a reskin. For towns, the first good step back is the 1880s–1920s, when most of these downtowns were built.
- **Chicago-scale scenes** may need simpler distant buildings to run well.

## Next step

Stage 2, the region map: with three towns in three states, it now has somewhere to fly to.
