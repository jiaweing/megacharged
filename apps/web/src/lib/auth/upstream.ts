import { ENV } from "@/env";
import { apiBase } from "@/lib/asset";

import { parseClientIpHeader } from "./client-ip";

const TRAILING_SLASH = /\/$/;

/**
 * Where server code reaches the auth API. API_INTERNAL_URL is the direct
 * address inside the deployment, which does not pass the public proxy again,
 * so the visitor's address set here reaches the API as sent. Without it the
 * public address is used.
 */
export const authUpstream = (): string =>
	ENV.API_INTERNAL_URL?.replace(TRAILING_SLASH, "") || apiBase();

/** The header the proxy in front of the web app puts the visitor's address in. */
export const clientIpHeader = (): string | undefined =>
	parseClientIpHeader(ENV.CLIENT_IP_HEADER);
