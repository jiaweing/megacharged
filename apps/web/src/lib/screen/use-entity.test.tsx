import { afterAll, beforeAll, expect, test } from "bun:test";
import type { EntityDetail } from "@mocodb/game-data/api";
import { renderToStaticMarkup } from "react-dom/server";

import { useEntity } from "./use-entity";

/*
 * The record panel as the server draws it. The store of answers belongs to
 * the browser: on the server it would keep every record anybody opened.
 */

const RECORD: EntityDetail = {
	data: { areas: [] },
	firstSeenVersion: "14.4.0",
	gameVersion: "14.4.0",
	key: "smasher",
	kind: "boss",
	lastSeenVersion: "14.4.0",
	linked: {},
	name: "Chaos Smasher",
	refs: [],
	releaseRule: "test",
	slug: "kept-nowhere",
	stats: [],
};

const globals = globalThis as Record<string, unknown>;
/** Another test's browser, out of the way while this one draws as the server. */
const browser = globals.window;

beforeAll(() => {
	Reflect.deleteProperty(globals, "window");
});

afterAll(() => {
	if (browser !== undefined) {
		globals.window = browser;
	}
});

function Panel({ seed }: { seed?: EntityDetail }) {
	const { entity, status } = useEntity(
		{ kind: RECORD.kind, slug: RECORD.slug },
		seed
	);
	return (
		<p>
			{status} {entity?.name}
		</p>
	);
}

test("the server draws the record a page was opened with, and keeps none", () => {
	expect(renderToStaticMarkup(<Panel seed={RECORD} />)).toContain(
		"ready Chaos Smasher"
	);
	expect(renderToStaticMarkup(<Panel />)).toBe("<p>loading </p>");
});
