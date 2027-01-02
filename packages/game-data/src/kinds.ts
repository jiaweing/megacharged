export const ENTITY_KINDS = [
	"campaign",
	"world",
	"area",
	"rift",
	"dojo",
	"landmark",
	"monster",
	"boss",
	"weapon",
	"gadget",
	"passive",
	"upgradeCore",
	"mutation",
	"weaponSkin",
	"outfit",
	"ride",
	"emote",
	"title",
	"questline",
	"storyQuest",
	"event",
	"friendly",
	"material",
] as const;

export type EntityKind = (typeof ENTITY_KINDS)[number];

export interface KindInfo {
	/** Singular label shown on pages. */
	label: string;
	/** URL segment of the database pages for this kind. */
	path: string;
	/** Plural label for lists and navigation. */
	plural: string;
}

export const KIND_INFO: Record<EntityKind, KindInfo> = {
	area: { label: "Area", path: "areas", plural: "Areas" },
	boss: { label: "Boss", path: "bosses", plural: "Bosses" },
	campaign: { label: "Campaign", path: "campaigns", plural: "Campaigns" },
	dojo: { label: "Dojo", path: "dojos", plural: "Dojos" },
	emote: { label: "Emote", path: "emotes", plural: "Emotes" },
	event: { label: "Event", path: "events", plural: "Events" },
	friendly: { label: "Friendly", path: "friendlies", plural: "Friendlies" },
	gadget: { label: "Gadget", path: "gadgets", plural: "Gadgets" },
	landmark: { label: "Landmark", path: "landmarks", plural: "Landmarks" },
	material: { label: "Material", path: "materials", plural: "Materials" },
	monster: { label: "Monster", path: "monsters", plural: "Monsters" },
	mutation: { label: "Mutation", path: "mutations", plural: "Mutations" },
	outfit: { label: "Outfit", path: "outfits", plural: "Outfits" },
	passive: { label: "Passive", path: "passives", plural: "Passives" },
	questline: { label: "Questline", path: "quests", plural: "Questlines" },
	ride: { label: "Ride", path: "rides", plural: "Rides" },
	rift: { label: "Rift", path: "rifts", plural: "Rifts" },
	storyQuest: {
		label: "Story Quest",
		path: "story-quests",
		plural: "Story Quests",
	},
	title: { label: "Title", path: "titles", plural: "Titles" },
	upgradeCore: {
		label: "Upgrade Core",
		path: "upgrade-cores",
		plural: "Upgrade Cores",
	},
	weapon: { label: "Weapon", path: "weapons", plural: "Weapons" },
	weaponSkin: {
		label: "Weapon Skin",
		path: "weapon-skins",
		plural: "Weapon Skins",
	},
	world: { label: "World", path: "worlds", plural: "Worlds" },
};

export const isEntityKind = (value: string): value is EntityKind =>
	(ENTITY_KINDS as readonly string[]).includes(value);

export const kindFromPath = (path: string): EntityKind | undefined =>
	ENTITY_KINDS.find((kind) => KIND_INFO[kind].path === path);

/**
 * Kinds built from the rows of battle_scenes.csv: open world areas, rifts and
 * dojos. They have a map, spawns and a cover; tools/extract
 * src/import/scene-kind.ts decides which kind a row gets.
 */
export const SCENE_KINDS = [
	"area",
	"rift",
	"dojo",
] as const satisfies readonly EntityKind[];

export type SceneKind = (typeof SCENE_KINDS)[number];

export const isSceneKind = (value: string): value is SceneKind =>
	(SCENE_KINDS as readonly string[]).includes(value);

/**
 * Identity of a record across game versions, used for first and last seen,
 * the patch diff and hold mode. A scene keeps its battle_scenes row name when
 * the import moves it to another scene kind (rifts split into rifts and dojos
 * in 14.4.0), so the scene kinds share one identity space; every other kind
 * is told apart by kind and key.
 */
export const lineageId = (ref: { key: string; kind: string }): string =>
	`${isSceneKind(ref.kind) ? "scene" : ref.kind}:${ref.key}`;
