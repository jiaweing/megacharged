"use client";

import { usePager } from "@mocodb/ui/hooks/use-pager";
import { usePhone } from "@mocodb/ui/hooks/use-phone";
import { cn } from "@mocodb/ui/lib/utils";
import { memo, type ReactNode, type RefObject } from "react";

import { panelName } from "@/lib/screen/panel-scroll";
import type { PanelTab } from "@/lib/screen/panel-state";

import { PANEL_TABS, Tabs } from "./screen-parts";
import { SHEET_BODY, Sheet, type SheetStop } from "./sheet";
import { placeOfPanel } from "./use-panel-scroll";

/**
 * Where a tab beside the open one was left. Only the menu is ever beside
 * another tab, so that is the place of Browse.
 */
const startAt = (tab: PanelTab): number =>
	placeOfPanel(panelName({ route: { view: "browse" }, tab }));

/**
 * One tab's content. One that slides away keeps what it showed: the address
 * has moved on, and a list would turn into the menu on its way out.
 */
const Shown = memo(
	({ children }: { children: ReactNode; leaving: boolean }) => children,
	(_before, after) => after.leaving
);
Shown.displayName = "Shown";

/**
 * The sheet with the panel's tabs side by side. On a phone the open one and
 * the mark on its tab follow the finger (use-pager.ts); on an iPad a tap
 * changes them at once.
 */
export function TabSheet({
	bodyRef,
	children,
	className,
	label,
	onClose,
	onPick,
	onStop,
	stop,
	tab,
}: {
	/** What scrolls in the open tab. */
	bodyRef: RefObject<HTMLDivElement | null>;
	/** What a tab shows. */
	children: (tab: PanelTab) => ReactNode;
	className?: string;
	label: string;
	onClose: () => void;
	onPick: (tab: PanelTab) => void;
	onStop: (stop: SheetStop) => void;
	stop: SheetStop;
	/** The open tab, by the address: it follows a pick a little later. */
	tab: PanelTab;
}) {
	const phone = usePhone();
	const pager = usePager({
		enabled: phone,
		onPage: onPick,
		page: tab,
		pages: PANEL_TABS,
		startAt,
	});
	return (
		<Sheet
			className={className}
			label={label}
			onClose={onClose}
			onStop={onStop}
			pages={
				<div className="relative min-h-0 flex-1 overflow-x-clip">
					<div className="absolute inset-0" ref={pager.track}>
						{pager.panes.map(({ leaving, page, side }) => (
							<div
								className={cn(
									SHEET_BODY,
									"absolute inset-0",
									// Sideways is the finger's, not the browser's.
									phone && "touch-pan-y"
								)}
								data-pane={page}
								inert={side !== 0}
								key={page}
								// The place of a tab is kept by the address (use-panel-scroll.ts).
								ref={page === tab ? bodyRef : undefined}
								style={side === 0 ? undefined : { translate: `${side * 100}%` }}
							>
								<Shown leaving={leaving}>{children(page)}</Shown>
							</div>
						))}
					</div>
				</div>
			}
			stop={stop}
			title={
				<Tabs
					mark={phone ? pager.mark : undefined}
					onPick={pager.to}
					tab={pager.open}
				/>
			}
		/>
	);
}
