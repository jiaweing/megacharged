import type { StillArt } from "./art";
import type { EntityRef } from "./entity";
import type { EntityKind } from "./kinds";

/**
 * The picture of a record that has no art of its own (a questline, a story
 * quest, a campaign) on its cards: game art of a record its data links, in
 * this order, the first that exists:
 *
 * 1. "foe": the boss or monster it involves (its 3D still): the creatures of
 *    the Chaos Fog encounters its steps send the player to, and the monster
 *    or boss a story quest step asks to defeat;
 * 2. "place": the area, rift or dojo it happens in (its cover);
 * 3. "npc": the character who gives it (their portrait), when the import has
 *    a record with art for that character;
 * 4. "reward": the gear or upgrade core it gives (its icon).
 *
 * Without any, the card has no picture: a text tile (lib/records). Worked
 * out by the API at request time from data already imported, so a new game
 * version needs nothing extra.
 */

/** Kinds whose cards take their picture from a linked record. */
export const CARD_ART_KINDS: ReadonlySet<EntityKind> = new Set<EntityKind>([
	"campaign",
	"questline",
	"storyQuest",
]);

export const CARD_ART_SOURCES = ["foe", "place", "npc", "reward"] as const;

export type CardArtSource = (typeof CARD_ART_SOURCES)[number];

/** Where a card's picture may come from, by source, each in data order. */
export type CardArtCandidates = Record<CardArtSource, EntityRef[]>;

/** Art of a released record, as the API's index of them has it. */
export interface CardArtHit {
	/** Cover URL (640 px) of a place. */
	coverUrl?: string;
	/** Icon URL (256 px). */
	iconUrl?: string;
	name: string;
	slug: string;
	still?: StillArt;
}

/** The picture of a card and the record it comes from. */
export interface CardArt {
	/** Cover URL of the place, for "place". */
	coverUrl?: string;
	/** Icon URL, for "npc" and "reward". */
	iconUrl?: string;
	/** The record the picture shows. */
	ref: EntityRef & { name: string; slug: string };
	source: CardArtSource;
	/** 3D still of the creature, for "foe" (and an "npc" with a model). */
	still?: StillArt;
}

const FOE_KINDS: ReadonlySet<string> = new Set(["boss", "monster"]);

/** A map marker as far as card art needs it. */
export interface CardArtMarker {
	id: string;
	ref?: EntityRef;
}

/**
 * The creatures of one Chaos Fog encounter of a map: the encounter marker is
 * `e<code>`, the creatures it spawns are its markers `e<code>b<n>` (bosses
 * and monsters, as the import writes them), bosses first.
 */
export function encounterFoes(
	markerId: string,
	markers: readonly CardArtMarker[]
): EntityRef[] {
	const own = new RegExp(`^${markerId.replace(/\W/g, "")}[a-z]\\d+$`);
	const refs = markers
		.filter((marker) => own.test(marker.id) && marker.ref)
		.map((marker) => marker.ref as EntityRef)
		.filter((ref) => FOE_KINDS.has(ref.kind));
	return [
		...refs.filter((ref) => ref.kind === "boss"),
		...refs.filter((ref) => ref.kind !== "boss"),
	];
}

/** An encounter a questline step sends the player to. */
export interface EncounterLink {
	markerId: string;
	place: EntityRef;
}

interface LooseStep {
	chatCharacter?: { ref?: EntityRef };
	objectives?: { markerId?: string; type?: string }[];
	place?: { area?: EntityRef };
	quests?: {
		questLocCond?: { area?: EntityRef };
		questMapReward?: { area?: EntityRef };
		questMonsterCond?: { ref?: EntityRef };
	}[];
	reward?: { ref?: EntityRef };
	unlockDailyMissionsFor?: { area?: EntityRef };
}

interface LooseData {
	areas?: (EntityRef | { area?: EntityRef })[];
	steps?: LooseStep[];
}

const isRef = (value: unknown): value is EntityRef =>
	typeof (value as EntityRef | undefined)?.key === "string" &&
	typeof (value as EntityRef | undefined)?.kind === "string";

