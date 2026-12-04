"use client";

import { Button } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import {
	ArrowRightIcon,
	ChevronDownIcon,
	LinkIcon,
	MinusIcon,
	PanelLeftCloseIcon,
	PanelLeftOpenIcon,
	PlusIcon,
	ScanIcon,
	SearchIcon,
	SlidersHorizontalIcon,
	XIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
	type CSSProperties,
	useEffect,
	useRef,
	useState,
	useTransition,
} from "react";
import { toast } from "sonner";

import { entityHref } from "@/lib/kind-style";
import {
	type Atlas,
	CATEGORIES,
	type Category,
	type LinkState,
	type Stage,
	type StageGroup,
	type ViewState,
	writeLink,
} from "@/lib/map/model";

import { AreaAtlas } from "./area-atlas";
import { FilterPanel } from "./filter-panel";
import { MapSearch } from "./map-search";
import { type Insets, MapStage, type StageHandle } from "./map-stage";
import { MarkerCard } from "./marker-card";

const ZOOM_STEP = 1.6;
const WIDE = "(min-width: 64rem)";

/** Room a marker needs around it so its card is not cut off. */
const cardRoom = (): Partial<Insets> =>
	window.matchMedia(WIDE).matches
		? { bottom: 48, left: 190, right: 190, top: 450 }
		: { bottom: 380, left: 48, right: 48, top: 96 };

function AreaButton({
	className,
	compact = false,
	onClick,
	stage,
}: {
	className?: string;
	compact?: boolean;
	onClick: () => void;
	stage: Stage;
}) {
	const mask = stage.ground.maskUrl
		? ({
				maskImage: `url("${stage.ground.maskUrl}")`,
				maskPosition: "center",
				maskRepeat: "no-repeat",
				maskSize: "contain",
				WebkitMaskImage: `url("${stage.ground.maskUrl}")`,
				WebkitMaskPosition: "center",
				WebkitMaskRepeat: "no-repeat",
				WebkitMaskSize: "contain",
			} as CSSProperties)
		: undefined;
	const place = [stage.world, stage.variant].filter(Boolean).join(", ");
	return (
		<button
			aria-haspopup="dialog"
			className={cn(
				"group flex min-w-0 items-center gap-3 rounded-2xl bg-secondary text-left text-secondary-foreground shadow-[0_5px_0_var(--secondary-lip)] outline-none transition-[translate,box-shadow] duration-100 hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-[3px] active:shadow-[0_2px_0_var(--secondary-lip)] motion-reduce:transition-none",
				compact ? "h-12 py-1.5 pr-3 pl-1.5" : "p-2.5 pr-3.5",
				className
			)}
			onClick={onClick}
			type="button"
		>
			<span
				aria-hidden="true"
				className={cn(
					"relative shrink-0 overflow-hidden rounded-xl bg-moco-violet",
					compact ? "size-9" : "size-12"
				)}
			>
				<span className="absolute inset-1 bg-white" style={mask} />
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-1">
				{place && !compact ? (
					<span className="truncate font-black font-heading text-[0.68rem] uppercase leading-none tracking-wider opacity-75">
						{place}
					</span>
				) : null}
				<span
					className={cn(
						"truncate font-black font-heading uppercase leading-none tracking-tight",
						compact ? "text-base" : "text-lg"
					)}
				>
					{stage.name}
				</span>
			</span>
			<span className="sr-only">Pick another map</span>
			<ChevronDownIcon
				aria-hidden="true"
				className="size-5 shrink-0 stroke-3 transition-transform group-hover:translate-y-0.5"
			/>
		</button>
	);
}

/**
 * The map-first home: a full screen map of one area, a side panel to pick the
 * area and filter what is on it, and a card for the picked marker. What is on
 * screen is kept in the address bar, so any view can be shared.
 */
