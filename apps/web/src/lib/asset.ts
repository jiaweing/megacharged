import { ENV } from "@/env";

const TRAILING_SLASH = /\/$/;

/**
 * Absolute URL of an image path the game API hands out, such as an icon or a
 * map. Works in server and client components.
 */
export const assetUrl = (path: string): string =>
	`${ENV.NEXT_PUBLIC_SERVER_URL.replace(TRAILING_SLASH, "")}${path}`;

/** The icon of a record or reference, when the API sent one. */
export const iconUrlOf = (record: object | undefined): string | undefined => {
	const path = (record as { iconUrl?: unknown } | undefined)?.iconUrl;
	return typeof path === "string" && path ? assetUrl(path) : undefined;
};
