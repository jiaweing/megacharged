import type { EntityDetail } from "./api";
import type {
	CampaignData,
	CosmeticData,
	CosmeticSource,
	CreatureData,
	EntityRef,
	EventData,
	LandmarkData,
	MaterialData,
	MutationData,
	ResolvedRef,
	RiftData,
	Stat,
	WeaponSkinData,
} from "./entity";
import { type EntityKind, KIND_INFO } from "./kinds";
import { CREATOR, entityHref, kindHref, SITE_ORIGIN, SOURCE_URL } from "./site";
import { timeLimitLabel } from "./text";

/**
 * Search titles, descriptions and structured data (JSON-LD) of the record
 * pages. Every fact comes from the record as the API gives it; a fact the
 * record does not have is left out, never guessed. Pure, so it is tested
 * against every live record.
 */

/** The site's name in titles and structured data. */
export const SITE_NAME = "Megacharged";

/** Search engines show about this many characters of a description. */
export const DESCRIPTION_LIMIT = 160;

/** How many names a list in a description gives before "and N more". */
const NAMES_SHOWN = 3;

/** The record's name with the variant that tells it apart: "Mass Invasion, Tier 2". */
export const recordName = (record: { name: string; variant?: string }) =>
	record.variant ? `${record.name}, ${record.variant}` : record.name;

/** Page title of a record, before the site name: "Mass Invasion, Tier 2 (Rift)". */
export const recordTitle = (record: {
	kind: EntityKind;
	name: string;
	variant?: string;
}) => `${recordName(record)} (${KIND_INFO[record.kind].label})`;

const VOWEL_START = /^[aeiou]/i;

/** "a boss", "an area": a word after its article, in lower case. */
export const withArticle = (word: string) =>
	`${VOWEL_START.test(word) ? "an" : "a"} ${word.toLowerCase()}`;

const number = (value: number) => value.toLocaleString("en-US");

/** "A", "A and B", "A, B and C", "A, B, C and 4 more". */
export const nameList = (names: readonly string[], shown = NAMES_SHOWN) => {
	if (names.length <= 1) {
		return names[0] ?? "";
	}
	if (names.length <= shown) {
		return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
	}
	return `${names.slice(0, shown).join(", ")} and ${number(names.length - shown)} more`;
};

/** Names of the released records behind refs, each name once, in order. */
const linkedNames = (
	record: Pick<EntityDetail, "linked">,
	refs: readonly EntityRef[]
): string[] => {
	const names = refs
		.map((ref) => record.linked[`${ref.kind}:${ref.key}`]?.name)
		.filter((name): name is string => Boolean(name));
	return [...new Set(names)];
};

/** Names of the linked records of some kinds, each name once. */
const linkedOfKind = (
	record: Pick<EntityDetail, "linked">,
	kinds: readonly EntityKind[]
): string[] => [
	...new Set(
		Object.values(record.linked)
			.filter((ref: ResolvedRef) => kinds.includes(ref.kind))
			.map((ref) => ref.name)
	),
];

const statValue = (stats: readonly Stat[], label: string) =>
	stats.find((stat) => stat.label === label)?.value;

const numberStat = (stats: readonly Stat[], label: string) => {
	const value = statValue(stats, label);
	return typeof value === "number" ? value : undefined;
};

const MS_PER_SECOND = 1000;
const PERMILLE_PER_PERCENT = 10;
const MS_SUFFIX = / ms$/i;
const PERMILLE_SUFFIX = / permille$/i;

/**
 * One gear stat as words: "damage 281", "cooldown 14 s", "health buff 30%".
 * The game counts some stats in milliseconds or per mille; the words say
 * seconds and percent. Returns undefined for a stat that is not a number.
 */
export const statPhrase = (stat: Stat): string | undefined => {
	if (typeof stat.value !== "number") {
		return;
	}
	const label = stat.label.toLowerCase();
	if (MS_SUFFIX.test(label)) {
		return `${label.replace(MS_SUFFIX, "")} ${number(stat.value / MS_PER_SECOND)} s`;
	}
	if (PERMILLE_SUFFIX.test(label)) {
		return `${label.replace(PERMILLE_SUFFIX, "")} ${number(stat.value / PERMILLE_PER_PERCENT)}%`;
	}
	return `${label} ${number(stat.value)}`;
};

/** Gear stats that say how to read the others, not what the gear does. */
const GEAR_SKIPPED = new Set(["Estimated xp level", "Rarity", "Scale"]);

/** A sentence, or ways to say it from longest to shortest; undefined for none. */
export type SentenceChoice = string | readonly string[] | undefined;

