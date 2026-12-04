import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	CampaignData,
	CreatureData,
	EntityRef,
	GearData,
	QuestlineData,
	SpawnSite,
} from "@mocodb/game-data/entity";
import {
	type EntityKind,
	KIND_INFO,
	kindFromPath,
} from "@mocodb/game-data/kinds";
import { buttonVariants } from "@mocodb/ui/components/button";
import { Chip, Tag } from "@mocodb/ui/components/tag";
import { MapIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
	HeroStats,
	KindTile,
	Offline,
	PageBand,
	SectionHead,
	StatSheet,
} from "@/components/game/bits";
import { CampaignMap } from "@/components/game/campaign-map";
import { CategoryBadge } from "@/components/map/category-style";
import { MapEmbed } from "@/components/map/map-embed";
import { iconUrlOf } from "@/lib/asset";
import { getEntity } from "@/lib/game-api";
import { entityHref, KIND_STYLE, kindHref, showStat } from "@/lib/kind-style";
import { getStage, stageOf } from "@/lib/map/atlas";
import { type EntryLink as MarkerLink, mapHref } from "@/lib/map/model";

type Params = Promise<{ kind: string; slug: string }>;
type Search = Promise<{ area?: string }>;

const CREATURES: EntityKind[] = ["monster", "boss", "event"];
const PLACES: EntityKind[] = ["area", "rift"];
const GEAR: EntityKind[] = ["weapon", "gadget", "passive", "upgradeCore"];

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const { kind: path, slug } = await params;
	const kind = kindFromPath(path);
	if (!kind) {
		return {};
	}
	const entity = await getEntity(kind, slug);
	if (!entity) {
		return { title: KIND_INFO[kind].label };
	}
	return {
		description:
			entity.description ??
			`${entity.name}, a ${KIND_INFO[kind].label.toLowerCase()} in mo.co.`,
		title: `${entity.name} (${KIND_INFO[kind].label})`,
	};
}

const refId = (ref: EntityRef) => `${ref.kind}:${ref.key}`;

const toLinks = (entity: EntityDetail): Record<string, MarkerLink> => {
	const out: Record<string, MarkerLink> = {};
	for (const [id, ref] of Object.entries(entity.linked)) {
		out[id] = { kind: ref.kind, name: ref.name, slug: ref.slug };
	}
	for (const ref of entity.refs) {
		out[refId(ref)] = { kind: ref.kind, name: ref.name, slug: ref.slug };
	}
	return out;
};

/** The address value of a place on the map: areas by slug, rifts with a prefix. */
const mapParam = (link: MarkerLink): string =>
	link.kind === "area" ? link.slug : `${link.kind}:${link.slug}`;

/** Where the "Show on map" button of an entry leads, when it is on a map at all. */
function mapTarget(
	entity: EntityDetail,
	links: Record<string, MarkerLink>
): ReturnType<typeof mapHref> | undefined {
	const focus = `${entity.kind}:${entity.key}`;
	if (PLACES.includes(entity.kind)) {
		return (entity.data as AreaData).map
			? mapHref(mapParam(entity))
			: undefined;
	}
	if (CREATURES.includes(entity.kind)) {
		const [busiest] = groupSpawns((entity.data as CreatureData).spawns, links);
		return busiest ? mapHref(mapParam(busiest.link), focus) : undefined;
	}
	if (entity.kind === "questline") {
		const { area } = entity.data as QuestlineData;
		const link = area ? links[refId(area)] : undefined;
		return link ? mapHref(mapParam(link)) : undefined;
	}
}

interface SpawnGroup {
	link: MarkerLink;
	ref: EntityRef;
	sites: SpawnSite[];
	total: number;
}

function groupSpawns(
	spawns: SpawnSite[],
	links: Record<string, MarkerLink>
): SpawnGroup[] {
	const groups = new Map<string, SpawnGroup>();
	for (const site of spawns) {
		const link = links[refId(site.area)];
		if (!link) {
			continue;
		}
		const id = refId(site.area);
		const group = groups.get(id) ?? {
			link,
			ref: site.area,
			sites: [],
			total: 0,
		};
		group.sites.push(site);
		group.total += site.placements;
		groups.set(id, group);
	}
	return [...groups.values()].sort((a, b) => b.total - a.total);
}

