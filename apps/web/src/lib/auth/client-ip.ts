import { isIP } from "node:net";

/**
 * CLIENT_IP_HEADER as a header name in lower case, nothing when it is not set.
 * Whether the value can be a header name at all is checked when each app
 * loads its environment (the rule on CLIENT_IP_HEADER in .env.schema), so a
 * typo stops the web server and the API at their start. Should one get past
 * that, every read of it here throws: it is never a silent off.
 */
export const clientIpHeaderName = (
	value: string | undefined
): string | undefined => value?.trim().toLowerCase() || undefined;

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
