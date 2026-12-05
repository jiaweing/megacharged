# Game API data reference

The `data` of the record kinds that need more than a line, and what the game
files do not hold. The routes are listed in README.md, section "Game API".

## Rifts and dojos

Every Dungeon and Arena row of `battle_scenes.csv` is a rift or a dojo
(`tools/extract/src/import/scene-kind.ts`). A scene is a dojo when its
`WorldType` is `MocoGym` or its row name has the word `DOJO`; every other
Dungeon or Arena scene is a rift. The game names the MocoGym world type
"MO.CO DOJO" (`TID_WORLD_MOCOGYM`), and its Dojo main quests (CH2_Dojo1 and
on) send the player to MocoGym scenes; the name rule adds the few dojo rows
filed under another world type (W00_DG_DOJO_SPIN0_*, SOLO_DOJO_01_*,
SOLO_DOJO_02_*). The release gate is the same for both kinds, so
`/api/entities/rift` and `/api/entities/dojo` list them apart. A scene keeps
its first seen version and counts as changed, not removed and added, in the
patch diff and the update job when it moves between rift and dojo.

`data` of a rift or dojo is `RiftData` (`packages/game-data/src/entity.ts`):
the area fields (`scene`, `sceneType`, `worldType`, `gameMode`, `map`) plus
these, named after their `battle_scenes.csv` columns and left out when the
cell is empty:

| Field | Type | Column |
| --- | --- | --- |
| `oneButtonDifficulty` | number | oneButtonDifficulty |
| `oneButtonRarity` | number | oneButtonRarity |
| `oneButtonRarityTier` | number | oneButtonRarityTier |
| `xpLevelReg` | number | XpLevelReg |
| `estimatedXpLevelReg` | number | EstimatedXpLevelReg |
| `gearScore` | number | GearScore |
| `timeInSeconds` | number | TimeInSeconds (time limit) |
| `playerCount` | number | PlayerCount |
| `dungeonWinCondition` | string | DungeonWinCondition |
| `dungeonSet` | number | DungeonSet |
| `paragonSeason` | number | ParagonSeason |
| `visibleOnlyInMatchingSeason` | true | VisibleOnlyInMatchingSeason |
| `randomEventLevel` | number | RandomEventLevel |
| `enemyModifiers` | `{ small, large, boss }`, each `{ healthIncreasePercent?, damageAndHealingIncreasePercent?, speedBoostPercent? }` | Small, Large and Boss EnemyHealthIncreasePercent, EnemyDamageAndHealingIncreasePercent, EnemySpeedBoostPercent |
| `randomEvents` | `{ character, chance?, name?, ref? }[]` | RandomEvent1 to RandomEvent6 and RandomEvent1Chance to RandomEvent6Chance |
| `monsters`, `bosses` | `EntityRef[]` | the monsters and bosses that the scene's map spawns |

Not in the data, so not in the API:

- Rewards. No table links a loot profile to a scene (`battle_scenes.csv`
  only has the Small, Large and Boss EnemyLootIncreasePercent columns).
- The unit of a random event chance. The value is handed out as stored.
- Names for difficulty tiers, rarities, dungeon sets and win conditions. No
  column links them to a text, so the API gives the numbers and codes.

A random event links its creature in `ref` only when the import has a
record for it (a character that no map spawns has none, and keeps its name
alone). An event whose `ref` is an unreleased record is left out of the
response, like every other reference to a hidden record.

## Story quests

Kind `storyQuest`, one record per row of `main_quests.csv`
(`tools/extract/src/import/story-quests.ts`). It is a kind of its own and not
part of `questline`. Questlines come from the quest steps placed on the maps
(`questlines.csv`), story quests are the main quest chain of the main quest
tables, with their own keys, order and rewards. As a kind they get slugs, the
release gate, search, the sitemap and the patch diff like every other record.

Release rule: a story quest is released when its `main_quests.csv` row is not
`Disabled`, its `TID` has an English text and it has at least one step that
is not `Disabled`. A `Disabled` step is left out of its quest. In 14.4.0 that
releases 2 of the 78 quests (Tutorial_1 and Tutorial_2, both named
"#welcome2moco"); the game marks the other 76 `Disabled`.

`data` of a story quest is `StoryQuestData`
(`packages/game-data/src/story-quest.ts`), named after the table columns and
left out when the cell is empty:

| Field | Type | Column |
| --- | --- | --- |
| `orderNumber`, `appearOrder`, `variation`, `season`, `xpLevelReq` | number | OrderNumber, AppearOrder, Variation, Season, XpLevelReq |
| `mainQuestLine` | true | MainQuestLine |
| `mainQuestReq` | `EntityRef` (storyQuest) | MainQuestReq |
| `campaigns` | `EntityRef[]` | the campaigns of the quest's places |
| `steps` | `StoryQuestStep[]` | main_quest_steps.csv rows of the quest, by StepNumber |

