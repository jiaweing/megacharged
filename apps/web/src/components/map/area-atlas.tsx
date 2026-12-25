"use client";

import {
	CredenzaHeader,
	useCredenzaPhone,
} from "@mocodb/ui/components/credenza";
import { cn } from "@mocodb/ui/lib/utils";
import { ArrowRightIcon, RouteIcon, XIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import {
	type ReactNode,
	type KeyboardEvent as ReactKeyboardEvent,
	useDeferredValue,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { PlacePicture } from "@/components/game/place-picture";
import {
	focusSearch,
	ListControls,
	ListEmpty,
} from "@/components/list/list-controls";
import { ListFilters } from "@/components/list/list-filters";
import { touchOnly } from "@/components/records/in-view";
import { recallList, rememberList } from "@/lib/list/list-memory";
import {
	clearList,
	type ListState,
	sortOf,
	viewList,
} from "@/lib/list/list-view";
import {
	AZ_SORT,
	MAP_SPEC,
	type MapEntry,
	mapEntries,
} from "@/lib/list/map-spec";
import type {
	Atlas,
	AtlasArea,
	AtlasCampaign,
	AtlasWorld,
} from "@/lib/map/model";

import { RouteDrawing, routeBox } from "./campaign-route";

/** Sized for the picker card (at most 44rem wide), not for the window. */
const GRID = "grid grid-cols-2 gap-2.5 *:min-w-0 sm:grid-cols-3";

/** What the picker's filters and sort are kept under. */
const MAPS = "maps";

function AreaCard({
	area,
	current,
	note,
	onPick,
}: {
	area: AtlasArea;
	current: boolean;
	/** A line under the name: its world, or what tells it from its namesake. */
	note?: string;
	onPick: (slug: string) => void;
}) {
	return (
		<button
			aria-current={current ? "true" : undefined}
			className={cn(
				"group flex w-full flex-col gap-2.5 rounded-2xl p-2.5 text-left outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 motion-reduce:transition-none",
				current
					? "bg-primary text-primary-foreground shadow-[0_3px_0_var(--primary-lip)]"
					: "bg-muted text-foreground shadow-[0_3px_0_var(--surface-lip)] hover:shadow-[0_5px_0_var(--surface-lip)]"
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
				{note ? (
					<span
						className={cn(
							"font-bold text-xs",
							current ? "text-primary-foreground/80" : "text-muted-foreground"
						)}
					>
						{note}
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
			className="group flex w-full flex-row items-center gap-3 rounded-2xl bg-moco-plum p-3 text-left text-white shadow-[0_3px_0_var(--moco-night)] outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 hover:shadow-[0_5px_0_var(--moco-night)] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 motion-reduce:transition-none"
			data-pick=""
			onClick={onOpen}
			type="button"
		>
			{/* On a phone the drawing is too small to read: a route badge instead. */}
			<span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-moco-night/60 sm:hidden">
				<RouteIcon
					aria-hidden="true"
					className="size-7 stroke-[2.5] text-moco-cyan"
				/>
			</span>
			<span className="relative block w-48 shrink-0 overflow-hidden rounded-xl bg-moco-night/60 p-2 max-sm:hidden">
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
				<span className="font-black font-heading text-lg uppercase leading-none tracking-tight">
					{campaign.name}
				</span>
				<span className="font-medium text-white/75 text-xs max-sm:line-clamp-2">
					Every boss, monster and event of its {campaign.stops.length} areas on
					one map, laid out the way the story links them.
				</span>
			</span>
			<span className="moco-slab inline-flex shrink-0 items-center gap-2 px-4 py-2 font-black font-heading text-white text-xs uppercase tracking-wide [--slab-lip:var(--cta-lip)] [--slab-shine:var(--cta-top)] [--slab:var(--cta)] max-sm:hidden">
				<RouteIcon aria-hidden="true" className="size-4 stroke-3" />
				Open
			</span>
		</button>
	);
}

/** A key that writes a letter, not a shortcut; space presses the card in focus. */
const isTyping = (event: KeyboardEvent): boolean =>
	event.key.length === 1 &&
	event.key !== " " &&
	!(event.altKey || event.ctrlKey || event.metaKey);

/**
 * Arrow keys move between the cards: left and right in reading order, up and
 * down by column, and up from the top row to the search box.
 */
function moveFocus(
	event: KeyboardEvent,
	root: HTMLElement,
	search: HTMLElement | null
) {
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
	if (event.key === "ArrowUp" && to === from) {
		search?.focus();
		return;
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
 * The map picker: the story map first, then every world with its areas, in
 * one list that scrolls inside the picker card under the top bar, with the
 * search, filters and sorts of every list on top. Typing goes to the search
 * from anywhere on the list and Enter opens its first match. Arrow keys
 * move between cards, up from the top row to the search; Escape and a click
 * outside close it (the popover).
 */
export function AreaAtlas({
	atlas,
	current,
	onClose,
	onPick,
}: {
	atlas: Atlas;
	/** Address value of the map on screen: an area slug, or "campaign:" and a campaign slug. */
	current: string;
	onClose: () => void;
	onPick: (slug: string) => void;
}) {
	const list = useRef<HTMLDivElement>(null);
	const box = useRef<HTMLInputElement>(null);
	const filtersId = useId();
	const phone = useCredenzaPhone();
	// The card opens at once with its title; its hundred pictures and cards
	// follow in the next render, so the press does not wait for them.
	const ready = useDeferredValue<boolean>(true, false);
	const [filtersOpen, setFiltersOpen] = useState(false);
	// The filters and the sort are the reader's from last time; the search is new.
	const [state, setState] = useState(
		(): ListState => ({ ...recallList(MAPS), search: "" })
	);
	const entries = useMemo(() => mapEntries(atlas), [atlas]);
	const view = useMemo(
		() => viewList(entries, MAP_SPEC, state),
		[entries, state]
	);

	const toTop = () => {
		if (list.current) {
			list.current.scrollTop = 0;
		}
	};
	const change = (next: ListState) => {
		setState(next);
		rememberList(MAPS, { ...next, search: "" });
	};
	const changeFromTop = (next: ListState) => {
		change(next);
		toTop();
		// Open filters would leave the maps found no room in the phone's drawer.
		if (phone && next.search && next.search !== state.search) {
			setFiltersOpen(false);
		}
	};

	// Arrow keys move between the cards of the list; a letter goes to the search.
	useEffect(() => {
		const root = list.current;
		if (!root) {
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			if (isTyping(event) && document.activeElement?.matches("[data-pick]")) {
				// The key itself lands in the box that now has the focus.
				box.current?.focus();
				return;
			}
			moveFocus(event, root, box.current);
		};
		root.addEventListener("keydown", onKey);
		return () => root.removeEventListener("keydown", onKey);
	}, []);

	const onSearchKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
		if (event.key === "ArrowDown") {
			event.preventDefault();
			list.current?.querySelector<HTMLElement>("[data-pick]")?.focus();
			return;
		}
		const [first] = view.items;
		if (
			event.key === "Enter" &&
			!event.nativeEvent.isComposing &&
			state.search.trim() &&
			first
		) {
			event.preventDefault();
			onPick(first.param);
		}
	};

	// Open on the area on screen, so a neighbour is one arrow key away.
	useLayoutEffect(() => {
		if (!ready) {
			return;
		}
		const here = list.current?.querySelector<HTMLElement>(
			'[data-pick][aria-current="true"]'
		);
		const root = list.current;
		if (here && root) {
			// Scroll the list only, never the page under it. Offsets, not
			// screen boxes: the card is still zooming in at this point.
			let top = 0;
			for (
				let node: HTMLElement | null = here;
				node && node !== root;
				node = node.offsetParent as HTMLElement | null
			) {
				top += node.offsetTop;
			}
			root.scrollTop = top - root.clientHeight / 2 + here.offsetHeight / 2;
		}
		// The picker took the focus before its cards were there: hand it to the
		// map on screen, or to the search when a filter leaves that map out.
		// Not on touch: no keyboard to use it there.
		if (!touchOnly()) {
			(here ?? box.current)?.focus({ preventScroll: true });
		}
	}, [ready]);

	return (
		<>
			{/* A phone's drawer wears the drawer's title row, like every drawer. */}
			{phone ? (
				<CredenzaHeader closeLabel="Close the map picker">
					Pick a map
				</CredenzaHeader>
			) : (
				<div className="flex shrink-0 items-center justify-between gap-4 px-4 pt-3 pb-2">
					<h2 className="moco-display text-2xl text-heading">
						Pick a <span className="text-heading-accent">map</span>
					</h2>
					<button
						aria-label="Close the map picker"
						className="flex size-9 items-center justify-center rounded-xl bg-secondary text-secondary-foreground shadow-[0_3px_0_var(--secondary-lip)] outline-none focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 active:shadow-none"
						onClick={onClose}
						type="button"
					>
						<XIcon className="size-4.5 stroke-3" />
					</button>
				</div>
			)}

			<ListControls
				box={box}
				className="shrink-0 px-4 pt-1 pb-2"
				filtersId={filtersId}
				filtersOpen={filtersOpen}
				hasFilters
				matches={view.items.length}
				noun="maps"
				onChange={changeFromTop}
				onFiltersOpen={(open) => {
					setFiltersOpen(open);
					toTop();
				}}
				onSearchKey={onSearchKey}
				spec={MAP_SPEC}
				state={state}
				total={entries.length}
			/>

			<div
				className="relative flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 pt-1 pb-5"
				ref={list}
			>
				{/* In the list, not in a drawer of its own: on a phone this is one already. */}
				<ListFilters
					facets={view.facets}
					id={filtersId}
					matches={view.items.length}
					noun="maps"
					onChange={change}
					onOpenChange={setFiltersOpen}
					open={filtersOpen}
					state={state}
				/>
				{ready ? (
					<AtlasList
						current={current}
						empty={
							<ListEmpty
								noun="maps"
								onClear={() => {
									changeFromTop(clearList(state));
									focusSearch(box);
								}}
							/>
						}
						entries={view.items}
						inOneList={sortOf(MAP_SPEC, state)?.id === AZ_SORT}
						onPick={onPick}
					/>
				) : (
					// Holds the card at its full height until then.
					<div aria-hidden="true" className="h-dvh shrink-0" />
				)}
			</div>
		</>
	);
}

interface CardsProps {
	current: string;
	entries: readonly MapEntry[];
	onPick: (slug: string) => void;
}

/** Areas as a grid of cards; `named` puts the world under each. */
function AreaGrid({
	current,
	entries,
	named = false,
	onPick,
}: CardsProps & { named?: boolean }) {
	return (
		<ul className={GRID}>
			{entries.map((entry) =>
				entry.area ? (
					<li key={entry.param}>
						<AreaCard
							area={entry.area}
							current={entry.param === current}
							note={[named && entry.world.name, entry.area.variant]
								.filter(Boolean)
								.join(", ")}
							onPick={onPick}
						/>
					</li>
				) : null
			)}
		</ul>
	);
}

/** The maps the search and filters leave: the story maps, then each world with its areas, or every area in one A to Z grid. */
function AtlasList({
	current,
	empty,
	entries,
	inOneList,
	onPick,
}: CardsProps & {
	/** Shown when no map is left. */
	empty: ReactNode;
	inOneList: boolean;
}) {
	if (entries.length === 0) {
		return empty;
	}
	const worlds = new Map<AtlasWorld, MapEntry[]>();
	for (const entry of entries) {
		if (entry.area) {
			worlds.set(entry.world, [...(worlds.get(entry.world) ?? []), entry]);
		}
	}
	const stories = entries.flatMap(({ campaign }) => campaign ?? []);
	return (
		<>
			{stories.length > 0 ? (
				<section aria-label="Story maps" className="flex flex-col gap-3">
					{stories.map((item) => (
						<StoryCard
							campaign={item}
							current={current === `campaign:${item.slug}`}
							key={item.slug}
							onOpen={() => onPick(`campaign:${item.slug}`)}
						/>
					))}
				</section>
			) : null}

			{inOneList ? (
				<AreaGrid current={current} entries={entries} named onPick={onPick} />
			) : (
				[...worlds].map(([world, areas]) => (
					<WorldSection
						current={current}
						entries={areas}
						key={world.slug}
						onPick={onPick}
						world={world}
					/>
				))
			)}
		</>
	);
}

/** One world: its areas, then the story and tutorial copies of them. */
function WorldSection({
	current,
	entries,
	onPick,
	world,
}: CardsProps & { world: AtlasWorld }) {
	const phone = useCredenzaPhone();
	const plain = entries.filter((entry) => entry.type === "area");
	const copies = entries.filter((entry) => entry.type === "copy");
	return (
		<section
			aria-labelledby={`world-${world.slug}`}
			className="flex flex-col gap-3"
		>
			<div
				className={cn(
					"sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-x-4 gap-y-1 bg-popover px-1 py-2",
					// The colour of what is behind it: the drawer's or the popover's.
					phone && "dark:bg-card"
				)}
			>
				<h3
					className="flex items-center gap-2.5 text-lg"
					id={`world-${world.slug}`}
				>
					{world.iconUrl ? (
						// biome-ignore lint/performance/noImgElement: world badges come from the game API at their final size
						<img
							alt=""
							className="size-8 object-contain"
							decoding="async"
							height={96}
							src={world.iconUrl}
							width={96}
						/>
					) : null}
					{world.name}
					<span className="font-black font-heading text-muted-foreground text-sm">
						{entries.length}
					</span>
				</h3>
				<Link
					className="inline-flex items-center gap-1.5 font-black font-heading text-heading-accent text-xs uppercase tracking-wide outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
					href={`/map/${world.slug}` as Route}
				>
					Who spawns where
					<ArrowRightIcon aria-hidden="true" className="size-3.5 stroke-3" />
				</Link>
			</div>
			{plain.length > 0 ? (
				<AreaGrid current={current} entries={plain} onPick={onPick} />
			) : null}
			{copies.length > 0 ? (
				<>
					<h4 className="mt-2 font-black font-heading text-muted-foreground text-xs uppercase tracking-wider">
						Story and tutorial copies
					</h4>
					<AreaGrid current={current} entries={copies} onPick={onPick} />
				</>
			) : null}
		</section>
	);
}