/**
 * Joins sentences up to the limit. The first always stays; for a later one
 * the longest way that fits is taken, and when none fits it is left out and
 * the ones after it still get a try.
 */
export const fitSentences = (
	sentences: readonly SentenceChoice[],
	limit = DESCRIPTION_LIMIT
): string => {
	const ways = sentences
		.map((choice) => (typeof choice === "string" ? [choice] : (choice ?? [])))
		.filter((choice) => choice.length > 0);
	const [first = [""], ...rest] = ways;
	let text = first[0] ?? "";
	for (const choice of rest) {
		const fits = choice.find(
			(option) => text.length + 1 + option.length <= limit
		);
		if (fits) {
			text = `${text} ${fits}`;
		}
	}
	return text;
};

/** "<lead>A, B, C and 4 more.", then with two names, then with one; undefined when empty. */
const listSentence = (
	lead: string,
	names: readonly string[]
): SentenceChoice =>
	names.length === 0
		? undefined
		: [
				...new Set(
					Array.from(
						{ length: Math.min(NAMES_SHOWN, names.length) },
						(_, index) => NAMES_SHOWN - index
					).map((shown) => `${lead}${nameList(names, shown)}.`)
				),
			];

const SENTENCE_END = /[.!?]$/;
const SENTENCE_BREAK = /(?<=[.!?])\s+/;
const LEADING_ARTICLE = /^an? /;
const CAPITALISED_WORD = /^[A-Z][a-z]/;

const sentence = (text: string) => {
	const trimmed = text.trim();
	return SENTENCE_END.test(trimmed) ? trimmed : `${trimmed}.`;
};

/** "Bosses: A and B." / "Boss: A." for a list of names; undefined when empty. */
const namesSentence = (one: string, many: string, names: string[]) =>
	listSentence(`${names.length === 1 ? one : many}: `, names);

type Describer = (record: EntityDetail) => SentenceChoice[];

const creature: Describer = (record) => {
	const data = record.data as Partial<CreatureData & EventData>;
	const health = numberStat(record.stats, "Health");
	const places = linkedNames(
		record,
		(data.spawns ?? []).map((spawn) => spawn.area)
	);
	const label = CREATURE_LABELS[record.kind] ?? KIND_INFO[record.kind].label;
	return [
		`${record.name} is ${withArticle(label)} in mo.co${health === undefined ? "" : ` with ${number(health)} health`}.`,
		record.kind === "friendly" && record.description
			? sentence(record.description)
			: undefined,
		listSentence("Found in ", places),
		listSentence("Drops ", linkedNames(record, data.drops ?? [])),
		gearLike(record.stats, ["Health"]),
	];
};

/** How a creature page names its kind when the kind label alone reads oddly. */
const CREATURE_LABELS: Partial<Record<EntityKind, string>> = {
	event: "event enemy",
	friendly: "friendly character",
};

/** "Soldier Mask is a rare material in mo.co, dropped by Plump Spirit." */
const material: Describer = (record) => {
	const data = record.data as Partial<MaterialData>;
	const rarity = record.stats.find((stat) => stat.label === "Rarity")?.value;
	const what =
		typeof rarity === "string" && rarity !== "None"
			? `${withArticle(rarity.toLowerCase())} material`
			: "a material";
	return [
		`${record.name} is ${what} in mo.co.`,
		listSentence("Dropped by ", linkedNames(record, data.droppedBy ?? [])),
	];
};

/** The time and player count of a rift or dojo: "a 3 min rift for up to 3 players". */
const runShape = (record: EntityDetail, data: Partial<RiftData>) => {
	const limit = timeLimitLabel(data.timeInSeconds);
	// "Boss Beat, 2 min" already says its time.
	const time = limit && !record.variant?.includes(limit) ? limit : undefined;
	const { label } = KIND_INFO[record.kind];
	const what = time
		? `${withArticle(time)} ${label.toLowerCase()}`
		: withArticle(label);
	if (data.playerCount === 1) {
		return `a solo ${what.replace(LEADING_ARTICLE, "")}`;
	}
	return data.playerCount
		? `${what} for up to ${number(data.playerCount)} players`
		: what;
};

/** The game's own world names; MocoGym is the dojos' training ground, not a world players visit. */
const visibleWorld = (worldType: string | undefined) =>
	worldType && worldType !== "MocoGym" ? worldType : undefined;