export default async function EntityPage({
	params,
	searchParams,
}: {
	params: Params;
	searchParams: Search;
}) {
	const [{ kind: path, slug }, query] = await Promise.all([
		params,
		searchParams,
	]);
	const kind = kindFromPath(path);
	if (!kind) {
		notFound();
	}
	const entity = await getEntity(kind, slug);
	if (entity === null) {
		notFound();
	}
	if (!entity) {
		return <Offline what="this entry" />;
	}
	const links = toLinks(entity);
	const onMap = mapTarget(entity, links);

	return (
		<>
			<PageBand>
				<nav
					aria-label="Breadcrumb"
					className="mb-6 flex items-center gap-2 font-black font-heading text-sm uppercase tracking-wide"
				>
					<Link className="text-moco-mint hover:text-white" href="/db">
						Database
					</Link>
					<span aria-hidden="true" className="text-white/40">
						/
					</span>
					<Link
						className="text-moco-mint hover:text-white"
						href={kindHref(kind)}
					>
						{KIND_INFO[kind].plural}
					</Link>
				</nav>
				<div className="grid gap-8 md:grid-cols-[1fr_auto] md:items-end">
					<div className="flex min-w-0 items-start gap-5 md:gap-7">
						<KindTile
							className="hidden sm:flex"
							iconUrl={iconUrlOf(entity)}
							kind={kind}
							size="lg"
						/>
						<div className="flex min-w-0 flex-col items-start gap-3">
							<Tag tone={KIND_STYLE[kind].tone}>{KIND_INFO[kind].label}</Tag>
							<h1 className="moco-display break-words text-[clamp(2.2rem,8vw,4.75rem)] text-white">
								{entity.name}
							</h1>
							{entity.description ? (
								<p className="max-w-2xl whitespace-pre-line font-medium text-lg/relaxed text-white/85">
									{entity.description}
								</p>
							) : null}
							{onMap ? (
								<Link
									className={buttonVariants({ size: "lg", variant: "cta" })}
									href={onMap}
								>
									<MapIcon data-icon="inline-start" />
									Show on map
								</Link>
							) : null}
						</div>
					</div>
					<p className="font-semibold text-sm text-white/60 md:text-right">
						Game version {entity.gameVersion}
						<br />
						In the data since {entity.firstSeenVersion}
					</p>
				</div>
				<div className="mt-8">
					<HeroStats stats={entity.stats} />
				</div>
			</PageBand>

			<div className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-5 pt-2 pb-20 md:gap-20 md:px-8 md:pb-28">
				{CREATURES.includes(kind) ? (
					<CreatureSections entity={entity} links={links} pick={query.area} />
				) : null}
				{PLACES.includes(kind) ? (
					<PlaceSections entity={entity} links={links} />
				) : null}
				{GEAR.includes(kind) ? <GearSections entity={entity} /> : null}
				{kind === "questline" ? (
					<QuestSections entity={entity} links={links} />
				) : null}
				{kind === "campaign" ? (
					<section className="flex flex-col gap-8">
						<SectionHead
							accent="route"
							tag="Campaign map"
							title="The"
							tone="blue"
						/>
						<CampaignMap data={entity.data as CampaignData} links={links} />
					</section>
				) : null}
				{kind === "world" ? (
					<WorldSections entity={entity} links={links} />
				) : null}

				{entity.stats.length > 4 ||
				(!GEAR.includes(kind) && entity.stats.length > 0) ? (
					<section className="flex flex-col gap-6">
						<SectionHead
							accent="number"
							tag="Stat sheet"
							title="Every"
							tone="navy"
						/>
						<StatSheet stats={entity.stats} />
						<p className="font-medium text-muted-foreground text-sm">
							Hover a row to see which table and column of the game data it
							comes from.
						</p>
					</section>
				) : null}
			</div>
		</>
	);
}

const FIRST_PLACES = 6;

