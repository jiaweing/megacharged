"use client";

import { BRAND_PATH, SOURCE_URL } from "@mocodb/game-data/site";
import {
	Credenza,
	CredenzaBody,
	CredenzaContent,
	CredenzaHeader,
	CredenzaTrigger,
} from "@mocodb/ui/components/credenza";
import { PAGER_MARK } from "@mocodb/ui/hooks/use-pager";
import { cn } from "@mocodb/ui/lib/utils";
import {
	ChevronDownIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	LayersIcon,
	LayoutGridIcon,
	LinkIcon,
	ListChecksIcon,
	MinusIcon,
	PanelLeftCloseIcon,
	PanelLeftOpenIcon,
	PlusIcon,
	RouteIcon,
	ScanIcon,
	Settings2Icon,
	XIcon,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, type RefObject, useEffect, useState } from "react";

import { SettingSwitch } from "@/components/map/filter-rows";
import type { useMapSettings } from "@/components/map/use-map-settings";
import type { Beside } from "@/lib/list/list-row";
import type { PanelTab } from "@/lib/screen/panel-state";
import { useEscapeClose } from "@/lib/use-escape-close";

/**
 * The fixed parts of the one map screen around the map itself: the panel
 * beside it, the buttons on it and the record beside it. What they show and
 * do comes from the screen (components/map/map-app.tsx).
 */

const WIDE = "(min-width: 64rem)";
const ZOOM_STEP = 1.6;

/** True on a desktop width, false on a phone, undefined until the browser has said. */
export function useWideScreen(): boolean | undefined {
	const [wide, setWide] = useState<boolean | undefined>(undefined);
	useEffect(() => {
		const query = window.matchMedia(WIDE);
		const read = () => setWide(query.matches);
		read();
		query.addEventListener("change", read);
		return () => query.removeEventListener("change", read);
	}, []);
	return wide;
}

export const NOTICE = (
	<>
		This material is unofficial and is not endorsed by Supercell. For more
		information see Supercell&apos;s Fan Content Policy:{" "}
		<a
			className="font-semibold text-heading-accent underline underline-offset-2 hover:text-foreground"
			href="https://www.supercell.com/fan-content-policy"
			rel="noreferrer"
			target="_blank"
		>
			www.supercell.com/fan-content-policy
		</a>
	</>
);

/** A panel floating over the map as a rounded solid island (island.css), the map showing around it. */
const ISLAND =
	"moco-island pointer-events-auto z-10 overflow-hidden rounded-[1.5rem]";

const TABS = [
	["legend", "Legend", LayersIcon],
	["jobs", "Jobs", ListChecksIcon],
	["browse", "Browse", LayoutGridIcon],
] as const;

const TAB_BUTTON =
	"flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full font-bold font-label text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none";
const ICON_BUTTON =
	"flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60";

/** The panel's tabs, from left to right. */
export const PANEL_TABS: readonly PanelTab[] = TABS.map(([value]) => value);

/** Legend, Jobs and Browse: the three things the panel beside the map shows. */
export function Tabs({
	className,
	mark,
	onPick,
	tab,
}: {
	className?: string;
	/** Phone: the capsule, which goes along with the pages (use-pager.ts). */
	mark?: RefObject<HTMLSpanElement | null>;
	onPick: (tab: PanelTab) => void;
	tab: PanelTab;
}) {
	const at = Math.max(
		0,
		TABS.findIndex(([value]) => value === tab)
	);
	return (
		<div
			aria-label="Panel"
			className={cn(
				"group/tabs relative flex gap-1 rounded-full bg-muted p-1",
				mark && "dark:bg-input",
				className
			)}
			role="tablist"
		>
			{/* One capsule that springs from tab to tab, like a Liquid Glass
			    segmented control; it swells to clear glass while pressed. */}
			<span
				aria-hidden="true"
				className={cn(
					"pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-1rem)/3)] rounded-full bg-card shadow-[0_1px_0_rgb(0_0_0/25%)] transition-[translate,scale,background-color,box-shadow] duration-500 ease-[cubic-bezier(0.34,1.35,0.64,1)] group-has-[button:active]/tabs:scale-x-[1.06] group-has-[button:active]/tabs:scale-y-[1.12] group-has-[button:active]/tabs:bg-card/55 group-has-[button:active]/tabs:shadow-[inset_0_0_0_1px_rgb(255_255_255/60%),inset_0_2px_2px_rgb(255_255_255/45%),0_3px_10px_rgb(0_0_0/22%)] group-has-[button:active]/tabs:backdrop-blur-[2px] motion-reduce:transition-none",
					// On a dark phone the card's own colour hardly shows on the bar.
					mark && [PAGER_MARK, "dark:bg-accent"]
				)}
				ref={mark}
				style={{
					translate: `calc(var(--tab-at, ${at}) * (100% + 0.25rem)) 0`,
				}}
			/>
			{TABS.map(([value, label, Icon]) => (
				<button
					aria-selected={tab === value}
					className={cn(
						TAB_BUTTON,
						"relative",
						tab === value
							? "text-foreground"
							: "text-muted-foreground hover:text-foreground"
					)}
					key={value}
					onClick={() => onPick(value)}
					role="tab"
					type="button"
				>
					<Icon aria-hidden="true" className="size-4 stroke-[2.5]" />
					{label}
				</button>
			))}
		</div>
	);
}

