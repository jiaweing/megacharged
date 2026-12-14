import { clientIpOf } from "@/lib/auth/client-ip";
import { clientIpHeader } from "@/lib/auth/upstream";
import { buildId } from "@/lib/build-id";
import {
	createRateLimiter,
	parseClientError,
	REPORT_MAX_BYTES,
} from "@/lib/client-error";

/**
 * POST /api/client-error: a page that broke in a reader's browser reports it
 * here (lib/error-report.ts), and the report becomes one JSON line in the web
 * server's log, under the error id the reader sees. The visitor's address is
 * only counted against the limit, never logged.
 */

/** Ten reports a minute from one address; all visitors share one count when the proxy sends none. */
const allow = createRateLimiter({ limit: 10, maxKeys: 5000, windowMs: 60_000 });

const NO_ADDRESS = "unknown";

const answer = (status: number, error?: string): Response =>
	error ? Response.json({ error }, { status }) : new Response(null, { status });

export async function POST(request: Request): Promise<Response> {
	const address = clientIpOf(request.headers, clientIpHeader()) ?? NO_ADDRESS;
	if (!allow(address, Date.now())) {
		return answer(429, "too many reports");
	}
	// A browser always sends the length of a text body, and the server reads
	// no more than the length says.
	const length = request.headers.get("content-length");
	if (length === null) {
		return answer(411, "no length");
	}
	if (!(Number(length) <= REPORT_MAX_BYTES)) {
		return answer(413, "report too large");
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(await request.text());
	} catch {
		return answer(400, "not a report");
	}
	const report = parseClientError(parsed);
	if (!report) {
		return answer(400, "not a report");
	}
	console.log(
		JSON.stringify({
			kind: "client-error",
			ts: new Date().toISOString(),
			...report,
			// The build that took the report, beside the one the page came from.
			serverBuild: buildId(),
		})
	);
	return answer(204);
}
