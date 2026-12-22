"use client";

import { useEffect, useState } from "react";

import {
	canvasMeasure,
	estimateWidth,
	type Measure,
	PIN_NAME,
} from "@/lib/map/label-measure";

/** Longest the map waits for its heading font before it places names by estimate, in milliseconds. */
const FONT_WAIT_MS = 1000;

/**
 * How wide a name is drawn, measured with the page's heading font; undefined
 * until that font is in (and on the server), so the map places its names once
 * and not a second time a moment later. On a slow line names are estimated
 * from their length after a second, and measured when the font arrives.
 */
export function useLabelMeasure(): Measure | undefined {
	const [measure, setMeasure] = useState<Measure | undefined>();
	useEffect(() => {
		const family = getComputedStyle(document.documentElement)
			.getPropertyValue("--font-moco-heading")
			.trim();
		if (!family) {
			setMeasure(() => estimateWidth);
			return;
		}
		let live = true;
		const late = setTimeout(
			() => setMeasure((known: Measure | undefined) => known ?? estimateWidth),
			FONT_WAIT_MS
		);
		const ready = () => {
			clearTimeout(late);
			if (live) {
				setMeasure(() => canvasMeasure(family));
			}
		};
		document.fonts.load(`900 ${PIN_NAME.font}px ${family}`).then(ready, ready);
		return () => {
			live = false;
			clearTimeout(late);
		};
	}, []);
	return measure;
}
