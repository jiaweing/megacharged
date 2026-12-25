"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import {
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useId,
	useRef,
} from "react";

import { touchOnly } from "@/components/records/in-view";
import { followKeyboard } from "@/lib/list/keyboard-room";
import {
	clearList,
	type ListSpec,
	type ListState,
	narrowed,
	sortOf,
	togglePick,
} from "@/lib/list/list-view";

import { choice, TEXT_BUTTON } from "./list-styles";

const number = new Intl.NumberFormat("en");

/** After a button that goes away was pressed, the focus moves to the search box; on touch that would open the keyboard. */
export const focusSearch = (box: RefObject<HTMLInputElement | null>): void => {
	if (!touchOnly()) {
		box.current?.focus();
	}
};

/** The page makes room for the phone's keyboard while the box has the focus. */
function useKeyboardRoom() {
	const stop = useRef<(() => void) | undefined>(undefined);
	const leave = () => {
		stop.current?.();
		stop.current = undefined;
	};
	useEffect(
		() => () => {
			stop.current?.();
			stop.current = undefined;
		},
		[]
	);
	return {
		enter: () => {
			leave();
			stop.current = followKeyboard();
		},
		leave,
	};
}

/**
 * What stands above a list: the search box, the button of its filters, the
 * sorts, and, once the list is narrowed, how much of it is left with every
 * filter that is on. The Browse lists and the map picker share it; the
 * filters themselves are `ListFilters`.
 */
