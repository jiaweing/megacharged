"use client";

import { buttonVariants } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import {
	ArrowRightIcon,
	CheckIcon,
	EyeIcon,
	LinkIcon,
	TimerIcon,
	XIcon,
} from "lucide-react";
import Link from "next/link";

import { entityHref } from "@/lib/kind-style";
import type { Fact, StageGroup, StageMarker } from "@/lib/map/model";

import { CATEGORY_STYLE, CategoryBadge } from "./category-style";

/**
 * A pin card holds at most this many facts besides the spawn timer; the
 * record panel holds the rest. Raw game columns whose unit or meaning a
 * reader cannot tell ("NPC count 25%", "Patrol chance 1,000") stay off it.
 */
const CARD_FACTS = 3;
const UNCLEAR_FACTS = new Set([
	"NPC count",
	"Patrol chance",
	"Minimum blocked",
	"Elite chance",
	"Mega elite chance",
]);

/** What the reader does with one spot: tick it off, or copy a link to it. */
function SpotActions({
	found,
	onCopy,
	onFound,
}: {
	found: boolean;
	onCopy?: () => void;
	onFound?: () => void;
}) {
	if (!(onFound || onCopy)) {
		return null;
	}
	return (
		<div className="flex w-full items-center gap-2">
			{onFound ? (
				<button
					aria-pressed={found}
					className={cn(
						buttonVariants({
							size: "sm",
							variant: found ? "default" : "outline",
						}),
						"flex-1"
					)}
					onClick={onFound}
					title={
						found
							? "Marked found. Press to undo"
							: "Tick this spot off. Kept in this browser"
					}
					type="button"
				>
					<CheckIcon data-icon="inline-start" />
					{found ? "Found" : "Mark found"}
				</button>
			) : null}
			{onCopy ? (
				<button
					aria-label="Copy a link to this spot"
					className={buttonVariants({ size: "icon-sm", variant: "outline" })}
					onClick={onCopy}
					title="Copy a link that opens the map on this spot"
					type="button"
				>
					<LinkIcon />
				</button>
			) : null}
		</div>
	);
}

/** What a marker is, when it spawns and where to read more. */
export function MarkerCard({
	className,
	entryLink = true,
	facts,
	focused,
	found = false,
	group,
	kindLabel,
	marker,
	onClose,
	onCopy,
	onFocus,
	onFound,
	onOpenEntry,
}: {
	className?: string;
	/** False on the entry's own page, where the link would lead nowhere new. */
	entryLink?: boolean;
	facts: Fact[];
	/** True when the map already shows only this marker's group. */
	focused: boolean;
	/** The reader marked this marker found. */
	found?: boolean;
	group?: StageGroup;
	/** Category name from the game's map legend. */
	kindLabel: string;
	marker: StageMarker;
	onClose: () => void;
	/** Copies a link that opens the map on this marker. */
	onCopy?: () => void;
	onFocus?: () => void;
	/** Marks the marker found, or not found again. Without it, the button is not shown. */
	onFound?: () => void;
	/** Opens the group's record in place; without it the link loads its address. */
	onOpenEntry?: (group: StageGroup) => void;
}) {
	const lead = facts.find((fact) => fact.lead);
	const rest = facts
		.filter((fact) => !(fact.lead || UNCLEAR_FACTS.has(fact.label)))
		.slice(0, CARD_FACTS);
	const look = CATEGORY_STYLE[marker.cat];
	const many = (group?.count ?? 1) > 1;

	return (
		<div
			className={cn(
				"relative flex w-[19.5rem] max-w-full flex-col gap-3 overflow-hidden rounded-3xl bg-card p-4 text-card-foreground shadow-[0_4px_0_var(--surface-lip),0_14px_28px_rgb(29_5_42/30%)]",
				className
			)}
			data-cat={marker.cat}
		>
			<div className="flex items-start gap-3 pr-8">
				<CategoryBadge
					cat={marker.cat}
					className="size-14 shadow-[0_3px_0_rgb(29_5_42/30%)]"
					glyph={group?.glyph}
					iconUrl={group?.iconUrl}
					type={group?.type}
				/>
				<div className="min-w-0 flex-1 pt-0.5">
					<p
						className="font-black font-heading text-[0.7rem] uppercase tracking-wider"
						style={{ color: "var(--heading-accent)" }}
					>
						{kindLabel}
						{many ? (
							<span className="text-muted-foreground">
								, {group?.count} here
							</span>
						) : null}
					</p>
					<p className="mt-1 break-words font-black font-heading text-heading text-xl uppercase leading-none tracking-tight">
						{group?.name ?? marker.label}
					</p>
				</div>
				<button
					aria-label="Close"
					className="moco-close"
					onClick={onClose}
					type="button"
				>
					<XIcon className="size-4 stroke-3" />
				</button>
			</div>

			{lead ? (
				<p
					className="flex items-center gap-2 rounded-xl px-3 py-2 font-bold text-sm"
					style={{ background: look.color, color: look.ink }}
				>
					<TimerIcon
						aria-hidden="true"
						className="size-4 shrink-0 stroke-[2.75]"
					/>
					{lead.label}
					<span className="ml-auto font-black font-heading text-lg tabular-nums leading-none">
						{lead.value}
					</span>
				</p>
			) : null}

			{rest.length > 0 ? (
				<dl className="grid grid-cols-2 gap-1.5">
					{rest.map((fact) => (
						<div
							className={cn(
								"flex min-w-0 flex-col gap-1 rounded-xl bg-muted px-3 py-2",
								fact.wide && "col-span-2"
							)}
							key={fact.label}
						>
							<dt className="truncate font-semibold text-[0.7rem] text-muted-foreground leading-none">
								{fact.label}
							</dt>
							<dd
								className={cn(
									"font-black font-heading text-heading text-sm tabular-nums",
									fact.wide ? "leading-snug" : "leading-none"
								)}
							>
								{fact.value}
							</dd>
						</div>
					))}
				</dl>
			) : null}

			<div className="flex flex-wrap items-center gap-2 pb-1">
				{entryLink && group?.entry ? (
					// A link, so it opens in a new tab too; on the map screen a plain
					// press opens the record beside the map instead of loading a page.
					<Link
						className={cn(
							buttonVariants({ size: "sm", variant: "cta" }),
							"flex-1"
						)}
						href={entityHref(group.entry.kind, group.entry.slug)}
						onClick={(event) => {
							const plain = !(
								event.metaKey ||
								event.ctrlKey ||
								event.shiftKey ||
								event.altKey
							);
							if (onOpenEntry && plain) {
								event.preventDefault();
								onOpenEntry(group);
							}
						}}
					>
						Open
						<ArrowRightIcon data-icon="inline-end" />
					</Link>
				) : null}
				{many && onFocus ? (
					<button
						className={cn(
							buttonVariants({ size: "sm", variant: "secondary" }),
							"flex-1"
						)}
						onClick={onFocus}
						type="button"
					>
						<EyeIcon data-icon="inline-start" />
						{focused ? "Show all" : "Only these"}
					</button>
				) : null}
				<SpotActions found={found} onCopy={onCopy} onFound={onFound} />
			</div>
		</div>
	);
}
