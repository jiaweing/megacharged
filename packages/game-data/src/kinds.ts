export const ENTITY_KINDS = [
	"campaign",
	"world",
	"area",
	"rift",
	"monster",
	"boss",
	"weapon",
	"gadget",
	"passive",
	"upgradeCore",
	"questline",
	"event",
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
	event: { label: "Event", path: "events", plural: "Events" },
	gadget: { label: "Gadget", path: "gadgets", plural: "Gadgets" },
	monster: { label: "Monster", path: "monsters", plural: "Monsters" },
	passive: { label: "Passive", path: "passives", plural: "Passives" },
	questline: { label: "Questline", path: "quests", plural: "Questlines" },
	rift: { label: "Rift", path: "rifts", plural: "Rifts" },
	upgradeCore: {
		label: "Upgrade Core",
		path: "upgrade-cores",
		plural: "Upgrade Cores",
	},
	weapon: { label: "Weapon", path: "weapons", plural: "Weapons" },
	world: { label: "World", path: "worlds", plural: "Worlds" },
};

export const isEntityKind = (value: string): value is EntityKind =>
	(ENTITY_KINDS as readonly string[]).includes(value);

export const kindFromPath = (path: string): EntityKind | undefined =>
	ENTITY_KINDS.find((kind) => KIND_INFO[kind].path === path);
