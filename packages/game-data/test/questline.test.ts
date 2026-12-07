import { describe, expect, test } from "bun:test";

import type { EntityRef, QuestlineData } from "../src/entity";
import {
	isQuestlineDetails,
	legacyQuestline,
	type QuestlineDetails,
} from "../src/questline";

/* The plain questline form that GET /api/entities/questline has always given. */

const HIDDEN: EntityRef = { key: "hidden_cave", kind: "area" };
const FIELD: EntityRef = { key: "field", kind: "area" };
const place = { area: FIELD, scene: "field" };

const rich: QuestlineDetails = {
	areas: [HIDDEN, FIELD],
	campaign: { key: "campaign_1", kind: "campaign" },
	steps: [
		{
			key: "TID_A",
			objectives: [
				{
					amount: 3,
					name: "Berry",
					text: "3 x Berry",
					type: "resource",
					x: 1,
					y: 2,
				},
			],
			place,
			reward: {
				amount: 2,
				ref: { key: "Core", kind: "upgradeCore" },
				text: "2 x Core",
				type: "resource",
			},
			text: "Collect 3 Berry",
		},
		{
			key: "TID_B",
			objectives: [
				{ markerId: "e4", text: "Clear Chaos Fog 4", type: "encounter" },
			],
			place,
			reward: {
				amount: 50,
				text: "50 x Universal energy",
				type: "universalEnergy",
			},
			text: "Clear the fog",
		},
		{
			key: "TID_C",
			objectives: [
				{ markerId: "p1", name: "Tikku", text: "Meet tikku", type: "meet" },
			],
			reward: { text: "Smart bow skill 2", type: "skillUnlock" },
			text: "Meet Tikku",
		},
	],
};

const released = (ref: EntityRef): boolean => ref.key !== HIDDEN.key;

describe("legacyQuestline", () => {
	test("gives exactly the old shape: area, then steps of objectives, reward, text", () => {
		expect(JSON.stringify(legacyQuestline(rich, released))).toBe(
			JSON.stringify({
				area: FIELD,
				steps: [
					{
						objectives: ["3 x Berry"],
						reward: "2 x Core",
						text: "Collect 3 Berry",
					},
					{ objectives: ["Clear Chaos Fog 4"], text: "Clear the fog" },
					{
						objectives: ["Meet tikku"],
						reward: "Smart bow skill 2",
						text: "Meet Tikku",
					},
				],
			})
		);
	});

	test("only the reward types the plain form always had are shown", () => {
		const plain = legacyQuestline(rich, released);
		expect(plain.steps.map((step) => step.reward)).toEqual([
			"2 x Core",
			undefined,
			"Smart bow skill 2",
		]);
	});

	test("no released area gives no area", () => {
		expect(legacyQuestline(rich, () => false).area).toBeUndefined();
	});

	test("data of a version imported before the rich form passes as is", () => {
		const old: QuestlineData = {
			area: FIELD,
			steps: [{ objectives: ["1 x Berry"], reward: "100 XP", text: "Go" }],
		};
		expect(isQuestlineDetails(old)).toBe(false);
		expect(legacyQuestline(old, released)).toBe(old);
	});
});