const rift: Describer = (record) => {
	const data = record.data as Partial<RiftData>;
	const world = visibleWorld(data.worldType);
	const difficulty = data.oneButtonDifficulty;
	return [
		`${recordName(record)} is ${runShape(record, data)} in mo.co${world ? `, in the ${world} world` : ""}.`,
		namesSentence("Boss", "Bosses", linkedNames(record, data.bosses ?? [])),
		namesSentence(
			"Monster",
			"Monsters",
			linkedNames(record, data.monsters ?? [])
		),
		data.dungeonWinCondition === "KillAllMonsters"
			? "Win by defeating every monster."
			: undefined,
		difficulty && difficulty > 0 ? `Difficulty tier ${difficulty}.` : undefined,
	];
};

const area: Describer = (record) => {
	const data = record.data as Partial<RiftData>;
	const world = visibleWorld(data.worldType);
	const players = data.playerCount ?? numberStat(record.stats, "Player count");
	const campaign = data.campaign
		? record.linked[`campaign:${data.campaign.key}`]?.name
		: undefined;
	return [
		`${recordName(record)} is an open world area of mo.co${world ? ` in the ${world} world` : ""}${players ? ` for up to ${number(players)} players` : ""}.`,
		campaign ? `Part of the ${campaign} campaign.` : undefined,
		namesSentence("Boss", "Bosses", linkedOfKind(record, ["boss"])),
		namesSentence("Monster", "Monsters", linkedOfKind(record, ["monster"])),
	];
};

/** Gear stats as one sentence, leaving out some labels; undefined when none is left. */
const gearLike = (stats: readonly Stat[], skip: readonly string[] = []) => {
	const phrases = stats
		.filter(
			(stat) => !(GEAR_SKIPPED.has(stat.label) || skip.includes(stat.label))
		)
		.map(statPhrase)
		.filter((phrase): phrase is string => Boolean(phrase));
	if (phrases.length === 0) {
		return;
	}
	const text = phrases.join(", ");
	return sentence(text.charAt(0).toUpperCase() + text.slice(1));
};

const gear: Describer = (record) => [
	record.description
		? `${record.name}, ${withArticle(KIND_INFO[record.kind].label)} in mo.co: ${sentence(lowerFirst(record.description))}`
		: `${record.name} is ${withArticle(KIND_INFO[record.kind].label)} in mo.co.`,
	gearLike(record.stats),
];

/** "Kraken Bat is an epic skin for Monster Slugger in mo.co, from the Akira collection." */
const weaponSkin: Describer = (record) => {
	const data = record.data as WeaponSkinData;
	const weapon =
		(data.weapon ? linkedNames(record, [data.weapon])[0] : undefined) ??
		data.weaponName;
	const what = data.golden
		? "the golden variant of a weapon skin"
		: `${withArticle(data.rarity)} weapon skin`;
	const forWeapon = weapon ? ` for ${weapon}` : "";
	const from = data.collection
		? `, from the ${data.collection} collection`
		: "";
	return [
		`${record.name} is ${what}${forWeapon} in mo.co${from}.`,
		...sourceSentences(record, data.sources),
	];
};

/** "A premium reward of the Medicine Ball Sprint." for the first source a cosmetic has. */
const sourceSentences = (
	record: Pick<EntityDetail, "linked">,
	sources: readonly CosmeticSource[] = []
): string[] => {
	const [source] = sources;
	if (!source) {
		return [];
	}
	if (source.type === "sprint") {
		return [`A ${source.track} reward of the ${source.name}.`];
	}
	if (source.type === "starter") {
		return ["One of the starter outfits."];
	}
	const quest = source.quest
		? linkedNames(record, [source.quest])[0]
		: undefined;
	return [
		quest ? `The reward of the story quest ${quest}.` : "A story quest reward.",
	];
};

/** "Cyber Racer – Gold Rush is a basic outfit in mo.co, from the Cyber Racer collection." */
const cosmetic: Describer = (record) => {
	const data = record.data as CosmeticData;
	const from = data.collection
		? `, from the ${data.collection} collection`
		: "";
	return [
		`${record.name} is ${withArticle(data.rarity)} ${KIND_INFO[record.kind].label.toLowerCase()} in mo.co${from}.`,
		...sourceSentences(record, data.sources),
	];
};

/** "Cold Snap Mutation is a mutation for Speedshot in mo.co. Changes Cold Snap. Needs weapon level 6." */
const mutation: Describer = (record) => {
	const data = record.data as MutationData;
	const weapon =
		(data.weapon ? linkedNames(record, [data.weapon])[0] : undefined) ??
		data.weaponName;
	return [
		`${recordName(record)} is a weapon mutation${weapon ? ` for ${weapon}` : ""} in mo.co.`,
		data.sourceName ? `Changes ${data.sourceName}.` : undefined,
		data.level ? `Needs weapon level ${number(data.level)}.` : undefined,
		data.chaosEnergy
			? `Costs ${number(data.chaosEnergy)} Chaos Energy.`
			: undefined,
	];
};

