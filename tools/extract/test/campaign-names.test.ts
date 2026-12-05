import { describe, expect, test } from "bun:test";

import type { AreaData, CampaignData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { area, entry, writeExtract } from "./import-fixtures";

/*
 * A made-up game with two campaigns. Campaign 1 plays in one world, so the
 * game's text of that world names it; campaign 2 mixes two worlds, so only
 * its number names it. Each has a copy of the area "Field".
 */

const openArea = (scene: string) => ({
	code: 1,
	height: 8,
	map: scene.toLowerCase(),
	scene,
	width: 8,
	worldX: 0,
	worldY: 0,
});

const built = buildImport(
	writeExtract({
		english: {
			TID_FIELD: "FIELD",
			TID_HILL: "HILL",
			TID_PORTAL_WORLD_TYPE_CAMPAIGN: "CAMPAIGN",
			TID_ROCK: "ROCK",
			TID_WORLD_MEADOWLAND: "MEADOW WORLD",
			TID_WORLD_ROCKLAND: "ROCK WORLD",
		},
		tables: {
			battle_scenes: [
				area("W01_FIELD", { TID: "TID_FIELD" }),
				area("c01_m01_Field", { TID: "TID_FIELD" }),
				area("c01_m02_Hill", { TID: "TID_HILL" }),
				area("c02_m01_Field", { TID: "TID_FIELD" }),
				area("c02_m02_Rock", { TID: "TID_ROCK", WorldType: "Rockland" }),
			],
			main_quest_step_quests: [entry("Quest1", { QuestLocCond: "W01_FIELD" })],
		},
		worlds: {
			"6": {
				campaignId: 1,
				code: 6,
				name: "Campaign 1",
				openAreas: [openArea("c01_m01_Field"), openArea("c01_m02_Hill")],
			},
			"7": {
				campaignId: 2,
				code: 7,
				name: "Campaign 2",
				openAreas: [openArea("c02_m01_Field"), openArea("c02_m02_Rock")],
			},
		},
	})
).entities;

const find = (kind: string, key: string): DraftEntity => {
	const entity = built.find((e) => e.kind === kind && e.key === key);
	if (!entity) {
		throw new Error(`no ${kind} ${key}`);
	}
	return entity;
};

describe("campaign names", () => {
	test("a campaign in one world takes that world's name from the texts", () => {
		const campaign = find("campaign", "campaign_1");
		expect(campaign.name).toBe("Meadow World");
		expect(campaign.nameKey).toBe("TID_WORLD_MEADOWLAND");
		expect((campaign.data as CampaignData).number).toBe(1);
		expect((campaign.data as CampaignData).kindLabel).toBe("Campaign");
	});

	test("a campaign of mixed worlds falls back to its number", () => {
		const campaign = find("campaign", "campaign_2");
		expect(campaign.name).toBe("Campaign 2");
		expect(campaign.nameKey).toBeUndefined();
		expect((campaign.data as CampaignData).number).toBe(2);
	});

	test("campaign slugs stay campaign-N, and the old name stays searchable", () => {
		expect(find("campaign", "campaign_1").slug).toBe("campaign-1");
		expect(find("campaign", "campaign_2").slug).toBe("campaign-2");
		expect(find("campaign", "campaign_1").searchText).toContain("campaign 1");
	});

	test("an area copy is labelled with its campaign's name, its slug unchanged", () => {
		const copy = find("area", "c01_m01_Field");
		expect(copy.variant).toBe("Meadow World Campaign");
		expect(copy.slug).toBe("field-campaign-1");
		expect(copy.searchText).toContain("campaign 1");
		expect((copy.data as AreaData).campaign).toEqual({
			key: "campaign_1",
			kind: "campaign",
		});
	});

	test("an area of a campaign without a name keeps the number label", () => {
		const copy = find("area", "c02_m01_Field");
		expect(copy.variant).toBe("Campaign 2");
		expect(copy.slug).toBe("field-campaign-2");
	});

	test("the expedition area and an area with a unique name get no label", () => {
		expect(find("area", "W01_FIELD").variant).toBeUndefined();
		expect(find("area", "W01_FIELD").slug).toBe("field");
		expect(find("area", "c01_m02_Hill").variant).toBeUndefined();
		expect(find("area", "c01_m02_Hill").slug).toBe("hill");
	});
});
