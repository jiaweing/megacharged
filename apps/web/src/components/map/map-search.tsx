"use client";

import type { EntityDetail, SearchResult } from "@mocodb/game-data/api";
import type { SpawnSite } from "@mocodb/game-data/entity";
import { cn } from "@mocodb/ui/lib/utils";
import { ArrowUpRightIcon, MapPinIcon, SearchIcon, XIcon } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { type ReactNode, type Ref, useEffect, useId, useState } from "react";
import { ENV } from "@/env";
import { iconUrlOf } from "@/lib/asset";
import { entityHref, KIND_STYLE, leadStat, showStat } from "@/lib/kind-style";
import type { Stage, StageGroup } from "@/lib/map/model";

import { CategoryBadge } from "./category-style";

const TRAILING_SLASH = /\/$/;
const LOCAL_LIMIT = 8;
const REMOTE_LIMIT = 12;
const DEBOUNCE_MS = 220;
const MIN_REMOTE_CHARS = 2;
const SPAWNING = new Set(["monster", "boss", "event"]);

const apiBase = (): string =>
	ENV.NEXT_PUBLIC_SERVER_URL.replace(TRAILING_SLASH, "");

interface Remote {
	query: string;
	results: SearchResult[];
}

/** Second line of a result: its kind, and its lead stat to tell namesakes apart. */
function hint(result: SearchResult): string {
	const lead = leadStat(result.stats);
	if (!lead) {
		return result.kindLabel;
	}
	const shown = showStat(lead);
	return `${result.kindLabel}, ${shown.label.toLowerCase()} ${shown.value}`;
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

/** The area where a monster, boss or event has the most spawn spots. */
function busiestArea(entity: EntityDetail): string | undefined {
	const spawns = (entity.data as { spawns?: SpawnSite[] }).spawns ?? [];
	const tally = new Map<string, number>();
	for (const site of spawns) {
		const place = entity.linked[`${site.area.kind}:${site.area.key}`];
		if (place?.kind === "area") {
			tally.set(place.slug, (tally.get(place.slug) ?? 0) + site.placements);
		}
	}
	const [best] = [...tally.entries()].sort((a, b) => b[1] - a[1]);
	return best?.[0];
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-1.5">
			<h3 className="px-1 font-black font-heading text-muted-foreground text-xs uppercase tracking-wider">
				{title}
			</h3>
			<ul className="flex flex-col gap-1">{children}</ul>
		</section>
	);
}

const ROW =
	"flex w-full items-center gap-2.5 rounded-xl bg-muted px-2.5 py-2 text-left text-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/60 disabled:opacity-60";

/**
 * Search box of the map. Things on the open map are found at once and picked
 * out on it; anything else in the game is looked up in the database and opens
 * on the map where it spawns most.
 */
