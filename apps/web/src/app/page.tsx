import type { EntityDetail, EntitySummary } from "@mocodb/game-data/api";
import type { CampaignData } from "@mocodb/game-data/entity";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { buttonVariants } from "@mocodb/ui/components/button";
import { Shards } from "@mocodb/ui/components/shards";
import { Tag } from "@mocodb/ui/components/tag";
import { cn } from "@mocodb/ui/lib/utils";
import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";

import ApiStatus from "@/components/api-status";
import { KindTile, SearchBox, SectionHead } from "@/components/game/bits";
import { CampaignMap } from "@/components/game/campaign-map";
import type { MarkerLink } from "@/components/game/map-view";
import { getEntities, getEntity, getVersions } from "@/lib/game-api";
import {
	entityHref,
	KIND_STYLE,
	kindHref,
	SHELF_ORDER,
	showStat,
} from "@/lib/kind-style";

const number = new Intl.NumberFormat("en");
const WANTED = 6;

const health = (item: EntitySummary): number => {
	const value = item.stats.find((s) => s.label === "Health")?.value;
	return typeof value === "number" ? value : 0;
};

/** The toughest bosses, one per name. */
function mostWanted(bosses: EntitySummary[]): EntitySummary[] {
	const byName = new Map<string, EntitySummary>();
	for (const boss of bosses) {
		const seen = byName.get(boss.name);
		if (!seen || health(boss) > health(seen)) {
			byName.set(boss.name, boss);
		}
	}
	return [...byName.values()]
		.sort((a, b) => health(b) - health(a))
		.slice(0, WANTED);
}

const linksOf = (entity: EntityDetail): Record<string, MarkerLink> => {
	const out: Record<string, MarkerLink> = {};
	for (const [id, ref] of Object.entries(entity.linked)) {
		out[id] = { kind: ref.kind, name: ref.name, slug: ref.slug };
	}
	return out;
};

const POSTER_TONES = [
	"bg-moco-orange text-white [--lip:var(--cta-lip)]",
	"bg-moco-violet text-white [--lip:var(--primary-lip)]",
	"bg-moco-blue text-white [--lip:#1a0a9e]",
	"bg-moco-amber text-moco-navy [--lip:#b97700]",
	"bg-moco-mint text-moco-navy [--lip:#3fbfa6]",
	"bg-moco-navy text-white [--lip:#000000] dark:bg-white dark:text-moco-navy dark:[--lip:#8b85c9]",
] as const;

