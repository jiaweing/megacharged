"use client";

import type { SearchResult } from "@mocodb/game-data/api";
import { rankSearch } from "@mocodb/game-data/search";
import { leadStat } from "@mocodb/game-data/stats/registry";
import { cn } from "@mocodb/ui/lib/utils";
import { MapPinIcon, SearchIcon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { GroupBadge } from "@/components/map/group-badge";
import { rowArt } from "@/components/records/record-art";
import { RecordStill } from "@/components/records/record-still";
import { apiBase } from "@/lib/asset";
import { KIND_STYLE } from "@/lib/kind-style";
import type { Stage, StageGroup } from "@/lib/map/model";
import { searchSections } from "@/lib/screen/search-sections";
import { withSession } from "@/lib/session-id";
import { trail } from "@/lib/trail";

const LOCAL_LIMIT = 6;
const PER_GROUP = 6;
const DEBOUNCE_MS = 220;
const MIN_REMOTE_CHARS = 2;

interface Remote {
	query: string;
	results: SearchResult[];
}

/** Second line of a result: its kind, and its lead stat to tell namesakes apart. */
function hint(result: SearchResult): string {
	const shown = leadStat(result.kind, result.stats)?.shown;
	const variant = result.variant ? `, ${result.variant}` : "";
	if (!shown) {
		return `${result.kindLabel}${variant}`;
	}
	return `${result.kindLabel}${variant}, ${shown.label.toLowerCase()} ${shown.value}`;
}

/** Drops results that read the same on screen. */
function distinct(results: SearchResult[]): SearchResult[] {
	const seen = new Set<string>();
	return results.filter((result) => {
		const id = `${result.kind}|${result.name}|${hint(result)}`;
		if (seen.has(id)) {
			return false;
		}
		seen.add(id);
		return true;
	});
}

const ROW =
	"flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-popover-foreground outline-none hover:bg-accent focus-visible:bg-accent";

/**
 * The one search of the screen, in the top bar. Things on the open map come
 * first and are picked out on it; everything else in the game follows in the
 * same four groups as the browse index, and opens as a record beside the
 * map. On a phone it is a button that opens the box over the bar.
 */
export function ScreenSearch({
	className,
	initialQuery = "",
	onOpenRecord,
	onPickGroup,
	stage,
}: {
	className?: string;
	/** A query the address came with ("/db?q=..."): the box opens on it. */
	initialQuery?: string;
	onOpenRecord: (result: SearchResult) => void;
	onPickGroup: (group: StageGroup) => void;
	stage: Stage;
}) {
	const id = useId();
	const box = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const [query, setQuery] = useState(initialQuery);
	const [open, setOpen] = useState(Boolean(initialQuery));
	const [remote, setRemote] = useState<Remote | undefined>(undefined);
	const needle = query.trim().toLowerCase();

	useEffect(() => {
		if (needle.length < MIN_REMOTE_CHARS) {
			return;
		}
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const response = await fetch(
					`${apiBase()}/api/search?q=${encodeURIComponent(needle)}`,
					withSession({ signal: controller.signal })
				);
				if (!response.ok) {
					trail.searchRun(needle.length);
					return;
				}
				const body = (await response.json()) as { results: SearchResult[] };
				trail.searchRun(needle.length, body.results.length);
				setRemote({ query: needle, results: body.results });
			} catch {
				// Aborted by the next keystroke, or the API is away; the local matches still show.
			}
		}, DEBOUNCE_MS);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [needle]);

	// A press outside the box closes the results.
	useEffect(() => {
		if (!open) {
			return;
		}
		const onDown = (event: PointerEvent) => {
			if (!box.current?.contains(event.target as Node)) {
				setOpen(false);
			}
		};
		window.addEventListener("pointerdown", onDown);
		return () => window.removeEventListener("pointerdown", onDown);
	}, [open]);

	// "/" puts the cursor in the box, as on most reference sites.
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement | null;
			const typing =
				target?.tagName === "INPUT" ||
				target?.tagName === "TEXTAREA" ||
				target?.isContentEditable;
			if (event.key === "/" && !typing) {
				event.preventDefault();
				setOpen(true);
				requestAnimationFrame(() => input.current?.focus());
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	// Things on the map are matched and ordered as the game-wide search does.
	const local = needle
		? rankSearch(
				needle,
				stage.groups.map((group) => ({
					group,
					key: group.id,
					name: group.name,
					text: "",
				}))
			)
				.slice(0, LOCAL_LIMIT)
				.map(({ group }) => group)
		: [];
	const here = new Set(local.map((group) => group.id));
	const found =
		remote && remote.query === needle
			? distinct(remote.results).filter(
					(result) => !here.has(`${result.kind}:${result.key}`)
				)
			: [];
	const waiting = needle.length >= MIN_REMOTE_CHARS && remote?.query !== needle;
	const sections = searchSections(found, PER_GROUP);

	const close = () => {
		setOpen(false);
		setQuery("");
		input.current?.blur();
	};

	return (
		<div className={cn("relative min-w-0", className)} ref={box}>
			<button
				aria-label="Search Megacharged"
				className={cn(
					"flex size-9 items-center justify-center rounded-full bg-white/10 text-white outline-none hover:bg-white/20 focus-visible:ring-3 focus-visible:ring-moco-cyan/60 md:hidden",
					open && "hidden"
				)}
				onClick={() => {
					setOpen(true);
					requestAnimationFrame(() => input.current?.focus());
				}}
				type="button"
			>
				<SearchIcon className="size-4.5 stroke-[2.75]" />
			</button>

			<div
				className={cn(
					"h-9 items-center gap-2 rounded-full px-3 text-white focus-within:ring-2 focus-within:ring-moco-cyan/70 max-md:bg-moco-night md:flex md:bg-white/10 md:focus-within:bg-white/15",
					// On a phone the open box takes the top bar's exact place, so no edge of the bar shows under it.
					open
						? "flex max-md:fixed max-md:inset-x-2 max-md:top-2 max-md:z-50 max-md:h-12 max-md:px-4"
						: "hidden"
				)}
			>
				<label className="sr-only" htmlFor={id}>
					Search Megacharged
				</label>
				<SearchIcon
					aria-hidden="true"
					className="size-4.5 shrink-0 stroke-[2.75] text-moco-cyan"
				/>
				<input
					autoComplete="off"
					className="h-full min-w-0 flex-1 bg-transparent font-medium text-[0.95rem] text-white outline-none placeholder:text-white/55 [&::-webkit-search-cancel-button]:hidden"
					id={id}
					onChange={(event) => {
						setQuery(event.target.value);
						setOpen(true);
					}}
					onFocus={() => setOpen(true)}
					onKeyDown={(event) => {
						if (event.key === "Escape") {
							close();
							return;
						}
						// Enter opens the top hit: a thing on this map first, else the best record.
						if (event.key === "Enter" && !event.nativeEvent.isComposing) {
							const [pin] = local;
							const record = sections[0]?.results[0];
							if (pin) {
								onPickGroup(pin);
							} else if (record) {
								onOpenRecord(record);
							} else {
								return;
							}
							event.preventDefault();
							close();
						}
					}}
					placeholder="Search bosses, places, gear"
					ref={input}
					type="search"
					value={query}
				/>
				{query || open ? (
					<button
						aria-label="Close the search"
						className={cn(
							"flex size-6 shrink-0 items-center justify-center rounded-md text-white/70 outline-none hover:bg-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-moco-cyan/70",
							!query && "md:hidden"
						)}
						onClick={close}
						type="button"
					>
						<XIcon className="size-4 stroke-3" />
					</button>
				) : (
					<kbd className="hidden rounded-md bg-white/10 px-1.5 py-0.5 font-label font-semibold text-[0.7rem] text-white/60 md:block">
						/
					</kbd>
				)}
			</div>

			{open && needle ? (
				<div
					aria-live="polite"
					className="moco-island z-50 flex max-h-[min(34rem,calc(100svh-5rem))] flex-col overflow-hidden rounded-[1.25rem] text-popover-foreground max-md:fixed max-md:inset-x-2 max-md:top-16 md:absolute md:top-12 md:left-0 md:w-[30rem]"
				>
					{/* The island stays put while the list scrolls inside it. */}
					<div className="scroll-lane flex min-h-0 flex-col gap-3 overflow-y-auto p-2">
						{local.length > 0 ? (
							<section>
								<h3 className="px-2 pt-1 pb-1.5 font-bold font-label text-[0.7rem] text-muted-foreground uppercase tracking-wider">
									On this map
								</h3>
								<ul>
									{local.map((group) => (
										<li key={group.id}>
											<button
												className={ROW}
												onClick={() => {
													onPickGroup(group);
													close();
												}}
												type="button"
											>
												<GroupBadge
													cat={group.cat}
													className="size-8"
													glyph={group.glyph}
													iconUrl={group.iconUrl}
													still={group.still}
													type={group.type}
												/>
												<span className="min-w-0 flex-1 truncate font-semibold text-sm">
													{group.name}
												</span>
												<span className="font-bold font-label text-count text-xs tabular-nums">
													{group.count}
												</span>
												<MapPinIcon
													aria-hidden="true"
													className="size-4 shrink-0 stroke-[2.75] text-heading-accent"
												/>
											</button>
										</li>
									))}
								</ul>
							</section>
						) : null}

						{sections.map(({ group, results }) => (
							<section key={group.id}>
								<h3 className="px-2 pt-1 pb-1.5 font-bold font-label text-[0.7rem] text-muted-foreground uppercase tracking-wider">
									{group.label}
								</h3>
								<ul>
									{results.map((result) => {
										const Icon = KIND_STYLE[result.kind].icon;
										// A dojo goes by the creature it is fought against, a quest by what it links.
										const { coverUrl, iconUrl, still, text } = rowArt(result);
										let flat = <Icon className="size-4 stroke-[2.5]" />;
										if (iconUrl) {
											flat = (
												// biome-ignore lint/performance/noImgElement: game icons come from the game API at their final size
												<img
													alt=""
													className="size-full object-contain"
													height={96}
													src={iconUrl}
													width={96}
												/>
											);
										} else if (coverUrl) {
											// A place without an icon shows its scene, cropped to the square.
											flat = (
												// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
												<img
													alt=""
													className="size-full object-cover"
													height={360}
													loading="lazy"
													src={coverUrl}
													width={640}
												/>
											);
										}
										return (
											<li key={`${result.kind}:${result.slug}`}>
												<button
													className={ROW}
													onClick={() => {
														onOpenRecord(result);
														close();
													}}
													type="button"
												>
													<span
														aria-hidden="true"
														className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-moco-night text-white/80"
														hidden={text}
													>
														{/* A record with a 3D model shows its still, the others their 2D art or scene. */}
														{still ? (
															<RecordStill
																className="size-full"
																fallback={flat}
																sizes="32px"
																still={still}
															/>
														) : (
															flat
														)}
													</span>
													<span className="flex min-w-0 flex-1 flex-col">
														<span className="truncate font-semibold text-sm">
															{result.name}
														</span>
														<span className="truncate font-label font-medium text-muted-foreground text-xs">
															{hint(result)}
														</span>
													</span>
												</button>
											</li>
										);
									})}
								</ul>
							</section>
						))}

						{local.length === 0 && sections.length === 0 ? (
							<p className="px-2 py-3 font-label font-medium text-muted-foreground text-sm">
								{waiting
									? "Looking it up."
									: "Nothing by that name on this map or anywhere in the game data."}
							</p>
						) : null}
					</div>
				</div>
			) : null}
		</div>
	);
}