/**
 * The map picker in the top bar: the open map's name, opening the atlas in
 * a card that drops down under it (on a phone, the bottom drawer). The
 * card's list scrolls inside the card.
 */
export function MapPicker({
	children,
	name,
	onOpenChange,
	open,
}: {
	children: ReactNode;
	name: string;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaTrigger
				className="group flex h-9 min-w-0 items-center gap-2 rounded-full bg-white/10 pr-2.5 pl-3 text-left text-white outline-none hover:bg-white/20 focus-visible:ring-3 focus-visible:ring-moco-cyan/60 data-popup-open:bg-white/20 max-md:order-1 max-md:flex-1 md:max-w-[19rem]"
				type="button"
			>
				<RouteIcon
					aria-hidden="true"
					className="size-4 shrink-0 stroke-[2.5] text-moco-cyan"
				/>
				<span className="min-w-0 flex-1 truncate font-label font-semibold text-sm">
					{name}
				</span>
				<span className="sr-only">Pick another map</span>
				<ChevronDownIcon
					aria-hidden="true"
					className="size-4 shrink-0 stroke-3 text-white/70 transition-transform group-hover:translate-y-0.5 group-data-popup-open:translate-y-0 group-data-popup-open:rotate-180"
				/>
			</CredenzaTrigger>
			<CredenzaContent
				aria-label="Pick a map"
				// A solid island like the panels on the map (island.css).
				className="moco-island h-[min(40rem,var(--available-height))] w-[min(44rem,var(--available-width))] rounded-[1.5rem] shadow-(--island-shadow)"
				// Every map is in it: the same height however short a search makes the list.
				drawerLong
				// Focus lands on the map on screen, so a neighbour is one arrow
				// key away, or on the search when a filter leaves that map out.
				// Not on touch: no keyboard to use it there.
				initialFocus={(type) =>
					type === "touch"
						? false
						: (document.querySelector<HTMLElement>(
								'[data-slot="popover-content"] [data-pick][aria-current="true"]'
							) ??
							document.querySelector<HTMLElement>(
								'[data-slot="popover-content"] [data-list-search]'
							) ??
							true)
				}
			>
				{children}
			</CredenzaContent>
		</Credenza>
	);
}

/** The folded panel: a rail with one button to open it and one per tab. */
function PanelRail({
	onOpen,
	onPickTab,
	tab,
}: {
	onOpen: () => void;
	onPickTab: (tab: PanelTab) => void;
	tab: PanelTab;
}) {
	return (
		<div className="flex flex-col items-center gap-1.5 py-3">
			<button
				aria-label="Open the panel"
				className={ICON_BUTTON}
				onClick={onOpen}
				title="Open the panel"
				type="button"
			>
				<PanelLeftOpenIcon className="size-4.5 stroke-[2.25]" />
			</button>
			{TABS.map(([value, label, Icon]) => (
				<button
					aria-label={label}
					className={cn(
						"flex size-9 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60",
						tab === value
							? "bg-muted text-foreground"
							: "text-muted-foreground hover:text-foreground"
					)}
					key={value}
					onClick={() => {
						onOpen();
						onPickTab(value);
					}}
					title={label}
					type="button"
				>
					<Icon className="size-4.5 stroke-[2.25]" />
				</button>
			))}
		</div>
	);
}

