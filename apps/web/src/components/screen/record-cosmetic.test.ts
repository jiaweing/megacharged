/// <reference types="bun" />
import { expect, test } from "bun:test";

import { showDay, showUsPrice, sprintDates } from "./record-cosmetic";

/* The words of a cosmetic's "How to get": days, the pass price, a sprint's dates. */

test("a day of the game files reads as a date, anything else as nothing", () => {
	expect(showDay("2026-11-01")).toBe("1 Nov 2026");
	expect(showDay("2026-13-01")).toBeUndefined();
	expect(showDay("soon")).toBeUndefined();
});

test("a price in cents reads as US dollars", () => {
	expect(showUsPrice(899)).toBe("US$8.99");
	expect(showUsPrice(1000)).toBe("US$10.00");
});

test("a sprint shows the dates the files give, one end of them, or none", () => {
	expect(sprintDates("2026-11-01", "2027-12-31")).toBe(
		"1 Nov 2026 to 31 Dec 2027"
	);
	expect(sprintDates("2025-12-18")).toBe("From 18 Dec 2025");
	expect(sprintDates(undefined, "2027-12-31")).toBe("Until 31 Dec 2027");
	expect(sprintDates()).toBeUndefined();
});
