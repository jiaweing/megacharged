"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type { GearData } from "@mocodb/game-data/entity";
import { statTable } from "@mocodb/game-data/stats/table";

import { dataOf } from "@/lib/map/entry-links";

import { Section } from "./record-bits";

/** The levels table of a weapon, gadget, passive or upgrade core. */

export function GearLevels({ entity }: { entity: EntityDetail }) {
	const levels = (dataOf<GearData>(entity).levels ?? []).filter(
		(level) => level.length > 0
	);
	const table = statTable(entity.kind, levels);
	if (levels.length === 0 || table.columns.length === 0) {
		return null;
	}
	return (
		<Section title="By level">
			<div className="scroll-lane overflow-x-auto rounded-xl bg-muted/45">
				<table className="w-full text-left">
					<thead>
						<tr>
							<th className="px-3 py-2 font-label font-semibold text-muted-foreground text-xs">
								Level
							</th>
							{table.columns.map((column) => (
								<th
									className="whitespace-nowrap px-3 py-2 font-label font-semibold text-muted-foreground text-xs"
									key={column.source}
									title={column.hint}
								>
									{column.label}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{table.rows.map((row, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: levels are an ordered list
							<tr className="odd:bg-muted" key={index}>
								<td className="px-3 py-1.5 font-bold font-label text-count text-sm tabular-nums">
									{index + 1}
								</td>
								{row.map((value, column) => (
									<td
										className="whitespace-nowrap px-3 py-1.5 font-bold font-label text-foreground text-sm tabular-nums"
										key={table.columns[column]?.source}
									>
										{value}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</Section>
	);
}