export function MapSearch({
	children,
	inputRef,
	onGo,
	onPickGroup,
	stage,
}: {
	/** Shown while the box is empty: the category list. */
	children: ReactNode;
	inputRef?: Ref<HTMLInputElement>;
	onGo: (target: { area: string; focus?: string }) => void;
	onPickGroup: (group: StageGroup) => void;
	stage: Stage;
}) {
	const id = useId();
	const router = useRouter();
	const [query, setQuery] = useState("");
	const [remote, setRemote] = useState<Remote | undefined>(undefined);
	const [busy, setBusy] = useState<string | undefined>(undefined);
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
					{ signal: controller.signal }
				);
				if (!response.ok) {
					return;
				}
				const body = (await response.json()) as { results: SearchResult[] };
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

	const local = needle
		? stage.groups
				.filter((group) => group.name.toLowerCase().includes(needle))
				.slice(0, LOCAL_LIMIT)
		: [];
	const here = new Set(stage.groups.map((group) => group.id));
	const elsewhere =
		remote && remote.query === needle
			? distinct(remote.results)
					.filter(
						(result) =>
							!(
								here.has(`${result.kind}:${result.key}`) ||
								(result.kind === "area" && result.slug === stage.param)
							)
					)
					.slice(0, REMOTE_LIMIT)
			: [];
	const waiting = needle.length >= MIN_REMOTE_CHARS && remote?.query !== needle;

	const open = async (result: SearchResult) => {
		if (result.kind === "area") {
			onGo({ area: result.slug });
			return;
		}
		const page = entityHref(result.kind, result.slug) as Route;
		if (!SPAWNING.has(result.kind)) {
			router.push(page);
			return;
		}
		setBusy(`${result.kind}:${result.slug}`);
		try {
			const response = await fetch(
				`${apiBase()}/api/entities/${result.kind}/${encodeURIComponent(result.slug)}`
			);
			const body = (await response.json()) as { entity: EntityDetail };
			const area = busiestArea(body.entity);
			if (area) {
				onGo({ area, focus: `${result.kind}:${body.entity.key}` });
			} else {
				router.push(page);
			}
		} catch {
			router.push(page);
		} finally {
			setBusy(undefined);
		}
	};

	return (
		<>
			<div className="flex h-12 shrink-0 items-center gap-2 rounded-2xl bg-input px-3 text-foreground focus-within:ring-3 focus-within:ring-ring/60">
				<label className="sr-only" htmlFor={id}>
					Search the map
				</label>
				<SearchIcon
					aria-hidden="true"
					className="size-5 shrink-0 stroke-[2.75] text-heading-accent"
				/>
				<input
					autoComplete="off"
					className="h-full min-w-0 flex-1 bg-transparent font-semibold text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
					id={id}
					onChange={(event) => setQuery(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Escape") {
							setQuery("");
						}
					}}
					placeholder="Find a boss, monster or place"
					ref={inputRef}
					type="search"
					value={query}
				/>
				{query ? (
					<button
						aria-label="Clear the search"
						className="flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-card hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
						onClick={() => setQuery("")}
						type="button"
					>
						<XIcon className="size-4 stroke-3" />
					</button>
				) : null}
			</div>

			{needle ? (
				<div aria-live="polite" className="flex flex-col gap-4">
					{local.length > 0 ? (
						<Section title="On this map">
							{local.map((group) => (
								<li key={group.id}>
									<button
										className={ROW}
										onClick={() => {
											onPickGroup(group);
											setQuery("");
										}}
										type="button"
									>
										<CategoryBadge
											cat={group.cat}
											className="size-8"
											glyph={group.glyph}
											iconUrl={group.iconUrl}
										/>
										<span className="min-w-0 flex-1 truncate font-bold text-sm">
											{group.name}
										</span>
										<span className="font-black font-heading text-muted-foreground text-xs tabular-nums">
											{group.count}
										</span>
										<MapPinIcon
											aria-hidden="true"
											className="size-4 shrink-0 stroke-[2.75] text-heading-accent"
										/>
									</button>
								</li>
							))}
						</Section>
					) : null}

					{elsewhere.length > 0 ? (
						<Section title="Everywhere else">
							{elsewhere.map((result) => {
								const key = `${result.kind}:${result.slug}`;
								const Icon = KIND_STYLE[result.kind].icon;
								const onMap =
									result.kind === "area" || SPAWNING.has(result.kind);
								const iconUrl = iconUrlOf(result);
								return (
									<li key={key}>
										<button
											className={ROW}
											disabled={busy !== undefined}
											onClick={() => open(result)}
											type="button"
										>
											<span
												aria-hidden="true"
												className={cn(
													"flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full",
													KIND_STYLE[result.kind].tile
												)}
											>
												{iconUrl ? (
													// biome-ignore lint/performance/noImgElement: game icons come from the game API at their final size
													<img
														alt=""
														className="size-full object-cover"
														height={96}
														src={iconUrl}
														width={96}
													/>
												) : (
													<Icon className="size-4 stroke-[2.5]" />
												)}
											</span>
											<span className="flex min-w-0 flex-1 flex-col">
												<span className="truncate font-bold text-sm">
													{result.name}
												</span>
												<span className="truncate font-semibold text-muted-foreground text-xs">
													{busy === key
														? "Finding it on the map"
														: hint(result)}
												</span>
											</span>
											{onMap ? (
												<MapPinIcon
													aria-hidden="true"
													className="size-4 shrink-0 stroke-[2.75] text-heading-accent"
												/>
											) : (
												<ArrowUpRightIcon
													aria-hidden="true"
													className="size-4 shrink-0 stroke-[2.75] text-muted-foreground"
												/>
											)}
										</button>
									</li>
								);
							})}
						</Section>
					) : null}

					{local.length === 0 && elsewhere.length === 0 ? (
						<p className="rounded-2xl bg-muted p-4 font-semibold text-muted-foreground text-sm">
							{waiting
								? "Looking it up."
								: "Nothing by that name on this map or in the database."}
						</p>
					) : null}
				</div>
			) : (
				children
			)}
		</>
	);
}
