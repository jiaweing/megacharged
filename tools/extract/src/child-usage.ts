/**
 * Highest resident memory of the child processes (astcenc) since the last
 * take, so the update job can report it per step next to its own peak.
 */

let peakBytes = 0;

export function noteChildPeak(bytes: number): void {
	peakBytes = Math.max(peakBytes, bytes);
}

/** Returns the peak since the last call and starts a new one. */
export function takeChildPeak(): number {
	const peak = peakBytes;
	peakBytes = 0;
	return peak;
}
