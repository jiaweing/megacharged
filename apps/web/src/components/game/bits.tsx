import type { EntitySummary } from "@mocodb/game-data/api";
import type { Stat } from "@mocodb/game-data/entity";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { Shards } from "@mocodb/ui/components/shards";
import { Tag } from "@mocodb/ui/components/tag";
import { cn } from "@mocodb/ui/lib/utils";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import type * as React from "react";

import { GlyphMark } from "@/components/map/category-style";
import { coverUrlOf, iconUrlOf } from "@/lib/asset";
import { entityHref, KIND_STYLE, leadStat, showStat } from "@/lib/kind-style";
import type { KindGlyphs } from "@/lib/map/glyphs";
import type { Glyph } from "@/lib/map/model";

/**
 * Navy hero band with the stepped slash at the bottom. Behind it sits the
 * game's own picture of the place when the page has one, else our shards.
 */
export function PageBand({
	children,
	className,
	coverUrl,
	slash = true,
}: {
	children: React.ReactNode;
	className?: string;
	/** Scenic art of the place from the game API. */
	coverUrl?: string;
	slash?: boolean;
}) {
	return (
		<section className="moco-band overflow-hidden">
			{coverUrl ? (
				<>
					{/* biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size */}
					<img
						alt=""
						className="absolute inset-y-0 right-0 -z-10 h-full w-full object-cover md:w-[64%]"
						decoding="async"
						height={562}
						src={coverUrl}
						width={1215}
					/>
					<div aria-hidden="true" className="moco-band-shade" />
				</>
			) : (
				<Shards />
			)}
			<div
				className={cn(
					"mx-auto w-full max-w-6xl px-5 pt-10 md:px-8 md:pt-14",
					slash ? "pb-24 md:pb-36" : "pb-10",
					className
				)}
			>
				{children}
			</div>
			{slash ? <div className="moco-slash" /> : null}
		</section>
	);
}

/** The sign of a kind drawn on the dark picture plate, in the kind's colour. */
export const PLATE_INK = {
	amber: "text-moco-gold",
	blue: "text-moco-lavender",
	mint: "text-moco-cyan",
	navy: "text-moco-cyan",
	orange: "text-moco-orange",
	violet: "text-moco-pink",
} as const;

/**
 * The tilted tile of an entry: the game's own icon or picture of it when the
 * API has one, else the game's legend sign of its kind, else our own sign.
 * In lists, `plate` puts the signs on the same dark plate as the pictures, so
 * a row of entries with and without art reads as one set.
 */
export function KindTile({
	kind,
	size = "md",
	className,
	coverUrl,
	glyph,
	iconUrl,
	plate = false,
}: {
	kind: EntityKind;
	size?: "sm" | "md" | "lg";
	/** Draw a sign without art on the dark picture plate. */
	plate?: boolean;
	className?: string;
	/** Absolute URL of the scenic picture of a place. */
	coverUrl?: string;
	/** The game's legend sign of the kind. */
	glyph?: Glyph;
	/** Absolute URL of the entry's game icon. */
	iconUrl?: string;
}) {
	const { icon: Icon, tile, tone } = KIND_STYLE[kind];
	let mark = <Icon className="stroke-[2.5]" />;
	if (iconUrl || coverUrl) {
		mark = (
			// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
			<img
				alt=""
				className={
					iconUrl
						? "size-full rotate-6 scale-110 object-contain"
						: "size-full rotate-6 scale-125 object-cover"
				}
				decoding="async"
				height={256}
				loading="lazy"
				src={iconUrl ?? coverUrl}
				width={256}
			/>
		);
	} else if (glyph) {
		mark = <GlyphMark className="size-[62%] rotate-6" glyph={glyph} />;
	}
	return (
		<span
			aria-hidden="true"
			className={cn(
				"flex shrink-0 -rotate-6 items-center justify-center overflow-hidden",
				size === "sm" && "size-9 rounded-md [&_svg]:size-4.5",
				size === "md" && "size-14 rounded-lg [&_svg]:size-7",
				size === "lg" && "size-20 rounded-xl [&_svg]:size-10",
				// Game art sits on the game's dark picture plate; our own signs keep
				// the colour of their kind.
				iconUrl || coverUrl || plate
					? "bg-moco-night shadow-[inset_0_-3px_0_rgb(0_0_0/35%)]"
					: tile,
				plate && !(iconUrl || coverUrl) && PLATE_INK[tone],
				className
			)}
		>
			{mark}
		</span>
	);
}

export function KindTag({
	kind,
	className,
}: {
	kind: EntityKind;
	className?: string;
}) {
	return (
		<Tag className={className} tone={KIND_STYLE[kind].tone}>
			{KIND_INFO[kind].label}
		</Tag>
	);
}

/** A database entry as a chunky card: kind tile, name, the lead stat. */
export function EntityCard({
	glyphs,
	item,
	showKind = false,
}: {
	/** Legend signs for entries without an icon of their own. */
	glyphs?: KindGlyphs;
	item: EntitySummary;
	showKind?: boolean;
}) {
	const lead = leadStat(item.stats);
	const shown = lead ? showStat(lead) : undefined;
	return (
		<Link
			className="group flex items-center gap-4 rounded-2xl bg-card p-4 text-card-foreground shadow-[0_3px_0_var(--surface-lip)] outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 hover:shadow-[0_5px_0_var(--surface-lip)] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 active:shadow-[0_2px_0_var(--surface-lip)] motion-reduce:transition-none"
			href={entityHref(item.kind, item.slug)}
		>
			<KindTile
				className="transition-transform group-hover:rotate-0"
				coverUrl={coverUrlOf(item)}
				glyph={glyphs?.[item.kind]}
				iconUrl={iconUrlOf(item)}
				kind={item.kind}
				plate
			/>
			<div className="min-w-0 flex-1">
				{showKind ? (
					<p className="font-black font-heading text-[0.7rem] text-muted-foreground uppercase tracking-wider">
						{KIND_INFO[item.kind].label}
					</p>
				) : null}
				<p className="truncate font-black font-heading text-heading text-lg uppercase leading-tight tracking-tight">
					{item.name}
				</p>
				{item.variant ? (
					<p className="mt-1 w-fit max-w-full truncate rounded-md bg-moco-purple/12 px-1.5 py-0.5 font-bold text-heading-accent text-xs">
						{item.variant}
					</p>
				) : null}
				{shown ? (
					<p className="mt-0.5 truncate font-semibold text-muted-foreground text-sm">
						{shown.label}{" "}
						<span className="font-black font-heading text-heading-accent">
							{shown.value}
						</span>
					</p>
				) : null}
			</div>
		</Link>
	);
}

