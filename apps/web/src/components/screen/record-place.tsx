"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	CampaignData,
	EntityRef,
} from "@mocodb/game-data/entity";
import { KIND_INFO } from "@mocodb/game-data/kinds";

import { CategoryBadge } from "@/components/map/category-style";
import { dataOf, refId, toLinks } from "@/lib/map/entry-links";
import type { EntryLink, Stage } from "@/lib/map/model";

import { number } from "./panel-styles";
import { Fact, type RecordActions, RecordLink, Section } from "./record-bits";

/** The sections of a place: who lives there, and the places of a campaign or world. */

/** Who lives on a place: its rows show only that thing on the open map. */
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
	return (
		<>
			{list.length > 0 ? (
				<Section title="Who lives here">
					<ul className="flex flex-col gap-1">
						{list.map((group) => (
							<li key={group.id}>
								<button
									className="flex w-full items-center gap-2.5 rounded-lg bg-muted px-2 py-1.5 text-left text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
									onClick={() => actions.onPickGroup(group)}
									type="button"
								>
									<CategoryBadge
										cat={group.cat}
										className="size-8"
										glyph={group.glyph}
										iconUrl={group.iconUrl}
										type={group.type}
									/>
									<span className="min-w-0 flex-1 truncate font-semibold text-sm">
										{group.name}
									</span>
									<span className="shrink-0 font-bold font-label text-count text-xs tabular-nums">
										{number.format(group.count)}
									</span>
								</button>
							</li>
						))}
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

/** The areas of a campaign in story order, or the places of a world by kind. */
export function PlaceLists({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const links = toLinks(entity);
	if (entity.kind === "campaign") {
		const stops = [...(dataOf<CampaignData>(entity).areas ?? [])].sort(
			(a, b) => a.code - b.code
		);
		const placed = stops
			.map((stop) => ({ code: stop.code, link: links[refId(stop.area)] }))
			.filter((stop): stop is { code: number; link: EntryLink } =>
				Boolean(stop.link)
			);
		return placed.length > 0 ? (
			<Section title={`Its areas, ${placed.length}`}>
				<ol className="flex flex-col gap-1">
					{placed.map((stop) => (
						<li key={stop.link.slug}>
							<RecordLink
								link={stop.link}
								onOpen={actions.onOpen}
								tag={`Area ${stop.code}`}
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
