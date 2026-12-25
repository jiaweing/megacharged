"use client";

import type { EntityKind } from "@mocodb/game-data/kinds";
import { useEffect, useRef, useState } from "react";

import { kindFields } from "@/lib/list/kind-spec";
import {
	addressOf,
	readListSearch,
	splitQuery,
	writeList,
} from "@/lib/list/list-address";
import { holdList, recallList, rememberList } from "@/lib/list/list-memory";
import {
	EMPTY_LIST,
	isPlain,
	type ListState,
	sameList,
} from "@/lib/list/list-view";
import { useRecords } from "@/lib/records/use-records";
import type { ListSeed } from "@/lib/screen/list-seed";
import { readPanelPath } from "@/lib/screen/panel-path";

/**
 * What a Browse list shows and what the reader asked of it (browse-panel.tsx
 * draws it): the records, and the search, filters and sort, kept in the
 * address so Back, a reload and a shared link show the same results.
 */

/** How long after a list came with the page the rest of it is fetched, in milliseconds. */
const REST_WAIT_MS = 4000;

/** The address follows the typing once it pauses: browsers limit how often it may change. */
const TYPING_MS = 250;

/** Is this kind's list what the address bar names? A record open beside the list has its own address. */
function isHere(kind: EntityKind): boolean {
	const route = readPanelPath(window.location.pathname);
	return route.view === "kind" && route.kind === kind;
}

const fromAddress = (kind: EntityKind): ListState =>
	readListSearch(window.location.search, kindFields(kind));

function toAddress(kind: EntityKind, state: ListState) {
	if (!isHere(kind)) {
		return;
	}
	const { pathname, search } = window.location;
	const url = addressOf(pathname, splitQuery(search).map, writeList(state));
	if (url !== `${pathname}${search}`) {
		window.history.replaceState(null, "", url);
	}
}

/**
 * What the reader asked of a kind's list, and how to ask something else.
 * What the address says goes first, so a shared link shows what it was
 * shared with; a list opened without any shows what was last asked of it.
 */
export function useListState({
	kind,
	paused,
	seed,
}: {
	kind: EntityKind;
	/** A page change is on its way: writing the address would cancel it. */
	paused: boolean;
	seed?: ListSeed;
}) {
	const [state, setState] = useState((): ListState => {
		if (typeof window === "undefined") {
			return seed?.state ?? EMPTY_LIST;
		}
		return isHere(kind) ? fromAddress(kind) : recallList(kind);
	});
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	useEffect(() => {
		const read = () => {
			if (!isHere(kind)) {
				return;
			}
			const asked = fromAddress(kind);
			holdList(kind, asked);
			setState((was) => (sameList(was, asked) ? was : asked));
		};
		const kept = recallList(kind);
		if (isHere(kind) && isPlain(fromAddress(kind)) && !isPlain(kept)) {
			setState(kept);
			toAddress(kind, kept);
		} else {
			read();
		}
		window.addEventListener("popstate", read);
		return () => {
			window.removeEventListener("popstate", read);
			clearTimeout(timer.current);
		};
	}, [kind]);

	/** Puts the last asked in the address now, before something else goes there. */
	const settle = () => {
		clearTimeout(timer.current);
		if (!paused) {
			toAddress(kind, recallList(kind));
		}
	};
	const change = (next: ListState) => {
		setState(next);
		rememberList(kind, next);
		clearTimeout(timer.current);
		if (next.search === state.search) {
			settle();
		} else {
			timer.current = setTimeout(settle, TYPING_MS);
		}
	};
	return { change, settle, state };
}

/**
 * The records of a kind. A page opened on the list holds its first cards
 * only: the rest is fetched once the page has settled, or as soon as the
 * reader has `asked` for more than those.
 */
export function useKindRecords(
	kind: EntityKind,
	seed: ListSeed | undefined,
	asked: boolean
) {
	const [settled, setSettled] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(true), REST_WAIT_MS);
		return () => clearTimeout(timer);
	}, []);
	// Asked once is asked: a list that is here is not fetched again.
	const [wanted, setWanted] = useState(asked);
	if (asked && !wanted) {
		setWanted(true);
	}
	const { records, reload, status } = useRecords(
		kind,
		undefined,
		!seed || settled || wanted
	);
	return {
		reload,
		status,
		whole: status === "ready" ? records : undefined,
	};
}
