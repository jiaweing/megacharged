import { describe, expect, test } from "bun:test";
import type { StoryQuestStep } from "@mocodb/game-data/story-quest";

import { chatText, stepJobs } from "./story-quest";

const place = (key: string) => ({
	area: { key, kind: "area" as const },
	scene: key.toLowerCase(),
});

describe("chatText", () => {
	test("draws known emoji tags and drops unknown ones", () => {
		expect(chatText("U LOOK SO COOL <i:emoji_fire>\nur one of us!!")).toBe(
			"U LOOK SO COOL 🔥\nur one of us!!"
		);
		expect(
			chatText("approved <i:emoji_sweat_smile><i:emoji_sweat_smile>")
		).toBe("approved 😅😅");
		expect(chatText("new look <i:emoji_not_known_yet>\nnice")).toBe(
			"new look\nnice"
		);
	});

	test("keeps text that only looks like a tag", () => {
		expect(chatText("certified stylish!! <3")).toBe("certified stylish!! <3");
	});
});

describe("stepJobs", () => {
	test("lists each place once per role and adds up the XP", () => {
		const step: StoryQuestStep = {
			key: "Intro_3",
			quests: [
				{ key: "a", questLocCond: place("TOWN"), questXpReward: 2000 },
				{ key: "b", questLocCond: place("TOWN"), questXpReward: 3000 },
				{
					key: "c",
					questMapReward: place("TOWN"),
					text: "Find <i:emoji_fire>",
				},
			],
			unlockDailyMissionsFor: place("SHRINE"),
		};
		expect(stepJobs(step)).toEqual({
			places: [
				{ ref: { key: "TOWN", kind: "area" }, role: "go" },
				{ ref: { key: "TOWN", kind: "area" }, role: "unlock" },
				{ ref: { key: "SHRINE", kind: "area" }, role: "daily" },
			],
			texts: ["Find 🔥"],
			xp: 5000,
		});
	});

	test("a step that only talks has nothing to do", () => {
		expect(stepJobs({ key: "Intro_1", quests: [] })).toEqual({
			places: [],
			texts: [],
			xp: 0,
		});
	});
});
