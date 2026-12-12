import {
	GameChangeModel,
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
} from "@mocodb/db/models/game.model";
import { computeChanges } from "@mocodb/game-data/changes";
import type {
	AreaData,
	CreatureData,
	EntityData,
	EntityRef,
	MarkerLayer,
	Stat,
} from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import type { GameEntityRecord, KindCounts } from "@mocodb/game-data/records";
import { slugify } from "@mocodb/game-data/text";

/*
 * Hand-written records for the release gate tests. Nothing here comes from the
 * game: the names are made up, and every unreleased record carries HIDDEN_WORD
 * in its name, key, slug and text so a leak shows up in any response body.
 */

export const OLD_VERSION = "1.0.0";
export const NEW_VERSION = "1.1.0";
export const HIDDEN_WORD = "zzsecret";

export const RELEASED_MAP_PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);
const HIDDEN_MAP_PNG = new Uint8Array([137, 80, 78, 71, 9, 9, 9, 9]);

const ref = (kind: EntityKind, key: string): EntityRef => ({ key, kind });

const MEADOW = ref("area", "open_meadow");
const VAULT = ref("area", `${HIDDEN_WORD}_vault`);
const GRUB = ref("monster", "meadow_grub");
const WARDEN = ref("boss", `${HIDDEN_WORD}_warden`);
const HIDDEN_CAMPAIGN = ref("campaign", `${HIDDEN_WORD}_campaign`);
/** Never seeded, so it is not released: a zone about it must not leave the API. */
const HIDDEN_QUESTLINE = ref("questline", `${HIDDEN_WORD}_questline`);

const LEGEND: Record<MarkerLayer, string> = {
	boss: "Boss",
	campaignBoss: "Campaign boss",
	chaosFog: "Chaos fog",
	event: "Event",
	friendly: "Friendly",
	monster: "Monster",
	poi: "Point of interest",
};

export const areaData = (scene: string, campaign?: EntityRef): AreaData => ({
	campaign,
	map: {
		height: 4,
		legend: LEGEND,
		markers: [
			{
				id: "z0",
				label: "Meadow Grub",
				layer: "monster",
				ref: GRUB,
				stats: [],
				x: 1,
				y: 1,
				zone: "grub_zone",
			},
			{
				id: "z1",
				label: `${HIDDEN_WORD} warden`,
				layer: "boss",
				ref: WARDEN,
				stats: [],
				x: 2,
				y: 2,
				zone: `${HIDDEN_WORD}_zone`,
			},
			{
				id: "z2",
				label: "Meadow Grub",
				layer: "monster",
				ref: GRUB,
				stats: [],
				unplaced: true,
				x: 0.5,
				y: 0.5,
				zone: "grub_key_zone",
			},
		],
		tilePixels: 8,
		width: 4,
		zones: [
			{
				center: { x: 1, y: 1 },
				id: "fog1",
				kind: "chaosFog",
				label: "Chaos Fog 1",
				marker: "e1",
				rings: [[0, 0, 2, 0, 2, 2, 0, 2]],
				room: 1,
				rule: {
					message: "Follow the main quest first",
					unblockedBy: [2, 3, 0],
				},
				source: "map script.encounters.encArea, areaDiagonals",
				stats: [
					{
						label: "Energy cost",
						source: "map script.encounters.energyCost",
						value: 5,
					},
				],
				tiles: 4,
			},
			{
				center: { x: 3, y: 3 },
				circle: { radius: 1, x: 3, y: 3 },
				id: "quest0",
				kind: "questArea",
				label: `${HIDDEN_WORD} quest`,
				ref: HIDDEN_QUESTLINE,
				rings: [],
				room: 1,
				source: "map script quests.objectives.area (centre x, y and width)",
				stats: [],
				tiles: 3.14,
			},
		],
	},
	scene,
	sceneType: "area",
});

const grubData: CreatureData = {
	spawns: [
		{ area: MEADOW, encounter: false, placements: 1, zone: "grub_zone" },
		{
			area: VAULT,
			encounter: false,
			placements: 3,
			zone: `${HIDDEN_WORD}_zone`,
		},
	],
	variants: [],
};

interface Seed {
	data?: EntityData;
	/** Content hash; the same value in both versions means "unchanged". */
	hash?: string;
	key: string;
	kind: EntityKind;
	name: string;
	refs?: EntityRef[];
	released: boolean;
	stats?: Stat[];
	/** Tells this record apart from another with the same name. */
	variant?: string;
	version: string;
}

const record = (seed: Seed): GameEntityRecord => {
	const description = `${seed.name} description`;
	const shownAs = seed.variant ? `${seed.name} ${seed.variant}` : seed.name;
	return {
		contentHash: seed.hash ?? seed.key,
		data: seed.data ?? { areas: [] },
		description,
		firstSeenVersion: seed.version,
		gameVersion: seed.version,
		key: seed.key,
		kind: seed.kind,
		lastSeenVersion: seed.version,
		name: seed.name,
		refs: seed.refs ?? [],
		released: seed.released,
		releaseRule: seed.released ? "fixture: released" : "hidden: fixture",
		searchText: `${shownAs} ${seed.key} ${description}`.toLowerCase(),
		slug: slugify(shownAs),
		stats: seed.stats ?? [],
		variant: seed.variant,
	};
};

