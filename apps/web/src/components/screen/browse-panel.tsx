"use client";

import { CARD_ART_KINDS } from "@mocodb/game-data/card-art";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { listLead, shelfSort } from "@mocodb/game-data/stats/registry";
import { usePhone } from "@mocodb/ui/hooks/use-phone";
import { cn } from "@mocodb/ui/lib/utils";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	HistoryIcon,
	type LucideIcon,
	RotateCwIcon,
} from "lucide-react";
import {
	type RefObject,
	useDeferredValue,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";

import { KindTile } from "@/components/game/bits";
import {
	focusSearch,
	ListControls,
	ListEmpty,
} from "@/components/list/list-controls";
import { ListFilters } from "@/components/list/list-filters";
import {
	RECORD_SURFACE,
	type RecordItem,
} from "@/components/records/record-art";
import { RecordCollection } from "@/components/records/record-collection";
import { KIND_STYLE } from "@/lib/kind-style";
import { kindSpec, STAT_SORT } from "@/lib/list/kind-spec";
import { forgetSearch } from "@/lib/list/list-memory";
import { holdRow } from "@/lib/list/list-row";
import {
	clearList,
	EMPTY_LIST,
	type ListState,
	narrowed,
	sameList,
	sortOf,
	viewList,
} from "@/lib/list/list-view";
import type { KindGlyphs } from "@/lib/map/glyphs";
import type { Glyph } from "@/lib/map/model";
import type { RecordsStatus } from "@/lib/records/use-records";
import type { KindFace, KindFaces } from "@/lib/screen/faces";
import { fillerSort } from "@/lib/screen/filler";
import { LIST_PAGE, type ListSeed } from "@/lib/screen/list-seed";
import { KIND_GROUPS } from "@/lib/screen/panel-path";

import { ListShape } from "./list-shape";
import { BACK, HEAD, number, PANEL_TITLE, ROW } from "./panel-styles";
import { useKindRecords, useListState } from "./use-kind-list";

const PAGE = LIST_PAGE;

/** Tiles of the browse index whose pictures load at once: the first two rows. */
const EAGER_TILES = 4;

/** The inside of a row of the browse index that opens a page of game data. */
function IndexRowBody({
	count,
	icon: Icon,
	note,
	title,
}: {
	count?: number;
	icon: LucideIcon;
	note: string;
	title: string;
}) {
	return (
		<>
			<span
				aria-hidden="true"
				className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-moco-night text-white"
			>
				<Icon className="size-5 stroke-[2.5]" />
			</span>
			<span className="min-w-0 flex-1">
				<span className="block text-balance font-black font-heading text-[0.95rem] text-heading uppercase leading-none tracking-tight">
					{title}
				</span>
				<span className="mt-1 block font-label font-medium text-muted-foreground text-xs leading-none">
					{note}
				</span>
			</span>
			{count === undefined ? null : (
				<span className="font-bold font-label text-count text-xs tabular-nums">
					{number.format(count)}
				</span>
			)}
			<ChevronRightIcon
				aria-hidden="true"
				className="size-4 shrink-0 stroke-3 text-muted-foreground"
			/>
		</>
	);
}

/**
 * The picture band of a tile of the browse index: one map cover across it,
 * or a few of the kind's records side by side, the middle one largest; the
 * kind's sign when no record of it has art. Questlines, story quests and
 * campaigns show the art their records link (card-art.ts); with none at all
 * the tile has no band, only its name and count.
 */
function KindFaceBand({
	eager,
	faces,
	glyph,
	kind,
}: {
	eager: boolean;
	faces: readonly KindFace[];
	glyph?: Glyph;
	kind: EntityKind;
}) {
	const loading = eager ? "eager" : "lazy";
	const [first] = faces;
	if (!first && CARD_ART_KINDS.has(kind)) {
		return null;
	}
	let inside = (
		<KindTile
			className="rotate-0 [&_img]:rotate-0 [&_span]:rotate-0"
			glyph={glyph}
			kind={kind}
			plate
			size="lg"
		/>
	);
	if (first?.wide) {
		inside = (
			// biome-ignore lint/performance/noImgElement: map covers come from the game API at their final sizes
			<img
				alt=""
				className="absolute inset-0 size-full object-cover transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none"
				decoding="async"
				height={256}
				loading={loading}
				src={first.src}
				width={256}
			/>
		);
	} else if (first) {
		const middle = Math.floor(faces.length / 2);
		inside = (
			<span className="flex size-full items-end justify-center px-1">
				{faces.map((face, index) => (
					// biome-ignore lint/performance/noImgElement: stills and game art come from the game API at their final sizes
					<img
						alt=""
						className={cn(
							"min-w-0 object-contain object-bottom drop-shadow-[0_4px_6px_rgb(0_0_0/45%)] transition-transform duration-200 motion-reduce:transition-none",
							index === middle
								? "z-10 h-full w-[46%] group-hover:-translate-y-1"
								: "h-[78%] w-[36%] opacity-90",
							index < middle && "-mr-[8%]",
							index > middle && "-ml-[8%]",
							// A still has room around the model; art fills its square.
							face.still
								? "origin-bottom scale-[1.3]"
								: "h-[62%] w-[30%] self-center"
						)}
						decoding="async"
						height={256}
						key={face.src}
						loading={loading}
						sizes="96px"
						src={face.src}
						srcSet={face.srcSet}
						width={256}
					/>
				))}
			</span>
		);
	}
	return (
		<span
			aria-hidden="true"
			className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_50%_115%,rgb(255_255_255/16%),transparent_65%)] bg-moco-night shadow-[inset_0_-3px_0_rgb(0_0_0/35%)]"
		>
			{inside}
		</span>
	);
}

