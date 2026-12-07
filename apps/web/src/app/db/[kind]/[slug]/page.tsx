import type { CampaignData } from "@mocodb/game-data/entity";
import { KIND_INFO, kindFromPath } from "@mocodb/game-data/kinds";
import { hasPatchHistory } from "@mocodb/game-data/site";
import { buttonVariants } from "@mocodb/ui/components/button";
import { Tag } from "@mocodb/ui/components/tag";
import { MapIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
	HeroStats,
	KindTile,
	Offline,
	PageBand,
	SectionHead,
	StatSheet,
} from "@/components/game/bits";
import { CampaignMap } from "@/components/game/campaign-map";
import {
	CreatureSections,
	GearSections,
	PlaceSections,
	QuestSections,
	WorldSections,
} from "@/components/game/entry-sections";
import {
	HistorySection,
	RemovedNotice,
	VersionNote,
} from "@/components/game/history-section";
import { ModelViewer } from "@/components/game/model-viewer";
import { artOf, assetUrl, bandCoverOf, iconUrlOf } from "@/lib/asset";
import { getEntity, getHistory, getVersions } from "@/lib/game-api";
import { entityHref, KIND_STYLE, kindHref } from "@/lib/kind-style";
import {
	CREATURES,
	GEAR,
	mapTarget,
	PLACES,
	toLinks,
} from "@/lib/map/entry-links";
import { getKindGlyphs } from "@/lib/map/glyphs";

type Params = Promise<{ kind: string; slug: string }>;
type Search = Promise<{ area?: string }>;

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
		// A record that left the game keeps its page for the patch notes, out of search.
		...(entity.removedInVersion ? { robots: { index: false } } : {}),
		title: `${entity.name} (${KIND_INFO[kind].label})`,
	};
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
	const [entity, glyphs, history, versions] = await Promise.all([
		getEntity(kind, slug),
		getKindGlyphs(),
		getHistory(kind, slug),
		getVersions(),
	]);
	if (entity === null) {
		notFound();
	}
	if (!entity) {
		return <Offline what="this entry" />;
	}
	// An old slug of a renamed record answers with the record as it is now.
	if (entity.slug !== slug) {
		redirect(entityHref(kind, entity.slug));
	}
	const links = toLinks(entity);
	const onMap = mapTarget(entity, links);
	// The API may leave the stats out; an entry without them still gets a page.
	const stats = entity.stats ?? [];
	const model = CREATURES.includes(kind) ? artOf(entity).model : undefined;

	return (
		<>
			<PageBand coverUrl={bandCoverOf(entity)}>
				<nav
					aria-label="Breadcrumb"
					className="mb-6 flex items-center gap-2 font-black font-heading text-sm uppercase tracking-wide"
				>
					<Link className="moco-back" href="/db">
						Database
					</Link>
					<span aria-hidden="true" className="text-white/40">
						/
					</span>
					<Link
						className="text-moco-cyan hover:text-white"
						href={kindHref(kind)}
					>
						{KIND_INFO[kind].plural}
					</Link>
				</nav>
				<RemovedNotice entity={entity} />
				<div className="grid gap-8 md:grid-cols-[1fr_auto] md:items-end">
					<div className="flex min-w-0 items-start gap-5 md:gap-7">
						<KindTile
							className="hidden sm:flex"
							glyph={glyphs[kind]}
							iconUrl={iconUrlOf(entity)}
							kind={kind}
							size="lg"
						/>
						<div className="flex min-w-0 flex-col items-start gap-3">
							<div className="flex flex-wrap items-center gap-2">
								<Tag tone={KIND_STYLE[kind].tone}>{KIND_INFO[kind].label}</Tag>
								{entity.variant ? (
									<Tag tone="mint">{entity.variant}</Tag>
								) : null}
							</div>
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
					<div className="flex flex-col gap-4 md:items-end">
						{model ? (
							<ModelViewer
								className="aspect-square w-full max-w-sm touch-pan-y md:w-80"
								name={entity.name}
								url={assetUrl(model.url)}
							>
								<KindTile
									glyph={glyphs[kind]}
									iconUrl={iconUrlOf(entity)}
									kind={kind}
									size="lg"
								/>
							</ModelViewer>
						) : null}
						<VersionNote entity={entity} />
					</div>
				</div>
				<div className="mt-8">
					<HeroStats stats={stats} />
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

				{stats.length > 4 || (!GEAR.includes(kind) && stats.length > 0) ? (
					<section className="flex flex-col gap-6">
						<SectionHead
							accent="number"
							tag="Stat sheet"
							title="Every"
							tone="navy"
						/>
						<StatSheet stats={stats} />
						<p className="font-medium text-muted-foreground text-sm">
							Hover a row to see which table and column of the game data it
							comes from.
						</p>
					</section>
				) : null}

				{/* With one version every record would show the same single line. */}
				{hasPatchHistory(versions?.versions) ? (
					<HistorySection history={history} />
				) : null}
			</div>
		</>
	);
}
