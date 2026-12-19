# Map data: markers, zones and the campaign

What the import reads from the game files to draw the maps: the markers of
an area, its zones and the campaign layout. The commands, the import and the
game API are in README.md.

## Map markers

A spawn marker is one connected patch of a zone painted on the map's zones
layer (`src/map-zones.ts`), looked up in `csv_logic/zones`. Chaos Fog markers
and their boss spawners come from the map's scripts, landmarks from its
prefabs.

A zone can have several rows in `csv_logic/zones`, one per creature it can
spawn (619 of the 3,417 zones of 14.4.0 have more than one row). W01_OA2_DragonlingBossEasyTop in
Overgrown Ruins has Juggler, Smasher and Heavy Boomer. `src/import/zone-creatures.ts`
reads every row; a later row carries only the creature's own columns (`NPC`,
`CharacterName`, `Level`, `EliteChance`, `MegaEliteChance`, `NPCWeight`) and
takes the zone's other columns, such as the spawn timer, from the first row
when it leaves them empty.

- Each creature with a record gets a marker on the same place with the same
  `spot`. The first keeps the zone's id (`z3`), the others add a number (`z3-2`,
  `z3-3`). A Chaos Fog boss spawner does the same (`e7b0`, `e7b0-2`).
- Their cards say "Shares this spot with" and the other names. `NPCWeight` is
  stored but not shown: how the game rolls it is not confirmed.
- The web counts a spot once in the legend (`Stage.shared`); the pins of one
  spot pile up, and the pile lists them all.
- Every row also counts for the creature pages, so Smasher lists Overgrown
  Ruins.

Random map events of a scene (battle_scenes `RandomEvent1` to `RandomEvent6`
with a chance above 0, such as Chaos Smasher in Overgrown Ruins) are markers
`r1`, `r2` and so on, with `randomEvent: true` and `unplaced: true` at 0, 0.
The web lists them under "No fixed spot on this map", marked Random. They do
not start with `e`, which is a Chaos Fog's id.

Level designers also paint a key in an empty corner of the zones layer: one or
two tiles of each zone, stacked in columns (for example x 0 to 2, y 0 to 16 on
`c01_m04`, Tangled Tunnels). The game never meets a player there.
`src/import/key-swatches.ts` finds these swatches:

- A zone placement is a key swatch when it covers at most 2 tiles and every one
  of its tiles is at least 16 steps (to any of the 8 neighbours) from the
  nearest ground tile. Ground is every opaque tile of the map's layout image
  (`maps/<map>.png`, written by `run.ts`); blocked tiles are transparent.
- In 14.4.0 every swatch is 24 or more tiles from the ground and every other
  spawn patch at most 8 (ambushes painted into a wall), so 16 sits well inside
  the gap. A patch of 3 or more tiles is never a swatch.
- A swatch of a zone that also has real paint on the same map is dropped.
- A zone painted only as a swatch stays in `map.markers` once, with
  `unplaced: true` and no `bounds`; its x and y are the swatch. The web lists it
  with the area and draws no pin.
- Counts skip unplaced markers: `spawns[].placements` of a creature and
  `markers` and `markerIds` of `GET /api/spawns/:kind/:slug`, which also gives
  `unplaced` as its own count.
- A map without a layout image of its own size has no swatches.

Ambush zones (`IsAmbush`) are painted into the walls round the ground: the
monster waits there and comes onto the ground when a player is near. In 14.4.0
4,594 of 11,740 ambush placements are off the ground (4,396 of them 1 to 3
tiles, at most 8 on a released map). The map picture draws only the ground, so
`src/import/onto-ground.ts` keeps every pin on it:

- A placed marker (spawn, Chaos Fog, boss spawner or landmark) whose tile is
  not ground, or is off the map, moves to the middle of the nearest ground tile
  (straight-line distance; on a tie the topmost, then the leftmost). Ground is
  the layout image less loose ground, as the site draws it.
- Its `zone`, `bounds` and `outline` keep the painted tiles.
- Unplaced swatches and maps without a layout image of their size are left as
  they are.

## Map zones

`map.zones` of an area, rift or dojo record holds every area of its map that
the game data gives a real shape (`MapZone` in
`packages/game-data/src/zone.ts`, built by `src/import/zones.ts`). Shapes are
rings in tiles from the top left corner of the map, like markers; `center` is
the inside point furthest from the edge (polylabel), `room` its distance to
the edge. Read from 14.4.0:

| Kind | File and fields | Shape |
| --- | --- | --- |
| `chaosFog` | map script object, `encounters[]`: `encArea` boxes `[x, y, w, h]` plus `areaDiagonals` half tiles `[x, y, corner]` (1 top left, 2 top right, 3 bottom right, 4 bottom left) | tile outline, holes kept |
| `safeZone` | map script object, `safeZones` boxes `[x, y, w, h]`, one zone per connected piece | tile outline |
| `questArea` | quest steps of the map scripts, `objectives[].areaPolygon` (points in tiles), else `objectives[].area` `[x, y, size]` | polygon as drawn, else a circle of radius `size / 2` around the centre of tile `x, y` |

Unlock rules come from the encounter's `unblockedBy` `[type, code, step]`:
type 2 waits for the encounter with that code, types 3 and 4 for a quest step
of the character whose prefab has that code; `blockedMsg` and
`hiddenUntilUnblocked` are kept as written.

