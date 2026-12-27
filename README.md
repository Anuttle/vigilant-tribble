# Lifelines

A life simulation across the ages. A whole town lives on its own: people eat, sleep, work, make friends, fall in love, have children, grow old and die. **At any moment you can take over any character**, live their life for a while, then hand them back to the AI and jump into someone else.

The town is a **3D world**. Low-poly characters walk between buildings, wave their arms while they talk, and work and sleep through a day/night cycle. The sky has a sun by day and stars at night, clouds drift overhead, the trees sway, and windows glow after dark. On capable machines, ambient occlusion and bloom add soft contact shadows and glowing lights. A quality setting (Auto/High/Medium/Low) keeps the game smooth on slower computers, and Auto steps down by itself if the frame rate drops. A 2D map is one click away, and the game falls back to it automatically if 3D can't load.

**People go inside buildings.** Every place is a building type with rooms and furniture: a house has a kitchen, bedrooms, a bathroom and a living room, and a tavern has a taproom with trestle tables and a hearth. When someone does something indoors, the simulation finds them a suitable free spot. They sleep in a bed (babies in the crib, couples together), cook at the stove, sit at their own desk at work, and sit in a pew for Mass. Double-click any building to see a cut-away of its inside with everyone where they are. When you follow your character, the camera goes in and out with them.

**Walk your character around with WASD.** While you control someone, the keys move them through town relative to the camera (<kbd>Shift</kbd> to run). They bump into buildings, walk in through front doors, move between rooms without passing through walls or furniture, and walk back out. Choosing an action hands them back to the simulation, starting from wherever you left them.

**Click anything to use it, and everything you do changes how you feel.** Click the TV, the stove, the bed or the park while you control someone (or walk up to it and press <kbd>E</kbd>) and a menu shows what you can do with it: watch a comedy or the news, cook or bake cookies, take a long hot shower or a cold one, paint at the easel, write a novel or do freelance work at the desk, cuddle on the sofa, play chess or a board game with someone at the table, dance at the bar, picnic in the park. In 1350 it's the hearth, the spinning wheel, the shrine, the dice table and the river. Everyone, not just your character, comes away with **feelings** ("moodlets"), each with a value, an emotion and a time it wears off: *Laughed till it hurt*, *Bubble bath bliss*, *Sold a painting!*, and on the other side *Burnt dinner*, *Rage quit*, *Insulted by Leo*, *Stiff back from the sofa*. How someone slept depends on what they slept on, traits colour everything (a bookworm loves reading, a slob hates showering), and needs show up as feelings too (*Hungry*, *Lonely*). The strongest emotion sets their mood: *Happy*, *Inspired*, *Focused*, *Confident*, *Flirty*, *Playful*, *Calm*, *Energized*, or *Sad*, *Angry*, *Tense*, *Embarrassed*, *Uncomfortable*, *Bored*. That feeds back into what they choose to do, how quickly they learn, how well conversations go and what they earn at work. Things at home also wear out: a broken stove or shower gets a ⚠️ and has to be repaired (do it yourself, which can go wrong, or pay someone). There are dozens of new activities for fun, work and relationships: hugs, compliments, kisses, apologies, pranks and insults, gifts, shared meals, homework help, bedtime stories, playing with children and cuddling babies.

**Everyone has their own face.** Each character gets a stable mix of head shape, jaw, eye colour and size, brows, nose, lips, ears and skin. Women tend toward softer jaws, lashes and fuller lips; men toward heavier brows, and many grown men have stubble, a moustache or a beard. Children have rounder faces and bigger eyes, elders go grey and get wrinkles, and some modern people wear glasses or earrings. Bodies differ too (shoulders, waist, skirts and dresses today, long gowns and veils in 1350).

