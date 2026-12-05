"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { ArrowLeftIcon, ArrowRightIcon, RouteIcon, XIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { PlacePicture } from "@/components/game/place-picture";
import type { Atlas, AtlasArea, AtlasCampaign } from "@/lib/map/model";

import { CampaignRoute, RouteDrawing, routeBox } from "./campaign-route";

const GRID =
	"grid grid-cols-2 gap-3 *:min-w-0 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6";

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
			data-pick=""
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

/** The story map as an entry of the picker, with a small drawing of its route. */
function StoryCard({
	campaign,
	current,
	onOpen,
}: {
	campaign: AtlasCampaign;
	current: boolean;
	onOpen: () => void;
}) {
	const { width, height } = routeBox(campaign);
	return (
		<button
			aria-current={current ? "true" : undefined}
			className="group flex w-full flex-col gap-3 rounded-2xl bg-moco-plum p-3 text-left text-white shadow-[0_5px_0_var(--moco-night)] outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 hover:shadow-[0_7px_0_var(--moco-night)] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 motion-reduce:transition-none sm:flex-row sm:items-center"
			data-pick=""
			onClick={onOpen}
			type="button"
		>
			<span className="relative block w-full shrink-0 overflow-hidden rounded-xl bg-moco-night/60 p-2 sm:w-64">
				<span
					className="relative block"
					style={{ aspectRatio: `${width} / ${height}` }}
				>
					<RouteDrawing campaign={campaign} labels={false} />
				</span>
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-1.5 px-1">
				<span className="font-black font-heading text-[0.68rem] text-moco-cyan uppercase tracking-wider">
					Story map
				</span>
				<span className="font-black font-heading text-xl uppercase leading-none tracking-tight">
					{campaign.name}
				</span>
				<span className="font-medium text-sm text-white/75">
					{campaign.stops.length} areas in the order the story opens them. Drag
					and zoom the route, then pick an area.
				</span>
			</span>
			<span className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl bg-moco-yellow px-3.5 py-2 font-black font-heading text-moco-plum text-xs uppercase tracking-wide shadow-[0_3px_0_#c99a00] sm:self-center">
				<RouteIcon aria-hidden="true" className="size-4 stroke-3" />
				Open
			</span>
		</button>
	);
}

/** Arrow keys move between the cards: left and right in reading order, up and down by column. */
function moveFocus(event: KeyboardEvent, root: HTMLElement) {
	const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
	if (!keys.includes(event.key)) {
		return;
	}
	const cards = [...root.querySelectorAll<HTMLElement>("[data-pick]")];
	const from = cards.indexOf(document.activeElement as HTMLElement);
	if (from < 0) {
		return;
	}
	event.preventDefault();
	let to = from;
	if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
		to = Math.min(
			cards.length - 1,
			Math.max(0, from + (event.key === "ArrowRight" ? 1 : -1))
		);
	} else {
		const here = cards[from]?.getBoundingClientRect();
		const down = event.key === "ArrowDown";
		let best = Number.POSITIVE_INFINITY;
		cards.forEach((card, index) => {
			const box = card.getBoundingClientRect();
			if (
				!here ||
				(down ? box.top <= here.bottom - 4 : box.bottom >= here.top + 4)
			) {
				return;
			}
			const score =
				Math.abs(down ? box.top - here.bottom : here.top - box.bottom) * 4 +
				Math.abs(box.left + box.width / 2 - (here.left + here.width / 2));
			if (score < best) {
				best = score;
				to = index;
			}
		});
	}
	const next = cards[to];
	if (next) {
		next.focus({ preventScroll: true });
		const box = next.getBoundingClientRect();
		const view = root.getBoundingClientRect();
		if (box.top < view.top + 56) {
			root.scrollTop -= view.top + 56 - box.top;
		} else if (box.bottom > view.bottom) {
			root.scrollTop += box.bottom - view.bottom + 12;
		}
	}
}

