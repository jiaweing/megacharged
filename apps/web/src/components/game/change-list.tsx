import type { DiffChange } from "@mocodb/game-data/api";
import { KIND_INFO } from "@mocodb/game-data/kinds";
import type { ChangeType } from "@mocodb/game-data/records";
import Link from "next/link";

import { FieldChanges } from "@/components/game/field-changes";
import type { LinkedRefs } from "@/lib/game/history";
import type { KindGroup } from "@/lib/game/patches";
import { entityHref } from "@/lib/kind-style";

import { KindTile } from "./bits";

/** What tells a record apart from others with its name, such as "Tier 2". */
function Variant({ text }: { text?: string }) {
	return text ? (
		<span className="font-semibold text-muted-foreground">{text}</span>
	) : null;
}

/** An added record, or a removed one (struck through), as a chip linking to its page. */
function RecordChip({ item, removed }: { item: DiffChange; removed: boolean }) {
	return (
		<Link
			className={
				removed
					? "inline-flex gap-1.5 rounded-lg bg-muted px-3 py-1.5 font-bold text-muted-foreground text-sm line-through decoration-2 hover:bg-accent hover:text-card-foreground"
					: "inline-flex gap-1.5 rounded-lg bg-card px-3 py-1.5 font-bold text-sm shadow-[0_3px_0_var(--surface-lip)] hover:bg-accent"
			}
			href={entityHref(item.kind, item.slug)}
		>
			{item.name}
			<Variant text={item.variant} />
		</Link>
	);
}

/** A changed record as a card with its field changes. */
function ChangedCard({
	item,
	linked,
}: {
	item: DiffChange;
	linked: LinkedRefs;
}) {
	return (
		<li className="flex flex-col gap-3 rounded-2xl bg-card p-4 text-card-foreground shadow-[0_3px_0_var(--surface-lip)]">
			<Link
				className="flex flex-wrap items-baseline gap-x-2 font-black font-heading text-heading text-lg uppercase leading-tight tracking-tight hover:text-heading-accent"
				href={entityHref(item.kind, item.slug)}
			>
				{item.name}
				<Variant text={item.variant} />
			</Link>
			<FieldChanges
				fields={item.fields ?? []}
				linked={linked}
				moreFields={item.moreFields}
			/>
		</li>
	);
}

/**
 * Patch changes of one type grouped by kind. Added and removed records are
 * chips linking to their page (a removed record's page shows it as it was);
 * changed records are cards with their field changes.
 */
export function ChangeList({
	groups,
	linked,
	type,
}: {
	groups: KindGroup[];
	linked: LinkedRefs;
	type: ChangeType;
}) {
	return (
		<div className="flex flex-col gap-6">
			{groups.map(({ kind, items }) => (
				<div className="flex flex-col gap-3" key={kind}>
					<h3 className="flex items-center gap-3 text-xl">
						<KindTile kind={kind} size="sm" />
						{KIND_INFO[kind].plural}{" "}
						<span className="text-heading-accent">{items.length}</span>
					</h3>
					{type === "changed" ? (
						<ul className="grid gap-4 *:min-w-0 lg:grid-cols-2">
							{items.map((item) => (
								<ChangedCard item={item} key={item.key} linked={linked} />
							))}
						</ul>
					) : (
						<ul className="flex flex-wrap gap-2">
							{items.map((item) => (
								<li key={item.key}>
									<RecordChip item={item} removed={type === "removed"} />
								</li>
							))}
						</ul>
					)}
				</div>
			))}
		</div>
	);
}