export function MapApp({
	atlas,
	link,
	stage,
}: {
	atlas: Atlas;
	/** Map state read from the address the page was opened with. */
	link: LinkState;
	stage: Stage;
}) {
	const router = useRouter();
	const stageRef = useRef<StageHandle | null>(null);
	const searchRef = useRef<HTMLInputElement | null>(null);
	const [pending, startTransition] = useTransition();

	const [hidden, setHidden] = useState<Category[]>(link.off);
	const [focus, setFocus] = useState(() =>
		stage.groups.some((group) => group.id === link.focus)
			? link.focus
			: undefined
	);
	const [selectedId, setSelectedId] = useState(() =>
		stage.markers.some((marker) => marker.id === link.marker)
			? link.marker
			: undefined
	);
	const [view, setView] = useState<ViewState | undefined>(link.view);
	const [atlasOpen, setAtlasOpen] = useState(false);
	const [sheet, setSheet] = useState<"closed" | "filters" | "search">("closed");
	const [panelOpen, setPanelOpen] = useState(true);

	const selected = stage.markers.find((marker) => marker.id === selectedId);
	const selectedGroup = selected
		? stage.groups.find((group) => group.id === selected.g)
		: undefined;
	const idsOf = (group: string): string[] =>
		stage.markers.filter((marker) => marker.g === group).map((m) => m.id);

	// Open on what the link points at.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per opened area
	useEffect(() => {
		if (link.view) {
			return;
		}
		if (selectedId) {
			stageRef.current?.reveal(selectedId, cardRoom());
		} else if (focus) {
			stageRef.current?.fit(idsOf(focus));
		}
	}, []);

	// Keep the address in step with the screen, without a page load.
	useEffect(() => {
		const untouched =
			stage.param === atlas.defaultArea &&
			!(focus || selectedId || view) &&
			hidden.length === 0;
		const query = untouched
			? ""
			: writeLink({
					area: stage.param,
					focus,
					marker: selectedId,
					off: hidden,
					view,
				});
		const url = query ? `/?${query}` : "/";
		if (url !== `${window.location.pathname}${window.location.search}`) {
			window.history.replaceState(null, "", url);
		}
	}, [atlas.defaultArea, stage.param, focus, selectedId, hidden, view]);

	const select = (id: string | undefined) => {
		setSelectedId(id);
		if (id) {
			setSheet("closed");
			requestAnimationFrame(() => stageRef.current?.reveal(id, cardRoom()));
		}
	};

	const pickGroup = (group: string | undefined) => {
		setFocus(group);
		if (!group) {
			return;
		}
		if (selected && selected.g !== group) {
			setSelectedId(undefined);
		}
		setSheet("closed");
		const ids = idsOf(group);
		if (ids.length === 1 && ids[0]) {
			select(ids[0]);
			return;
		}
		requestAnimationFrame(() => stageRef.current?.fit(ids));
	};

	const go = (target: { area: string; focus?: string }) => {
		setAtlasOpen(false);
		setSheet("closed");
		if (target.area === stage.param) {
			pickGroup(target.focus);
			return;
		}
		const query = writeLink({
			area: target.area,
			focus: target.focus,
			off: [],
		});
		startTransition(() => {
			router.push(`/?${query}` as Route);
		});
	};

	const copyLink = async () => {
		try {
			await navigator.clipboard.writeText(window.location.href);
			toast.success("Link copied. It opens this exact view.");
		} catch {
			toast.error("Could not copy. Copy the address bar instead.");
		}
	};

	const openSearch = () => {
		setSheet("search");
		requestAnimationFrame(() => searchRef.current?.focus());
	};

	const visible = CATEGORIES.filter(
		(cat) =>
			!hidden.includes(cat) &&
			stage.markers.some((marker) => marker.cat === cat)
	).length;

	const body = (ref?: typeof searchRef) => (
		<MapSearch
			inputRef={ref}
			onGo={go}
			onPickGroup={(group: StageGroup) => pickGroup(group.id)}
			stage={stage}
		>
			<FilterPanel
				focus={focus}
				hidden={hidden}
				onFocus={pickGroup}
				onSetAll={(on) => setHidden(on ? [] : [...CATEGORIES])}
				onToggle={(cat) =>
					setHidden(
						hidden.includes(cat)
							? hidden.filter((item) => item !== cat)
							: [...hidden, cat]
					)
				}
				stage={stage}
			/>
		</MapSearch>
	);

	const card = (className?: string) =>
		selected ? (
			<MarkerCard
				className={className}
				facts={stage.facts[selected.f] ?? []}
				focused={focus === selected.g}
				group={selectedGroup}
				kindLabel={stage.legend[selected.cat]}
				marker={selected}
				onClose={() => setSelectedId(undefined)}
				onCopy={copyLink}
				onFocus={() => pickGroup(focus === selected.g ? undefined : selected.g)}
			/>
		) : null;

	return (
		<div className="relative flex h-[calc(100svh-var(--moco-header))] min-h-[30rem] w-full overflow-hidden bg-background">
			<aside
				aria-label="Map panel"
				className={cn(
					"z-10 hidden w-[22.5rem] shrink-0 flex-col gap-3 overflow-y-auto bg-card p-4 shadow-[6px_0_0_var(--surface-lip)] [scrollbar-width:thin]",
					panelOpen && "lg:flex"
				)}
			>
				<AreaButton onClick={() => setAtlasOpen(true)} stage={stage} />
				{body()}
				<div className="mt-auto flex flex-col gap-3 px-1 pt-4">
					<Link
						className="inline-flex items-center gap-1.5 self-start font-black font-heading text-heading-accent text-xs uppercase tracking-wide outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
						href={entityHref(stage.entry.kind, stage.entry.slug)}
					>
						About {stage.name}
						<ArrowRightIcon aria-hidden="true" className="size-3.5 stroke-3" />
					</Link>
					<p className="font-medium text-muted-foreground text-xs/relaxed">
						Spawn spots and timers are the values in the game&apos;s released
						data{atlas.gameVersion ? `, version ${atlas.gameVersion}` : ""}.
						Live events can differ.
					</p>
				</div>
			</aside>

			<div className="relative min-w-0 flex-1">
				<MapStage
					className="absolute inset-0"
					focus={focus}
					ground={stage.ground}
					groups={stage.groups}
					height={stage.height}
					hidden={hidden}
					initialView={link.view}
					label={stage.name}
					markers={stage.markers}
					onSelect={select}
					onViewChange={setView}
					popup={card()}
					popupClassName="max-lg:hidden"
					ref={stageRef}
					selectedId={selectedId}
					width={stage.width}
				/>

				{/* Phone: the area and the search sit on top of the map. */}
				<div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start gap-2 *:pointer-events-auto lg:hidden">
					<AreaButton
						className="flex-1"
						compact
						onClick={() => setAtlasOpen(true)}
						stage={stage}
					/>
					<Button
						aria-label="Search the map"
						className="size-12 rounded-2xl"
						onClick={openSearch}
						size="icon-lg"
						variant="outline"
					>
						<SearchIcon />
					</Button>
				</div>

				<Button
					aria-expanded={panelOpen}
					aria-label={panelOpen ? "Hide the panel" : "Show the panel"}
					className="absolute top-4 left-5 z-10 max-lg:hidden"
					onClick={() => setPanelOpen(!panelOpen)}
					size="icon"
					title={panelOpen ? "Hide the panel" : "Show the panel"}
					variant="outline"
				>
					{panelOpen ? <PanelLeftCloseIcon /> : <PanelLeftOpenIcon />}
				</Button>

				<div className="absolute top-[4.75rem] right-3 z-10 flex flex-col gap-2.5 lg:top-4 lg:right-4">
					<Button
						aria-label="Zoom in"
						className="max-lg:hidden"
						onClick={() => stageRef.current?.zoomBy(ZOOM_STEP)}
						size="icon"
						title="Zoom in"
						variant="outline"
					>
						<PlusIcon />
					</Button>
					<Button
						aria-label="Zoom out"
						className="max-lg:hidden"
						onClick={() => stageRef.current?.zoomBy(1 / ZOOM_STEP)}
						size="icon"
						title="Zoom out"
						variant="outline"
					>
						<MinusIcon />
					</Button>
					<Button
						aria-label="Fit the whole map"
						onClick={() => stageRef.current?.fit()}
						size="icon"
						title="Fit the whole map"
						variant="outline"
					>
						<ScanIcon />
					</Button>
					<Button
						aria-label="Copy a link to this view"
						onClick={copyLink}
						size="icon"
						title="Copy a link to this view"
						variant="outline"
					>
						<LinkIcon />
					</Button>
				</div>

				{/* Phone: filters open from the bottom; a picked marker's card takes their place. */}
				<div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-end justify-between gap-3 *:pointer-events-auto">
					{selected ? (
						<div className="w-full lg:hidden">{card("w-full")}</div>
					) : (
						<Button
							className="lg:hidden"
							onClick={() => setSheet("filters")}
							size="lg"
						>
							<SlidersHorizontalIcon data-icon="inline-start" />
							Filters
							<span className="opacity-75">{visible}</span>
						</Button>
					)}
					<p
						className={cn(
							"ml-auto max-w-[11.5rem] rounded-lg bg-moco-black/80 px-2.5 py-1.5 text-right font-semibold text-[0.68rem] text-white/85 leading-snug lg:max-w-none",
							selected && "max-lg:hidden"
						)}
					>
						Unofficial fan site, not endorsed by Supercell
					</p>
				</div>

				{sheet === "closed" ? null : (
					<div className="absolute inset-0 z-20 flex flex-col justify-end lg:hidden">
						<button
							aria-label="Close the filters"
							className="min-h-16 flex-1 bg-moco-black/50"
							onClick={() => setSheet("closed")}
							type="button"
						/>
						<div
							aria-label="Search and filters"
							className="flex max-h-[80%] flex-col gap-3 overflow-y-auto rounded-t-3xl bg-card p-3 pb-6"
							role="dialog"
						>
							<div className="flex items-center justify-between gap-3 pl-1">
								<h2 className="text-xl">
									{sheet === "search" ? "Search" : "Filters"}
								</h2>
								<button
									aria-label="Close"
									className="flex size-9 items-center justify-center rounded-xl bg-muted text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
									onClick={() => setSheet("closed")}
									type="button"
								>
									<XIcon className="size-4 stroke-3" />
								</button>
							</div>
							{body(searchRef)}
						</div>
					</div>
				)}

				{atlasOpen ? (
					<AreaAtlas
						atlas={atlas}
						current={stage.param}
						onClose={() => setAtlasOpen(false)}
						onPick={(slug) => go({ area: slug })}
					/>
				) : null}

				{pending ? (
					<div
						aria-live="polite"
						className="absolute inset-0 z-40 flex items-center justify-center bg-background/75"
					>
						<p className="moco-display rounded-2xl bg-moco-orange px-5 py-3 text-2xl text-white shadow-[0_5px_0_var(--cta-lip)]">
							Opening the map
						</p>
					</div>
				) : null}
			</div>
		</div>
	);
}
