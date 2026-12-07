/**
 * The one live 3D model of the record lists, app wide. A card that turns
 * live claims the slot; the card that had it is told to let go first, so
 * at most one WebGL scene of a list exists at any time, whichever list,
 * grid or panel the cards are in.
 */

interface Holder {
	id: symbol;
	release: () => void;
}

let holder: Holder | undefined;

/** Takes the slot for `id`; the previous holder's `release` runs first. */
export function claimLiveSlot(id: symbol, release: () => void): void {
	if (holder && holder.id !== id) {
		const previous = holder;
		holder = undefined;
		previous.release();
	}
	holder = { id, release };
}

/** Gives the slot back when `id` still holds it. */
export function freeLiveSlot(id: symbol): void {
	if (holder?.id === id) {
		holder = undefined;
	}
}

/** Whether some card holds the slot now (for tests and the harness). */
export const liveSlotTaken = (): boolean => holder !== undefined;