const PLACE_KINDS: ReadonlySet<string> = new Set(["area", "rift", "dojo"]);

/** Each ref once, in first-seen order. */
const unique = (refs: readonly (EntityRef | undefined)[]): EntityRef[] => {
	const seen = new Set<string>();
	const out: EntityRef[] = [];
	for (const ref of refs) {
		const id = ref && `${ref.kind}:${ref.key}`;
		if (ref && id && isRef(ref) && !seen.has(id)) {
			seen.add(id);
			out.push({ key: ref.key, kind: ref.kind });
		}
	}
	return out;
};

/**
 * The Chaos Fog encounters a questline's steps send the player to, in step
 * order; their creatures are on the step place's map (`encounterFoes`).
 */
export function questEncounters(data: unknown): EncounterLink[] {
	const { steps = [] } = (data ?? {}) as LooseData;
	return steps.flatMap((step) =>
		step.place?.area && isRef(step.place.area)
			? (step.objectives ?? [])
					.filter((objective) => objective.type === "encounter")
					.flatMap((objective) =>
						objective.markerId
							? [
									{
										markerId: objective.markerId,
										place: step.place?.area as EntityRef,
									},
								]
							: []
					)
			: []
	);
}

/**
 * The records a card's picture may come from, by source, from the record's
 * stored data. `foes` are the creatures already found for its encounters
 * (`encounterFoes` on the maps of `questEncounters`).
 */
export function cardArtCandidates(
	kind: EntityKind,
	data: unknown,
	foes: readonly EntityRef[] = []
): CardArtCandidates {
	const { areas = [], steps = [] } = (data ?? {}) as LooseData;
	const quests = steps.flatMap((step) => step.quests ?? []);
	const areaRefs = areas.map((entry) =>
		isRef(entry) ? entry : (entry as { area?: EntityRef }).area
	);
	const stepPlaces = steps.flatMap((step) => [
		step.place?.area,
		...(step.quests ?? []).flatMap((quest) => [
			quest.questLocCond?.area,
			quest.questMapReward?.area,
		]),
		step.unlockDailyMissionsFor?.area,
	]);
	const places = unique(
		kind === "campaign" ? areaRefs : [...stepPlaces, ...areaRefs]
	).filter((ref) => PLACE_KINDS.has(ref.kind));
	return {
		foe: unique([
			...foes,
			...quests.map((quest) => quest.questMonsterCond?.ref),
		]).filter((ref) => FOE_KINDS.has(ref.kind)),
		npc: unique(steps.map((step) => step.chatCharacter?.ref)),
		place: places,
		reward: unique(steps.map((step) => step.reward?.ref)),
	};
}

/**
 * The card picture: the first candidate, in source order, whose record is
 * released and has the art that source shows (a still for a creature, a
 * cover for a place, an icon or still for a character, an icon for a
 * reward). Undefined when none has: the card is a text tile.
 */
export function pickCardArt(
	candidates: CardArtCandidates,
	lookup: (ref: EntityRef) => CardArtHit | undefined
): CardArt | undefined {
	for (const source of CARD_ART_SOURCES) {
		for (const ref of candidates[source]) {
			const hit = lookup(ref);
			const art = hit ? sourceArt(source, hit) : undefined;
			if (hit && art) {
				return {
					...art,
					ref: { key: ref.key, kind: ref.kind, name: hit.name, slug: hit.slug },
					source,
				};
			}
		}
	}
}

/** The art a source shows from its record, if the record has it. */
function sourceArt(
	source: CardArtSource,
	hit: CardArtHit
): Pick<CardArt, "coverUrl" | "iconUrl" | "still"> | undefined {
	if (source === "foe") {
		return hit.still ? { still: hit.still } : undefined;
	}
	if (source === "place") {
		return hit.coverUrl ? { coverUrl: hit.coverUrl } : undefined;
	}
	if (source === "npc" && hit.still) {
		return { still: hit.still };
	}
	return hit.iconUrl ? { iconUrl: hit.iconUrl } : undefined;
}
