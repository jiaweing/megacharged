import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	EntityRef,
	GearData,
	QuestlineData,
} from "@mocodb/game-data/entity";
import { Chip, Tag } from "@mocodb/ui/components/tag";
import Link from "next/link";
import { KindTile, SectionHead, StatSheet } from "@/components/game/bits";
import { CategoryBadge } from "@/components/map/category-style";
import { MapEmbed } from "@/components/map/map-embed";
import { entityHref, showStat } from "@/lib/kind-style";
import { getStage, stageOf } from "@/lib/map/atlas";
import {
	creatureOf,
	dataOf,
	groupSpawns,
	mapParam,
	mergePlaces,
	type PlaceChoice,
	placeTag,
	refId,
} from "@/lib/map/entry-links";
import type { EntryLink as MarkerLink } from "@/lib/map/model";
import { sameStats, variantTags } from "@/lib/variants";

const FIRST_PLACES = 6;

function PlaceChip({
	entity,
	place,
	active,
}: {
	entity: EntityDetail;
	place: PlaceChoice;
	active: boolean;
}) {
	const { group, versions } = place;
	return (
		<Link
			aria-current={active ? "true" : undefined}
			className={
				active
					? "moco-slab inline-flex min-h-10 items-center gap-2 px-4.5 py-2 text-left font-black font-heading text-moco-plate-ink text-sm uppercase tracking-wide [--slab-lip:var(--moco-plate-lip)] [--slab:var(--moco-plate)]"
					: "moco-slab inline-flex min-h-10 items-center gap-2 px-4.5 py-2 text-left font-black font-heading text-sm text-white uppercase tracking-wide [--slab-lip:var(--moco-panel)] [--slab:var(--moco-row)] hover:brightness-110"
			}
			href={`${entityHref(entity.kind, entity.slug)}?area=${group.link.slug}`}
			scroll={false}
		>
			{placeTag(group.link) ? (
				<span className="shrink-0 opacity-60">{placeTag(group.link)}</span>
			) : null}
			<span className="min-w-0">{group.link.name}</span>
			{versions.length > 1 ? (
				<span
					className="hidden shrink-0 whitespace-nowrap opacity-60 sm:inline"
					title={`The game has ${versions.length} versions of this rift. This opens the busiest.`}
				>
					{versions.length} versions
				</span>
			) : null}
			<span className="shrink-0 opacity-70">{group.total}</span>
		</Link>
	);
}

export async function CreatureSections({
	entity,
	links,
	pick,
}: {
	entity: EntityDetail;
	links: Record<string, MarkerLink>;
	pick?: string;
}) {
	const data = creatureOf(entity);
	const groups = groupSpawns(data.spawns, links);
	const current = groups.find((g) => g.link.slug === pick) ?? groups[0];
	// Rifts the game ships in several versions under one name show once.
	const places = mergePlaces(groups, current);
	const isCurrent = (place: PlaceChoice) => place.group === current;
	const stage = current ? await getStage(mapParam(current.link)) : undefined;
	// Variants with the very same numbers add nothing to the stat sheet below.
	const withStats = data.variants.filter((v) => v.stats.length > 0);
	const variants = sameStats(withStats) ? [] : withStats;
	const tags = variantTags(variants);

	return (
		<>
			<section className="flex flex-col gap-8">
				<SectionHead
					accent="grounds"
					tag="Where to find it"
					title="Hunting"
					tone="orange"
				>
					<p className="max-w-2xl font-medium text-base/relaxed text-muted-foreground">
						{places.length > 0
							? `Turns up in ${places.length} ${places.length === 1 ? "place" : "places"}. Pick one to see its spawn points on the map.`
							: "No released map places this one. It may come from a rift or dojo script or an event."}
					</p>
				</SectionHead>
				{groups.length > 0 ? (
					<div className="flex flex-col gap-3">
						{/* One swipeable row on a phone, so long place names do not stack
						    one per line; wrapping rows from sm up. */}
						<ul className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
							{places
								.filter(
									(place, index) => index < FIRST_PLACES || isCurrent(place)
								)
								.map((place) => (
									<li
										className="shrink-0"
										key={refId(place.versions[0]?.ref ?? place.group.ref)}
									>
										<PlaceChip
											active={isCurrent(place)}
											entity={entity}
											place={place}
										/>
									</li>
								))}
						</ul>
						{places.length > FIRST_PLACES ? (
							<details className="group/more">
								<summary className="moco-slab inline-flex h-9 cursor-pointer list-none items-center px-4 font-black font-heading text-white text-xs uppercase tracking-wide [--slab-lip:var(--moco-night)] [--slab:var(--moco-tab-off)] hover:[--slab:var(--moco-row)] [&::-webkit-details-marker]:hidden">
									<span className="group-open/more:hidden">
										{places.length - FIRST_PLACES} more places
									</span>
									<span className="hidden group-open/more:inline">
										Fewer places
									</span>
								</summary>
								<ul className="mt-3 flex flex-wrap gap-2.5">
									{places
										.filter(
											(place, index) =>
												index >= FIRST_PLACES && !isCurrent(place)
										)
										.map((place) => (
											<li
												key={refId(place.versions[0]?.ref ?? place.group.ref)}
											>
												<PlaceChip
													active={false}
													entity={entity}
													place={place}
												/>
											</li>
										))}
								</ul>
							</details>
						) : null}
					</div>
				) : null}
				{current && stage ? (
					<div className="flex flex-col gap-3">
						<p className="font-black font-heading text-heading text-lg uppercase">
							<Link
								className="underline decoration-3 decoration-heading-accent underline-offset-4 hover:text-heading-accent"
								href={entityHref(current.link.kind, current.link.slug)}
							>
								{current.link.name}
							</Link>{" "}
							<span className="text-muted-foreground">
								{current.sites.length}{" "}
								{current.sites.length === 1 ? "zone" : "zones"}
							</span>
						</p>
						<MapEmbed
							focus={`${entity.kind}:${entity.key}`}
							key={stage.param}
							stage={stage}
						/>
					</div>
				) : null}
			</section>

			{variants.length > 1 ? (
				<section className="flex flex-col gap-8">
					<SectionHead
						accent="new tricks"
						tag="Variants"
						title="Same name,"
						tone="violet"
					/>
					<ul className="grid gap-4 *:min-w-0 md:grid-cols-2">
						{variants.map((variant) => (
							<li
								className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-[0_4px_0_var(--surface-lip)]"
								key={variant.character}
							>
								<div className="flex items-center justify-between gap-3">
									<p className="min-w-0 font-black font-heading text-heading text-lg uppercase">
										{entity.name}
									</p>
									<Tag tone="navy">{tags.get(variant.character)}</Tag>
								</div>
								<StatSheet className="sm:grid-cols-1" stats={variant.stats} />
							</li>
						))}
					</ul>
				</section>
			) : null}
		</>
	);
}