/**
 * The map picker: the story map first, then every world with its areas, all
 * on one page to scroll. Covers the map while it is open; arrow keys move
 * between cards and Escape closes it.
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
	const [story, setStory] = useState<string | undefined>(undefined);
	const list = useRef<HTMLDivElement>(null);
	const campaign = atlas.campaigns.find((item) => item.slug === story);

	// Escape steps back from the story map, then closes the picker.
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				if (story) {
					setStory(undefined);
				} else {
					onClose();
				}
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose, story]);

	// Arrow keys move between the cards of the list.
	useEffect(() => {
		const root = list.current;
		if (!root || story) {
			return;
		}
		const onKey = (event: KeyboardEvent) => moveFocus(event, root);
		root.addEventListener("keydown", onKey);
		return () => root.removeEventListener("keydown", onKey);
	}, [story]);

	// Open on the area on screen, so a neighbour is one arrow key away.
	useLayoutEffect(() => {
		if (story) {
			return;
		}
		const here = list.current?.querySelector<HTMLElement>(
			'[data-pick][aria-current="true"]'
		);
		const box = list.current;
		if (here && box) {
			// Scroll the list only, never the page under it.
			box.scrollTop =
				here.getBoundingClientRect().top -
				box.getBoundingClientRect().top +
				box.scrollTop -
				box.clientHeight / 2 +
				here.offsetHeight / 2;
			here.focus({ preventScroll: true });
		}
	}, [story]);

	return (
		<div
			aria-label="Pick a map"
			aria-modal="true"
			className="absolute inset-0 z-30 flex flex-col bg-background"
			role="dialog"
		>
			<div className="flex items-center justify-between gap-4 px-4 pt-4 pb-3 md:px-8 md:pt-6">
				{campaign ? (
					<button
						className="inline-flex h-10 items-center gap-2 rounded-xl bg-muted px-3.5 font-black font-heading text-heading text-sm uppercase tracking-wide shadow-[0_4px_0_var(--surface-lip)] outline-none focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 active:shadow-none"
						onClick={() => setStory(undefined)}
						type="button"
					>
						<ArrowLeftIcon aria-hidden="true" className="size-4 stroke-3" />
						All maps
					</button>
				) : (
					<h2 className="moco-display text-3xl text-heading md:text-4xl">
						Pick a <span className="text-heading-accent">map</span>
					</h2>
				)}
				<button
					aria-label="Close the map picker"
					className="flex size-10 items-center justify-center rounded-xl bg-secondary text-secondary-foreground shadow-[0_4px_0_var(--secondary-lip)] outline-none focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 active:shadow-none"
					onClick={onClose}
					type="button"
				>
					<XIcon className="size-5 stroke-3" />
				</button>
			</div>

			{campaign ? (
				<div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 md:px-8 md:pb-6">
					<h2 className="moco-display text-2xl text-heading md:text-3xl">
						{campaign.name}{" "}
						<span className="text-heading-accent">story map</span>
					</h2>
					<CampaignRoute
						campaign={campaign}
						className="min-h-0 flex-1"
						current={current}
						onPick={onPick}
					/>
				</div>
			) : (
				<div
					className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-4 pt-1 pb-10 md:px-8"
					ref={list}
				>
					{atlas.campaigns.length > 0 ? (
						<section aria-label="Story maps" className="flex flex-col gap-3">
							{atlas.campaigns.map((item) => (
								<StoryCard
									campaign={item}
									current={item.stops.some(
										(stop) => stop.area.slug === current
									)}
									key={item.slug}
									onOpen={() => setStory(item.slug)}
								/>
							))}
						</section>
					) : null}

					{atlas.worlds.map((world) => {
						const plain = world.areas.filter((area) => !area.variant);
						const copies = world.areas.filter((area) => area.variant);
						return (
							<section
								aria-labelledby={`world-${world.slug}`}
								className="flex flex-col gap-3"
								key={world.slug}
							>
								<div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-x-4 gap-y-1 bg-background px-1 py-2">
									<h3
										className="flex items-center gap-2.5 text-xl"
										id={`world-${world.slug}`}
									>
										{world.iconUrl ? (
											// biome-ignore lint/performance/noImgElement: world badges come from the game API at their final size
											<img
												alt=""
												className="size-9 object-contain"
												decoding="async"
												height={96}
												src={world.iconUrl}
												width={96}
											/>
										) : null}
										{world.name}
										<span className="font-black font-heading text-muted-foreground text-sm">
											{world.areas.length}
										</span>
									</h3>
									<Link
										className="inline-flex items-center gap-1.5 font-black font-heading text-heading-accent text-xs uppercase tracking-wide outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
										href={`/map/${world.slug}` as Route}
									>
										Who spawns where
										<ArrowRightIcon
											aria-hidden="true"
											className="size-3.5 stroke-3"
										/>
									</Link>
								</div>
								<ul className={GRID}>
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
								{copies.length > 0 ? (
									<>
										<h4 className="mt-2 font-black font-heading text-muted-foreground text-xs uppercase tracking-wider">
											Story and tutorial copies
										</h4>
										<ul className={GRID}>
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
									</>
								) : null}
							</section>
						);
					})}
				</div>
			)}
		</div>
	);
}
