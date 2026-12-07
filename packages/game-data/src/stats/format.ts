import type { StatValue } from "./rule";

const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
/** The game writes boosts in permille: 75 is 7.5% (TID_INFO_STAT texts, <VALUE_PERMILLE>). */
const PERMILLE_PER_PERCENT = 10;

const whole = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

const asNumber = (value: StatValue): number =>
	typeof value === "number" ? value : Number(value);

/** A time as the game names it: whole minutes read "3 min", the rest "45 s". */
export const durationLabel = (
	total: number | undefined
): string | undefined => {
	if (total === undefined || total <= 0) {
		return;
	}
	return total % SECONDS_PER_MINUTE === 0
		? `${total / SECONDS_PER_MINUTE} min`
		: `${total} s`;
};

/** A count or amount with thousands separators: "97,200". */
export const amount = (value: StatValue): string =>
	whole.format(asNumber(value));

/** A count followed by its unit word: "15 hits". */
export const countOf =
	(singular: string, plural: string) =>
	(value: StatValue): string => {
		const n = asNumber(value);
		return `${whole.format(n)} ${n === 1 ? singular : plural}`;
	};

/** Seconds: "10 s". */
export const seconds = (value: StatValue): string =>
	`${decimal.format(asNumber(value))} s`;

/** Milliseconds shown as seconds: 3000 reads "3 s", 500 reads "0.5 s". */
export const msAsSeconds = (value: StatValue): string =>
	seconds(asNumber(value) / MS_PER_SECOND);

/** A time limit: "3 min", "45 s". */
export const timeLimit = (value: StatValue): string =>
	durationLabel(asNumber(value)) ?? seconds(value);

/**
 * A permille boost as the game shows it: 75 reads "+7.5%". A cut keeps its own
 * minus sign, so -250 reads "-25%" and never "+-25%".
 */
export const permilleBoost = (value: StatValue): string => {
	const share = asNumber(value) / PERMILLE_PER_PERCENT;
	return `${share < 0 ? "" : "+"}${decimal.format(share)}%`;
};

/** A permille share without a sign, as the game shows reductions: 300 reads "30%". */
export const permilleShare = (value: StatValue): string =>
	`${decimal.format(asNumber(value) / PERMILLE_PER_PERCENT)}%`;

/** A flat bonus: 4341 reads "+4,341". */
export const plusAmount = (value: StatValue): string =>
	`+${whole.format(asNumber(value))}`;

/** A share of a boss's health: 66 reads "66% health". */
export const healthShare = (value: StatValue): string =>
	`${whole.format(asNumber(value))}% health`;

/** An angle in degrees: "75°". */
export const degrees = (value: StatValue): string =>
	`${whole.format(asNumber(value))}°`;

/** Text the importer took from the game's own texts, shown as it is. */
export const asText = (value: StatValue): string => String(value);

/** A yes or no flag. */
export const yesNo = (value: StatValue): string => (value ? "Yes" : "No");

/** A hunter level: "Level 12". */
export const hunterLevel = (value: StatValue): string =>
	`Level ${whole.format(asNumber(value))}`;

/** Most hunters in one match: 1 reads "Solo", 3 reads "Up to 3". */
export const hunters = (value: StatValue): string => {
	const n = asNumber(value);
	return n === 1 ? "Solo" : `Up to ${whole.format(n)}`;
};

/**
 * A weapon's reach in the words of the game's own weapon texts: "close range"
 * for the melee weapons (200 to 270), "medium range" for the Hornbow (400),
 * "long range" for the bows, staffs and bombs (500).
 */
const MEDIUM_RANGE_FROM = 400;
const LONG_RANGE_FROM = 500;
export const rangeWords = (value: StatValue): string => {
	const n = asNumber(value);
	if (n >= LONG_RANGE_FROM) {
		return "Long";
	}
	return n >= MEDIUM_RANGE_FROM ? "Medium" : "Close";
};