**Buildings are built from their floor plans.** The outside of every house, shop and church is worked out from the same rooms people walk around inside: an L-shaped plan gives an L-shaped bungalow with a porch in the corner, a byre gets a lower roof than the longhouse it belongs to, a tower rises over its lobby. The front door is where the plan's door is, windows sit on the outside walls of real rooms (small ones for bathrooms), and the chimney stands over the hearth or stove. Roofs come in gable, hip, thatch, lean-to and flat styles, with porches, gardens, columns, domes, belfries, jettied upper floors, half-timbering, battlements and shop signs carrying each place's name. Homes come in several layouts (house or bungalow today; cottage, longhouse or croft in 1350), and each household gets one with a bed for everybody.

**The town builds itself.** It sits on a floating island with hills, a river with waterfalls, a quarry, woods, farmland and a central square. Lumberjacks fell trees, quarry workers cut stone and farmers harvest crops, and they carry it all back to the storehouse, whose piles show the real stock. When there's enough wood and stone, builders put up scaffolding and raise a new home (families move in) or add a storey to an old one. Guards patrol, explorers make discoveries, and in the evening people gather round the campfire to talk, play music and doze. Storms, meteors, baby booms and festivals can happen or be triggered.

**Film mode** (<kbd>F</kbd>, or **🎬 Film a miniature society** on the menu) fills the screen with the world for recording video. It has three cameras (free orbit, a cinematic auto-director, and a follow-cam with a bio card for whoever you click), a 0×/1×/2×/5× time slider, event buttons, a live ticker, and <kbd>H</kbd> to hide every menu.

It starts in the **modern day** and is built to work back through history. **Medieval England (1350)** is already playable. It reuses the same engine, to show that adding an era is mostly data.

## Run it

```bash
npm start          # http://localhost:5173  (no npm dependencies, Node 20+; the browser loads Three.js from a CDN)
npm test           # engine, era, lifecycle and possession tests
npm run bundle     # the whole game in one file you can double-click: dist/lifelines.html (opens in film mode)
npm run sim -- --era medieval --days 30 --seed oakhurst   # headless run, prints the story
```

### Controls

| | |
|---|---|
| Click a person (map or list) | Inspect them. Picking from the side panel also moves the camera to them, and it keeps tracking them until you drag the view |
| **Take control** / <kbd>P</kbd> | Possess the selected character |
| <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> / arrows | Walk the character you control (camera-relative); <kbd>Shift</kbd> runs. Walk into a front door to go inside |
| Click an object · <kbd>E</kbd> | While in control: open what you can do with that object (the stove, the TV, the park...), or the one you're standing next to |
| <kbd>Esc</kbd> | Release control back to the AI |
| <kbd>Space</kbd>, <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> | Pause / speed |
| Drag · right-drag · scroll | Orbit · pan · zoom the 3D camera |
| Double-click a person | Zoom the camera to them |
| Double-click a building · **🏢 Look inside…** | See inside it (cut-away view); **⬅ Back to town** to leave |
| 🎥 Follow | Camera follows the character you control (on by default) |
| <kbd>F</kbd> · 🎬 Film | Film mode on/off. In it: <kbd>H</kbd> hide or show the UI, <kbd>C</kbd> next camera, <kbd>Space</kbd> pause, <kbd>0</kbd> <kbd>1</kbd> <kbd>2</kbd> <kbd>5</kbd> speed, click someone to follow them |
| ✨ Quality | Graphics quality: Auto, High, Medium or Low (remembered) |

While you're in control, you choose actions from the palette. Social actions ask you to pick a person. Your character's own wishes are shown as 💡 suggestions (from the same AI that runs everyone else). Toggle **Do it now** to interrupt the current activity. Toggle **act on their own** to let the AI fill in when you haven't queued anything. If your character dies, you choose an heir, or anyone else, to carry on as.

## Real places

