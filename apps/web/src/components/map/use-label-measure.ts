"use client";

import { useEffect, useState } from "react";

import {
	canvasMeasure,
	estimateWidth,
	type Measure,
	PIN_NAME,
} from "@/lib/map/label-measure";

/**
 * How wide a name is drawn: measured with the page's heading font once it has
 * loaded, estimated from its length until then (and on the server). The map
 * places its names again once, when the font arrives.
 */
export function useLabelMeasure(): Measure {
	const [measure, setMeasure] = useState<Measure>(() => estimateWidth);
	useEffect(() => {
		const family = getComputedStyle(document.documentElement)
			.getPropertyValue("--font-moco-heading")
			.trim();
		if (!family) {
			return;
		}
		let live = true;
		const ready = () => {
			if (live) {
				setMeasure(() => canvasMeasure(family));
			}
		};
		document.fonts.load(`900 ${PIN_NAME.font}px ${family}`).then(ready, ready);
		return () => {
			live = false;
		};
	}, []);
	return measure;
}
