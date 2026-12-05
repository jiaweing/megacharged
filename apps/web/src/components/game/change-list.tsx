import { KIND_INFO } from "@mocodb/game-data/kinds";
import Link from "next/link";

import type { KindGroup } from "@/lib/game/patches";
import { entityHref } from "@/lib/kind-style";

import { KindTile } from "./bits";

/** What tells a record apart from others with its name, such as "Tier 2". */
function Variant({ text }: { text?: string }) {
	return text ? (
		<span className="font-semibold text-muted-foreground">{text}</span>
	) : null;
}

/**
 * Patch changes grouped by kind. Added and changed records link to their
 * entry; removed ones are gone from the latest data, so they are plain names.
 */
export function ChangeList({
	groups,
	linked,
}: {
	groups: KindGroup[];
	linked: boolean;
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
					<ul className="flex flex-wrap gap-2">
						{items.map((item) => (
							<li key={item.key}>
								{linked ? (
									<Link
										className="inline-flex gap-1.5 rounded-lg bg-card px-3 py-1.5 font-bold text-sm shadow-[0_3px_0_var(--surface-lip)] hover:bg-accent"
										href={entityHref(item.kind, item.slug)}
									>
										{item.name}
										<Variant text={item.variant} />
									</Link>
								) : (
									<span className="inline-flex gap-1.5 rounded-lg bg-muted px-3 py-1.5 font-bold text-muted-foreground text-sm line-through decoration-2">
										{item.name}
										<Variant text={item.variant} />
									</span>
								)}
							</li>
						))}
					</ul>
				</div>
			))}
		</div>
	);
}
