"use client";

import { buttonVariants } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import {
	ArrowRightIcon,
	EyeIcon,
	LinkIcon,
	TimerIcon,
	XIcon,
} from "lucide-react";
import Link from "next/link";

import { entityHref } from "@/lib/kind-style";
import type { Fact, StageGroup, StageMarker } from "@/lib/map/model";

import { CATEGORY_STYLE, CategoryBadge } from "./category-style";

/** What a marker is, when it spawns and where to read more. */
export function MarkerCard({
	className,
	entryLink = true,
	facts,
	focused,
	group,
	kindLabel,
	marker,
	onClose,
	onCopy,
	onFocus,
}: {
	className?: string;
	/** False on the entry's own page, where the link would lead nowhere new. */
	entryLink?: boolean;
	facts: Fact[];
	/** True when the map already shows only this marker's group. */
	focused: boolean;
	group?: StageGroup;
	/** Category name from the game's map legend. */
	kindLabel: string;
	marker: StageMarker;
	onClose: () => void;
	onCopy?: () => void;
	onFocus?: () => void;
}) {
	const lead = facts.find((fact) => fact.lead);
	const rest = facts.filter((fact) => !fact.lead);
	const look = CATEGORY_STYLE[marker.cat];
	const many = (group?.count ?? 1) > 1;

	return (
		<div
			className={cn(
				"flex w-[19.5rem] max-w-full flex-col gap-3 rounded-3xl bg-card p-4 text-card-foreground shadow-[0_6px_0_var(--surface-lip),0_14px_28px_rgb(29_5_42/30%)]",
				className
			)}
		>
			<div className="flex items-start gap-3">
				<CategoryBadge
					cat={marker.cat}
					className="size-14 shadow-[0_3px_0_rgb(29_5_42/30%)]"
					glyph={group?.glyph}
					iconUrl={group?.iconUrl}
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
				{onCopy ? (
					<button
						aria-label="Copy a link to this marker"
						className="-mt-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
						onClick={onCopy}
						title="Copy a link to this marker"
						type="button"
					>
						<LinkIcon className="size-4 stroke-3" />
					</button>
				) : null}
				<button
					aria-label="Close"
					className="-mt-1 -mr-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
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
							className="flex min-w-0 flex-col gap-1 rounded-xl bg-muted px-3 py-2"
							key={fact.label}
						>
							<dt className="truncate font-semibold text-[0.7rem] text-muted-foreground leading-none">
								{fact.label}
							</dt>
							<dd className="font-black font-heading text-heading text-sm tabular-nums leading-none">
								{fact.value}
							</dd>
						</div>
					))}
				</dl>
			) : null}

			<div className="flex flex-wrap items-center gap-2 pb-1">
				{entryLink && group?.entry ? (
					<Link
						className={cn(
							buttonVariants({ size: "sm", variant: "cta" }),
							"flex-1"
						)}
						href={entityHref(group.entry.kind, group.entry.slug)}
					>
						Open entry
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
			</div>
		</div>
	);
}
