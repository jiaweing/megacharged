"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	CreatureData,
	EntityRef,
	MaterialData,
	ResolvedRef,
} from "@mocodb/game-data/entity";
import { KIND_INFO } from "@mocodb/game-data/kinds";

import { RecordStill } from "@/components/records/record-still";
import { iconUrlOf } from "@/lib/asset";
import { KIND_STYLE } from "@/lib/kind-style";
import { CREATURES, dataOf, refId } from "@/lib/map/entry-links";

import type { RecordActions } from "./record-bits";
import { Section } from "./record-bits";

/**
 * What a creature drops when it is defeated or saved (its loot profile's
 * materials), and on a material's page who drops it. Both lists come from the
 * import (data.drops, data.droppedBy); the API resolves the released ones into
 * `linked`, so a hidden creature or material is simply not listed.
 */
export function RecordDrops({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const material = entity.kind === "material";
	if (!(material || CREATURES.includes(entity.kind))) {
		return null;
	}
	const refs: EntityRef[] =
		(material
			? dataOf<MaterialData>(entity).droppedBy
			: dataOf<CreatureData>(entity).drops) ?? [];
	const linked = entity.linked ?? {};
	const list = refs
		.map((ref) => linked[refId(ref)])
		.filter((ref): ref is ResolvedRef => Boolean(ref));
	if (list.length === 0) {
		return null;
	}
	return (
		<Section title={material ? "Dropped by" : "Drops"}>
			<ul className="flex flex-col gap-1">
				{list.map((ref) => (
					<li key={refId(ref)}>
						<DropRow onOpen={actions.onOpen} target={ref} />
					</li>
				))}
			</ul>
		</Section>
	);
}

/** A row with the record's picture: the still of a creature's model, else its game icon, else its kind's sign. */
function DropRow({
	onOpen,
	target,
}: {
	onOpen: RecordActions["onOpen"];
	target: ResolvedRef;
}) {
	const Icon = KIND_STYLE[target.kind].icon;
	const icon = iconUrlOf(target, 96);
	const sign = (
		<Icon
			aria-hidden="true"
			className="size-4 stroke-[2.5] text-heading-accent"
		/>
	);
	let picture = sign;
	if (target.still) {
		picture = (
			<RecordStill
				className="h-full max-w-full"
				fallback={sign}
				sizes="2.5rem"
				still={target.still}
			/>
		);
	} else if (icon) {
		picture = (
			// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
			<img
				alt=""
				className="size-[86%] object-contain"
				decoding="async"
				height={96}
				loading="lazy"
				src={icon}
				width={96}
			/>
		);
	}
	return (
		<button
			className="flex w-full items-center gap-2.5 rounded-lg bg-muted px-2 py-1.5 text-left text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
			onClick={() =>
				onOpen({ kind: target.kind, name: target.name, slug: target.slug })
			}
			type="button"
		>
			<span
				aria-hidden="true"
				className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-[24%] bg-moco-night"
			>
				{picture}
			</span>
			<span className="min-w-0 flex-1 truncate font-semibold text-sm">
				{target.name}
			</span>
			<span className="shrink-0 font-label font-medium text-muted-foreground text-xs">
				{target.variant
					? `${KIND_INFO[target.kind].label}, ${target.variant}`
					: KIND_INFO[target.kind].label}
			</span>
		</button>
	);
}