/** Every kind of record in its four groups: a tile each, with pictures of the kind and its count. */
export function BrowseIndex({
	counts,
	faces,
	glyphs,
	latest,
	onOpenKind,
	onOpenVersions,
	versionCount,
}: {
	counts: Partial<Record<EntityKind, number>>;
	/** A few pictures of each kind (lib/screen/faces.ts). */
	faces: KindFaces;
	glyphs: KindGlyphs;
	/** The newest game version in the data. */
	latest?: string;
	onOpenKind: (kind: EntityKind) => void;
	onOpenVersions: () => void;
	/** How many game versions the versions list shows; the row shows from two up. */
	versionCount: number;
}) {
	const groups = KIND_GROUPS.map((group) => ({
		...group,
		kinds: group.kinds.filter((kind) => (counts[kind] ?? 0) > 0),
	})).filter((group) => group.kinds.length > 0);
	// The first tiles are seen without scrolling: their pictures load at once.
	const eager = new Set(
		groups.flatMap((group) => group.kinds).slice(0, EAGER_TILES)
	);
	const total = groups
		.flatMap((group) => group.kinds)
		.reduce((sum, kind) => sum + (counts[kind] ?? 0), 0);
	return (
		<div className="flex flex-col gap-5">
			<h2
				className={cn(
					PANEL_TITLE,
					"-mb-2.5 flex items-baseline justify-between gap-2"
				)}
			>
				Game database
				<span className="font-bold font-label text-muted-foreground text-xs normal-case tracking-normal">
					{number.format(total)} records
				</span>
			</h2>
			{groups.map((group) => (
				<section className="flex flex-col gap-2" key={group.id}>
					<h3 className={cn(HEAD, "px-1")}>{group.label}</h3>
					<ul className="grid grid-cols-2 gap-2.5">
						{group.kinds.map((kind) => (
							<li key={kind}>
								<button
									className={cn(
										RECORD_SURFACE,
										"flex h-full w-full flex-col gap-2 p-1.5"
									)}
									onClick={() => onOpenKind(kind)}
									type="button"
								>
									<KindFaceBand
										eager={eager.has(kind)}
										faces={faces[kind] ?? []}
										glyph={glyphs[kind]}
										kind={kind}
									/>
									<span className="mt-auto flex w-full items-end gap-2 px-1 pb-0.5">
										<span className="min-w-0 flex-1 text-balance font-black font-heading text-[0.95rem] text-heading uppercase leading-none tracking-tight">
											{KIND_INFO[kind].plural}
										</span>
										<span className="font-bold font-label text-count text-xs tabular-nums">
											{number.format(counts[kind] ?? 0)}
										</span>
									</span>
								</button>
							</li>
						))}
					</ul>
				</section>
			))}
			{versionCount > 1 ? (
				<section className="flex flex-col gap-2">
					<h3 className={cn(HEAD, "px-1")}>Game data</h3>
					<button className={ROW} onClick={onOpenVersions} type="button">
						<IndexRowBody
							count={versionCount}
							icon={HistoryIcon}
							note={latest ? `Latest ${latest}` : "What changed in each one"}
							title="Game versions"
						/>
					</button>
				</section>
			) : null}
		</div>
	);
}

