"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { ArrowRightIcon, XIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { type CSSProperties, useEffect, useState } from "react";

import { PlacePicture } from "@/components/game/place-picture";
import type {
	Atlas,
	AtlasArea,
	AtlasCampaign,
	AtlasCampaignStop,
} from "@/lib/map/model";

const ROUTE_PAD = 24;

const maskOf = (url: string): CSSProperties => ({
	maskImage: `url("${url}")`,
	maskPosition: "center",
	maskRepeat: "no-repeat",
	maskSize: "contain",
	WebkitMaskImage: `url("${url}")`,
	WebkitMaskPosition: "center",
	WebkitMaskRepeat: "no-repeat",
	WebkitMaskSize: "contain",
});

function AreaCard({
	area,
	current,
	onPick,
}: {
	area: AtlasArea;
	current: boolean;
	onPick: (slug: string) => void;
}) {
	return (
		<button
			aria-current={current ? "true" : undefined}
			className={cn(
				"group flex w-full flex-col gap-2.5 rounded-2xl p-2.5 text-left outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 motion-reduce:transition-none",
				current
					? "bg-primary text-primary-foreground shadow-[0_5px_0_var(--primary-lip)]"
					: "bg-muted text-foreground shadow-[0_5px_0_var(--surface-lip)] hover:shadow-[0_7px_0_var(--surface-lip)]"
			)}
			onClick={() => onPick(area.slug)}
			type="button"
		>
			<PlacePicture
				className={cn(
					"w-full rounded-xl",
					area.coverUrl ? "aspect-[16/9]" : "aspect-[5/4]"
				)}
				coverUrl={area.coverUrl}
				maskUrl={area.thumbUrl}
			/>
			<span className="flex min-w-0 flex-col gap-1 px-0.5 pb-0.5">
				<span className="break-words font-black font-heading text-sm uppercase leading-tight tracking-tight">
					{area.name}
				</span>
				{area.variant ? (
					<span
						className={cn(
							"font-bold text-xs",
							current ? "text-primary-foreground/80" : "text-muted-foreground"
						)}
					>
						{area.variant}
					</span>
				) : null}
			</span>
		</button>
	);
}

/**
 * One area on the route: the plain ground shape, and over it the area's map
 * base in the colours of its own art. When the API has no such picture, the
 * shape is what shows.
 */
function StopGround({
	active,
	stop,
}: {
	active: boolean;
	stop: AtlasCampaignStop;
}) {
	const shape = { ...maskOf(stop.area.thumbUrl), maskSize: "100% 100%" };
	return (
		<>
			<span
				aria-hidden="true"
				className="absolute inset-0 translate-y-[3%] bg-moco-black"
				style={shape}
			/>
			<span
				aria-hidden="true"
				className={cn(
					"absolute inset-0",
					active ? "bg-moco-orange" : "bg-moco-violet"
				)}
				style={shape}
			/>
			{/* biome-ignore lint/performance/noImgElement: map art comes from the game API at its own size */}
			<img
				alt=""
				className={cn(
					"absolute inset-0 size-full transition-[filter] group-hover:brightness-125 group-focus-visible:brightness-125 motion-reduce:transition-none",
					active && "[filter:drop-shadow(0_0_0.2rem_var(--moco-mint))]"
				)}
				decoding="async"
				draggable={false}
				height={stop.height}
				src={stop.artUrl}
				width={stop.width}
			/>
		</>
	);
}

