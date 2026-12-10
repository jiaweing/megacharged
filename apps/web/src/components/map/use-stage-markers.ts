"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Stage, StageMarker } from "@/lib/map/model";

/** Waits between tries when the markers do not load, then gives up. */
const RETRY_MS = [1500, 5000];

/**
 * The stage with all its markers. The page carries only the first view's
 * markers (lib/map/seed-markers.ts); the rest load from /api/map/markers once
 * the page is up. Markers of a different import than the page's (their
 * fingerprint differs) are never used: the page is fetched again instead.
 */
export function useStageMarkers(seed: Stage): Stage {
	const router = useRouter();
	const [loaded, setLoaded] = useState<
		{ markers: StageMarker[]; sig: string } | undefined
	>(undefined);
	/** The page fingerprint already refetched once for markers that did not match. */
	const refreshedFor = useRef<string | undefined>(undefined);
	const { markerSig, param } = seed;

	useEffect(() => {
		if (!markerSig) {
			return;
		}
		const abort = new AbortController();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const load = async (attempt: number) => {
			try {
				const response = await fetch(
					`/api/map/markers?area=${encodeURIComponent(param)}`,
					{ signal: abort.signal }
				);
				if (!response.ok) {
					throw new Error(`markers ${response.status}`);
				}
				const body = (await response.json()) as {
					markers: StageMarker[];
					sig: string;
				};
				if (body.sig === markerSig) {
					setLoaded(body);
				} else if (refreshedFor.current !== markerSig) {
					refreshedFor.current = markerSig;
					router.refresh();
				}
			} catch {
				const wait = RETRY_MS[attempt];
				if (!abort.signal.aborted && wait !== undefined) {
					timer = setTimeout(() => load(attempt + 1), wait);
				}
			}
		};
		load(0);
		return () => {
			abort.abort();
			clearTimeout(timer);
		};
	}, [markerSig, param, router]);

	return useMemo(
		() =>
			markerSig && loaded?.sig === markerSig
				? { ...seed, markers: loaded.markers }
				: seed,
		[loaded, markerSig, seed]
	);
}
