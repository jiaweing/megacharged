import type { UpdateStep } from "@mocodb/game-data/update";

import { takeChildPeak } from "../child-usage";

const SAMPLE_MS = 100;
const MB = 1024 * 1024;
const KB = 1024;

const rss = (): number => process.memoryUsage().rss;
/** Highest resident memory of this process so far (the OS keeps it in KB). */
const maxRss = (): number => process.resourceUsage().maxRSS * KB;
const mb = (bytes: number): number => Math.round((bytes / MB) * 10) / 10;

/**
 * Times the steps of a run and records each step's memory peak. Resident
 * memory is sampled while the event loop is free; long synchronous work
 * (parsing, drawing) is covered by the process's own lifetime peak: when
 * that grew during a step, the step reached it. Child peaks come from the
 * astcenc runs (child-usage.ts).
 */
export class StepRecorder {
	readonly steps: UpdateStep[] = [];

	async run<T>(name: string, work: () => T | Promise<T>): Promise<T> {
		takeChildPeak();
		const started = performance.now();
		const peakBefore = maxRss();
		let sampled = rss();
		const timer = setInterval(() => {
			sampled = Math.max(sampled, rss());
		}, SAMPLE_MS);
		try {
			return await work();
		} finally {
			clearInterval(timer);
			sampled = Math.max(sampled, rss());
			const peakAfter = maxRss();
			const child = takeChildPeak();
			this.steps.push({
				...(child > 0 ? { childPeakRssMb: mb(child) } : {}),
				name,
				peakRssMb: mb(peakAfter > peakBefore ? peakAfter : sampled),
				seconds: Math.round((performance.now() - started) / 100) / 10,
			});
		}
	}
}
