/// <reference types="bun" />
import { expect, test } from "bun:test";
import { diffFields } from "@mocodb/game-data/field-diff";
import { scoreTarget, timeTarget } from "@mocodb/game-data/target-fixtures";

import { showChange } from "./history";

/* Two made-up versions of a record's goals, compared the way the history does. */

const shown = (before: unknown, after: unknown) =>
	diffFields(before, after, "data.targets").map((change) => {
		const { after: now, before: then, label } = showChange(change);
		return `${label}: ${then?.text ?? "-"} to ${now?.text ?? "-"}`;
	});

test("a changed score goal reads as the goal with its points", () => {
	expect(
		shown(
			[scoreTarget(1, 500), scoreTarget(3, 900)],
			[scoreTarget(1, 500), scoreTarget(3, 950)]
		)
	).toEqual(["Score goal 3: 900 points to 950 points"]);
});

test("a changed time goal reads in minutes and seconds", () => {
	expect(
		shown(
			[timeTarget(1, 85, "Pyro"), timeTarget(2, 50, "Pyro")],
			[timeTarget(1, 85, "Pyro"), timeTarget(2, 45, "Pyro")]
		)
	).toEqual(["Time goal 2: 0:50 to 0:45"]);
});

test("goals are matched by measure and number, so a new order alone is no change", () => {
	expect(
		shown(
			[scoreTarget(1, 500), timeTarget(1, 70)],
			[timeTarget(1, 70), scoreTarget(1, 500)]
		)
	).toEqual([]);
});

test("an added goal and a new weapon read in the page's words", () => {
	expect(
		shown([scoreTarget(1, 500)], [scoreTarget(1, 500), scoreTarget(2, 1200)])
	).toEqual(["Score goal 2: - to 1,200 points"]);
	expect(
		shown([timeTarget(1, 70, "Pyro")], [timeTarget(1, 70, "Medicine Ball")])
	).toEqual(["Time goal 1, weapon: Pyro to Medicine Ball"]);
});

test("a record that gains its goals lists their values", () => {
	const change = showChange({
		after: [scoreTarget(1, 500), scoreTarget(2, 700), timeTarget(1, 70)],
		path: "data.targets",
	});
	expect(change.label).toBe("Targets");
	expect(change.after?.text).toBe("500 points, 700 points, 1:10");
	const many = [1, 2, 3, 4, 5, 6].map((goal) => scoreTarget(goal, goal * 100));
	expect(showChange({ after: many, path: "data.targets" }).after?.text).toBe(
		"6 goals"
	);
});