export const shown = (
	version: string,
	kind: EntityKind,
	key: string,
	name: string,
	extra: Partial<Seed> = {}
): GameEntityRecord =>
	record({ key, kind, name, released: true, version, ...extra });

/** An unreleased record; its name, key and slug all carry HIDDEN_WORD. */
const hidden = (
	version: string,
	kind: EntityKind,
	key: string,
	name: string,
	extra: Partial<Seed> = {}
): GameEntityRecord =>
	record({
		key,
		kind,
		name: `${HIDDEN_WORD} ${name}`,
		released: false,
		version,
		...extra,
	});

const meadow = (version: string): GameEntityRecord =>
	shown(version, "area", MEADOW.key, "Open Meadow", {
		data: areaData("open_meadow", HIDDEN_CAMPAIGN),
		refs: [GRUB, WARDEN],
	});

const grub = (version: string): GameEntityRecord =>
	shown(version, "monster", GRUB.key, "Meadow Grub", {
		data: grubData,
		refs: [MEADOW, VAULT],
	});

export const OLD_RECORDS: GameEntityRecord[] = [
	meadow(OLD_VERSION),
	grub(OLD_VERSION),
	shown(OLD_VERSION, "weapon", "plain_blade", "Plain Blade", {
		hash: "blade-v1",
		stats: [{ label: "Damage", source: "weapons.Damage", value: 10 }],
	}),
	shown(OLD_VERSION, "passive", "old_charm", "Old Charm"),
	shown(OLD_VERSION, "upgradeCore", "faded_ring", "Faded Ring"),
	hidden(OLD_VERSION, "gadget", "late_gadget", "gadget"),
];

export const NEW_RECORDS: GameEntityRecord[] = [
	meadow(NEW_VERSION),
	grub(NEW_VERSION),
	shown(NEW_VERSION, "weapon", "plain_blade", "Plain Blade", {
		hash: "blade-v2",
		stats: [{ label: "Damage", source: "weapons.Damage", value: 12 }],
	}),
	shown(NEW_VERSION, "gadget", "late_gadget", "Late Gadget"),
	hidden(NEW_VERSION, "area", VAULT.key, "vault", {
		data: areaData(`${HIDDEN_WORD}_vault`),
		refs: [WARDEN],
	}),
	hidden(NEW_VERSION, "boss", WARDEN.key, "warden", { refs: [VAULT] }),
	hidden(NEW_VERSION, "campaign", HIDDEN_CAMPAIGN.key, "campaign"),
	hidden(NEW_VERSION, "weapon", `${HIDDEN_WORD}_cannon`, "cannon"),
	hidden(NEW_VERSION, "upgradeCore", "faded_ring", "faded ring"),
];

const countBy = (records: GameEntityRecord[]): KindCounts => {
	const counts: KindCounts = {};
	for (const { kind } of records) {
		counts[kind] = (counts[kind] ?? 0) + 1;
	}
	return counts;
};

export const versionRow = (
	gameVersion: string,
	records: GameEntityRecord[]
) => ({
	contentVersion: `${gameVersion}.1`,
	counts: countBy(records),
	gameVersion,
	importedAt: new Date("2026-01-01T00:00:00Z"),
	releasedCounts: countBy(records.filter((item) => item.released)),
});

/**
 * Writes the change records of each version against the one before it (the
 * list is oldest first), computed as the importer does.
 */
export async function seedChanges(
	versions: readonly [string, GameEntityRecord[]][]
): Promise<void> {
	await GameChangeModel.init();
	const changes = versions.slice(1).flatMap(([gameVersion, records], index) => {
		const [previousVersion, previous] = versions[index] ?? ["", []];
		return computeChanges(
			{ gameVersion, records },
			{ gameVersion: previousVersion, records: previous }
		);
	});
	if (changes.length > 0) {
		await GameChangeModel.insertMany(changes);
	}
}

/** Writes both fixture versions into the connected (throwaway) database. */
export async function seedGameFixtures(): Promise<void> {
	await Promise.all([
		GameEntityModel.init(),
		GameVersionModel.init(),
		MapImageModel.init(),
	]);
	await GameEntityModel.insertMany([...OLD_RECORDS, ...NEW_RECORDS]);
	await GameVersionModel.insertMany([
		versionRow(OLD_VERSION, OLD_RECORDS),
		versionRow(NEW_VERSION, NEW_RECORDS),
	]);
	await seedChanges([
		[OLD_VERSION, OLD_RECORDS],
		[NEW_VERSION, NEW_RECORDS],
	]);
	await MapImageModel.insertMany([
		{
			gameVersion: NEW_VERSION,
			png: Buffer.from(RELEASED_MAP_PNG),
			scene: "open_meadow",
		},
		{
			gameVersion: NEW_VERSION,
			png: Buffer.from(HIDDEN_MAP_PNG),
			scene: `${HIDDEN_WORD}_vault`,
		},
	]);
}
