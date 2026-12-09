import type {
	CampaignAreaPlacement,
	CampaignData,
	CampaignLink,
} from "@mocodb/game-data/entity";

import { areaGround } from "./campaign-ground";
import {
	type CampaignOpenArea,
	campaignPlacement,
	type MapSize,
} from "./campaign-layout";
import {
	campaignName,
	campaignNumberLabel,
	campaignSlug,
} from "./campaign-names";
import { campaignStory, linkGates, nameSpot } from "./campaign-story";
import {
	type DraftEntity,
	draftEntity,
	type Release,
	refKey,
} from "./entity-factory";
import type { ExtractedData, ExtractedMap, WorldFile } from "./load";

/** Leading campaign map code of a scene name, for example c1_m2b. */
const CAMPAIGN_MAP_CODE = /^c\d+_m\d+b?/i;

/** Key of a campaign record: campaign_<campaignId>. */
export const campaignKey = (world: WorldFile): string =>
	`campaign_${world.campaignId}`;

const scenePrefix = (scene: string): string =>
	CAMPAIGN_MAP_CODE.exec(scene)?.[0].toLowerCase() ?? scene.toLowerCase();

/** Drops unset fields, so a placement without ground or story stays as before. */
const defined = <T extends object>(value: T): T =>
	Object.fromEntries(
		Object.entries(value).filter(([, field]) => field !== undefined)
	) as T;

/**
 * One area of a campaign as placed on its layout: its box (campaign-layout.ts),
 * its ground (campaign-ground.ts), where the game writes its name and its
 * place in the story (campaign-story.ts).
 */
function placeArea(
	data: ExtractedData,
	area: CampaignOpenArea,
	map: ExtractedMap | undefined,
	size: MapSize | undefined,
	story: ReturnType<typeof campaignStory>
): CampaignAreaPlacement {
	const placement = campaignPlacement(area, size);
	const own = { height: placement.height, width: placement.width };
	return defined({
		...placement,
		ground: map ? areaGround(data, area.map, own) : undefined,
		nameSpot: nameSpot(area, own),
		story: story.get(area.scene),
	});
}

/** The campaign's teleport links ("a <-> b" by map code), each with the gate pair it joins. */
function campaignLinks(
	world: WorldFile,
	areas: readonly CampaignAreaPlacement[],
	mapOf: (scene: string) => ExtractedMap | undefined
): CampaignLink[] {
	const byPrefix = new Map(
		areas.map((placement) => [scenePrefix(placement.area.key), placement])
	);
	const links: CampaignLink[] = [];
	for (const network of world.teleportNetworks ?? []) {
		const [from, to] = network.name
			.split("<->")
			.map((part) => byPrefix.get(scenePrefix(part.trim())));
		if (from && to) {
			const gates = linkGates(
				{ map: mapOf(from.area.key), placement: from },
				{ map: mapOf(to.area.key), placement: to }
			);
			links.push(defined({ from: from.area, gates, to: to.area }));
		}
	}
	return links;
}

/** Campaign records, one per worlds json file with a `campaignId`. */
export function buildCampaigns(
	data: ExtractedData,
	worlds: WorldFile[],
	releasedAreas: Set<string>,
	mapSizes: Map<string, MapSize>
): DraftEntity[] {
	const out: DraftEntity[] = [];
	for (const world of worlds) {
		if (world.campaignId === undefined) {
			continue;
		}
		const openAreas = world.openAreas ?? [];
		const maps = new Map(
			openAreas.map((area) => [area.scene, data.map(area.map)])
		);
		const story = campaignStory(openAreas, (area) => maps.get(area.scene));
		const areas = openAreas.map((area) =>
			placeArea(
				data,
				area,
				maps.get(area.scene),
				mapSizes.get(area.scene),
				story
			)
		);
		const links = campaignLinks(world, areas, (scene) => maps.get(scene));
		const anyReleased = areas.some((placement) =>
			releasedAreas.has(refKey(placement.area))
		);
		const flagged = world.disabled === true || world.debugOnly === true;
		const release: Release =
			anyReleased && !flagged
				? {
						released: true,
						rule: "worlds json: not disabled, not debug, has released areas",
					}
				: {
						released: false,
						rule: flagged
							? "hidden: disabled or debugOnly in worlds json"
							: "hidden: no released areas",
					};
		const name = campaignName(data, world);
		const campaign: CampaignData = {
			areas,
			code: world.code,
			kindLabel: name.kindLabel,
			links,
			number: name.number,
		};
		out.push(
			draftEntity({
				data: campaign,
				gameVersion: data.manifest.gameVersion,
				key: campaignKey(world),
				keywords: [campaignNumberLabel(name.number)],
				kind: "campaign",
				name: name.name,
				nameKey: name.nameKey,
				refs: areas.map((placement) => placement.area),
				release,
				slug: campaignSlug(name),
				stats: [
					{ label: "Areas", source: "worlds.openAreas", value: areas.length },
				],
			})
		);
	}
	return out;
}
