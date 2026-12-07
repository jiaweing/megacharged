"use client";

import { useEffect, useState } from "react";

import { runSlice, type Steps } from "@/lib/map/slice";

/**
 * Longest a slice of work holds the main thread, in milliseconds: well inside
 * a 16 ms frame on a slow phone, with room for the browser to draw.
 */
export const SLICE_MS = 6;

/** What a finished run measured: CPU time of all its slices, the longest one, and the time from start to result. */
export interface SliceTiming {
	longestMs: number;
	slices: number;
	wallMs: number;
}

/**
 * Runs the steps `make` gives, a slice of at most SLICE_MS per task, and
 * returns the result of the last run that finished (the one before stays
 * until the new one is done). A new `make` drops a run still going. Each
 * finished run is recorded as the User Timing measure `name`: its duration
 * is the CPU time of all its slices, its detail a SliceTiming.
 */
export function useSliced<T>(
	make: (() => Steps<T>) | undefined,
	initial: T,
	name: string
): T {
	const [result, setResult] = useState(initial);

	useEffect(() => {
		if (!make) {
			setResult(initial);
			return;
		}
		const steps = make();
		const channel = new MessageChannel();
		const start = performance.now();
		let spent = 0;
		let longest = 0;
		let slices = 0;
		let stopped = false;
		const slice = () => {
			if (stopped) {
				return;
			}
			const from = performance.now();
			const out = runSlice(steps, SLICE_MS, () => performance.now());
			const took = performance.now() - from;
			spent += took;
			longest = Math.max(longest, took);
			slices += 1;
			if (!out.done) {
				// A message, not a timer: it runs as the next task, without the 4 ms clamp of nested timers.
				channel.port1.postMessage(null);
				return;
			}
			const detail: SliceTiming = {
				longestMs: longest,
				slices,
				wallMs: performance.now() - start,
			};
			performance.measure(name, { detail, duration: spent, start });
			setResult(out.value);
		};
		channel.port2.onmessage = slice;
		slice();
		return () => {
			stopped = true;
			channel.port2.onmessage = null;
			channel.port1.close();
			channel.port2.close();
		};
	}, [initial, make, name]);

	return result;
}