/** A campaign as its route: every area where the campaign layout puts it. */
function CampaignRoute({
	campaign,
	current,
	onPick,
}: {
	campaign: AtlasCampaign;
	current: string;
	onPick: (slug: string) => void;
}) {
	const { stops } = campaign;
	if (stops.length === 0) {
		return null;
	}
	const minX = Math.min(...stops.map((s) => s.x)) - ROUTE_PAD;
	const minY = Math.min(...stops.map((s) => s.y)) - ROUTE_PAD;
	const width = Math.max(...stops.map((s) => s.x + s.width)) + ROUTE_PAD - minX;
	const height =
		Math.max(...stops.map((s) => s.y + s.height)) + ROUTE_PAD - minY;
	const centre = new Map(
		stops.map((s) => [
			s.area.slug,
			{ x: s.x - minX + s.width / 2, y: s.y - minY + s.height / 2 },
		])
	);

	return (
		<div className="flex flex-col gap-4">
			<div className="rounded-3xl bg-moco-navy p-3 md:p-5">
				<div
					className="relative mx-auto max-w-4xl"
					style={{ aspectRatio: `${width} / ${height}` }}
				>
					<svg
						aria-hidden="true"
						className="absolute inset-0 size-full"
						preserveAspectRatio="none"
						viewBox={`0 0 ${width} ${height}`}
					>
						{campaign.links.map(([from, to]) => {
							const a = centre.get(from);
							const b = centre.get(to);
							return a && b ? (
								<line
									key={`${from}-${to}`}
									stroke="#98f7e3"
									strokeDasharray="8 7"
									strokeLinecap="round"
									strokeWidth={3}
									vectorEffect="non-scaling-stroke"
									x1={a.x}
									x2={b.x}
									y1={a.y}
									y2={b.y}
								/>
							) : null;
						})}
					</svg>
					{stops.map((stop) => {
						const active = stop.area.slug === current;
						return (
							<button
								aria-current={active ? "true" : undefined}
								aria-label={`${stop.code}. ${stop.area.name}`}
								className="group absolute outline-none"
								key={stop.area.slug}
								onClick={() => onPick(stop.area.slug)}
								style={{
									height: `${(stop.height / height) * 100}%`,
									left: `${((stop.x - minX) / width) * 100}%`,
									top: `${((stop.y - minY) / height) * 100}%`,
									width: `${(stop.width / width) * 100}%`,
								}}
								type="button"
							>
								<StopGround active={active} stop={stop} />
								<span className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 px-1 text-center">
									<span
										className={cn(
											"flex size-6 items-center justify-center rounded-full font-black font-heading text-xs",
											active
												? "bg-moco-orange text-white"
												: "bg-white text-moco-navy"
										)}
									>
										{stop.code}
									</span>
									<span className="hidden rounded-md bg-moco-black/75 px-1.5 py-0.5 font-black font-heading text-white text-xs uppercase leading-tight tracking-wide lg:block">
										{stop.area.name}
									</span>
								</span>
							</button>
						);
					})}
				</div>
			</div>
			{/* On a narrow screen the names would overlap on the drawing, so they are listed. */}
			<ol className="grid gap-2 sm:grid-cols-2 lg:hidden">
				{[...stops]
					.sort((a, b) => a.code - b.code)
					.map((stop) => {
						const active = stop.area.slug === current;
						return (
							<li key={stop.area.slug}>
								<button
									aria-current={active ? "true" : undefined}
									className={cn(
										"flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
										active
											? "bg-primary text-primary-foreground"
											: "bg-muted text-foreground"
									)}
									onClick={() => onPick(stop.area.slug)}
									type="button"
								>
									<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white font-black font-heading text-moco-navy text-xs">
										{stop.code}
									</span>
									<span className="min-w-0 break-words font-black font-heading text-sm uppercase leading-tight tracking-tight">
										{stop.area.name}
									</span>
								</button>
							</li>
						);
					})}
			</ol>
		</div>
	);
}

/**
 * The map picker: one tab per campaign and world, each with its areas. Covers
 * the map while it is open.
 */
