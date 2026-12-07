"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	CampaignData,
	EntityRef,
	GearData,
	QuestlineData,
	Stat,
} from "@mocodb/game-data/entity";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { type ShownStat, showStats } from "@mocodb/game-data/stats/registry";
import { statTable } from "@mocodb/game-data/stats/table";
import type { StoryQuestData } from "@mocodb/game-data/story-quest";
import { cn } from "@mocodb/ui/lib/utils";
import { MapPinIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { ModelViewer } from "@/components/game/model-viewer";
import { CategoryBadge } from "@/components/map/category-style";
import { artOf, assetUrl, coverUrlOf, iconUrlOf } from "@/lib/asset";
import { chatText, stepJobs } from "@/lib/game/story-quest";
import { KIND_STYLE } from "@/lib/kind-style";
import {
	CREATURES,
	creatureOf,
	dataOf,
	GEAR,
	groupSpawns,
	mapParam,
	mergePlaces,
	PLACES,
	type PlaceChoice,
	placeTag,
	refId,
	toLinks,
} from "@/lib/map/entry-links";
import type { EntryLink, Stage, StageGroup } from "@/lib/map/model";
import type { EntityStatus } from "@/lib/screen/use-entity";
import { sameStats, variantTags } from "@/lib/variants";

/**
 * One record beside the map: its picture or model, what it is, its numbers
 * and where it is found. Everything a record page used to hold lives here,
 * so no kind has a page of its own. Places it names are buttons that move
 * the map; other records it names open in this same panel.
 */

const LEAD_STATS = 4;
const FIRST_PLACES = 8;
const number = new Intl.NumberFormat("en");

const HEAD =
	"font-bold font-label text-[0.7rem] text-muted-foreground uppercase tracking-wider";

/** What the panel can do on the screen it sits in. */
export interface RecordActions {
	/** Moves the map to a place and, with `focus`, shows only that thing on it. */
	onGo: (target: { area: string; focus?: string }) => void;
	/** Opens another record in this panel. */
	onOpen: (link: EntryLink) => void;
	/** Shows only one group of the open map, or everything again. */
	onPickGroup: (group: StageGroup) => void;
}

function Section({ children, title }: { children: ReactNode; title: string }) {
	return (
		<section className="flex flex-col gap-2">
			<h3 className={HEAD}>{title}</h3>
			{children}
		</section>
	);
}

/**
 * A record's numbers come only through the stat registry
 * (@mocodb/game-data/stats): it keeps the columns a player understands, in
 * plain words with units and a short hint where the label needs one, and
 * leaves out internal tuning columns and anything whose meaning the data
 * cannot confirm.
 */
function StatLabel({ stat }: { stat: ShownStat }) {
	return (
		<>
			{stat.label}
			{stat.hint ? (
				<span className="mt-0.5 block font-medium text-[0.7rem] text-muted-foreground/80 leading-snug">
					{stat.hint}
				</span>
			) : null}
		</>
	);
}

/** The first numbers as tiles, the rest as a two column table. */
function Numbers({ stats }: { stats: ShownStat[] }) {
	if (stats.length === 0) {
		return null;
	}
	const lead = stats.slice(0, LEAD_STATS);
	const rest = stats.slice(LEAD_STATS);
	return (
		<>
			<dl className="grid grid-cols-2 gap-2">
				{lead.map((stat, index) => (
					<div
						className={cn(
							"flex flex-col-reverse justify-end gap-1 rounded-xl bg-muted px-3 py-2.5 text-foreground",
							// An odd last tile takes the row, so no hole is left.
							lead.length % 2 === 1 && index === lead.length - 1 && "col-span-2"
						)}
						key={stat.source}
					>
						<dt className="font-label font-semibold text-muted-foreground text-xs">
							<StatLabel stat={stat} />
						</dt>
						<dd className="font-black font-heading text-2xl tabular-nums leading-none">
							{stat.value}
						</dd>
					</div>
				))}
			</dl>
			{rest.length > 0 ? <StatTable stats={rest} /> : null}
		</>
	);
}

function StatTable({ stats }: { stats: ShownStat[] }) {
	return (
		<dl className="overflow-hidden rounded-xl">
			{stats.map((stat) => (
				<div
					className="flex items-baseline justify-between gap-4 px-3 py-2 odd:bg-muted even:bg-muted/45"
					key={stat.source}
				>
					<dt className="font-label font-medium text-muted-foreground text-sm">
						<StatLabel stat={stat} />
					</dt>
					<dd className="shrink-0 text-right font-bold font-label text-foreground text-sm tabular-nums">
						{stat.value}
					</dd>
				</div>
			))}
		</dl>
	);
}

/** A row that opens another record. */
function RecordLink({
	count,
	link,
	onOpen,
	tag,
}: {
	count?: number;
	link: EntryLink;
	onOpen: (link: EntryLink) => void;
	tag?: string;
}) {
	const Icon = KIND_STYLE[link.kind].icon;
	return (
		<button
			className="flex w-full items-center gap-2.5 rounded-lg bg-muted px-2.5 py-2 text-left text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
			onClick={() => onOpen(link)}
			type="button"
		>
			<Icon
				aria-hidden="true"
				className="size-4 shrink-0 stroke-[2.5] text-heading-accent"
			/>
			<span className="min-w-0 flex-1 truncate font-semibold text-sm">
				{link.name}
			</span>
			{tag ? (
				<span className="shrink-0 font-label font-medium text-muted-foreground text-xs">
					{tag}
				</span>
			) : null}
			{count === undefined ? null : (
				<span className="shrink-0 font-bold font-label text-count text-xs tabular-nums">
					{number.format(count)}
				</span>
			)}
		</button>
	);
}

/** Where a monster, boss or event spawns: each place moves the map to it. */
function Places({
	actions,
	entity,
	stage,
}: {
	actions: RecordActions;
	entity: EntityDetail;
	stage: Stage;
}) {
	const [all, setAll] = useState(false);
	const groups = groupSpawns(creatureOf(entity).spawns, toLinks(entity));
	const places = mergePlaces(groups);
	const focus = `${entity.kind}:${entity.key}`;
	if (places.length === 0) {
		return (
			<Section title="Where to find it">
				<p className="font-label font-medium text-muted-foreground text-sm/snug">
					No released map places this one. It comes from a rift or dojo script
					or an event.
				</p>
			</Section>
		);
	}
	const here = (place: PlaceChoice) =>
		place.versions.some((version) => mapParam(version.link) === stage.param);
	const shown = all
		? places
		: places.filter((place, index) => index < FIRST_PLACES || here(place));
	return (
		<Section
			title={`Where to find it, ${places.length} ${places.length === 1 ? "place" : "places"}`}
		>
			<ul className="flex flex-col gap-1">
				{shown.map((place) => {
					const active = here(place);
					const target =
						place.versions.find(
							(version) => mapParam(version.link) === stage.param
						) ?? place.group;
					return (
						<li key={refId(place.versions[0]?.ref ?? place.group.ref)}>
							<button
								aria-current={active ? "true" : undefined}
								className={cn(
									"flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
									active
										? "bg-moco-cyan text-[#06222e]"
										: "bg-muted text-foreground hover:bg-accent"
								)}
								onClick={() =>
									actions.onGo({ area: mapParam(target.link), focus })
								}
								type="button"
							>
								<MapPinIcon
									aria-hidden="true"
									className={cn(
										"size-4 shrink-0 stroke-[2.75]",
										!active && "text-heading-accent"
									)}
								/>
								<span className="min-w-0 flex-1 truncate font-semibold text-sm">
									{target.link.name}
								</span>
								{placeTag(target.link) ? (
									<span className="shrink-0 font-label font-medium text-xs opacity-70">
										{placeTag(target.link)}
										{place.versions.length > 1
											? `, ${place.versions.length} versions`
											: ""}
									</span>
								) : null}
								<span
									className={cn(
										"shrink-0 font-bold font-label text-xs tabular-nums",
										!active && "text-count"
									)}
								>
									{number.format(target.total)}
								</span>
							</button>
						</li>
					);
				})}
			</ul>
			{places.length > shown.length || all ? (
				<button
					className="self-start rounded-lg px-1 font-bold font-label text-heading-accent text-xs outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={() => setAll(!all)}
					type="button"
				>
					{all ? "Fewer places" : `${places.length - shown.length} more places`}
				</button>
			) : null}
		</Section>
	);
}

function Variants({ entity }: { entity: EntityDetail }) {
	const withStats = creatureOf(entity).variants.filter(
		(variant) => showStats(entity.kind, variant.stats, "variant").length > 0
	);
	const shownOf = (stats: Stat[]) =>
		JSON.stringify(showStats(entity.kind, stats, "variant"));
	if (
		withStats.length < 2 ||
		sameStats(withStats) ||
		new Set(withStats.map((variant) => shownOf(variant.stats))).size < 2
	) {
		return null;
	}
	const tags = variantTags(withStats);
	return (
		<Section title="Variants">
			<div className="flex flex-col gap-3">
				{withStats.map((variant) => (
					<div className="flex flex-col gap-1.5" key={variant.character}>
						<p className="font-black font-heading text-base text-heading uppercase leading-none">
							{tags.get(variant.character)}
						</p>
						<StatTable
							stats={showStats(entity.kind, variant.stats, "variant")}
						/>
					</div>
				))}
			</div>
		</Section>
	);
}

/** Who lives on a place: its rows show only that thing on the open map. */
function Residents({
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

function Fact({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex items-baseline justify-between gap-4 px-3 py-2 odd:bg-muted even:bg-muted/45">
			<dt className="font-label font-medium text-muted-foreground text-sm">
				{label}
			</dt>
			<dd className="text-right font-bold font-label text-foreground text-sm">
				{value}
			</dd>
		</div>
	);
}

function GearLevels({ entity }: { entity: EntityDetail }) {
	const levels = (dataOf<GearData>(entity).levels ?? []).filter(
		(level) => level.length > 0
	);
	const table = statTable(entity.kind, levels);
	if (levels.length === 0 || table.columns.length === 0) {
		return null;
	}
	return (
		<Section title="By level">
			<div className="scroll-lane overflow-x-auto rounded-xl bg-muted/45">
				<table className="w-full text-left">
					<thead>
						<tr>
							<th className="px-3 py-2 font-label font-semibold text-muted-foreground text-xs">
								Level
							</th>
							{table.columns.map((column) => (
								<th
									className="whitespace-nowrap px-3 py-2 font-label font-semibold text-muted-foreground text-xs"
									key={column.source}
									title={column.hint}
								>
									{column.label}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{table.rows.map((row, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: levels are an ordered list
							<tr className="odd:bg-muted" key={index}>
								<td className="px-3 py-1.5 font-bold font-label text-count text-sm tabular-nums">
									{index + 1}
								</td>
								{row.map((value, column) => (
									<td
										className="whitespace-nowrap px-3 py-1.5 font-bold font-label text-foreground text-sm tabular-nums"
										key={table.columns[column]?.source}
									>
										{value}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</Section>
	);
}

function QuestSteps({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const data = dataOf<QuestlineData>(entity);
	const links = toLinks(entity);
	const area = data.area ? links[refId(data.area)] : undefined;
	const steps = data.steps ?? [];
	return (
		<>
			{area ? (
				<Section title="Starts in">
					<RecordLink link={area} onOpen={actions.onOpen} />
				</Section>
			) : null}
			{steps.length > 0 ? (
				<Section title={`Step by step, ${steps.length} steps`}>
					<ol className="flex flex-col gap-1.5">
						{steps.map((step, index) => (
							<li
								className="flex gap-2.5 rounded-xl bg-muted p-3"
								// biome-ignore lint/suspicious/noArrayIndexKey: quest steps are an ordered list
								key={index}
							>
								<span className="font-black font-heading text-count text-lg tabular-nums leading-none">
									{index + 1}
								</span>
								<div className="flex min-w-0 flex-col gap-1.5">
									<p className="whitespace-pre-line font-medium text-foreground text-sm/snug">
										{step.text}
									</p>
									{step.objectives?.length ? (
										<ul className="flex flex-col gap-0.5">
											{step.objectives.map((objective) => (
												<li
													className="font-label font-medium text-muted-foreground text-xs/snug"
													key={objective}
												>
													{objective}
												</li>
											))}
										</ul>
									) : null}
									{step.reward ? (
										<p className="font-bold font-label text-count text-xs">
											Reward {step.reward}
										</p>
									) : null}
								</div>
							</li>
						))}
					</ol>
				</Section>
			) : null}
		</>
	);
}

function StoryChat({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const {
		campaigns: campaignRefs = [],
		mainQuestReq,
		steps = [],
	} = dataOf<StoryQuestData>(entity);
	const links = toLinks(entity);
	const before = mainQuestReq ? links[refId(mainQuestReq)] : undefined;
	const campaigns = campaignRefs
		.map((ref) => links[refId(ref)])
		.filter((link): link is EntryLink => Boolean(link));
	const lead = {
		daily: "Daily missions open in",
		go: "Go to",
		unlock: "Unlocks",
	};
	return (
		<>
			{campaigns.length > 0 || before ? (
				<Section title="Where it sits">
					<div className="flex flex-col gap-1">
						{campaigns.map((campaign) => (
							<RecordLink
								key={campaign.slug}
								link={campaign}
								onOpen={actions.onOpen}
								tag="Part of"
							/>
						))}
						{before ? (
							<RecordLink
								link={before}
								onOpen={actions.onOpen}
								tag="Comes after"
							/>
						) : null}
					</div>
				</Section>
			) : null}
			{steps.length > 0 ? (
				<Section title={`The chat, ${steps.length} messages`}>
					<ol className="flex flex-col gap-1.5">
						{steps.map((step, index) => {
							const jobs = stepJobs(step);
							const speaker = step.chatCharacter?.name;
							const places = jobs.places.filter(
								(place) => links[refId(place.ref)]
							);
							return (
								<li
									className="flex flex-col gap-1.5 rounded-xl bg-muted p-3"
									key={step.key}
								>
									<p className="flex items-baseline gap-2">
										{speaker ? (
											<span className="font-bold font-label text-heading-accent text-xs">
												{speaker}
											</span>
										) : null}
										<span className="font-label font-medium text-muted-foreground text-xs">
											Step {step.stepNumber ?? index + 1}
										</span>
									</p>
									{step.text ? (
										<p className="whitespace-pre-line break-words font-medium text-foreground text-sm/snug">
											{chatText(step.text)}
										</p>
									) : null}
									{jobs.texts.map((text) => (
										<p
											className="font-label font-medium text-muted-foreground text-xs/snug"
											key={text}
										>
											{text}
										</p>
									))}
									{places.map((place) => {
										const link = links[refId(place.ref)];
										return link ? (
											<button
												className="flex items-center gap-1.5 self-start rounded-md font-label font-semibold text-heading-accent text-xs outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
												key={`${place.role}:${refId(place.ref)}`}
												onClick={() => actions.onOpen(link)}
												type="button"
											>
												<MapPinIcon
													aria-hidden="true"
													className="size-3.5 stroke-[2.75]"
												/>
												{lead[place.role]} {link.name}
											</button>
										) : null;
									})}
									{jobs.xp > 0 ? (
										<p className="font-bold font-label text-count text-xs">
											Reward {number.format(jobs.xp)} XP
										</p>
									) : null}
								</li>
							);
						})}
					</ol>
				</Section>
			) : null}
		</>
	);
}

/** The areas of a campaign in story order, or the places of a world by kind. */
function PlaceLists({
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

/** The picture on top: the 3D model, else the game's art of the record. */
function Picture({ entity }: { entity: EntityDetail }) {
	const model = CREATURES.includes(entity.kind)
		? artOf(entity).model
		: undefined;
	const icon = iconUrlOf(entity);
	const cover = coverUrlOf(entity, 1280);
	const flat = icon ? (
		// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
		<img
			alt=""
			className="size-[72%] object-contain"
			decoding="async"
			height={256}
			src={icon}
			width={256}
		/>
	) : null;
	if (model) {
		return (
			<ModelViewer
				className="aspect-[4/3] w-full touch-pan-y rounded-xl max-lg:aspect-[2/1]"
				name={entity.name}
				url={assetUrl(model.url)}
			>
				{flat}
			</ModelViewer>
		);
	}
	if (cover) {
		return (
			// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
			<img
				alt=""
				className="aspect-[5/2] w-full rounded-xl bg-moco-night object-cover"
				decoding="async"
				height={562}
				src={cover}
				width={1215}
			/>
		);
	}
	return flat ? (
		<div className="flex h-36 w-full items-center justify-center rounded-xl bg-moco-night lg:h-52 [&_img]:size-auto [&_img]:max-h-[84%] [&_img]:max-w-[84%]">
			{flat}
		</div>
	) : null;
}

/** Kind, variant and name of a record: the head of the panel and of the phone sheet. */
export function RecordTitle({
	compact = false,
	kind,
	name,
	variant,
}: {
	/** One line each, for the phone sheet's title row. */
	compact?: boolean;
	kind: EntityKind;
	name?: string;
	variant?: string;
}) {
	const info = KIND_INFO[kind];
	return (
		<header
			className={cn("flex min-w-0 flex-col", compact ? "gap-1" : "gap-1.5")}
		>
			<p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold font-label text-heading-accent text-xs uppercase tracking-wider">
				{info.label}
				{variant ? (
					<span className="rounded-md bg-muted px-1.5 py-0.5 text-foreground normal-case tracking-normal">
						{variant}
					</span>
				) : null}
			</p>
			<h2 className={cn(compact ? "truncate text-xl" : "break-words text-3xl")}>
				{name ?? info.label}
			</h2>
		</header>
	);
}

/** Why there is no record to show yet, or at all. */
function RecordNotice({
	kind,
	onRetry,
	status,
}: {
	kind: EntityKind;
	onRetry: () => void;
	status: EntityStatus;
}) {
	const what = KIND_INFO[kind].label.toLowerCase();
	if (status === "loading") {
		return (
			<p
				aria-live="polite"
				className="font-label font-medium text-muted-foreground text-sm"
			>
				Loading this {what}.
			</p>
		);
	}
	if (status === "missing") {
		return (
			<p className="rounded-xl bg-muted p-3 font-label font-medium text-foreground text-sm/snug">
				The game data has no released {what} at this address. It may have been
				renamed in a newer game version. Search for it by name.
			</p>
		);
	}
	if (status === "error") {
		return (
			<div className="flex flex-col items-start gap-3 rounded-xl bg-muted p-3">
				<p className="font-label font-medium text-foreground text-sm/snug">
					This {what} did not load. The game data server did not answer.
				</p>
				<button
					className="h-8 rounded-lg bg-moco-action px-3 font-bold font-label text-white text-xs outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={onRetry}
					type="button"
				>
					Try again
				</button>
			</div>
		);
	}
	return null;
}

/** The sections only some kinds of record have. */
function KindSections({
	actions,
	entity,
	stage,
}: {
	actions: RecordActions;
	entity: EntityDetail;
	stage: Stage;
}) {
	const { kind } = entity;
	return (
		<>
			{CREATURES.includes(kind) ? (
				<>
					<Places actions={actions} entity={entity} stage={stage} />
					<Variants entity={entity} />
				</>
			) : null}
			{PLACES.includes(kind) ? (
				<Residents actions={actions} entity={entity} stage={stage} />
			) : null}
			{GEAR.includes(kind) ? <GearLevels entity={entity} /> : null}
			{kind === "questline" ? (
				<QuestSteps actions={actions} entity={entity} />
			) : null}
			{kind === "storyQuest" ? (
				<StoryChat actions={actions} entity={entity} />
			) : null}
			{kind === "campaign" || kind === "world" ? (
				<PlaceLists actions={actions} entity={entity} />
			) : null}
		</>
	);
}

export function RecordPanel({
	actions,
	entity,
	fallbackName,
	history = false,
	kind,
	onRetry,
	showHeader = true,
	stage,
	status,
}: {
	/** False where the screen already shows the title (the phone sheet). */
	showHeader?: boolean;
	/** More than one game version is in the data, so "since" says something. */
	history?: boolean;
	actions: RecordActions;
	entity?: EntityDetail;
	/** The name the list or search already knew, shown until the record is here. */
	fallbackName?: string;
	kind: EntityKind;
	onRetry: () => void;
	stage: Stage;
	status: EntityStatus;
}) {
	return (
		<div className="flex flex-col gap-4" data-record-status={status}>
			{showHeader ? (
				<RecordTitle
					kind={kind}
					name={entity?.name ?? fallbackName}
					variant={entity?.variant}
				/>
			) : null}

			<RecordNotice kind={kind} onRetry={onRetry} status={status} />

			{entity ? (
				<>
					<Picture entity={entity} />
					{entity.description ? (
						<p className="whitespace-pre-line font-medium text-foreground/90 text-sm/relaxed">
							{entity.description}
						</p>
					) : null}
					<Numbers stats={showStats(entity.kind, entity.stats)} />
					<KindSections actions={actions} entity={entity} stage={stage} />
					<p className="font-label font-medium text-muted-foreground text-xs">
						Game version {entity.gameVersion}.
						{history ? ` In the data since ${entity.firstSeenVersion}.` : ""}
					</p>
				</>
			) : null}
		</div>
	);
}