Towns built from real map data in one-metre blocks: one in each of the 12 Midwest states: Chicago, Cincinnati, Deadwood, Dubuque, Duluth, Fargo, Indianapolis, Marquette, Milwaukee, Omaha, St. Louis and Wichita. **The real Midwest** on the menu opens a block map of the whole region; pick a pin to fly down into a town. Land height, streets, water, building outlines and landmark positions are real. Interiors, unknown building heights, window patterns, and the people and jobs are made up.

```
tools/gis/places/duluth.json   which part of the world, and which building plays which role
tools/gis/build_map.py         downloads the data, lines the grid up with the streets, writes the map
src/maps/<id>/index.js         places, homes, free lots (small, used by the simulation)
src/maps/<id>/terrain.js       the block grid (compressed, loaded only when the town is opened)
tools/gis/build_region.py      builds the region map (src/maps/region/)
src/maps/region.js             loads it and works out where each town goes
src/ui/three/regionView.js     draws it, with pins, night lights and the flight down
src/eras/inPlace.js            the same era, moved into a real place
src/ui/three/voxelTerrain.js   draws the blocks and answers "how high / can I walk here / which way"
```

To add a town: copy `duluth.json`, change the coordinates and roles, then

```
pip install -r tools/gis/requirements.txt
python3 tools/gis/build_map.py tools/gis/places/<town>.json --preview preview.png
```

That's all: the town appears on the menu and on the region map. Optional settings cover `landmarks` (arches, monuments, suspension bridges, cable railways, boats), `domes`, `towers`, `wildBlock` for steep country, `heights` for buildings the data gets wrong, and a `liftBridge`. The converter stops if the elevation and the map don't line up, and `npm test` checks doors, streets and homes for every map. The plan for the rest of the Midwest is in [docs/midwest-plan.md](docs/midwest-plan.md).

Map data © OpenStreetMap contributors (ODbL) and Overture Maps Foundation; elevation from the US Geological Survey (public domain). The region map uses Natural Earth, the USGS National Land Cover Database and Mapzen terrain tiles. Keep these credits visible.

## Architecture

```
src/
  core/        Era-agnostic engine: World, Simulation loop, SimClock, seeded Random, EventBus
  sim/         Shared rules of life, reused by every era
    needs.js, mood.js (feelings, emotions and their effects), traits.js, lifeStages.js, character.js, relationships.js,
    family.js, jobs.js, death.js, locations.js, generator.js
    buildings/           building types (rooms, furniture, exterior) and furniture kinds, era-independent
      walls.js           wall layout, doorways and collision, shared by renderers and movement
    interiors.js         who sits where: picks a free, suitable seat when an activity starts
    objects.js           world objects: what each one offers, who may use it, wear and repairs
    roaming.js           walking a character by hand: free positions, doors, walls and furniture
    settlement.js        shared stock of wood, stone and food; building projects and town growth
    drama.js             storms, meteors, baby booms, festivals, friendship milestones
    drive.js             Work Drive, from energy, mood and temperament
    actions/settlement.js  gather, haul, build, patrol, explore, campfire: actions and the jobs that use them
    actions/engine.js    runs any action definition (validate → travel → perform → complete)
    actions/library.js   reusable action factories (meals, sleep, work, school, social...)
    ai/utility.js        utility AI: scores every possible (action, target) option
    control.js           controllers + possess / release / enqueue
    systems/index.js     needs, activity, decision, lifecycle, economy, random events
  eras/        One folder per era: pure content built on the shared factories
    defineEra.js         defaults + validation (catches broken era data at load time)
    modern/  medieval/
  ui/          Browser front-end (vanilla JS, no build step)
    gameView.js          panels, controls, possession UI; hosts a world view
    mapView.js           2D SVG world view (fallback)
    three/               3D world view (Three.js)
      kit.js             era visual styles, cached materials, primitives, text sprites
      architecture.js    building exteriors worked out from floor plans (wings, roofs, windows, features)
      buildings.js       hand-built models for open-air places (park, fields, market, smithy...)
      people.js          procedural low-poly characters, bodies, hair, clothing + poses
      faces.js           per-character faces (shape, eyes, brows, nose, lips, facial hair...)
      personView.js      people in a scene: movement, facing, rings, bubbles, labels, picking
      interior.js        cut-away interior of any building type (floors, walls, doors, windows)
      furniture.js       low-poly furniture models, one per furniture kind
      worldView3d.js     town scene, day/night, roads, trees, camera, interiors, picking
      graphics.js        quality presets, post-processing (AO, bloom), adaptive quality
      sky.js             gradient sky dome with sun, stars and drifting clouds
      textures.js        procedural canvas textures (grass, planks, tiles, stone...)
  game.js      Composition root: createGame / loadGame / saveGame
tools/         serve.js (static server), headless.js (CLI runner)
tests/         node:test suites
```

