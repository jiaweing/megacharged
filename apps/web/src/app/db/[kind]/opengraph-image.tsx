import { KIND_INFO, kindFromPath } from "@mocodb/game-data/kinds";
import { notFound } from "next/navigation";

import { kindDescription } from "@/lib/kind-style";
import { clipNote, OG_SIZE, OG_TYPE, shareCard } from "@/lib/og-card";

/* The share card of a kind list: every released record of one kind. */

export const alt = "A Megacharged card for one kind of mo.co record";
export const size = OG_SIZE;
export const contentType = OG_TYPE;

export default async function KindImage({
	params,
}: {
	params: Promise<{ kind: string }>;
}) {
	const kind = kindFromPath((await params).kind);
	if (!kind) {
		notFound();
	}
	return shareCard({
		chip: "THE UNOFFICIAL FIELD GUIDE",
		lines: ["EVERY", KIND_INFO[kind].plural.toUpperCase()],
		note: clipNote(kindDescription(kind)),
	});
}
