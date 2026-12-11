"use client";

import { cn } from "@mocodb/ui/lib/utils";
import {
	type ReactNode,
	type RefObject,
	useContext,
	useEffect,
	useState,
} from "react";

import type { KindGlyphs } from "@/lib/map/glyphs";

import {
	createInViewPicker,
	InViewContext,
	type InViewPicker,
	touchOnly,
} from "./in-view";
import { LiveSceneContext } from "./live-scene";
import { type RecordItem, recordId } from "./record-art";
import { RecordCard } from "./record-card";
import { RecordRow } from "./record-row";

/**
 * A list of records as rows or as a grid of cards, for the map's panels:
 * records and a select callback in, no route, no link, no data fetching.
 * The grid fills the width it is given (cards at least
 * --record-card-min wide), so it fits a side panel and a bottom sheet.
 * On phones the card in view turns live; pass the panel's scroll container
 * as `scrollRoot` so "in view" means inside the panel.
 */

export type RecordLayout = "row" | "grid";

/** Cards whose pictures load at once: about the first screen of a grid or list. */
const EAGER_CARDS = 6;

/** Cards whose pictures load before everything else: the first row on a phone. */
const LEAD_CARDS = 2;

export interface RecordCollectionProps {
	className?: string;
	/** Shown when `records` is empty. */
	empty?: ReactNode;
	/** Legend signs by kind, for records without any art. */
	glyphs?: KindGlyphs;
	/** Accessible name of the list, such as "Bosses". */
	label: string;
	layout: RecordLayout;
	/** Called with the record the reader picks. */
	onSelect: (record: RecordItem) => void;
	records: RecordItem[];
	/** The panel's scroll container; the window when absent. */
	scrollRoot?: RefObject<HTMLElement | null>;
	/** recordId() of the selected record ("kind:slug"). */
	selectedId?: string;
	/** Put the kind above each name, for lists that mix kinds. */
	showKind?: boolean;
	/** The stat every card leads with (see `RecordCardProps`). */
	statSource?: string;
}

/** One picker per list, on touch devices without reduced motion only. */
function useInViewPicker(
	scrollRoot: RefObject<HTMLElement | null> | undefined
): InViewPicker | undefined {
	const live = useContext(LiveSceneContext);
	const [picker, setPicker] = useState<InViewPicker>();
	useEffect(() => {
		if (!touchOnly() || live.reducedMotion() || !live.canShow()) {
			return;
		}
		const created = createInViewPicker(scrollRoot?.current ?? null);
		setPicker(created);
		return () => {
			created.dispose();
			setPicker(undefined);
		};
	}, [live, scrollRoot]);
	return picker;
}

export function RecordCollection({
	className,
	empty,
	glyphs,
	label,
	layout,
	onSelect,
	records,
	scrollRoot,
	selectedId,
	showKind,
	statSource,
}: RecordCollectionProps) {
	const picker = useInViewPicker(scrollRoot);
	if (records.length === 0) {
		return empty ?? null;
	}
	const Card = layout === "grid" ? RecordCard : RecordRow;
	return (
		<InViewContext.Provider value={picker}>
			<ul
				aria-label={label}
				className={cn(
					"moco-record-list grid gap-3 *:min-w-0",
					layout === "grid" &&
						"auto-rows-fr grid-cols-[repeat(auto-fill,minmax(var(--record-card-min),1fr))]",
					className
				)}
				data-layout={layout}
			>
				{records.map((record, index) => {
					const id = recordId(record);
					return (
						<li key={id}>
							<Card
								eager={index < EAGER_CARDS}
								glyph={glyphs?.[record.kind]}
								lead={index < LEAD_CARDS}
								onSelect={onSelect}
								record={record}
								selected={id === selectedId}
								showKind={showKind}
								statSource={statSource}
							/>
						</li>
					);
				})}
			</ul>
		</InViewContext.Provider>
	);
}