Key design decisions:

- **Taking control is just a controller swap.** Every character has `controller: 'ai' | 'player'`. The decision system asks that controller for the next action. The player controller reads from a queue the UI fills, and the AI controller asks the utility AI. Possessed characters keep living by exactly the same rules, so nothing special-cases "the player". New controller types (scripted story events, an LLM-driven character, a second player) can be added by registering one object.
- **The world is plain data.** Characters, households and locations are plain objects, and behaviour lives in functions and systems. A save file is just `JSON.stringify(world)`. With the seeded RNG, the same seed always gives the same history, and save → load → continue matches an uninterrupted run (both are tested).
- **Actions are data with optional hooks.** One engine runs every action from every era. An action declares where it happens, how long it takes, its needs/skill effects, who can do it, and optional `available` / `score` / `complete` hooks. Travel time, cost, need changes over time, cancellation and logging are handled for you.
- **Objects are just furniture with a menu.** An action can name the furniture kinds it needs (`objects: ['tv']`); otherwise it matches a piece's `uses`. The same list answers both "what does the AI do at the stove" and "what's in the stove's menu", so the player gets no special actions. Ordering one from a menu pins the activity to that object (`activity.object`); a TV is watched from the sofa in front of it (`useVia`). Broken objects are per-place data (`world.objects`), block their actions and offer repairs.
- **Feelings are data too.** Actions declare the feelings they leave (`mood`, `shared` for others in the household, `outcomes` for chance results like burning dinner, and `targetMood`/`failMood` for interactions). The engine applies them, adds a trait reaction and rolls for wear and tear, so a new action gets all of it from one line. Emotions are defined once in `mood.js` with their effects (AI preferences by tag, skill and work multipliers, social success), and they apply in every era.
- **Traits work through tags.** An "Active" trait likes anything tagged `fitness`, so it works with a modern gym and medieval archery alike, without era-specific code.
- **Renderers are swappable views.** `WorldView3D` and the 2D `MapView` share one small interface (`render(state)`, `focus(id)`, `dispose()`). Both only *read* the world, so the simulation, tests and headless runner never touch Three.js. The 3D scene is built entirely from code (no model files): a location names a `model` from the building catalog, and an era picks a visual `theme.style`.
- **Buildings are data the simulation understands, not just scenery.** A building type (`sim/buildings/types.js`) lists rooms and furniture. A furniture kind (`furniture.js`) says what it is for (`uses`: action ids or tags), how many people fit, and whether seats are for staff. When an activity starts, `interiors.js` picks the best free seat. It prefers an exact match over a tag match, puts workers at their job's `station`, keeps babies in cribs and couples together, and never gives two people the same seat. Then it stores the result on the activity as plain data (`activity.spot`). Seat geometry is computed once in the catalog, so the 3D view only has to read it. Because the choice is deterministic, saves and replays stay exact.
- **Walking by hand is still the same world.** A character you steer gets a free `position` (town coordinates, or building metres when inside), and their `locationId` follows along, so every action works from wherever you walked to. Walls and furniture come from the same wall layout the interior view draws (`buildings/walls.js`), so you can't walk through anything you can see. The renderer only decides step size and where buildings stand in town. The AI never moves a character you're walking, and positions save and load like everything else.
- **Exteriors are derived, not drawn by hand.** `three/architecture.js` turns a building type into its outside: rooms with the same height and roof merge into wings, and an `exterior` block on the type picks the roof, walls, windows and features. A new building type gets a matching outside without new model code. Each building's static parts are then merged into a few draw calls (`bakeStatic`), so a detailed town stays fast.
- **Systems are the extension point for rules.** An era can add its own (e.g. a disease model) through `era.systems` without touching the engine.