function PlaceChip({
	entity,
	group,
	active,
}: {
	entity: EntityDetail;
	group: SpawnGroup;
	active: boolean;
}) {
	return (
		<Link
			aria-current={active ? "true" : undefined}
			className={
				active
					? "inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 font-black font-heading text-primary-foreground text-sm uppercase tracking-wide shadow-[0_4px_0_var(--primary-lip)]"
					: "inline-flex h-10 items-center gap-2 rounded-xl bg-card px-4 font-black font-heading text-heading text-sm uppercase tracking-wide shadow-[0_4px_0_var(--surface-lip)] hover:bg-accent"
			}
			href={`${entityHref(entity.kind, entity.slug)}?area=${group.link.slug}`}
			scroll={false}
		>
			{group.link.kind === "rift" ? (
				<span className="opacity-60">Rift</span>
			) : null}
			{group.link.name}
			<span className="opacity-70">{group.total}</span>
		</Link>
	);
}

async function CreatureSections({
	entity,
	links,
	pick,
}: {
	entity: EntityDetail;
	links: Record<string, MarkerLink>;
	pick?: string;
}) {
	const data = entity.data as CreatureData;
	const groups = groupSpawns(data.spawns, links);
	const current = groups.find((g) => g.link.slug === pick) ?? groups[0];
	const stage = current ? await getStage(mapParam(current.link)) : undefined;
	const variants = data.variants.filter((v) => v.stats.length > 0);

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
						{groups.length > 0
							? `Turns up in ${groups.length} ${groups.length === 1 ? "place" : "places"}. Pick one to see its spawn points on the map.`
							: "No released map places this one. It may come from a rift script or an event."}
					</p>
				</SectionHead>
				{groups.length > 0 ? (
					<div className="flex flex-col gap-3">
						<ul className="flex flex-wrap gap-2.5">
							{groups
								.filter(
									(group, index) => index < FIRST_PLACES || group === current
								)
								.map((group) => (
									<li key={refId(group.ref)}>
										<PlaceChip
											active={group === current}
											entity={entity}
											group={group}
										/>
									</li>
								))}
						</ul>
						{groups.length > FIRST_PLACES ? (
							<details className="group/more">
								<summary className="inline-flex h-9 cursor-pointer list-none items-center rounded-xl bg-muted px-4 font-black font-heading text-heading text-xs uppercase tracking-wide hover:bg-accent [&::-webkit-details-marker]:hidden">
									<span className="group-open/more:hidden">
										{groups.length - FIRST_PLACES} more places
									</span>
									<span className="hidden group-open/more:inline">
										Fewer places
									</span>
								</summary>
								<ul className="mt-3 flex flex-wrap gap-2.5">
									{groups
										.filter(
											(group, index) =>
												index >= FIRST_PLACES && group !== current
										)
										.map((group) => (
											<li key={refId(group.ref)}>
												<PlaceChip
													active={false}
													entity={entity}
													group={group}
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
								className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-[0_6px_0_var(--surface-lip)]"
								key={variant.character}
							>
								<div className="flex items-center justify-between gap-3">
									<p className="break-all font-black font-heading text-heading text-lg uppercase">
										{variant.character}
									</p>
									<Tag tone="navy">{variant.characterType}</Tag>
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

function PlaceSections({
	entity,
	links,
}: {
	entity: EntityDetail;
	links: Record<string, MarkerLink>;
}) {
	const data = entity.data as AreaData;
	const stage = stageOf(entity);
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

function GearSections({ entity }: { entity: EntityDetail }) {
	const data = entity.data as GearData;
	const levels = data.levels.filter((level) => level.length > 0);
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
					<div className="overflow-x-auto rounded-3xl bg-card p-2 shadow-[0_6px_0_var(--surface-lip)]">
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

function QuestSections({
	entity,
	links,
}: {
	entity: EntityDetail;
	links: Record<string, MarkerLink>;
}) {
	const data = entity.data as QuestlineData;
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
				{data.steps.map((step, index) => (
					<li
						className="flex gap-4 rounded-3xl bg-card p-5 shadow-[0_6px_0_var(--surface-lip)]"
						// biome-ignore lint/suspicious/noArrayIndexKey: quest steps are an ordered list
						key={index}
					>
						<Chip className="mt-0.5 h-fit">Q{index + 1}</Chip>
						<div className="flex min-w-0 flex-col gap-2">
							<p className="whitespace-pre-line font-semibold text-base/relaxed text-card-foreground">
								{step.text}
							</p>
							{step.objectives.length > 0 ? (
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

function WorldSections({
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
