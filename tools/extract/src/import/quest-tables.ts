/**
 * The tables of the main quest chain. They stand alone so that the scene
 * rules, the story quests and the cosmetics can read them in any import
 * order (story-quests.ts and scene-release.ts need each other's modules).
 */
export const MAIN_QUESTS = "csv_logic/main_quests";
export const MAIN_QUEST_STEPS = "csv_logic/main_quest_steps";
export const MAIN_QUEST_STEP_QUESTS = "csv_logic/main_quest_step_quests";