## Adding an era

1. Create `src/eras/<id>/index.js` exporting `defineEra({...})`. Copy `medieval/index.js` as a template.
2. Fill in content. Give each location a `building` type (`cafe`, `tavern`, `church`, ... from `src/sim/buildings/types.js`; add your own with `buildingTypes`, and new furniture with `furniture`), and give each job a `station` (the furniture kind they work at, e.g. `serviceCounter`). Set `homes.building` too (or offer several layouts with `homes.buildings`, and each household gets one that has a bed for everyone). Describe each building type's outside with `exterior` (storeys, roof, walls, windows, porch/chimney/garden and features; rooms can set their own `storeys`, `roof` and `ridge`); open-air types can name a hand-built `model` instead. Then set `theme.style` (`modern`, `medieval`, or a new style in `three/kit.js`), plus `sky`, `grass` and the number of `trees`. Also fill in `lifeStages`, `lifespan`, `names`, `locations` (with `tags` such as `food`, `outdoors`, `nightlife`), `jobs`, `skills`, `currency`, `economy`, `homes`, `fertility`, `events`.
3. Build `actions` mostly from `sim/actions/library.js` factories, relabelled for the period:
   ```js
   mealAction({ id: 'stew', label: 'Cook a stew over the fire', cost: 0.3, skill: 'cooking' }),
   ...standardSocialActions({ overrides: { date: { label: 'Go dancing at the speakeasy' } } }),
   interaction({ id: 'telegram', label: 'Send a telegram', remote: true, where: 'here', ... }),
   activityAction({ id: 'gramophone', label: 'Play records', objects: ['gramophone'], mood: feel('happy', 'Jazz records', 5) }),
   ```
   Give actions feelings with `mood: feel(emotion, label, value, hours)`, or `outcomes` for chancy results. Anything with `objects` shows up in those objects' menus.
4. Register it in `src/eras/index.js` (and remove it from `PLANNED_ERAS`).
5. Run `npm test`. Every registered era is automatically put through a 60-day health check (no starvation, no population collapse, decent mood), and `defineEra` reports problems like missing location tags, unknown skills, unknown building types or objects, a job station that isn't in its building, or the lack of a free meal.

An era opts into town growth by adding places tagged `gathering`, `storage`, `timber`, `quarry` and `farm`, the jobs from `settlementJobs()` and the actions from `settlementActions()`. `terrain: { river, bridges }` shapes its island and `growth` overrides costs and limits (defaults in `sim/settlement.js`).

### Roadmap

- [x] Modern day (2026)
- [x] Medieval England (1350)
- [x] Building types with rooms and furniture; people go inside
- [x] Walk your character with WASD, in and out of buildings
- [x] Unique faces per character; exteriors built from floor plans
- [x] Click objects to use them; feelings (moodlets) and emotions; things break and get repaired
- [ ] Multi-storey interiors (stairs, upstairs bedrooms)
- [ ] The 1980s · the Jazz Age (1920s) · Victorian London (1880s) · Ancient Rome (79 CE)
- [ ] Inheritance and wills across generations; family tree view
- [ ] Moving out and building new households when children grow up
- [ ] Building upgrades, buying and decorating homes; more than one storey
- [ ] Era-specific systems (disease spread, seasons and harvests, class and status)
