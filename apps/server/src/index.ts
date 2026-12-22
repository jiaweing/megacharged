import { rememberReleasedIndexes } from "@mocodb/db/game-queries";
import { initLogger } from "evlog";
import {
	type BetterAuthInstance,
	createAuthMiddleware,
} from "evlog/better-auth";
import { createFsDrain } from "evlog/fs";
import { type EvlogVariables, evlog } from "evlog/hono";
import { Hono } from "hono";
import { ENV } from "./env.server";
import { webCors } from "./origins";
import { createArtRoutes } from "./routes/art";
import { createGameRoutes } from "./routes/game";
import { auth, webOrigins } from "./services";
import { serverBuild, traceErrors, traceRequests } from "./trace";

initLogger({
	env: { service: "mocodb-server" },
});

const identifyUser = createAuthMiddleware(auth as BetterAuthInstance, {
	exclude: ["/api/auth/**"],
	maskEmail: true,
});

/**
 * A page names other records from an index read at most once a minute. For
 * the four minutes after, the old one answers while the new one is read, so
 * no reader waits for it; five in all, as long as the answers may be cached.
 */
const INDEX_MEMORY_MS = 60 * 1000;
const INDEX_STALE_MS = 4 * INDEX_MEMORY_MS;
rememberReleasedIndexes(INDEX_MEMORY_MS, { staleMs: INDEX_STALE_MS });

const build = serverBuild();
const app = new Hono<EvlogVariables>();

// First, so every request gets an id and a log line, the preflights too.
app.use(traceRequests({ build }));
app.onError(traceErrors({ build }));
app.use(
	evlog({
		drain: process.env.NODE_ENV === "production" ? undefined : createFsDrain(),
	})
);
app.use("*", async (c, next) => {
	await identifyUser(c.get("log"), c.req.raw.headers, c.req.path);
	await next();
});

app.use("/*", webCors(webOrigins));

app.on(["POST", "GET"], "/api/auth/*", async (c) => auth.handler(c.req.raw));

app.route("/api", createGameRoutes());
app.route("/api", createArtRoutes(ENV.ART_DIR));

app.get("/", (c) => c.text("OK"));

export default app;
