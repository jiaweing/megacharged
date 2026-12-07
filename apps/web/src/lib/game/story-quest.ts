import type { EntityRef } from "@mocodb/game-data/entity";
import type { StoryQuestStep } from "@mocodb/game-data/story-quest";

/**
 * Pure logic of a story quest page: the chat lines as readable text and what
 * each step asks for, as far as the game data names it.
 */

/** The game's inline emoji tags (`<i:emoji_fire>`) as the emoji they draw. */
const EMOJI: Record<string, string> = {
	fire: "🔥",
	heart_eyes: "😍",
	laughing: "😆",
	muscle: "💪",
	nerd_face: "🤓",
	raisedhands: "🙌",
	sunglasses: "😎",
	sweat_smile: "😅",
};

const EMOJI_TAG = /<i:emoji_([a-z0-9_]+)>/g;
const INLINE_TAG = /<i:[a-z0-9_]+>/g;
const TRAILING_SPACE = /[ \t]+$/gm;

/** A chat line with its emoji tags drawn; a tag without a known emoji is dropped. */
export const chatText = (text: string): string =>
	text
		.replace(EMOJI_TAG, (_tag, name: string) => EMOJI[name] ?? "")
		.replace(INLINE_TAG, "")
		.replace(TRAILING_SPACE, "")
		.trim();

/** What a place is to a step: where it sends the player, or what it opens. */
export type PlaceRole = "go" | "unlock" | "daily";

export interface StepPlace {
	ref: EntityRef;
	role: PlaceRole;
}

export interface StepJobs {
	/** Places the step names, each once per role, in table order. */
	places: StepPlace[];
	/** Objective texts the data spells out. */
	texts: string[];
	/** XP of all objectives of the step together. */
	xp: number;
}

/** The places, written objectives and XP of one step. */
export function stepJobs(step: StoryQuestStep): StepJobs {
	const places: StepPlace[] = [];
	const add = (ref: EntityRef | undefined, role: PlaceRole) => {
		if (
			ref &&
			!places.some(
				(place) =>
					place.role === role &&
					place.ref.kind === ref.kind &&
					place.ref.key === ref.key
			)
		) {
			places.push({ ref, role });
		}
	};
	const texts: string[] = [];
	let xp = 0;
	for (const quest of step.quests) {
		add(quest.questLocCond?.area, "go");
		add(quest.questMapReward?.area, "unlock");
		if (quest.text) {
			texts.push(chatText(quest.text));
		}
		xp += quest.questXpReward ?? 0;
	}
	add(step.unlockDailyMissionsFor?.area, "daily");
	return { places, texts, xp };
}
