# Lifelines

A life simulation across the ages. A whole town lives on its own: people eat, sleep, work, make friends, fall in love, have children, grow old and die. **At any moment you can take over any character**, live their life for a while, then hand them back to the AI and jump into someone else.

The town is a **3D world**. Low-poly characters with faces, hairstyles and period clothing walk between buildings, wave their arms while they talk, and work and sleep through a day/night cycle. The sky has a sun by day and stars at night, clouds drift overhead, the trees sway, and windows glow after dark. On capable machines, ambient occlusion and bloom add soft contact shadows and glowing lights. A quality setting (Auto/High/Medium/Low) keeps the game smooth on slower computers, and Auto steps down by itself if the frame rate drops. A 2D map is one click away, and the game falls back to it automatically if 3D can't load.

**People go inside buildings.** Every place is a building type with rooms and furniture: a house has a kitchen, bedrooms, a bathroom and a living room, and a tavern has a taproom with trestle tables and a hearth. When someone does something indoors, the simulation finds them a suitable free spot. They sleep in a bed (babies in the crib, couples together), cook at the stove, sit at their own desk at work, and sit in a pew for Mass. Double-click any building to see a cut-away of its inside with everyone where they are. When you follow your character, the camera goes in and out with them.

It starts in the **modern day** and is built to work back through history. **Medieval England (1350)** is already playable. It reuses the same engine, to show that adding an era is mostly data.

## Run it

```bash
npm start          # http://localhost:5173  (no npm dependencies, Node 20+; the browser loads Three.js from a CDN)
npm test           # engine, era, lifecycle and possession tests
npm run sim -- --era medieval --days 30 --seed oakhurst   # headless run, prints the story
```

### Controls

| | |
|---|---|
| Click a person (map or list) | Inspect them. Picking from the side panel also moves the camera to them, and it keeps tracking them until you drag the view |
| **Take control** / <kbd>P</kbd> | Possess the selected character |
| <kbd>Esc</kbd> | Release control back to the AI |
| <kbd>Space</kbd>, <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> | Pause / speed |
| Drag · right-drag · scroll | Orbit · pan · zoom the 3D camera |
| Double-click a person | Zoom the camera to them |
| Double-click a building · **🏢 Look inside…** | See inside it (cut-away view); **⬅ Back to town** to leave |
| 🎥 Follow | Camera follows the character you control (on by default) |
| ✨ Quality | Graphics quality: Auto, High, Medium or Low (remembered) |

While you're in control, you choose actions from the palette. Social actions ask you to pick a person. Your character's own wishes are shown as 💡 suggestions (from the same AI that runs everyone else). Toggle **Do it now** to interrupt the current activity. Toggle **act on their own** to let the AI fill in when you haven't queued anything. If your character dies, you choose an heir, or anyone else, to carry on as.

## Architecture

```
src/
  core/        Era-agnostic engine: World, Simulation loop, SimClock, seeded Random, EventBus
  sim/         Shared rules of life, reused by every era
    needs.js, traits.js, lifeStages.js, character.js, relationships.js,
    family.js, jobs.js, death.js, locations.js, generator.js
    buildings/           building types (rooms + furniture) and furniture kinds, era-independent
    interiors.js         who sits where: picks a free, suitable seat when an activity starts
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
      buildings.js       procedural building catalog (tower, church, mill...)
      people.js          procedural low-poly characters + poses (walk, sit, lie, work, dance...)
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
- **Traits work through tags.** An "Active" trait likes anything tagged `fitness`, so it works with a modern gym and medieval archery alike, without era-specific code.
- **Renderers are swappable views.** `WorldView3D` and the 2D `MapView` share one small interface (`render(state)`, `focus(id)`, `dispose()`). Both only *read* the world, so the simulation, tests and headless runner never touch Three.js. The 3D scene is built entirely from code (no model files): a location names a `model` from the building catalog, and an era picks a visual `theme.style`.
- **Buildings are data the simulation understands, not just scenery.** A building type (`sim/buildings/types.js`) lists rooms and furniture. A furniture kind (`furniture.js`) says what it is for (`uses`: action ids or tags), how many people fit, and whether seats are for staff. When an activity starts, `interiors.js` picks the best free seat. It prefers an exact match over a tag match, puts workers at their job's `station`, keeps babies in cribs and couples together, and never gives two people the same seat. Then it stores the result on the activity as plain data (`activity.spot`). Seat geometry is computed once in the catalog, so the 3D view only has to read it. Because the choice is deterministic, saves and replays stay exact.
- **Systems are the extension point for rules.** An era can add its own (e.g. a disease model) through `era.systems` without touching the engine.

## Adding an era

1. Create `src/eras/<id>/index.js` exporting `defineEra({...})`. Copy `medieval/index.js` as a template.
2. Fill in content. Give each location a `building` type (`cafe`, `tavern`, `church`, ... from `src/sim/buildings/types.js`; add your own with `buildingTypes`, and new furniture with `furniture`), and give each job a `station` (the furniture kind they work at, e.g. `serviceCounter`). Set `homes.building` too. The type supplies the exterior `model`, and a location can override it. Then set `theme.style` (`modern`, `medieval`, or a new style in `three/kit.js`), plus `sky`, `grass` and the number of `trees`. Also fill in `lifeStages`, `lifespan`, `names`, `locations` (with `tags` such as `food`, `outdoors`, `nightlife`), `jobs`, `skills`, `currency`, `economy`, `homes`, `fertility`, `events`.
3. Build `actions` mostly from `sim/actions/library.js` factories, relabelled for the period:
   ```js
   mealAction({ id: 'stew', label: 'Cook a stew over the fire', cost: 0.3, skill: 'cooking' }),
   ...standardSocialActions({ overrides: { date: { label: 'Go dancing at the speakeasy' } } }),
   interaction({ id: 'telegram', label: 'Send a telegram', remote: true, where: 'here', ... }),
   ```
4. Register it in `src/eras/index.js` (and remove it from `PLANNED_ERAS`).
5. Run `npm test`. Every registered era is automatically put through a 60-day health check (no starvation, no population collapse, decent mood), and `defineEra` reports problems like missing location tags, unknown skills, unknown building types, a job station that isn't in its building, or the lack of a free meal.

### Roadmap

- [x] Modern day (2026)
- [x] Medieval England (1350)
- [x] Building types with rooms and furniture; people go inside
- [ ] The 1980s · the Jazz Age (1920s) · Victorian London (1880s) · Ancient Rome (79 CE)
- [ ] Inheritance and wills across generations; family tree view
- [ ] Moving out and building new households when children grow up
- [ ] Building upgrades, buying and decorating homes; more than one storey
- [ ] Era-specific systems (disease spread, seasons and harvests, class and status)