export function AreaAtlas({
	atlas,
	current,
	onClose,
	onPick,
}: {
	atlas: Atlas;
	/** Slug of the area on screen. */
	current: string;
	onClose: () => void;
	onPick: (slug: string) => void;
}) {
	const tabs = [
		...atlas.campaigns.map((campaign) => ({
			campaign,
			count: campaign.stops.length,
			id: `campaign:${campaign.slug}`,
			name: campaign.name,
			world: undefined,
		})),
		...atlas.worlds.map((world) => ({
			campaign: undefined,
			count: world.areas.length,
			id: `world:${world.slug}`,
			name: world.name,
			world,
		})),
	];
	const home =
		tabs.find((item) =>
			item.campaign?.stops.some((stop) => stop.area.slug === current)
		) ??
		tabs.find((item) =>
			item.world?.areas.some((area) => area.slug === current)
		) ??
		tabs[0];
	const [tabId, setTabId] = useState(home?.id);
	const tab = tabs.find((item) => item.id === tabId) ?? tabs[0];
	// Escape closes the picker from anywhere on the page.
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				onClose();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const plain = tab?.world?.areas.filter((area) => !area.variant) ?? [];
	const copies = tab?.world?.areas.filter((area) => area.variant) ?? [];

	return (
		<div
			aria-label="Pick a map"
			aria-modal="true"
			className="absolute inset-0 z-30 flex flex-col bg-background"
			role="dialog"
		>
			<div className="flex items-center justify-between gap-4 px-4 pt-4 md:px-8 md:pt-6">
				<h2 className="moco-display text-3xl text-heading md:text-4xl">
					Pick a <span className="text-heading-accent">map</span>
				</h2>
				<button
					aria-label="Close the map picker"
					autoFocus
					className="flex size-10 items-center justify-center rounded-xl bg-secondary text-secondary-foreground shadow-[0_4px_0_var(--secondary-lip)] outline-none focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 active:shadow-none"
					onClick={onClose}
					type="button"
				>
					<XIcon className="size-5 stroke-3" />
				</button>
			</div>

			<div
				aria-label="Worlds"
				className="flex gap-2 overflow-x-auto px-4 pt-4 pb-3 md:px-8"
				role="tablist"
			>
				{tabs.map((item) => {
					const active = item.id === tab?.id;
					return (
						<button
							aria-selected={active}
							className={cn(
								"flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 font-black font-heading text-sm uppercase tracking-wide outline-none transition-[translate,box-shadow] duration-100 focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 motion-reduce:transition-none",
								active
									? "bg-primary text-primary-foreground shadow-[0_4px_0_var(--primary-lip)]"
									: "bg-card text-heading shadow-[0_4px_0_var(--surface-lip)] hover:bg-accent hover:text-accent-foreground"
							)}
							key={item.id}
							onClick={() => setTabId(item.id)}
							role="tab"
							type="button"
						>
							{item.world?.iconUrl ? (
								// biome-ignore lint/performance/noImgElement: world badges come from the game API at their final size
								<img
									alt=""
									className="-ml-1 size-7 object-contain"
									decoding="async"
									height={96}
									src={item.world.iconUrl}
									width={96}
								/>
							) : null}
							{item.name}
							<span className={active ? "opacity-75" : "text-muted-foreground"}>
								{item.count}
							</span>
						</button>
					);
				})}
			</div>

			<div
				className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pt-2 pb-8 md:px-8"
				role="tabpanel"
			>
				{tab?.campaign ? (
					<>
						<p className="max-w-2xl font-medium text-muted-foreground text-sm">
							The story route. The numbers are the order the campaign opens its
							areas in.
						</p>
						<CampaignRoute
							campaign={tab.campaign}
							current={current}
							onPick={onPick}
						/>
					</>
				) : null}
				{tab?.world ? (
					<p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-medium text-muted-foreground text-sm">
						Pick an area to open its map.
						<Link
							className="inline-flex items-center gap-1.5 font-black font-heading text-heading-accent text-xs uppercase tracking-wide outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
							href={`/map/${tab.world.slug}` as Route}
						>
							Who spawns where in {tab.world.name}
							<ArrowRightIcon
								aria-hidden="true"
								className="size-3.5 stroke-3"
							/>
						</Link>
					</p>
				) : null}
				{plain.length > 0 ? (
					<ul className="grid grid-cols-2 gap-3 *:min-w-0 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
						{plain.map((area) => (
							<li key={area.slug}>
								<AreaCard
									area={area}
									current={area.slug === current}
									onPick={onPick}
								/>
							</li>
						))}
					</ul>
				) : null}
				{copies.length > 0 ? (
					<section className="flex flex-col gap-3">
						<h3 className="text-lg">Story and tutorial copies</h3>
						<ul className="grid grid-cols-2 gap-3 *:min-w-0 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
							{copies.map((area) => (
								<li key={area.slug}>
									<AreaCard
										area={area}
										current={area.slug === current}
										onPick={onPick}
									/>
								</li>
							))}
						</ul>
					</section>
				) : null}
			</div>
		</div>
	);
}
