import { isIP } from "node:net";

/**
 * CLIENT_IP_HEADER as a header name: lower case, nothing when it is not set.
 * A value that cannot be a header name throws, so a typo shows at once
 * instead of quietly turning the visitor address off.
 */
export const parseClientIpHeader = (
	value: string | undefined
): string | undefined => {
	const name = value?.trim().toLowerCase();
	if (!name) {
		return;
	}
	try {
		new Headers().has(name);
	} catch (cause) {
		throw new Error(`CLIENT_IP_HEADER is not a header name: ${value}`, {
			cause,
		});
	}
	return name;
};

/**
 * The visitor's address from the one header the reverse proxy in front always
 * overwrites. Only a single IPv4 or IPv6 literal counts: a list, a port or any
 * other text gives nothing, and no other forwarding header is ever read.
 */
export const clientIpOf = (
	headers: Headers,
	headerName: string | undefined
): string | undefined => {
	if (!headerName) {
		return;
	}
	const value = headers.get(headerName)?.trim();
	return value && isIP(value) !== 0 ? value : undefined;
};
