/**
 * Other names of the database lists in the address. A list's address is its
 * path in KIND_INFO (packages/game-data/src/kinds.ts), such as /db/bosses, but
 * people type or share the name they read: the singular (/db/boss/big-red) or
 * the list's title (/db/questlines, whose path is /db/quests). Each of these
 * lands on the real list or record with a permanent redirect (308) instead of
 * "not found". kind-aliases.test.ts checks every target is a real path and
 * every kind's names are covered.
 */
export const KIND_ALIASES: Readonly<Record<string, string>> = {
	area: "areas",
	boss: "bosses",
	campaign: "campaigns",
	dojo: "dojos",
	emote: "emotes",
	event: "events",
	friendly: "friendlies",
	gadget: "gadgets",
	landmark: "landmarks",
	material: "materials",
	monster: "monsters",
	mutation: "mutations",
	outfit: "outfits",
	passive: "passives",
	quest: "quests",
	questline: "quests",
	questlines: "quests",
	ride: "rides",
	rift: "rifts",
	"story-quest": "story-quests",
	title: "titles",
	"upgrade-core": "upgrade-cores",
	weapon: "weapons",
	"weapon-skin": "weapon-skins",
	world: "worlds",
};

/** The redirects next.config.ts serves for the other names: the list and its records. */
export const kindAliasRedirects = () =>
	Object.entries(KIND_ALIASES).flatMap(([alias, path]) => [
		{ destination: `/db/${path}`, permanent: true, source: `/db/${alias}` },
		{
			destination: `/db/${path}/:slug`,
			permanent: true,
			source: `/db/${alias}/:slug`,
		},
	]);

/**
 * The map moved to the home page. The redirect keeps the query string, so an
 * old shared /map?a=temples-edge link opens that same map. It stays temporary
 * (307) because the live box health check expects 307 from /map.
 */
export const movedPageRedirects = () => [
	{ destination: "/", permanent: false, source: "/map" },
	// ne.co was filed as an event (its own SO CUTE event text) until the
	// friendlies came in on 12 Dec 2026; it is a friendly cat.
	{
		destination: "/db/friendlies/neco",
		permanent: true,
		source: "/db/events/neco",
	},
];