/**
 * Desktop: the panel on the map's left with the legend or the browse lists,
 * or its rail when folded. It widens for a list of records.
 */
export function PanelAside({
	children,
	gameVersion,
	onPickTab,
	onSetOpen,
	open,
	scrollRef,
	showBody,
	tab,
	wide,
}: {
	/** The legend or the browse lists. */
	children: ReactNode;
	gameVersion?: string;
	onPickTab: (tab: PanelTab) => void;
	onSetOpen: (open: boolean) => void;
	open: boolean;
	/** The scrolling body, for lists that load what is in view. */
	scrollRef: RefObject<HTMLDivElement | null>;
	/** False on a phone, where the sheet holds the body instead. */
	showBody: boolean;
	tab: PanelTab;
	/** A list of records is open: twice the width on a large screen. */
	wide: boolean;
}) {
	return (
		<aside
			aria-label="Legend, jobs and browse"
			className={cn(
				ISLAND,
				"my-3 ml-3 hidden shrink-0 flex-col transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex",
				open ? "w-[22.5rem]" : "w-[3.75rem] self-start",
				open && wide && "xl:w-[45rem]"
			)}
			// Fits, zooms and reveals keep the map clear of it (SIDE_CLEAR in components/map/stage-fit.ts).
			data-map-side-clear="left"
		>
			{open && showBody ? (
				<>
					<div className="flex shrink-0 items-center gap-2 p-3">
						<Tabs className="flex-1" onPick={onPickTab} tab={tab} />
						<button
							aria-label="Fold the panel"
							className={ICON_BUTTON}
							onClick={() => onSetOpen(false)}
							title="Fold the panel"
							type="button"
						>
							<PanelLeftCloseIcon className="size-4.5 stroke-[2.25]" />
						</button>
					</div>
					<div
						className="scroll-lane min-h-0 flex-1 overflow-y-auto px-3 pb-4"
						ref={scrollRef}
					>
						{children}
					</div>
					<p className="shrink-0 bg-muted px-4 py-2.5 font-label font-medium text-[0.68rem] text-muted-foreground leading-snug">
						{NOTICE}
						{gameVersion
							? `. Spawn spots and timers are the game's released data, version ${gameVersion}; live events can differ.`
							: "."}{" "}
						<Link
							className="font-semibold text-heading-accent underline underline-offset-2 hover:text-foreground"
							href={BRAND_PATH}
							prefetch={false}
						>
							Brand kit
						</Link>
						{" · "}
						<a
							className="font-semibold text-heading-accent underline underline-offset-2 hover:text-foreground"
							href={SOURCE_URL}
							rel="noreferrer"
							target="_blank"
						>
							Source code
						</a>
					</p>
				</>
			) : (
				<PanelRail
					onOpen={() => onSetOpen(true)}
					onPickTab={onPickTab}
					tab={tab}
				/>
			)}
		</aside>
	);
}

type MapOptions = ReturnType<typeof useMapSettings>;

/** The map's buttons, stacked in one rounded capsule (island.css). */
const TOOL_CAPSULE =
	"moco-island flex flex-col gap-0.5 rounded-full p-1 text-foreground";
const TOOL_BUTTON =
	"flex size-10 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60 active:scale-95 aria-expanded:bg-muted motion-reduce:transition-none [&_svg]:size-4.5 [&_svg]:stroke-[2.5]";

/**
 * The settings every map shares: grouping, names and found marks, in a card
 * beside the settings button (on a phone, the bottom drawer).
 */
