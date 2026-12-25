"use client";

import type { EntityKind } from "@mocodb/game-data/kinds";
import { cn } from "@mocodb/ui/lib/utils";

import { LoadingShape, ShapeBox } from "@/components/loading-shape";
import {
	fillerName,
	fillerNumbers,
	type Hero,
	KIND_LOOK,
} from "@/lib/screen/filler";

import { Numbers, RecordLink, Section } from "./record-bits";
import { HistoryShape } from "./record-history";

/** The box of the picture on top of a record, by what it holds. */
export const HERO_BOX = {
	cover: "aspect-[5/2] w-full rounded-xl",
	icon: "h-36 w-full rounded-xl lg:h-52",
	model: "aspect-[4/3] w-full rounded-xl max-lg:aspect-[2/1]",
} as const satisfies Record<Hero, string>;

const LINKS = [0, 1, 2] as const;

const noop = () => undefined;

/**
 * A record on its way, by kind: a weapon opens with its model and four
 * numbers, an area with its map cover, a questline with no picture at all.
 */
export function RecordShape({
	history,
	kind,
	label,
}: {
	/** The record shows its history once it is here. */
	history: boolean;
	kind: EntityKind;
	label: string;
}) {
	const { hero, numbers } = KIND_LOOK[kind];
	return (
		<LoadingShape className="flex flex-col gap-4" label={label}>
			{hero ? (
				<div
					className={cn(
						"flex items-center justify-center bg-moco-night",
						HERO_BOX[hero]
					)}
				>
					<ShapeBox className="aspect-square h-[72%] rounded-xl" />
				</div>
			) : null}
			{kind === "weapon" ? (
				<p className="font-medium text-sm/relaxed">
					One short line about the weapon.
				</p>
			) : null}
			<Numbers stats={fillerNumbers(kind, numbers)} />
			<Section title="A few records">
				<ul className="flex flex-col gap-1.5">
					{LINKS.map((index) => (
						<li key={index}>
							<RecordLink
								count={10}
								link={{ kind, name: fillerName(kind, index), slug: "" }}
								onOpen={noop}
							/>
						</li>
					))}
				</ul>
			</Section>
			{history ? <HistoryShape /> : null}
		</LoadingShape>
	);
}
