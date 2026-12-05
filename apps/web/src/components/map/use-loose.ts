"use client";

import { useEffect, useState } from "react";

import { type Category, readCategories } from "@/lib/map/model";

/** Where the browser keeps which categories the reader shows ungrouped. */
const LOOSE_KEY = "mocodb.map.ungrouped";

const storedLoose = (): Category[] => {
	try {
		return readCategories(window.localStorage.getItem(LOOSE_KEY));
	} catch {
		// Storage is switched off; the choice lasts for this page only.
		return [];
	}
};

/**
 * Which categories show one pin per marker, with no count bubbles. A link that
 * says how to group wins; else the reader's own last choice, kept in the
 * browser.
 */
export function useLoose(fromLink: Category[] | undefined): {
	loose: Category[];
	setGrouped: (cat: Category, grouped: boolean) => void;
} {
	const [loose, setLoose] = useState<Category[]>(fromLink ?? []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per opened area
	useEffect(() => {
		if (!fromLink) {
			const own = storedLoose();
			if (own.length > 0) {
				setLoose(own);
			}
		}
	}, []);

	const setGrouped = (cat: Category, grouped: boolean) => {
		const next = grouped
			? loose.filter((item) => item !== cat)
			: [...loose.filter((item) => item !== cat), cat];
		setLoose(next);
		try {
			window.localStorage.setItem(LOOSE_KEY, next.join(","));
		} catch {
			// Storage is switched off; the choice lasts for this page only.
		}
	};

	return { loose, setGrouped };
}