/** "Rush Hour is a landmark in Battlefront, mo.co." and the first line of its story. */
const landmark: Describer = (record) => {
	const data = record.data as LandmarkData;
	const place = data.area ? linkedNames(record, [data.area])[0] : undefined;
	const [opening] = record.description?.split(SENTENCE_BREAK) ?? [];
	return [
		`${recordName(record)} is a landmark${place ? ` of ${place}` : ""} in mo.co.`,
		opening ? sentence(opening) : undefined,
	];
};

const lowerFirst = (text: string) =>
	CAPITALISED_WORD.test(text)
		? text.charAt(0).toLowerCase() + text.slice(1)
		: text;

interface StepLike {
	text?: string;
}

const questline: Describer = (record) => {
	const data = record.data as {
		area?: EntityRef;
		areas?: EntityRef[];
		steps?: StepLike[];
	};
	const steps = data.steps ?? [];
	const place = data.area ?? data.areas?.[0];
	const placeName = place
		? record.linked[`${place.kind}:${place.key}`]?.name
		: undefined;
	const texts = steps
		.map((step) => step.text?.trim())
		.filter((text): text is string => Boolean(text));
	return [
		`${record.name} is a${steps.length > 0 ? ` ${number(steps.length)} step` : ""} questline in mo.co${placeName ? `, in ${placeName}` : ""}.`,
		listSentence("Steps: ", texts),
	];
};

const storyQuest: Describer = (record) => {
	const data = record.data as { mainQuestLine?: boolean };
	const steps = numberStat(record.stats, "Steps");
	const level = numberStat(record.stats, "XP level needed");
	const campaigns = linkedOfKind(record, ["campaign"]);
	const places = linkedOfKind(record, ["area", "rift", "dojo"]);
	return [
		`${recordName(record)} is ${data.mainQuestLine ? "a main" : "a"} story quest in mo.co${steps ? ` with ${number(steps)} steps` : ""}.`,
		level ? `Opens at XP level ${number(level)}.` : undefined,
		listSentence("Part of ", campaigns),
		listSentence("Takes you to ", places),
	];
};

const campaign: Describer = (record) => {
	const data = record.data as Partial<CampaignData>;
	const ordered = [...(data.areas ?? [])].sort(
		(a, b) =>
			(a.story?.order ?? Number.MAX_SAFE_INTEGER) -
			(b.story?.order ?? Number.MAX_SAFE_INTEGER)
	);
	const names = linkedNames(
		record,
		ordered.map((placement) => placement.area)
	);
	return [
		`${record.name} is a campaign in mo.co with ${number(names.length)} areas.`,
		listSentence("Areas in story order: ", names),
	];
};

const world: Describer = (record) => {
	const counts = (["area", "rift", "dojo"] as const).flatMap((kind) => {
		const count = Object.values(record.linked).filter(
			(ref) => ref.kind === kind
		).length;
		const info = KIND_INFO[kind];
		return count === 0
			? []
			: [
					`${number(count)} ${(count === 1 ? info.label : info.plural).toLowerCase()}`,
				];
	});
	return [
		`${record.name} is a world in mo.co${counts.length > 0 ? ` with ${nameList(counts, counts.length)}` : ""}.`,
	];
};

const DESCRIBERS: Record<EntityKind, Describer> = {
	area,
	boss: creature,
	campaign,
	dojo: rift,
	emote: cosmetic,
	event: creature,
	friendly: creature,
	gadget: gear,
	landmark,
	material,
	monster: creature,
	mutation,
	outfit: cosmetic,
	passive: gear,
	questline,
	ride: cosmetic,
	rift,
	storyQuest,
	title: cosmetic,
	upgradeCore: gear,
	weapon: gear,
	weaponSkin,
	world,
};

/** Meta description of a record page, built from its own data, at most DESCRIPTION_LIMIT long when it can be. */
export const recordDescription = (record: EntityDetail): string =>
	fitSentences(DESCRIBERS[record.kind](record));

/** A value for a `<script type="application/ld+json">`, safe to put in HTML. */
export const jsonLdText = (value: unknown) =>
	JSON.stringify(value).replace(/</g, "\\u003c");

const absolute = (path: string) => `${SITE_ORIGIN}${path}`;

/** The game every page is about. */
export const GAME_LD = {
	"@type": "VideoGame",
	name: "mo.co",
	publisher: { "@type": "Organization", name: "Supercell" },
} as const;