export default async function Home() {
	const [versions, bosses, campaigns] = await Promise.all([
		getVersions(),
		getEntities("boss"),
		getEntities("campaign"),
	]);
	const firstCampaign = campaigns?.[0];
	const campaign = firstCampaign
		? await getEntity("campaign", firstCampaign.slug)
		: undefined;
	const counts = versions?.versions[0]?.counts ?? {};
	const total = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);
	const wanted = bosses ? mostWanted(bosses) : [];

	return (
		<>
			<section className="moco-band overflow-hidden">
				<Shards />
				<div className="mx-auto grid w-full max-w-6xl gap-10 px-5 pt-12 pb-32 md:grid-cols-[1.2fr_1fr] md:items-center md:px-8 md:pt-20 md:pb-44">
					<div className="flex min-w-0 flex-col items-start gap-6">
						<Tag tone="orange">Unofficial fan site</Tag>
						<h1 className="moco-display text-[clamp(2.9rem,10.5vw,6.5rem)] text-white">
							The mo.co
							<span className="block text-moco-mint">field guide</span>
						</h1>
						<p className="max-w-lg font-medium text-lg/relaxed text-white/85">
							Every boss, monster, area and piece of gear, read from the
							game&apos;s released data. Find out what spawns where before you
							jump in.
						</p>
						<SearchBox className="max-w-xl" size="lg" />
						<div className="flex flex-wrap gap-3">
							<Link
								className={buttonVariants({ size: "lg", variant: "cta" })}
								href="/map"
							>
								Open the map
							</Link>
							<Link
								className={cn(
									buttonVariants({ size: "lg", variant: "secondary" }),
									"bg-moco-mint text-moco-navy [--lip:#3fbfa6]"
								)}
								href={kindHref("boss")}
							>
								Browse bosses
							</Link>
						</div>
					</div>

					<div className="flex flex-col gap-10 md:items-end">
						<div
							className="moco-bubble max-w-sm md:-rotate-2"
							data-tail="right"
							data-tone="orange"
						>
							<p className="font-black text-sm text-white/85 uppercase tracking-wide">
								Game version {versions?.latest ?? "unknown"}
							</p>
							<p className="moco-display mt-2 text-5xl leading-none md:text-6xl">
								{total > 0 ? number.format(total) : "Soon"}
							</p>
							<p className="mt-2 font-semibold text-base/snug text-white/90">
								entries so far, from {number.format(counts.boss ?? 0)} bosses to{" "}
								{number.format(counts.rift ?? 0)} rifts.
							</p>
						</div>
						<div
							className="moco-bubble w-full max-w-xs md:mr-16"
							data-tone="blue"
						>
							<ApiStatus />
						</div>
					</div>
				</div>
				<div className="moco-slash" />
			</section>

			{wanted.length > 0 ? (
				<section className="mx-auto w-full max-w-6xl px-5 pt-6 pb-16 md:px-8 md:pb-24">
					<div className="flex flex-wrap items-end justify-between gap-4">
						<SectionHead
							accent="big ones"
							tag="Most wanted"
							title="The"
							tone="orange"
						/>
						<Link
							className="inline-flex items-center gap-1.5 font-black font-heading text-heading-accent text-sm uppercase tracking-wide hover:underline"
							href={kindHref("boss")}
						>
							All {number.format(counts.boss ?? 0)} bosses
							<ArrowRightIcon className="size-4 stroke-3" />
						</Link>
					</div>
					<ol className="mt-10 grid gap-5 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
						{wanted.map((boss, index) => {
							const hp = boss.stats.find((s) => s.label === "Health");
							return (
								<li key={boss.slug}>
									<Link
										className={cn(
											"group relative flex h-full flex-col gap-6 overflow-hidden rounded-3xl p-6 shadow-[0_6px_0_var(--lip)] outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-1 hover:shadow-[0_10px_0_var(--lip)] focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none",
											POSTER_TONES[index % POSTER_TONES.length]
										)}
										href={entityHref("boss", boss.slug)}
									>
										<span
											aria-hidden="true"
											className="moco-display pointer-events-none absolute -right-3 -bottom-6 text-[8rem] leading-none opacity-15"
										>
											{index + 1}
										</span>
										<div className="flex items-center justify-between">
											<span className="rounded-lg bg-black/15 px-2.5 py-1 font-black font-heading text-xs uppercase tracking-wider">
												Wanted #{index + 1}
											</span>
											<KindTile
												className="bg-white text-moco-orange transition-transform group-hover:rotate-6"
												kind="boss"
												size="sm"
											/>
										</div>
										<div className="relative">
											<p className="font-black font-heading text-3xl uppercase leading-none tracking-tight">
												{boss.name}
											</p>
											{hp ? (
												<p className="mt-3 flex items-baseline gap-2">
													<span className="moco-display text-3xl tabular-nums leading-none">
														{showStat(hp).value}
													</span>
													<span className="font-bold text-sm opacity-80">
														health
													</span>
												</p>
											) : null}
										</div>
									</Link>
								</li>
							);
						})}
					</ol>
				</section>
			) : null}

			{campaign ? (
				<section className="moco-band overflow-hidden">
					<div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-16 md:px-8 md:py-24">
						<div className="flex flex-wrap items-end justify-between gap-4">
							<div className="flex flex-col items-start gap-3">
								<Tag tone="mint">The map</Tag>
								<h2 className="text-3xl text-white md:text-5xl">
									{campaign.name},{" "}
									<span className="text-moco-mint">area by area</span>
								</h2>
							</div>
							<Link
								className={buttonVariants({ size: "lg", variant: "cta" })}
								href="/map"
							>
								Open the map
							</Link>
						</div>
						<CampaignMap
							data={campaign.data as CampaignData}
							links={linksOf(campaign)}
							onBand
						/>
					</div>
				</section>
			) : null}

			<section className="mx-auto w-full max-w-6xl px-5 pt-16 pb-20 md:px-8 md:pt-24 md:pb-28">
				<SectionHead
					accent="shelf"
					tag="The database"
					title="Pick a"
					tone="violet"
				/>
				<ul className="mt-10 grid gap-5 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
					{SHELF_ORDER.slice(0, 9).map((kind: EntityKind) => (
						<li key={kind}>
							<Link
								className="group flex h-full flex-col gap-5 rounded-3xl bg-card p-6 text-card-foreground shadow-[0_6px_0_var(--surface-lip)] outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 hover:shadow-[0_8px_0_var(--surface-lip)] focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none"
								href={kindHref(kind)}
							>
								<div className="flex items-start justify-between">
									<KindTile
										className="transition-transform group-hover:rotate-0"
										kind={kind}
									/>
									<span className="moco-display text-3xl text-heading-accent tabular-nums">
										{number.format(counts[kind] ?? 0)}
									</span>
								</div>
								<div>
									<h3 className="text-2xl">{KIND_INFO[kind].plural}</h3>
									<p className="mt-2 font-medium text-base/snug text-muted-foreground">
										{KIND_STYLE[kind].blurb}
									</p>
								</div>
							</Link>
						</li>
					))}
				</ul>
				<div className="mt-10 flex justify-center">
					<Link className={buttonVariants({ size: "lg" })} href="/db">
						See every shelf
					</Link>
				</div>
			</section>
		</>
	);
}
