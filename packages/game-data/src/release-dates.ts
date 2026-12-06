/**
 * Store release date of each mo.co version, for versions whose game_versions
 * record has no `releasedAt` of its own (set by `import.ts --released`).
 *
 * Source: the Uptodown listing dates of com.supercell.moco, read on 5 Dec 2026;
 * 14.4.0 from the Google Play listing. Six versions have no date on purpose,
 * because their listing date is out of order with their neighbours: 13.4.3,
 * 13.3.0, 9.2.4, 8.99.14, 8.95.8 and 2.563.0. A version without a date shows
 * no date; never a guess.
 */
export const RELEASE_DATES: Readonly<Record<string, string>> = {
	"2.565.0": "2023-11-05",
	"8.62.0": "2025-03-19",
	"8.63.2": "2025-03-20",
	"8.64.3": "2025-03-22",
	"8.66.4": "2025-03-25",
	"8.96.1": "2025-04-20",
	"8.98.8": "2025-05-07",
	"8.99.0": "2025-06-10",
	"9.2.16": "2025-06-17",
	"9.2.36": "2025-06-21",
	"9.3.1": "2025-06-28",
	"9.3.6": "2025-07-02",
	"9.6.1": "2025-09-02",
	"9.7.1": "2025-09-08",
	"10.13.0": "2025-10-22",
	"10.14.3": "2025-11-04",
	"11.8.0": "2026-05-20",
	"11.9.0": "2026-06-09",
	"11.10.13": "2026-06-13",
	"12.8.0": "2026-07-05",
	"12.10.4": "2026-07-23",
	"13.5.1": "2026-11-17",
	"14.4.0": "2026-12-01",
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A YYYY-MM-DD string that names a real calendar day, as a UTC date. */
export function parseReleaseDay(text: string): Date | undefined {
	if (!ISO_DAY.test(text)) {
		return;
	}
	const date = new Date(`${text}T00:00:00Z`);
	return Number.isNaN(date.getTime()) ||
		date.toISOString().slice(0, 10) !== text
		? undefined
		: date;
}

/** Release day of a version as YYYY-MM-DD: its own record first, then the table. */
export function releaseDayOf(
	gameVersion: string,
	releasedAt?: Date | string | null
): string | undefined {
	if (releasedAt) {
		return new Date(releasedAt).toISOString().slice(0, 10);
	}
	return RELEASE_DATES[gameVersion];
}
