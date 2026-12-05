import { KIND_INFO } from "@mocodb/game-data/kinds";
import { displayName, slugify } from "@mocodb/game-data/text";

import { type ExtractedData, str, type WorldFile } from "./load";
import { BATTLE_SCENES } from "./scene-release";

/**
 * Names of the campaigns. A campaign's worlds json file carries only an
 * editor label ("Campaign 1") and no text id. The game names its worlds with
 * the text TID_WORLD_<WorldType> (TID_WORLD_DRAGONLING is "DRAGONLING WORLD",
 * TID_WORLD_CAT "KUZA CAT WORLD", one for every battle_scenes.WorldType), and
 * every area scene of a campaign has the WorldType of the world its story
 * plays in. So a campaign is named by the text of the one WorldType its area
 * scenes share; "Campaign N" only when they share none or it has no text.
 */

/** The game's word for the kind: "CAMPAIGN". */
const CAMPAIGN_WORD_KEY = "TID_PORTAL_WORLD_TYPE_CAMPAIGN";

export interface CampaignName {
	/** The game's word for a campaign (TID_PORTAL_WORLD_TYPE_CAMPAIGN), "Campaign". */
	kindLabel: string;
	name: string;
	/** The text id the name comes from; unset for the "Campaign N" fallback. */
	nameKey?: string;
	/** The game's campaign id (worlds json campaignId), 1 for the first. */
	number: number;
	/** Label of the campaign copy of an area ("Dragonling World Campaign"). */
	variant: string;
}

/** "Campaign N": the fallback name, and the old name kept in slugs and search. */
export const campaignNumberLabel = (number: number): string =>
	`Campaign ${number}`;

/** The slug of a campaign, the same since the first import: campaign-N. */
export const campaignSlug = (name: CampaignName): string =>
	slugify(campaignNumberLabel(name.number));

/** The one WorldType of the campaign's area scenes, or undefined if not one. */
function sharedWorldType(
	data: ExtractedData,
	world: WorldFile
): string | undefined {
	const scenes = data.table(BATTLE_SCENES);
	const types = new Set(
		(world.openAreas ?? []).map((area) =>
			str(scenes.row(area.scene)?.WorldType)
		)
	);
	const [only] = types;
	return types.size === 1 ? only : undefined;
}

export function campaignName(
	data: ExtractedData,
	world: WorldFile
): CampaignName {
	const number = world.campaignId ?? world.code;
	const kindLabel = displayName(
		data.text(CAMPAIGN_WORD_KEY) ?? KIND_INFO.campaign.label
	);
	const worldType = sharedWorldType(data, world);
	const nameKey = worldType
		? `TID_WORLD_${worldType.toUpperCase()}`
		: undefined;
	const text = nameKey ? data.text(nameKey) : undefined;
	if (!(nameKey && text)) {
		const fallback = campaignNumberLabel(number);
		return { kindLabel, name: fallback, number, variant: fallback };
	}
	const name = displayName(text);
	// The game's own word for a campaign tells the copy from the expedition area.
	return { kindLabel, name, nameKey, number, variant: `${name} ${kindLabel}` };
}
