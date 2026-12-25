"use client";

import {
	Drawer,
	DrawerBody,
	DrawerContent,
	DrawerHeader,
	DrawerTitle,
} from "@mocodb/ui/components/drawer";

import { clearList, narrowed } from "@/lib/list/list-view";

import { FilterGroups, type FilterProps } from "./list-filters";

const number = new Intl.NumberFormat("en");

/** A phone's filters in the bottom drawer; the list behind it follows every press. */
export default function FilterDrawer({
	facets,
	id,
	matches,
	noun,
	onChange,
	onOpenChange,
	open,
	state,
}: FilterProps & {
	id: string;
	matches: number | undefined;
	noun: string;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	return (
		<Drawer onOpenChange={(next) => onOpenChange(next)} open={open}>
			<DrawerContent aria-label={`Filter ${noun}`} id={id}>
				<DrawerHeader closeLabel="Close the filters">
					<DrawerTitle>Filters</DrawerTitle>
				</DrawerHeader>
				<DrawerBody>
					<FilterGroups facets={facets} onChange={onChange} state={state} />
				</DrawerBody>
				<div className="flex shrink-0 gap-2 px-4 pt-2 pb-4">
					{narrowed(state) ? (
						<button
							className="h-10 rounded-xl bg-secondary px-4 font-bold font-label text-foreground text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
							onClick={() => onChange(clearList(state))}
							type="button"
						>
							Clear all
						</button>
					) : null}
					<button
						className="h-10 flex-1 rounded-xl bg-moco-action font-bold font-label text-sm text-white outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60"
						onClick={() => onOpenChange(false)}
						type="button"
					>
						{matches === undefined
							? "Show the list"
							: `Show ${number.format(matches)} ${noun}`}
					</button>
				</div>
			</DrawerContent>
		</Drawer>
	);
}