/** What the button under a list says: how many more it shows, or how getting them goes. */
function moreLabel(status: RecordsStatus, left: number): string {
	if (status === "loading") {
		return "Loading the rest";
	}
	if (status === "error") {
		return "The rest did not load. Try again";
	}
	return left > PAGE
		? `Show ${number.format(PAGE)} more, ${number.format(left)} left`
		: `Show ${number.format(left)} more`;
}

/** Why a list is not on screen as asked, with a way to ask again. */
function ListNotice({
	onRetry,
	plural,
	status,
}: {
	onRetry: () => void;
	plural: string;
	status: RecordsStatus;
}) {
	if (status === "loading") {
		// The cards of before stay under it, dimmed, so nothing moves.
		return (
			<p aria-live="polite" className="sr-only">
				Loading the {plural.toLowerCase()}.
			</p>
		);
	}
	if (status === "error") {
		return (
			<div className="flex flex-col items-start gap-3 rounded-xl bg-muted p-4">
				<p className="font-label font-medium text-foreground text-sm">
					The {plural.toLowerCase()} did not load. The game data server did not
					answer.
				</p>
				<button
					className="flex h-8 items-center gap-1.5 rounded-lg bg-moco-action px-3 font-bold font-label text-white text-xs outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={onRetry}
					type="button"
				>
					<RotateCwIcon className="size-3.5 stroke-3" />
					Try again
				</button>
			</div>
		);
	}
	return null;
}

