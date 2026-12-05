import { UpdateFailure } from "./outcome";

/**
 * The Android version of mo.co on Google Play. The store page holds it as
 * [[["14.4.0"]]]; the App Store uses another number series, so it is not
 * used. One plain GET, no account and no cookie.
 */

export const STORE_PAGE_URL =
	"https://play.google.com/store/apps/details?id=com.supercell.moco&hl=en&gl=US";
const VERSION_IN_PAGE = /\[\[\["(\d+(?:\.\d+)+)"\]\]\]/g;
const VERSION = /^\d+(\.\d+)+$/;
const TIMEOUT_MS = 30_000;

/** Only digits and dots, at least two parts: "14.4.0". */
export const isVersionString = (value: string): boolean => VERSION.test(value);

/** Reads the version from the store page; anything unclear is an error. */
export function parseStoreVersion(html: string): string {
	const found = new Set(
		[...html.matchAll(VERSION_IN_PAGE)].map((match) => match[1] as string)
	);
	if (found.size === 0) {
		throw new UpdateFailure(
			"check-failed",
			"the store page holds no version in the expected place"
		);
	}
	if (found.size > 1) {
		throw new UpdateFailure(
			"check-failed",
			`the store page holds several versions (${[...found].join(", ")})`
		);
	}
	const [version] = [...found] as [string];
	if (!isVersionString(version)) {
		throw new UpdateFailure(
			"check-failed",
			`store version ${version} is not digits and dots`
		);
	}
	return version;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** GETs the store page and reads the version; a failed fetch is an error. */
export async function fetchStoreVersion(
	fetcher: Fetcher = fetch,
	url = STORE_PAGE_URL
): Promise<string> {
	let response: Response;
	try {
		response = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
	} catch (error) {
		// biome-ignore lint/style/useErrorCause: the cause is passed in the options, the third argument of UpdateFailure
		throw new UpdateFailure(
			"check-failed",
			`the store page could not be fetched: ${(error as Error).message}`,
			{ cause: error }
		);
	}
	if (!response.ok) {
		throw new UpdateFailure(
			"check-failed",
			`the store page answered ${response.status}`
		);
	}
	return parseStoreVersion(await response.text());
}