Only the campaign maps (`c01_*`) and test or disabled maps carry map scripts
in 14.4.0, so rifts, dojos and other areas have no zones. What the data gives
only as a point stays a marker: Chaos Fog entry spots (`nexus`, `lobby`), boss
spawners (`encounters[].spawners[]` x, y), every prefab (mo.co stations, fast
travel points, teleport gates, chests, quest characters, traders, rift
entrances, viewpoints) and the editor's `markerLayers`. Spawn patches already
have their painted outline on the marker (`bounds`, `outline`).

Left out on purpose: `worlds/*.json` `openAreas[].encounters[].encArea` and
`terrainAreas` belong to scenes that only appear in worlds with
`disabled: true` (W01_OA01, W01_OA04, two Cat World copies, SLICE1_JOSHTEST),
so those scenes are not released; the map script `layers[].paints[].rects` of
c01_m05 and c01_m07b are light and water effects that a quest step fades in,
scenery rather than a place.

## Campaign names

A campaign's worlds json file has only an editor label ("Campaign 1") and no
text id. The game names worlds with `TID_WORLD_<WorldType>`, and all area
scenes of a campaign carry the `battle_scenes.WorldType` of the world its story
plays in, so `src/import/campaign-names.ts` names a campaign by that text
(14.4.0: `TID_WORLD_DRAGONLING`, "Dragonling World"). "Campaign N" is the
fallback when the scenes do not share one WorldType or it has no text. The
campaign's `data.number` is its `campaignId`, `data.kindLabel` the game's word
for it (`TID_PORTAL_WORLD_TYPE_CAMPAIGN`). Slugs stay `campaign-N`, and an
area's campaign copy keeps its `-campaign-N` slug while its variant shows the
name ("Dragonling World Campaign").

Kinds and their URL segments are in `packages/game-data/src/kinds.ts`; the
response types are in `packages/game-data/src/api.ts`. The data of rifts and
dojos, story quests and questlines (with the questlines in `/api/quests`) is
described in [API.md](API.md), sections "Rifts and dojos", "Story quests" and
"Questlines in /api/quests", with what the game files do not hold.

## Campaign layout

A campaign's `data.areas` (`CampaignAreaPlacement`) places each of its areas
on one campaign map, in tiles and in the axes of an area map: x counts right, y
counts down. `worldX, worldY` is the area's top left corner, `width, height`
its own map size. A marker at `x, y` of an area map sits at
`worldX + x, worldY + y` on the campaign map, with no scaling. Positions can be
negative; the smallest `worldX` and `worldY` are the campaign map's left and
top edges.

The worlds json counts differently, and `src/import/campaign-layout.ts`
converts it:

- Its layout counts y upwards, and an `openAreas` entry's `worldX, worldY` is
  the area's bottom left corner.
- The area's own map size counts, not the `width` and `height` beside the
  position, which can be stale. In 14.4.0 c01_m03b (Corrupt Spirit Chamber)
  says 52x82, while its map is 52x100; every other area's numbers match its map.
- So `worldX` = raw `worldX`, `worldY` = -(raw `worldY` + map height),
  `width` and `height` = the map's. Without a map file the raw size is used.

Evidence, from 14.4.0 (worlds/6.json and the 11 campaign maps): the
campaign's 11 `teleportNetworks` links each join two areas, and every area has
`pf_teleport_gate` prefabs. Read this way, the closest gate pair of each link
is 2.8 to 40.3 tiles apart (sum 141), and only 3 ground tiles of two areas land
on the same campaign tile (Tangled Tunnels and its interior Ancestral Flame).
Read as y down from the top left corner, the gates are 6.4 to 161.6 tiles
apart (sum 689) and 32 ground tiles clash. With c01_m03b's stale height of 82,
76 tiles clash and its gates sit 18.2 tiles from Tangled Tunnels' and 28.7
from Overgrown Ruins' (2.8 and 12.2 with the map's 100); squeezing its map
into the 52x82 box gives 4.4 and 25.2. The box is neither a crop nor a scale
(a crop of the bottom rows would cut ground rows 82 to 90 and a gate at row
81.5, one of the top rows ground rows 15 to 17): it reads as a stale size, left
over from before the map grew at its top.

Worked example, campaign 1 of 14.4.0:

| Area | Raw worldX, worldY | Map | Placement worldX, worldY | Marker on the area map | On the campaign map |
| --- | --- | --- | --- | --- | --- |
| Temple's Edge (c01_m02) | -29, 153 | 155x175 | -29, -328 | z248 Juggler at 35.5, 133.5 | 6.5, -194.5 |
| Tangled Tunnels (c01_m04) | 96, 11 | 150x150 | 96, -161 | z176 Heavy Boomer at 135.5, 81.5 | 231.5, -79.5 |

Temple's Edge: -(153 + 175) = -328, and (-29 + 35.5, -328 + 133.5) =
(6.5, -194.5). Tangled Tunnels: -(11 + 150) = -161, and (96 + 135.5,
-161 + 81.5) = (231.5, -79.5). The campaign map's top left corner is
(-186, -350) (Landing Zone's left edge, Overgrown Ruins' top), so drawn from
there the two bosses sit at (192.5, 155.5) and (417.5, 270.5). Both land on
their own area's ground when the 11 layout images are drawn at their
placements.