export async function PlaceSections({
	entity,
	links,
}: {
	entity: EntityDetail;
	links: Record<string, MarkerLink>;
}) {
	const data = entity.data as AreaData;
	const stage = await stageOf(entity);
	const list = (stage?.groups ?? []).filter((group) => group.entry);
	const campaign = data.campaign ? links[refId(data.campaign)] : undefined;

	return (
		<>
			{stage ? (
				<section className="flex flex-col gap-8">
					<SectionHead
						accent="ground"
						tag="Area map"
						title="Know the"
						tone="mint"
					/>
					<MapEmbed stage={stage} />
				</section>
			) : null}

			{list.length > 0 ? (
				<section className="flex flex-col gap-8">
					<SectionHead
						accent="locals"
						tag="Who lives here"
						title="The"
						tone="orange"
					/>
					<ul className="grid gap-3 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
						{list.map((group) =>
							group.entry ? (
								<li key={group.id}>
									<Link
										className="flex items-center gap-3 rounded-2xl bg-card p-3.5 shadow-[0_4px_0_var(--surface-lip)] outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
										href={entityHref(group.entry.kind, group.entry.slug)}
									>
										<CategoryBadge
											cat={group.cat}
											className="size-9"
											glyph={group.glyph}
											iconUrl={group.iconUrl}
										/>
										<span className="min-w-0 flex-1 truncate font-black font-heading text-heading uppercase">
											{group.name}
										</span>
										<Chip>{group.count}</Chip>
									</Link>
								</li>
							) : null
						)}
					</ul>
				</section>
			) : null}

			{campaign || data.gameMode ? (
				<section className="flex flex-wrap gap-3">
					{data.gameMode ? <Tag tone="navy">Mode {data.gameMode}</Tag> : null}
					{data.worldType ? (
						<Tag tone="blue">World {data.worldType}</Tag>
					) : null}
					{campaign ? (
						<Link href={entityHref(campaign.kind, campaign.slug)}>
							<Tag tone="orange">Part of {campaign.name}</Tag>
						</Link>
					) : null}
				</section>
			) : null}
		</>
	);
}

