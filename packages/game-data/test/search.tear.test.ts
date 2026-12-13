/**
 * Property tests (tear) of the site search ranking: random records and
 * queries, shrunk to the smallest failing case. A failure prints a
 * `PBT_REPLAY=tpbt1_…` line that reruns it.
 */

import { expect } from "bun:test";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/bun";

import {
	editDistance,
	rankSearch,
	type SearchCandidate,
	searchWords,
} from "../src/search";

/** A few short words, so names and queries collide often. */
const word = gen.constantFrom(
	"sword",
	"swords",
	"bow",
	"boss",
	"chaos",
	"spirit",
	"Élan",
	"o'neil",
	"ice",
	"İce"
);
const phrase = gen
	.array(word, { maxLength: 3, minLength: 1 })
	.map((words) => words.join(" "));
const candidate = gen.record({
	name: phrase,
	text: phrase,
	variant: gen.option(gen.constantFrom("1", "2", "10"), { nil: undefined }),
});
const candidates = gen.array(candidate, { maxLength: 8 });

const ids = (list: readonly SearchCandidate[]): string[] =>
	list.map((item) => `${item.name}|${item.variant ?? ""}|${item.text}`);

propTest(
	"search: the order of the records read does not change the results",
	property(candidates, phrase, (list, query) => {
		const forward = rankSearch(query, list);
		const backward = rankSearch(query, [...list].reverse());
		expect(ids(backward)).toEqual(ids(forward));
	})
		/*
		 * Found by tear: two records called sword came back in the order the
		 * database read them, so the top hit (and what Enter opens) could
		 * change between two identical searches.
		 * tpbt1_VFBCVAEARLvnXNFiCu4YAQIAAAEAAAoAAAIAAAEAAAoAAAIAAQIAAAMAAQIAAAEAAAoAAAIAAAEAAAoAAQIAAAoAAAIAAQIAAAMAAAIAAAEAAAoAAAIAHAAAFQEAFQIACQQBCAEBAwIBAgMCAQEEAwIEAgMFAQMHAgMIAQIJCwQKCgEKAwIKAgMLAQENBQINAgMOAQIPAgMQAQMSAgMTAQAVAwEVAwIVAgMWAX1ceW4
		 */
		.example([
			[
				{ name: "sword", text: "sword", variant: "1" },
				{ name: "sword", text: "sword sword", variant: "1" },
			],
			"sword",
		])
);

propTest(
	"search: a record's whole name finds a record of that name first",
	property(candidates, candidate, (others, item) => {
		const words = searchWords(item.name);
		const [first] = rankSearch(item.name, [...others, item]);
		expect(first && searchWords(first.name)).toEqual(words);
	})
);

propTest(
	"search: words of words are the same words",
	property(gen.string({ charset: "unicode", maxLength: 12 }), (text) => {
		const words = searchWords(text);
		expect(searchWords(words.join(" "))).toEqual(words);
	})
);

propTest(
	"search: letters off are the same both ways, and none to itself",
	property(
		gen.string({ charset: "alphanumeric", maxLength: 9 }),
		gen.string({ charset: "alphanumeric", maxLength: 9 }),
		gen.int({ max: 3, min: 0 }),
		(a, b, limit) => {
			expect(editDistance(a, b, limit)).toEqual(editDistance(b, a, limit));
			expect(editDistance(a, a, limit)).toEqual(0);
		}
	)
);
