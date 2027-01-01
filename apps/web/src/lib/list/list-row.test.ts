/// <reference types="bun" />
import { afterEach, expect, test } from "bun:test";

import type { RecordRef } from "@/lib/screen/panel-state";
import { besideRecord, holdRow } from "./list-row";

const [first, second, third] = ["first", "second", "third"].map(
	(slug): RecordRef => ({ kind: "weapon", name: slug, slug })
) as [RecordRef, RecordRef, RecordRef];

afterEach(() => holdRow([]));

test("a record has the ones beside it in its list", () => {
	holdRow([first, second, third]);
	expect(besideRecord(second)).toEqual({ next: third, previous: first });
	expect(besideRecord(first)).toEqual({ next: second, previous: undefined });
	expect(besideRecord(third)).toEqual({ next: undefined, previous: second });
});

test("a record that came from no list has none", () => {
	holdRow([first, second]);
	expect(besideRecord(third)).toEqual({ next: undefined, previous: undefined });
	expect(besideRecord({ ...first, kind: "gadget" }).next).toBeUndefined();
	expect(besideRecord(undefined).next).toBeUndefined();
	holdRow([]);
	expect(besideRecord(first).next).toBeUndefined();
});
