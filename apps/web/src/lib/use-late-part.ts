"use client";

import { useCallback, useEffect, useState } from "react";

/** How long after the page came up the code of its closed parts is fetched. */
export const SETTLED_MS = 3000;

/**
 * A part of the page whose code is not in the first script, such as the card
 * a button opens. The code is fetched once the page has settled, so a press
 * opens the part at once; the part itself is undefined until `bring` asks for
 * it. When the code cannot be fetched (offline, a new build is out) nothing
 * happens, and the next press asks again. `load` must stay the same function.
 */
export function useLatePart<Part>(
	load: () => Promise<Part>
): [part: Part | undefined, bring: () => void] {
	const [part, setPart] = useState<Part>();
	useEffect(() => {
		const timer = setTimeout(() => {
			load().catch(() => undefined);
		}, SETTLED_MS);
		return () => clearTimeout(timer);
	}, [load]);
	const bring = useCallback(() => {
		load().then(
			// A part is a component: handed over bare, React would call it.
			(loaded) => setPart(() => loaded),
			() => undefined
		);
	}, [load]);
	return [part, bring];
}
