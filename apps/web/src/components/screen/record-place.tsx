"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type { StillArt } from "@mocodb/game-data/art";
import type {
	AreaData,
	CampaignData,
	EntityRef,
} from "@mocodb/game-data/entity";
import { KIND_INFO } from "@mocodb/game-data/kinds";

import { CategoryBadge } from "@/components/map/category-style";
import { RecordStill } from "@/components/records/record-still";
import { dataOf, refId, toLinks } from "@/lib/map/entry-links";
import {
	type AtlasCampaign,
	type EntryLink,
	type Stage,
	stopNumber,
} from "@/lib/map/model";

import { number } from "./panel-styles";
import { Fact, type RecordActions, RecordLink, Section } from "./record-bits";

/** The sections of a place: who lives there, and the places of a campaign or world. */

/** The stills of the records a place names, by "kind:slug". */
const stillsOf = (entity: EntityDetail): Map<string, StillArt> => {
	const { linked = {}, refs = [] } = entity as Partial<EntityDetail>;
	const stills = new Map<string, StillArt>();
	for (const ref of [...Object.values(linked), ...refs]) {
		if (ref.still) {
			stills.set(`${ref.kind}:${ref.slug}`, ref.still);
		}
	}
	return stills;
};

/**
 * Who lives on a place: its rows show only that thing on the open map. A
 * record with a 3D model shows its still, the others their map icon.
 */
export function Residents({
	actions,
	entity,
	stage,
}: {
	actions: RecordActions;
	entity: EntityDetail;
	stage: Stage;
}) {
	const open =
		stage.entry.kind === entity.kind && stage.entry.slug === entity.slug;
	const list = open ? stage.groups.filter((group) => group.entry) : [];
	const data = dataOf<AreaData>(entity);
	const links = toLinks(entity);
	const campaign = data.campaign ? links[refId(data.campaign)] : undefined;
	const stills = stillsOf(entity);
	return (
		<>
			{list.length > 0 ? (
				<Section title="Who lives here">
					<ul className="flex flex-col gap-1">
						{list.map((group) => {
							const badge = (
								<CategoryBadge
									cat={group.cat}
									className="size-8"
									glyph={group.glyph}
									iconUrl={group.iconUrl}
									type={group.type}
								/>
							);
							const still =
								group.entry &&
								stills.get(`${group.entry.kind}:${group.entry.slug}`);
							return (
								<li key={group.id}>
									<button
										className="flex w-full items-center gap-2.5 rounded-lg bg-muted px-2 py-1.5 text-left text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
										onClick={() => actions.onPickGroup(group)}
										type="button"
									>
										{still ? (
											<RecordStill
												className="size-8 rounded-md bg-moco-night"
												fallback={badge}
												sizes="32px"
												still={still}
											/>
										) : (
											badge
										)}
										<span className="min-w-0 flex-1 truncate font-semibold text-sm">
											{group.name}
										</span>
										<span className="shrink-0 font-bold font-label text-count text-xs tabular-nums">
											{number.format(group.count)}
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</Section>
			) : null}
			{data.worldType || campaign ? (
				<Section title="About this place">
					<dl className="overflow-hidden rounded-xl">
						{data.worldType ? (
							<Fact label="World" value={data.worldType} />
						) : null}
					</dl>
					{campaign ? (
						<RecordLink link={campaign} onOpen={actions.onOpen} tag="Part of" />
					) : null}
				</Section>
			) : null}
		</>
	);
}

/**
 * The areas of a campaign, each with the number it has on the story map: in
 * story order as "Step N" when the atlas has every area's step (the numbers
 * of the plates and the route list), else by the game's area code as "Area N".
 */
function campaignStops(
	entity: EntityDetail,
	campaigns: readonly AtlasCampaign[]
): { link: EntryLink; n: number; tag: string }[] {
	const links = toLinks(entity);
	const known = campaigns.find((campaign) => campaign.slug === entity.slug);
	const stepOf = new Map(
		(known?.stops ?? []).map((stop) => [stop.area.slug, stop.order])
	);
	const placed = (dataOf<CampaignData>(entity).areas ?? []).flatMap((stop) => {
		const link = links[refId(stop.area)];
		return link
			? [{ code: stop.code, link, order: stepOf.get(link.slug) }]
			: [];
	});
	const stepped = placed.every((stop) => stop.order !== undefined);
	return placed
		.map(({ code, link, order }) => {
			const n = stepped ? stopNumber({ code, order }) : code;
			return { link, n, tag: `${stepped ? "Step" : "Area"} ${n}` };
		})
		.sort((a, b) => a.n - b.n);
}

/** The areas of a campaign in story order, or the places of a world by kind. */
export function PlaceLists({
	actions,
	campaigns = [],
	entity,
}: {
	actions: RecordActions;
	/** The atlas's campaigns, which know each area's step in the story. */
	campaigns?: readonly AtlasCampaign[];
	entity: EntityDetail;
}) {
	const links = toLinks(entity);
	if (entity.kind === "campaign") {
		const placed = campaignStops(entity, campaigns);
		return placed.length > 0 ? (
			<Section title={`Its areas, ${placed.length}`}>
				<ol className="flex flex-col gap-1">
					{placed.map((stop) => (
						<li key={stop.link.slug}>
							<RecordLink
								link={stop.link}
								onOpen={actions.onOpen}
								tag={stop.tag}
							/>
						</li>
					))}
				</ol>
			</Section>
		) : null;
	}
	const refs = dataOf<{ areas: EntityRef[] }>(entity).areas ?? [];
	const resolved = refs
		.map((ref) => links[refId(ref)])
		.filter((link): link is EntryLink => Boolean(link));
	const lists = (["area", "rift", "dojo"] as const)
		.map((kind) => ({
			items: resolved.filter((link) => link.kind === kind),
			kind,
		}))
		.filter((list) => list.items.length > 0);
	return (
		<>
			{lists.map(({ items, kind }) => (
				<Section
					key={kind}
					title={`${KIND_INFO[kind].plural}, ${items.length}`}
				>
					<ul className="flex flex-col gap-1">
						{items.map((link) => (
							<li key={link.slug}>
								<RecordLink link={link} onOpen={actions.onOpen} />
							</li>
						))}
					</ul>
				</Section>
			))}
		</>
	);
}