/** WebSite of the home page, with the site search Google can offer and who makes it. */
export const websiteLd = () => ({
	"@context": "https://schema.org",
	"@type": "WebSite",
	about: GAME_LD,
	creator: { "@type": "Person", name: CREATOR.name, url: CREATOR.url },
	name: SITE_NAME,
	potentialAction: {
		"@type": "SearchAction",
		"query-input": "required name=search_term_string",
		target: {
			"@type": "EntryPoint",
			urlTemplate: `${SITE_ORIGIN}/db?q={search_term_string}`,
		},
	},
	sameAs: [SOURCE_URL],
	url: `${SITE_ORIGIN}/`,
});

/** Home, then the kind list, then the record when there is one. */
export const breadcrumbLd = (
	kind: EntityKind,
	record?: { name: string; slug: string; variant?: string }
) => {
	const crumbs = [
		{ name: SITE_NAME, path: "/" },
		{ name: KIND_INFO[kind].plural, path: kindHref(kind) },
		...(record
			? [{ name: recordName(record), path: entityHref(kind, record.slug) }]
			: []),
	];
	return {
		"@context": "https://schema.org",
		"@type": "BreadcrumbList",
		itemListElement: crumbs.map((crumb, index) => ({
			"@type": "ListItem",
			item: absolute(crumb.path),
			name: crumb.name,
			position: index + 1,
		})),
	};
};

/** The kind list page: a collection of every released record of the kind, in the order shown. */
export const kindListLd = (
	kind: EntityKind,
	items: readonly { name: string; slug: string; variant?: string }[]
) => ({
	"@context": "https://schema.org",
	"@type": "CollectionPage",
	about: GAME_LD,
	mainEntity: {
		"@type": "ItemList",
		itemListElement: items.map((item, index) => ({
			"@type": "ListItem",
			name: recordName(item),
			position: index + 1,
			url: absolute(entityHref(kind, item.slug)),
		})),
		numberOfItems: items.length,
	},
	name: KIND_INFO[kind].plural,
	url: absolute(kindHref(kind)),
});

/** A record page: what it is about, in which site. */
export const recordPageLd = (record: EntityDetail, description: string) => ({
	"@context": "https://schema.org",
	"@type": "WebPage",
	about: { "@type": "Thing", description, name: recordName(record) },
	isPartOf: { "@type": "WebSite", name: SITE_NAME, url: `${SITE_ORIGIN}/` },
	name: recordTitle(record),
	url: absolute(entityHref(record.kind, record.slug)),
});

export interface LlmsInput {
	/** One line on each kind, the kind list's own blurb. */
	blurbs: Record<EntityKind, string>;
	/** Kind and slug of every released record (GET /api/sitemap). */
	entries: readonly { kind: EntityKind }[];
	/** Live game version (GET /api/versions "latest"). */
	latest?: string;
	/** Whether the patch notes pages exist (two imported versions). */
	patches: boolean;
}

/**
 * /llms.txt (llmstxt.org): what the site is and where each kind of record
 * lives, with real counts, for language model readers.
 */
export const llmsText = (input: LlmsInput): string => {
	const counts = new Map<EntityKind, number>();
	for (const entry of input.entries) {
		counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
	}
	const kinds = [...counts.keys()].sort((a, b) =>
		KIND_INFO[a].plural.localeCompare(KIND_INFO[b].plural)
	);
	const lines = [
		`# ${SITE_NAME}`,
		"",
		`> The unofficial field guide to mo.co, Supercell's monster hunting game: an interactive map of every area with its spawns, and a database of every released boss, monster, rift, dojo, quest and piece of gear, read from the game files. A fan site, not endorsed by Supercell.${input.latest ? ` Data from game version ${input.latest}.` : ""}`,
		"",
		"Every record page names its kind, its stats and where it is on the map. Same-name records (rift tiers, time limits) are told apart by a variant after the name.",
		"",
		"## Pages",
		"",
		`- [Map](${SITE_ORIGIN}/): every area of mo.co with its monsters, bosses, events and quest spots`,
		`- [Browse](${absolute("/db")}): every kind of record, with search`,
		...(input.patches
			? [
					`- [Patch notes](${absolute("/patches")}): what each game version added, changed and removed`,
				]
			: []),
		`- [Source code](${SOURCE_URL}): the site's code, open source on GitHub`,
		"",
		"## Records",
		"",
		...kinds.map(
			(kind) =>
				`- [${KIND_INFO[kind].plural}](${absolute(kindHref(kind))}): ${number(counts.get(kind) ?? 0)} released. ${input.blurbs[kind]}`
		),
		"",
	];
	return lines.join("\n");
};