A step (`StoryQuestStep`): `key` (row name), `stepNumber` (StepNumber),
`chatCharacter` (ChatCharacter as `{ character, name?, ref? }`), `text` (the
chat line, from the text key TID_ plus the step name in capitals; no column
names it; plain text except the game's inline emoji tags such as
`<i:emoji_fire>`, kept as the data writes them), `unlockDailyMissionsFor` (UnlockDailyMissionsFor as a place) and
`quests`, the step's `main_quest_step_quests.csv` rows in table order.

An objective (`StoryQuestObjective`): `key`, `questType` (QuestType, a
number), `questTargetProgress` (QuestTargetProgress), `questLocCond`
(QuestLocCond as a place), `questMonsterCond` (QuestMonsterCond as
`{ character, name?, ref? }`), `questBossRequired` (true),
`questEventTypeCond`, `questGearCond` (`EntityRef` of the gear record),
`questGearTypeCond`, `questGearLevelReq`, the rewards `questXpReward`,
`questXpTopUpToPassReward`, `questSkinTokenReward`, `questMapReward` (a
place) and `questVanityItemReward` (the item id as stored), and `text`, the
row's own TID text, else the game's objective template (below).

Objective texts: a row without a TID of its own gets the English text of
`TID_QUEST_DESC_<QuestType>`, trying these keys in order:
`TID_QUEST_DESC_<type>_WITH_LEVEL_WITH_PROG`, `_WITH_LEVEL_SINGLE`,
`_WITH_LEVEL`, `_WITH_PROG`, `_SINGLE` and the plain key. A `_SINGLE` key is
used only for a QuestTargetProgress of 1 or none, a `_WITH_PROG` key only for
more than 1. `<PROG>` is filled with QuestTargetProgress and `<GEARLEVEL>`
with QuestGearLevelReq; a template with any other placeholder (`<LOC>`,
`<GEAR>`, `<TARGET>`, `<LEVEL>` and others) is skipped, since a place or gear
name could belong to a hidden record. In 14.4.0 the 19 objectives of the two
released quests have QuestType 1, 18, 19, 32, 33, 34, 35 and 44; the text
table has `TID_QUEST_DESC_44` ("Finish every quest in an area") and
`TID_QUEST_DESC_18_SINGLE` ("Finish your Hunter ID card"), and no
`TID_QUEST_DESC_1`, `_19`, `_32`, `_33`, `_34` or `_35` in any variant, so 3 of
the 19 get a `text` and 16 stay without (40 of all 370 objectives have one).

The stat of `XpLevelReq` is labelled "XP level needed".

A place (`QuestPlace`) is `{ area, campaign?, scene }`. `area` is the area,
rift or dojo record of the scene, `campaign` the campaign whose world lists
it, `scene` its map scene. A place whose record is hidden is left out.

`GET /api/quests` answers `{ quests, questlines, maps }` (questlines in the
next section). `quests` are `StoryQuestItem`s
(`key`, `slug`, `name`, `variant?`, `data`, and `linked`, the names and slugs of
the released records inside `data`, by "kind:key") in OrderNumber order, then
by name. `maps` gives `{ mapArtUrl?, mapImageUrl? }` of every released place
in them, by "kind:key". `?campaign=<slug>` keeps the quests with a place in
that campaign; `?area=<slug>`, `?rift=<slug>` or `?dojo=<slug>` (one of them)
keeps the quests that name that place. A filter that names no released
record answers 404, two places 400. Cached like the other routes (5 minutes).

Not in the data, so not in the API:

- Daily jobs. The client files hold only interface texts for them
  (`TID_JOBS_DAILY`, `TID_JOBS_NEW_JOBS`, `TID_JOBS_GAINED` and similar), no
  job definitions and no rotation; `UnlockDailyMissionsFor` only says which
  area's daily missions a step opens.
- A name for each objective type. The game words objectives with
  `TID_QUEST_DESC_<type>` text templates and picks a variant in code, so the
  API gives `questType` as the number, and `text` only where a template fits
  (see Objective texts).
- Places that are no area, rift or dojo record (QuestLocCond of the PvP
  arenas and the social hub): the objective has no `questLocCond`.
- The vanity item behind `questVanityItemReward`. No table row has that id
  (in 14.4.0 the one value is `cos_mount_bird_01`), so the id is handed out
  as stored.

## Questlines in /api/quests

Kind `questline`, one record per row of `questlines.csv`
(`tools/extract/src/import/quests.ts`). Its steps are the quest steps of the
maps' quest scripts that carry that row's name, in map order, then script
order. A questline is released when it has an English name and steps in the
map of a released area, rift or dojo; this is the gate it always had (24 of
33 released in 14.4.0).

The import stores the steps in the rich form below (`QuestlineDetails` in
`packages/game-data/src/questline.ts`), because the map scripts, prefabs and
markers they come from are only in the game files. `GET /api/quests` gives
that form; `GET /api/entities/questline/:slug` gives the plain form it always
had, built from it (`legacyQuestline`): `{ area?, steps: [{ text,
objectives: string[], reward?: string }] }`, where `area` is the first
released area with a step and `reward` only shows the xp, resource,
skillUnlock and mount rewards it always showed. A version imported before
the rich form keeps its stored plain form on that endpoint and has no
`questlines` in `/api/quests` until it is imported again.