function MapSettings({ options }: { options: MapOptions }) {
	const { foundEverywhere, settings } = options;
	const foundHint = settings.hideFound
		? `${foundEverywhere} found, not shown`
		: `${foundEverywhere} found, shown with a tick`;
	return (
		<Credenza>
			<CredenzaTrigger
				aria-label="Map settings"
				className={TOOL_BUTTON}
				title="Map settings"
				type="button"
			>
				<Settings2Icon />
			</CredenzaTrigger>
			<CredenzaContent
				align="start"
				aria-label="Settings for every map"
				className="moco-island w-64 rounded-[1.25rem] text-popover-foreground shadow-(--island-shadow)"
				side="left"
				sideOffset={12}
			>
				<CredenzaHeader className="sr-only">Map settings</CredenzaHeader>
				<CredenzaBody
					className="min-h-0 overflow-y-auto p-1.5"
					drawerClassName="px-2"
				>
					<h3 className="flex items-baseline justify-between gap-2 px-3 pt-1.5 pb-1 font-bold font-label text-[0.7rem] text-muted-foreground uppercase tracking-wider">
						All pins, every map
						{foundEverywhere > 0 ? (
							<button
								className="rounded-sm font-bold font-label text-[0.7rem] text-heading-accent normal-case tracking-normal outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
								onClick={options.clearFound}
								title="Forget every found mark, on every map"
								type="button"
							>
								Clear found
							</button>
						) : null}
					</h3>
					<SettingSwitch
						hint={
							settings.grouped
								? "Close pins share a count"
								: "Only pins on one spot share"
						}
						label="Group nearby"
						on={settings.grouped}
						onToggle={() => options.set("grouped", !settings.grouped)}
					/>
					<SettingSwitch
						hint={
							settings.names
								? "By each pin with room for it"
								: "Only on the pin you pick"
						}
						label="Pin names"
						on={settings.names}
						onToggle={() => options.set("names", !settings.names)}
					/>
					<SettingSwitch
						hint={
							foundEverywhere > 0 ? foundHint : "Tick a pin off on its card"
						}
						label="Hide found"
						on={settings.hideFound}
						onToggle={() => options.set("hideFound", !settings.hideFound)}
					/>
				</CredenzaBody>
			</CredenzaContent>
		</Credenza>
	);
}

/** The buttons on the map: settings and a link on top, zoom and fit below. */
export function MapTools({
	onCopy,
	onFit,
	onZoom,
	options,
}: {
	onCopy: () => void;
	onFit: () => void;
	/** Zooms by a factor around the middle of the map. */
	onZoom: (factor: number) => void;
	options: MapOptions;
}) {
	return (
		<>
			<div className="pointer-events-auto absolute top-3 right-3 z-10">
				<div className={TOOL_CAPSULE}>
					<MapSettings options={options} />
					<button
						aria-label="Copy a link to this view"
						className={TOOL_BUTTON}
						onClick={onCopy}
						title="Copy a link to this view"
						type="button"
					>
						<LinkIcon />
					</button>
				</div>
			</div>

			{/* Phone: above PhoneBar's buttons and its fan notice (three lines at 390 px). */}
			<div className="pointer-events-auto absolute right-3 bottom-3 z-10 max-lg:bottom-[calc(7.25rem+env(safe-area-inset-bottom,0px))]">
				<div className={TOOL_CAPSULE}>
					<button
						aria-label="Zoom in"
						className={TOOL_BUTTON}
						onClick={() => onZoom(ZOOM_STEP)}
						title="Zoom in"
						type="button"
					>
						<PlusIcon />
					</button>
					<button
						aria-label="Zoom out"
						className={TOOL_BUTTON}
						onClick={() => onZoom(1 / ZOOM_STEP)}
						title="Zoom out"
						type="button"
					>
						<MinusIcon />
					</button>
					<button
						aria-label="Fit the whole map"
						className={TOOL_BUTTON}
						onClick={onFit}
						title="Fit the whole map"
						type="button"
					>
						<ScanIcon />
					</button>
				</div>
			</div>
		</>
	);
}

const PHONE_BUTTON =
	"moco-island flex h-11 items-center gap-2 rounded-full px-4 font-bold font-label text-foreground text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60";

/**
 * Phone: the row on the map's bottom edge, with the panel's three tabs as
 * buttons, or the picked marker's card in their place.
 */