export function GearSections({ entity }: { entity: EntityDetail }) {
	const data = dataOf<GearData>(entity);
	const levels = (data.levels ?? []).filter((level) => level.length > 0);
	const columns = levels[0]?.map((stat) => showStat(stat).label) ?? [];
	return (
		<>
			<section className="flex flex-col gap-6">
				<SectionHead
					accent="stats"
					tag={data.gearType || "Gear"}
					title="Base"
					tone="amber"
				/>
				<StatSheet stats={entity.stats} />
			</section>
			{levels.length > 0 ? (
				<section className="flex flex-col gap-6">
					<SectionHead
						accent="by level"
						tag="Levels"
						title="Level"
						tone="violet"
					/>
					<div className="overflow-x-auto rounded-3xl bg-card p-2 shadow-[0_4px_0_var(--surface-lip)]">
						<table className="w-full min-w-[32rem] border-separate border-spacing-y-1 text-left">
							<thead>
								<tr>
									<th className="px-4 py-2 font-black font-heading text-muted-foreground text-xs uppercase tracking-wide">
										Level
									</th>
									{columns.map((label) => (
										<th
											className="px-4 py-2 font-black font-heading text-muted-foreground text-xs uppercase tracking-wide"
											key={label}
										>
											{label}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{levels.map((level, index) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: levels are an ordered list
									<tr className="odd:bg-muted" key={index}>
										<td className="rounded-l-xl px-4 py-2.5">
											<Chip>{index + 1}</Chip>
										</td>
										{level.map((stat) => (
											<td
												className="px-4 py-2.5 font-black font-heading text-heading tabular-nums last:rounded-r-xl"
												key={`${stat.source}-${stat.label}`}
											>
												{showStat(stat).value}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>
			) : null}
		</>
	);
}

export function QuestSections({
	entity,
	links,
}: {
	entity: EntityDetail;
	links: Record<string, MarkerLink>;
}) {
	const data = dataOf<QuestlineData>(entity);
	const area = data.area ? links[refId(data.area)] : undefined;
	return (
		<section className="flex flex-col gap-8">
			<SectionHead accent="step" tag="Questline" title="Step by" tone="violet">
				{area ? (
					<p className="font-medium text-base text-muted-foreground">
						Starts in{" "}
						<Link
							className="font-bold text-heading-accent underline underline-offset-4"
							href={entityHref(area.kind, area.slug)}
						>
							{area.name}
						</Link>
						.
					</p>
				) : null}
			</SectionHead>
			<ol className="flex max-w-3xl flex-col gap-4 *:min-w-0">
				{(data.steps ?? []).map((step, index) => (
					<li
						className="flex gap-4 rounded-3xl bg-card p-5 shadow-[0_4px_0_var(--surface-lip)]"
						// biome-ignore lint/suspicious/noArrayIndexKey: quest steps are an ordered list
						key={index}
					>
						<Chip className="mt-0.5 h-fit">Q{index + 1}</Chip>
						<div className="flex min-w-0 flex-col gap-2">
							<p className="whitespace-pre-line font-semibold text-base/relaxed text-card-foreground">
								{step.text}
							</p>
							{step.objectives?.length ? (
								<ul className="flex flex-wrap gap-2">
									{step.objectives.map((objective) => (
										<li
											className="rounded-lg bg-muted px-2.5 py-1 font-semibold text-muted-foreground text-sm"
											key={objective}
										>
											{objective}
										</li>
									))}
								</ul>
							) : null}
							{step.reward ? (
								<Tag className="max-w-full whitespace-normal" tone="amber">
									Reward {step.reward}
								</Tag>
							) : null}
						</div>
					</li>
				))}
			</ol>
		</section>
	);
}

export function WorldSections({
	entity,
	links,
}: {
	entity: EntityDetail;
	links: Record<string, MarkerLink>;
}) {
	const refs = (entity.data as { areas?: EntityRef[] }).areas ?? [];
	const resolved = refs
		.map((ref) => links[refId(ref)])
		.filter((l): l is MarkerLink => !!l);
	const areas = resolved.filter((l) => l.kind === "area");
	const rifts = resolved.filter((l) => l.kind === "rift");
	const dojos = resolved.filter((l) => l.kind === "dojo");
	return (
		<section className="flex flex-col gap-10">
			<SectionHead
				accent="go"
				tag="Inside this world"
				title="Places to"
				tone="mint"
			/>
			{[
				{ items: areas, kind: "area" as const, label: "Areas" },
				{ items: rifts, kind: "rift" as const, label: "Rifts" },
				{ items: dojos, kind: "dojo" as const, label: "Dojos" },
			].map(({ items, label, kind }) =>
				items.length > 0 ? (
					<div className="flex flex-col gap-4" key={label}>
						<h3 className="text-2xl">
							{label}{" "}
							<span className="text-heading-accent">{items.length}</span>
						</h3>
						<ul className="grid gap-3 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
							{items.map((link) => (
								<li key={link.slug}>
									<Link
										className="flex items-center gap-3 rounded-2xl bg-card p-3.5 shadow-[0_4px_0_var(--surface-lip)] outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
										href={entityHref(link.kind, link.slug)}
									>
										<KindTile kind={kind} size="sm" />
										<span className="truncate font-black font-heading text-heading uppercase">
											{link.name}
										</span>
									</Link>
								</li>
							))}
						</ul>
					</div>
				) : null
			)}
		</section>
	);
}
