import { fileURLToPath } from "node:url";
import {
	RENDER_STILL_GLOBAL,
	STILL_PIXELS,
} from "@mocodb/game-data/still-render";
import { build } from "bun";

import { type Browser, launchBrowser } from "./browser";

/**
 * The page that draws stills: the web app's own still module (apps/web
 * components/game/model-still.ts, the camera, lights and pose of the live
 * viewer) bundled with three.js and run in a headless browser.
 */

/** Web code, so the stills follow the viewer's rule (model-stage.ts). */
const PAGE_ENTRY = fileURLToPath(
	new URL(
		"../../../../apps/web/src/components/game/model-still.ts",
		import.meta.url
	)
);
const PNG_PREFIX = "data:image/png;base64,";

/** Draws the 2x PNG of a glb. */
export interface StillRenderer {
	close: () => Promise<void>;
	render: (glb: Uint8Array) => Promise<Uint8Array>;
	/** Browser and version, recorded in stills.json. */
	tool: string;
}

/** The still module and three.js as one script for the page. */
export async function bundleStillPage(): Promise<string> {
	const result = await build({
		entrypoints: [PAGE_ENTRY],
		format: "iife",
		minify: true,
		target: "browser",
	});
	const [output] = result.outputs;
	if (!(result.success && output)) {
		throw new Error(
			`the still page did not build: ${result.logs.map(String).join("; ")}`
		);
	}
	return await output.text();
}

interface Evaluated<T> {
	exceptionDetails?: { exception?: { description?: string }; text: string };
	result: { value?: T };
}

async function evaluate<T>(
	browser: Browser,
	session: string,
	expression: string
): Promise<T> {
	const answer = await browser.call<Evaluated<T>>(
		"Runtime.evaluate",
		{ awaitPromise: true, expression, returnByValue: true },
		session
	);
	if (answer.exceptionDetails) {
		const { exception, text } = answer.exceptionDetails;
		throw new Error(exception?.description ?? text);
	}
	return answer.result.value as T;
}

/** Starts the browser at `executable` and loads the still page in it. */
export async function openStillRenderer(
	executable: string
): Promise<StillRenderer> {
	const script = await bundleStillPage();
	const browser = await launchBrowser(executable);
	try {
		const { targetInfos } = await browser.call<{
			targetInfos: { targetId: string; type: string }[];
		}>("Target.getTargets");
		const page = targetInfos.find((target) => target.type === "page");
		if (!page) {
			throw new Error("the browser opened no page");
		}
		const { sessionId } = await browser.call<{ sessionId: string }>(
			"Target.attachToTarget",
			{ flatten: true, targetId: page.targetId }
		);
		await evaluate(browser, sessionId, script);
		const size = STILL_PIXELS["2x"];
		return {
			close: browser.close,
			render: async (glb) => {
				const base64 = Buffer.from(glb).toString("base64");
				const url = await evaluate<string>(
					browser,
					sessionId,
					`globalThis.${RENDER_STILL_GLOBAL}(${JSON.stringify(base64)}, ${size})`
				);
				if (!url.startsWith(PNG_PREFIX)) {
					throw new Error("the still page drew no PNG");
				}
				return new Uint8Array(
					Buffer.from(url.slice(PNG_PREFIX.length), "base64")
				);
			},
			tool: browser.product,
		};
	} catch (error) {
		await browser.close();
		throw error;
	}
}