`GET /api/quests` answers `{ quests, questlines, maps }`. `questlines` are
`QuestlineItem`s (`key`, `slug`, `name`, `variant?`, `data`, `linked`) by
name. The filters work on both arrays: `?campaign=<slug>` keeps the
questlines of that campaign (`data.campaign` or a step place's campaign),
`?area=`, `?rift=` or `?dojo=` (one of them) the questlines with a step in
that place, `?version=` picks a live version. A filter that names no released
record answers 404 for the whole answer, two places 400; a released record
without questlines gives an empty `questlines`. `maps` also holds the map
pictures of every released area in `questlines`. Cached for 5 minutes.

`data` of a questline item:

| Field | Type | From |
| --- | --- | --- |
| `areas` | `EntityRef[]` | every released area, rift or dojo whose map holds a step |
| `campaign` | `EntityRef` | campaign of the first step place that has one |
| `steps` | `QuestlineStep[]` | the quest steps, map order then script order |

A step (`QuestlineStep`):

| Field | Type | From |
| --- | --- | --- |
| `key` | string | the text key (TID) of `text`, which is journalMsg, else activeMsg, else msg; `-2`, `-3` and on are added when a questline uses the same TID again, in step order, so a key is stable across imports of one game version |
| `place` | `QuestPlace` `{ area, campaign?, scene }` | the area, rift or dojo whose map script holds the step (its first released record when a map has several) |
| `text` | string | English text of `key`, with `<AMOUNT>` and `<RESOURCENAME>` filled from the step's resource objective |
| `objectives` | `QuestlineObjective[]` | the step's objectives |
| `reward` | `QuestlineReward` | the step's reward; absent when the script holds an empty one (a resource or xp reward of 0) |

An objective (`QuestlineObjective`): `type`, `text` (the one line the plain
form shows), `amount?`, `name?`, `markerId?`, `x?`, `y?`.

| `type` | `amount`, `name` | `markerId`, `x`, `y` |
| --- | --- | --- |
| `resource` | count and English resource name | `x`, `y` only when the script gives an `area`, which is `[x, y, size]` with the centre in tiles and a size of about the region's width in tiles (the size is not handed out); no marker |
| `meet`, `talk`, `unlock` | `name` of the character when the game has a text for its `pf_quest_<name>` prefab (`TID_QUEST_NPC_<NAME>`, else `TID_VISITOR_<NAME>_SHORT`) | `p<index>` of the prefab with that code, at its position |
| `encounter` | none | `e<code>` of the Chaos Fog encounter, at its marker |

`markerId` is an id of `data.map.markers` of the step place's record (and of
`GET /api/markers/:kind/:slug`), for `?marker=<id>`; `x`, `y` are in tiles
from the top left corner. A type that a later game version adds is handed out
as the script writes it, with `text` only.

A reward (`QuestlineReward`): `type`, `text`, `amount?`, `ref?`.

| `type` | `text` | `amount`, `ref` |
| --- | --- | --- |
| `xp` | "1000 XP" | XP |
| `resource` | "2 x Charged Damage Upgrade Core" | count; `ref` the gear or upgrade core record of that resource when there is one |
| `skillUnlock` | the weapon id as stored and the skill number, "SmartBow skill 2" (the line the plain form always showed) | none |
| `mount` | English name of the mount's gear row | none (mounts are no record) |
| `universalEnergy` | "50 x Universal energy" | amount |
| `cosmetic` | English name of the item (`TID_` and the id without `cos_`, any case) | none |
| `weaponUnlock` | English name of the weapon's `battle_kits.csv` row | none |
| `encounterUnlock` | "Chaos Fog 1", the encounter it opens | none |

Release gate: a step place, area or campaign whose record is hidden is left
out, and so is a reward whose `ref` is a hidden record (its line would name
it). The plain form of `/api/entities/questline` keeps its reward lines as
it always had them.

In 14.4.0 (scratch import): 33 questlines, 24 released, 86 steps, all with a
place; 101 objectives (resource 47, encounter 28, meet 23, talk 2, unlock
1); 54 with a `markerId` (every encounter, meet, talk and unlock objective),
each found in its place's `AreaMap.markers`; 47 resource objectives without
one, 10 of them with `x`, `y`; no text with a `<...>` placeholder left.

Not in the data, so not in the API:

- A play order of questlines. `questlines.csv` has only Name and TID; the map
  scripts hold steps per character and, in 11 maps, `mainQuestSteps`
  conditions of the main path that name no questline. So there is no `order`
  field, and `questlines` are sorted by name.
- A marker for a resource objective: the scripts give at most an area where
  the resource drops (its centre is `x`, `y`, its size is not handed out), and for 5 of those 10
  objectives also an outline (`areaPolygon`), which the API does not hand
  out.
- An English name for universal energy, for the quest characters that are no
  `pf_quest_<name>` prefab (interaction points, the spirit soldier) and for
  `pf_quest_spirit` and `pf_quest_engineer`, which have no text.
