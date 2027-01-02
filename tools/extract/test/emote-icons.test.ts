import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { COSMETICS_TABLE } from "../src/cosmetics";
import { EMOTE_SLOT } from "../src/import/cosmetic-extras";
import { emoteIcons } from "../src/import/emote-icons";
import { entry, writeExtract } from "./import-fixtures";

/* Which emote a picture belongs to (src/import/emote-icons.ts). */

const ICONS: Record<string, string> = {
	BubbleBye: "sc/ui.sc#empty_bubble",
	BubbleHello: "sc/ui.sc#empty_bubble",
	cat_grin: "sc/ui.sc#cat_grin",
	dog_nod: "sc/ui.sc#cat_grin",
	Plain: "",
	Sparks1: "sc/ui.sc#icon_sparks",
	Sparks2: "sc/ui.sc#icon_sparks",
	Wave: "sc/ui.sc#icon_any",
};

const data = writeExtract({
	english: {},
	tables: {
		gear: [
			...Object.entries(ICONS).map(([name, IconAsset]) =>
				entry(name, { IconAsset, Type: "Emote" })
			),
			entry("Hat", { IconAsset: "sc/ui.sc#icon_any" }),
		],
	},
});
writeFileSync(
	join(data.dir, "tables", `${COSMETICS_TABLE}.json`),
	JSON.stringify([
		...Object.keys(ICONS).map((gearName) => ({
			name: `cos_${gearName}`,
			rows: [{ gearName, slot: EMOTE_SLOT }],
		})),
		{ name: "cos_hat", rows: [{ gearName: "Hat", slot: 1 }] },
	])
);

test("an emote keeps a picture of its own, never one of another emote", () => {
	expect(Object.fromEntries(emoteIcons(data))).toEqual({
		cat_grin: "sc/ui.sc#cat_grin",
		Sparks1: "sc/ui.sc#icon_sparks",
		Sparks2: "sc/ui.sc#icon_sparks",
		Wave: "sc/ui.sc#icon_any",
	});
});