export function ListControls<T>({
	box,
	className,
	filtersId,
	filtersOpen,
	hasFilters,
	matches,
	noun,
	onChange,
	onFiltersOpen,
	onSearchKey,
	onWant,
	spec,
	state,
	total,
}: {
	/** The search box, for the list to hand the focus back to. */
	box: RefObject<HTMLInputElement | null>;
	className?: string;
	/** The id `ListFilters` has. */
	filtersId: string;
	filtersOpen: boolean;
	/** False: nothing in the list can be filtered, and there is no button. */
	hasFilters: boolean;
	/** How many the list shows; undefined while that is not known. */
	matches: number | undefined;
	/** What the list holds, in lower case: "outfits". */
	noun: string;
	onChange: (next: ListState) => void;
	onFiltersOpen: (open: boolean) => void;
	/** A key pressed in the search box that the box has no use for itself. */
	onSearchKey?: (event: KeyboardEvent<HTMLInputElement>) => void;
	/** The reader is about to search or filter: a list that is not all there can load. */
	onWant?: () => void;
	spec: Pick<ListSpec<T>, "fields" | "sorts">;
	state: ListState;
	total: number;
}) {
	const id = useId();
	const room = useKeyboardRoom();
	const picks = spec.fields.flatMap((field) =>
		(state.picked[field.id] ?? []).map((value) => ({
			field,
			name: field.nameOf?.(value) ?? value,
			value,
		}))
	);
	const less = narrowed(state);
	const sort = sortOf(spec, state);
	const count =
		matches === undefined
			? ""
			: `${number.format(matches)} of ${number.format(total)}`;

	return (
		<div className={cn("flex flex-col gap-2", className)}>
			<div className="flex gap-2">
				<search className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl bg-input px-3 focus-within:ring-3 focus-within:ring-ring/60">
					<label className="sr-only" htmlFor={id}>
						Search {noun}
					</label>
					<SearchIcon
						aria-hidden="true"
						className="size-4 shrink-0 stroke-[2.75] text-muted-foreground"
					/>
					<input
						autoComplete="off"
						// A phone zooms in on a box whose text is under 16 px.
						className="h-full min-w-0 flex-1 bg-transparent font-medium text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm [&::-webkit-search-cancel-button]:hidden"
						data-list-search=""
						enterKeyHint="search"
						id={id}
						maxLength={80}
						onBlur={room.leave}
						onChange={(event) =>
							onChange({ ...state, search: event.target.value })
						}
						onFocus={() => {
							room.enter();
							onWant?.();
						}}
						onKeyDown={(event) => {
							// The first Escape empties the box, the next one is the panel's.
							if (event.key === "Escape" && state.search) {
								event.preventDefault();
								event.stopPropagation();
								onChange({ ...state, search: "" });
								return;
							}
							onSearchKey?.(event);
						}}
						placeholder={`Search ${noun}`}
						ref={box}
						spellCheck={false}
						type="search"
						value={state.search}
					/>
					{state.search ? (
						<button
							aria-label="Clear the search"
							className="-mr-1.5 flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
							onClick={() => {
								onChange({ ...state, search: "" });
								box.current?.focus();
							}}
							type="button"
						>
							<XIcon className="size-4 stroke-3" />
						</button>
					) : null}
				</search>
				{hasFilters ? (
					<button
						aria-controls={filtersOpen ? filtersId : undefined}
						aria-expanded={filtersOpen}
						className={cn(
							"flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 font-bold font-label text-foreground text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
							filtersOpen ? "bg-accent" : "bg-secondary hover:bg-accent"
						)}
						onClick={() => {
							onWant?.();
							onFiltersOpen(!filtersOpen);
						}}
						type="button"
					>
						<SlidersHorizontalIcon
							aria-hidden="true"
							className="size-4 stroke-[2.5]"
						/>
						Filters
						{picks.length > 0 ? (
							<span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-moco-cyan px-1.5 text-[#06222e] text-xs tabular-nums">
								{picks.length}
								<span className="sr-only"> on</span>
							</span>
						) : null}
					</button>
				) : null}
			</div>

			{spec.sorts.length > 1 && total > 1 ? (
				// One line that scrolls sideways where the card is narrow; the
				// room around the pills keeps their focus rings whole.
				<fieldset className="-m-1 flex min-w-0 gap-1.5 overflow-x-auto border-0 p-1 [scrollbar-width:none]">
					<legend className="sr-only">Sort</legend>
					{spec.sorts.map((item, index) => (
						<button
							aria-pressed={item === sort}
							className={choice(item === sort)}
							key={item.id}
							onClick={() =>
								onChange({
									picked: state.picked,
									search: state.search,
									// The default order needs no name in the address.
									...(index > 0 ? { sort: item.id } : {}),
								})
							}
							type="button"
						>
							{item.label}
						</button>
					))}
				</fieldset>
			) : null}

			{less ? (
				<div className="flex flex-wrap items-center gap-1.5">
					{count ? (
						<span className="mr-1 font-bold font-label text-count text-xs tabular-nums">
							{count}
						</span>
					) : null}
					{picks.map(({ field, name, value }) => (
						<button
							aria-label={`Remove the filter ${name}`}
							className="flex h-8 min-w-0 max-w-full items-center gap-1 rounded-full bg-secondary pr-2 pl-3 font-bold font-label text-foreground text-xs outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
							key={`${field.id} ${value}`}
							onClick={() => {
								onChange(togglePick(state, field.id, value));
								focusSearch(box);
							}}
							type="button"
						>
							<span className="truncate">{name}</span>
							<XIcon aria-hidden="true" className="size-3.5 shrink-0 stroke-3" />
						</button>
					))}
					<button
						className={TEXT_BUTTON}
						onClick={() => {
							onChange(clearList(state));
							focusSearch(box);
						}}
						type="button"
					>
						Clear all
					</button>
				</div>
			) : null}
			<p aria-live="polite" className="sr-only">
				{less && count ? `Showing ${count} ${noun}` : ""}
			</p>
		</div>
	);
}

/** Said in place of a list that nothing is left of, with the way back. */
export function ListEmpty({
	noun,
	onClear,
}: {
	noun: string;
	onClear: () => void;
}) {
	return (
		<div className="flex flex-col items-start gap-3 rounded-xl bg-secondary p-4">
			<p className="font-label font-medium text-foreground text-sm">
				No {noun} match.
			</p>
			<button
				className="h-8 rounded-lg bg-moco-action px-3 font-bold font-label text-white text-xs outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60"
				onClick={onClear}
				type="button"
			>
				Clear search and filters
			</button>
		</div>
	);
}