/** Search box that sends the query to the database page. Works without JavaScript. */
export function SearchBox({
	defaultValue,
	className,
	autoFocus,
	size = "md",
}: {
	defaultValue?: string;
	className?: string;
	autoFocus?: boolean;
	size?: "md" | "lg";
}) {
	return (
		<form
			action="/db"
			className={cn(
				"flex w-full items-center gap-2 rounded-lg bg-moco-night p-2 text-white shadow-[0_3px_0_rgb(0_0_0/35%)] focus-within:ring-2 focus-within:ring-moco-cyan/70",
				className
			)}
		>
			<label className="sr-only" htmlFor="db-search">
				Search the database
			</label>
			<SearchIcon
				aria-hidden="true"
				className="ml-2 size-5 shrink-0 stroke-[2.75] text-moco-cyan"
			/>
			<input
				autoFocus={autoFocus}
				className={cn(
					"min-w-0 flex-1 bg-transparent font-semibold text-white outline-none placeholder:text-white/50",
					size === "lg" ? "h-11 text-lg" : "h-9 text-base"
				)}
				defaultValue={defaultValue}
				id="db-search"
				name="q"
				placeholder="Search mocodb"
				type="search"
			/>
			<button
				className={cn(
					"moco-slab shrink-0 px-5 font-black font-heading text-white uppercase tracking-wide outline-none transition-[translate] duration-100 [--slab-lip:var(--cta-lip)] [--slab-shine:var(--cta-top)] [--slab:var(--cta)] hover:brightness-110 focus-visible:ring-3 focus-visible:ring-moco-purple/50 active:translate-y-[2px] active:[--slab-depth:1px]",
					size === "lg" ? "h-11 text-base" : "h-9 text-sm"
				)}
				type="submit"
			>
				Search
			</button>
		</form>
	);
}

/** Every stat in a two column sheet, with the source column on hover. */
export function StatSheet({
	stats,
	className,
}: {
	stats: Stat[];
	className?: string;
}) {
	if (stats.length === 0) {
		return null;
	}
	return (
		<dl className={cn("grid gap-2 sm:grid-cols-2", className)}>
			{stats.map((stat) => {
				const shown = showStat(stat);
				return (
					<div
						className="flex items-baseline justify-between gap-4 rounded-xl bg-muted px-4 py-3"
						key={`${stat.source}-${stat.label}`}
						title={`From ${stat.source}`}
					>
						<dt className="font-semibold text-muted-foreground text-sm">
							{shown.label}
						</dt>
						<dd className="font-black font-heading text-heading text-lg tabular-nums leading-none">
							{shown.value}
						</dd>
					</div>
				);
			})}
		</dl>
	);
}

/** Big stat blocks for a hero band. */
export function HeroStats({ stats }: { stats: Stat[] }) {
	if (stats.length === 0) {
		return null;
	}
	return (
		<dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
			{stats.slice(0, 4).map((stat, index) => {
				const shown = showStat(stat);
				return (
					<div
						className={cn(
							"flex flex-col-reverse gap-1.5 rounded-2xl px-4 py-3",
							index === 0
								? "bg-moco-orange text-white shadow-[0_3px_0_var(--cta-lip)]"
								: "bg-moco-tab-off text-white"
						)}
						key={`${stat.source}-${stat.label}`}
					>
						<dt className="font-bold text-white/75 text-xs uppercase tracking-wide">
							{shown.label}
						</dt>
						<dd className="moco-display text-2xl tabular-nums leading-none md:text-3xl">
							{shown.value}
						</dd>
					</div>
				);
			})}
		</dl>
	);
}

/** Section heading with a slanted tag above it. */
export function SectionHead({
	tag,
	tone,
	title,
	accent,
	children,
}: {
	tag: string;
	tone?: React.ComponentProps<typeof Tag>["tone"];
	title: string;
	accent?: string;
	children?: React.ReactNode;
}) {
	return (
		<div className="flex flex-col items-start gap-3">
			<Tag tone={tone}>{tag}</Tag>
			<h2 className="text-3xl md:text-5xl">
				{title}{" "}
				{accent ? <span className="text-heading-accent">{accent}</span> : null}
			</h2>
			{children}
		</div>
	);
}

/** Shown when the game API does not answer. */
export function Offline({ what = "this page" }: { what?: string }) {
	return (
		<div className="mx-auto w-full max-w-6xl px-5 py-16 md:px-8">
			<div className="moco-bubble max-w-xl" data-tone="orange">
				<p className="font-black font-heading text-3xl uppercase leading-none tracking-tight">
					The database is napping
				</p>
				<p className="mt-3 font-semibold text-base/snug text-white/90">
					The mocodb API did not answer, so {what} could not load. Try again in
					a minute.
				</p>
			</div>
		</div>
	);
}
