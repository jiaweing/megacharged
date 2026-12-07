import type { EntitySummary } from "@mocodb/game-data/api";
import type { UiArtItem } from "@mocodb/game-data/art";
import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	type CSSProperties,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createRoot } from "react-dom/client";

import { recordId } from "@/components/records/record-art";
import {
	RecordCollection,
	type RecordLayout,
} from "@/components/records/record-collection";
import { glyphsOf, type KindGlyphs, kindGlyphsOf } from "@/lib/map/glyph-table";
import { useRecords } from "@/lib/records/use-records";

/**
 * Test harness, not part of the site: renders the record components with
 * real records from the local API (through useRecords). Query:
 * - kind: record kind (boss by default)
 * - layout: grid or row
 * - theme: light or dark
 * - mode: "after" (default) or "before": the same records and components
 *   with the stills off (no still, no model URL), so each card shows its
 *   2D art as lists did before the still step
 * - frame: "page" (default, the list in the page) or "panel": the list in
 *   its own scroll container at the right, about as wide as the side panel
 *   (all of a phone's width), passed to the list as its scroll root
 * - only: comma separated slugs, in that order (else every record)
 * - limit: at most this many records
 */

const query = new URLSearchParams(window.location.search);
const kind = (query.get("kind") ?? "boss") as EntityKind;
const stillsOff = query.get("mode") === "before";
const layout = (query.get("layout") ?? "grid") as RecordLayout;
const limit = Number(query.get("limit") ?? "0");
const only = query.get("only")?.split(",").filter(Boolean);
const inPanel = query.get("frame") === "panel";
/**
 * The panel frame as inline style: the site's stylesheet holds only the
 * classes the site uses.
 */
const PANEL_FRAME: CSSProperties = {
	bottom: 0,
	overflowY: "auto",
	position: "fixed",
	right: 0,
	top: 0,
	width: "min(28rem, 100%)",
};

if (query.get("theme") === "dark") {
	document.documentElement.classList.add("dark");
	document.documentElement.style.colorScheme = "dark";
}

/** The records the query asks for, in its order. */
function pickRecords(records: EntitySummary[]): EntitySummary[] {
	const picked = only
		? only.flatMap((slug) => records.filter((item) => item.slug === slug))
		: records;
	const shown = limit > 0 ? picked.slice(0, limit) : picked;
	return stillsOff
		? shown.map((item) => ({ ...item, modelUrl: undefined, still: undefined }))
		: shown;
}

function useKindGlyphs(): KindGlyphs | undefined {
	const [glyphs, setGlyphs] = useState<KindGlyphs>();
	useEffect(() => {
		const load = async () => {
			const response = await fetch("/api/art/ui");
			const { items } = (await response.json()) as { items: UiArtItem[] };
			setGlyphs(kindGlyphsOf(glyphsOf(items).byName));
		};
		load();
	}, []);
	return glyphs;
}

function Harness() {
	const { records, status } = useRecords(kind);
	const glyphs = useKindGlyphs();
	const [selected, setSelected] = useState<string>();
	const shown = useMemo(() => pickRecords(records), [records]);
	const onSelect = useCallback(
		(record: EntitySummary) => setSelected(recordId(record)),
		[]
	);
	const scrollRoot = useRef<HTMLElement | null>(null);
	return (
		<section
			className={
				inPanel
					? "border-border border-l bg-background p-4"
					: "mx-auto w-full max-w-6xl px-5 pt-6 pb-20 md:px-8"
			}
			data-frame={inPanel ? "panel" : "page"}
			data-harness={status}
			data-mode={stillsOff ? "before" : "after"}
			data-records={shown.length}
			data-selected-record={selected}
			ref={scrollRoot}
			style={inPanel ? PANEL_FRAME : undefined}
		>
			<RecordCollection
				glyphs={glyphs}
				label={kind}
				layout={layout}
				onSelect={onSelect}
				records={shown}
				scrollRoot={inPanel ? scrollRoot : undefined}
				selectedId={selected}
			/>
		</section>
	);
}

const root = document.getElementById("harness");
if (root) {
	createRoot(root).render(<Harness />);
}