export function PhoneBar({
	card,
	lift = 0,
	onBrowse,
	onJobs,
	onLegend,
	visible,
}: {
	/** The picked marker's card; without one the two buttons show. */
	card: ReactNode;
	/** Height in pixels of the sheet the card rests on, so the sheet does not cover it. */
	lift?: number;
	onBrowse: () => void;
	onJobs: () => void;
	onLegend: () => void;
	/** How many categories of the legend are on. */
	visible: number;
}) {
	return (
		<div
			className="pointer-events-none absolute inset-x-0 bottom-[env(safe-area-inset-bottom,0px)] z-10 flex flex-col gap-2 px-3 pb-2 *:pointer-events-auto lg:hidden"
			// The whole-area fit keeps the map clear of this row (FIT_CLEAR in components/map/stage-fit.ts).
			data-map-fit-clear=""
			// Above the phone's home bar, like every drawer (DRAWER_FLOAT in packages/ui drawer.tsx).
			style={
				card && lift > 0
					? { bottom: `calc(${lift}px + env(safe-area-inset-bottom, 0px))` }
					: undefined
			}
		>
			{card ?? (
				<div className="flex gap-2">
					<button className={PHONE_BUTTON} onClick={onLegend} type="button">
						<LayersIcon aria-hidden="true" className="size-4 stroke-[2.5]" />
						Legend
						<span className="rounded-md bg-moco-gold px-1.5 py-0.5 text-[#1b1400] text-xs tabular-nums leading-none">
							{visible}
						</span>
					</button>
					<button className={PHONE_BUTTON} onClick={onJobs} type="button">
						<ListChecksIcon
							aria-hidden="true"
							className="size-4 stroke-[2.5]"
						/>
						Jobs
					</button>
					<button className={PHONE_BUTTON} onClick={onBrowse} type="button">
						<LayoutGridIcon
							aria-hidden="true"
							className="size-4 stroke-[2.5]"
						/>
						Browse
					</button>
				</div>
			)}
			<p className="rounded-md bg-background/80 px-1.5 py-0.5 font-label font-medium text-[0.6rem] text-muted-foreground leading-tight">
				{NOTICE}.{" "}
				<Link
					className="font-semibold text-heading-accent underline underline-offset-2 hover:text-foreground"
					href={BRAND_PATH}
					prefetch={false}
				>
					Brand kit
				</Link>
				{" · "}
				<a
					className="font-semibold text-heading-accent underline underline-offset-2 hover:text-foreground"
					href={SOURCE_URL}
					rel="noreferrer"
					target="_blank"
				>
					Source code
				</a>
			</p>
		</div>
	);
}

const STEPS = [
	["previous", "Previous record", -1, ChevronLeftIcon],
	["next", "Next record", 1, ChevronRightIcon],
] as const;

/**
 * Phone: the record before and the one after the open one, in the list it was
 * opened from. A swipe across the sheet does the same.
 */
export function RecordSteps({
	beside,
	onStep,
}: {
	beside: Beside;
	onStep: (step: -1 | 1) => void;
}) {
	if (!(beside.previous || beside.next)) {
		return null;
	}
	return (
		<div className="flex shrink-0">
			{STEPS.map(([way, label, step, Icon]) => {
				const record = beside[way];
				return (
					<button
						aria-label={record?.name ? `${label}: ${record.name}` : label}
						className={cn(ICON_BUTTON, "disabled:opacity-35")}
						disabled={!record}
						key={way}
						onClick={() => onStep(step)}
						type="button"
					>
						<Icon className="size-5 stroke-3" />
					</button>
				);
			})}
		</div>
	);
}

/** Desktop: the open record, on the far side of the map from the legend. */
export function RecordAside({
	children,
	label,
	onClose,
}: {
	children: ReactNode;
	label: string;
	onClose: () => void;
}) {
	useEscapeClose(onClose);
	return (
		<aside
			aria-label={label}
			className={cn(
				ISLAND,
				"relative my-3 mr-3 hidden w-[26.25rem] shrink-0 flex-col lg:flex"
			)}
			// Fits, zooms and reveals keep the map clear of it (SIDE_CLEAR in components/map/stage-fit.ts).
			data-map-side-clear="right"
		>
			<button
				aria-label="Close this record"
				className="absolute top-3 right-3 z-10 flex size-9 items-center justify-center rounded-full bg-muted text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
				onClick={onClose}
				title="Close"
				type="button"
			>
				<XIcon className="size-4 stroke-3" />
			</button>
			<div className="scroll-lane min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6 [&>div>header]:pr-12">
				{children}
			</div>
		</aside>
	);
}

/** Shown over the map while another map loads. */
export function OpeningMap() {
	return (
		<div
			aria-live="polite"
			className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-background/75"
		>
			<p className="rounded-xl bg-moco-action px-5 py-3 font-black font-heading text-2xl text-white uppercase">
				Opening the map
			</p>
		</div>
	);
}
