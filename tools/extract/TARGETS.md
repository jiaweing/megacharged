# Targets

The goals a run of a rift or dojo is measured against, as the 14.4.0 game
files set them. The import writes them on the record as `data.targets`
(`packages/game-data/src/targets.ts`; built in `src/import/targets.ts`), so
they pass the release gate with their record and their changes show in the
record's History and on `/patches` like any other field. Every value is the
number in the column named below; nothing is computed or rounded.

| Measure | Table and column | Meaning |
| --- | --- | --- |
| Score goal | `battle_scenes.ScoreTreshold1` to `ScoreTreshold5` (the game's spelling) | Points to reach in one run, goal 1 the lowest. Set on the score hunts (`GameMode` ScoreHunt, ScavengerHunt, Extraction); empty or 0 is no goal. |
| Time goal | `achievements.TargetTime` | Seconds within which a dojo must be cleared for a weapon mastery reward (TID_POPOVER_MASTERY_DOJO_GOAL_TIME, "Complete the Dojo Challenge within the time limit to earn this reward."). |

A time goal row is named `Mastery<kit>Dojo<N>_<M>` and its
`BattleKitCondition` is a `battle_kits` row. The dojo it is about is the N-th
entry of `parameters.dungeons` in the "MASTERY - WEAPON DOJO" event file
(`events/<name>.json`) whose `parameters.battleKit` is that kit. Both are game
ids: the table number times 100000 plus the row's `_instanceId` (67 is
`battle_kits`, 109 `battle_scenes`). Goals are numbered in `OrderNumber`
order; the weapon's name is the kit's `TID`. The run's time limit stays the
scene's `TimeInSeconds`.

Checked by hand in the 14.4.0 tables:

- Ceremonial Square (rift, `battle_scenes` W01_SH_SQUARE, ScoreHunt):
  `ScoreTreshold1` 500, `ScoreTreshold2` 700, `ScoreTreshold3` 900,
  `TimeInSeconds` 180.
- Molten Score (rift, W03_SH_MOLTEN_SCORE, Kuza Cat world): `ScoreTreshold1`
  to `ScoreTreshold5` 400, 600, 800, 1000, 1200, `TimeInSeconds` 180.
- Jax Beat (dojo, W00_DG_DOJO_TECHNOFISTS0): event 1470 "MASTERY - WEAPON
  DOJO - S1 - TECHNO FISTS" has `battleKit` 6700002 (`battle_kits` row 2,
  TechnoFists, TID_TECHNO_FISTS "TECHNO FISTS") and `dungeons[0].map`
  10900357 (`battle_scenes` row 357, W00_DG_DOJO_TECHNOFISTS0);
  `achievements` MasteryTechnoFistsDojo1_2 has `TargetTime` 80 and
  MasteryTechnoFistsDojo1_3 `TargetTime` 60; the scene's `TimeInSeconds` is
  120.

In 14.4.0: 20 `battle_scenes` rows have score goals (7 released rifts), and
96 achievement rows give two time goals to each of the 48 dojos of the 16
mastery events (44 released dojos). Areas, worlds, campaigns, monsters and
quests have no target in the data, so they get no board.

Community runs: the rift and dojo pages and `/leaderboards` link out to the
mo.co categories on speedrun.com (`packages/game-data/src/speedrun.ts`), in a
new tab, with the credit "Run data: speedrun.com, CC BY-NC". Their run data is
never fetched, copied, stored or cached; the links are checked on demand only
with `bun run check-links` in `packages/game-data`.