/** One kind as a grid of pictures, searched, filtered and sorted, a page at a time. */
export function BrowseKind({
	count,
	glyphs,
	gridClassName,
	kind,
	onBack,
	onOpenRecord,
	paused,
	scrollRoot,
	seed,
	selectedId,
}: {
	/** How many records the kind has, known before its list is here. */
	count?: number;
	glyphs: KindGlyphs;
	/** How many cards across, for the width the list is shown at. */
	gridClassName: string;
	kind: EntityKind;
	onBack: () => void;
	onOpenRecord: (record: RecordItem) => void;
	/** A page change is on its way: the address is left alone. */
	paused: boolean;
	scrollRoot?: RefObject<HTMLElement | null>;
	/** The start of the list the page was opened with, when it is this kind. */
	seed?: ListSeed;
	selectedId?: string;
}) {
	const box = useRef<HTMLInputElement>(null);
	const filtersId = useId();
	const phone = usePhone();
	const [filtersOpen, setFiltersOpen] = useState(false);
	const [wanted, setWanted] = useState(false);
	const [limit, setLimit] = useState(PAGE);
	const asked = useListState({ kind, paused, seed });
	// The box follows every key at once, the cards when there is time.
	const state = useDeferredValue(asked.state);
	// The first cards came with the page, for what the address asked then.
	const atSeed = seed && sameList(state, seed.state) ? seed : undefined;
	const served = limit <= PAGE ? atSeed : undefined;
	const { reload, status, whole } = useKindRecords(
		kind,
		seed,
		wanted || !served
	);

	const info = KIND_INFO[kind];
	const noun = info.plural.toLowerCase();
	// Nothing of the list is here yet: its shape stands in for it, and what is
	// known of it sets the controls, so they do not grow when it comes.
	const waiting = status === "loading" && !(seed || whole);
	// The registry names the sort when one helps ("Most damage"); a kind
	// whose lead stat sorts nothing useful is not sorted by it.
	const statSort = useMemo(() => {
		if (seed) {
			return seed.sort;
		}
		return waiting ? fillerSort(kind) : shelfSort(kind, whole ?? []);
	}, [kind, seed, waiting, whole]);
	const spec = useMemo(() => kindSpec(kind, statSort), [kind, statSort]);
	const view = useMemo(
		() => (whole ? viewList(whole, spec, state) : undefined),
		[spec, state, whole]
	);
	const filterable = useMemo(() => {
		if (seed) {
			return seed.filters;
		}
		return waiting
			? spec.fields.length > 0
			: viewList(whole ?? [], spec, EMPTY_LIST).facets.length > 0;
	}, [seed, spec, waiting, whole]);
	const total = whole?.length ?? seed?.total ?? (waiting ? (count ?? 0) : 0);
	const matches = view?.items.length ?? atSeed?.matches;
	// Until the whole list is here, the cards the page came with stay, dimmed
	// when they are not what was asked for.
	const records = served?.items ?? view?.items.slice(0, limit) ?? seed?.items;
	const stale = Boolean(seed) && !(atSeed || view);
	// Every card shows the stat the list is sorted by, or the one most of the
	// kind have, so the cards read alike.
	const lead = seed ? seed.lead : listLead(kind, whole ?? []);
	const byStat = sortOf(spec, state)?.id === STAT_SORT;
	const statSource = byStat && statSort ? statSort.source : lead;
	const left = stale ? 0 : (matches ?? 0) - (records?.length ?? 0);
	// The first cards say nothing of the rest until the reader asks for it.
	const restStatus = served ? "ready" : status;

	const change = (next: ListState) => {
		asked.change(next);
		setLimit(PAGE);
	};
	const clear = () => {
		change(clearList(asked.state));
		focusSearch(box);
	};

	return (
		<div className="flex flex-col gap-3">
			<div className="flex items-center gap-2">
				<button
					aria-label="Back to every kind"
					className={BACK}
					onClick={() => {
						// The words were for this visit; filters and sort stay.
						asked.settle();
						forgetSearch(kind);
						onBack();
					}}
					type="button"
				>
					<ChevronLeftIcon className="size-4.5 stroke-3" />
				</button>
				<h2 className="min-w-0 flex-1 truncate text-2xl">{info.plural}</h2>
				{total > 0 ? (
					<span className="font-bold font-label text-count text-sm tabular-nums">
						{number.format(total)}
					</span>
				) : null}
			</div>
			<p className="font-label font-medium text-muted-foreground text-xs/snug">
				{KIND_STYLE[kind].blurb}
			</p>

			<ListControls
				box={box}
				filtersId={filtersId}
				filtersOpen={filtersOpen}
				hasFilters={filterable}
				matches={matches}
				noun={noun}
				onChange={change}
				onFiltersOpen={setFiltersOpen}
				onWant={() => setWanted(true)}
				spec={spec}
				state={asked.state}
				total={total}
			/>
			<ListFilters
				drawer={phone}
				facets={view?.facets}
				id={filtersId}
				matches={matches}
				noun={noun}
				onChange={change}
				onOpenChange={setFiltersOpen}
				open={filtersOpen}
				state={asked.state}
			/>

			{/* Under a list that is there, its button says how the rest is doing. */}
			{waiting ||
			served ||
			(records && !stale && status === "loading") ? null : (
				<ListNotice onRetry={reload} plural={info.plural} status={status} />
			)}

			{waiting ? (
				<ListShape
					count={count}
					gridClassName={gridClassName}
					kind={kind}
					label={`Loading the ${noun}.`}
				/>
			) : null}
			{records ? (
				<div
					aria-busy={stale}
					className={cn(
						"transition-opacity motion-reduce:transition-none",
						stale && "opacity-50"
					)}
				>
					<RecordCollection
						className={cn("gap-2", gridClassName)}
						empty={
							narrowed(state) ? <ListEmpty noun={noun} onClear={clear} /> : null
						}
						glyphs={glyphs}
						label={info.plural}
						layout="grid"
						onSelect={(record) => {
							asked.settle();
							// Everything the list holds, not only the cards on screen.
							holdRow(view?.items ?? records);
							onOpenRecord(record);
						}}
						records={records}
						scrollRoot={scrollRoot}
						selectedId={selectedId}
						statSource={statSource}
					/>
				</div>
			) : null}

			{left > 0 ? (
				<button
					className="h-10 rounded-xl bg-muted font-bold font-label text-foreground text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={() => {
						if (restStatus === "error") {
							reload();
						} else if (restStatus === "ready") {
							setLimit((n) => n + PAGE);
						}
					}}
					type="button"
				>
					{moreLabel(restStatus, left)}
				</button>
			) : null}
		</div>
	);
}
