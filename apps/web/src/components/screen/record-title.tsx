import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { cn } from "@mocodb/ui/lib/utils";

/** Kind, variant and name of a record: the head of the panel and of the phone sheet. */
export function RecordTitle({
	compact = false,
	kind,
	name,
	variant,
}: {
	/** One line each, for the phone sheet's title row. */
	compact?: boolean;
	kind: EntityKind;
	name?: string;
	variant?: string;
}) {
	const info = KIND_INFO[kind];
	return (
		<header
			className={cn("flex min-w-0 flex-col", compact ? "gap-1" : "gap-1.5")}
		>
			<p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold font-label text-heading-accent text-xs uppercase tracking-wider">
				{info.label}
				{variant ? (
					<span className="rounded-md bg-muted px-1.5 py-0.5 text-foreground normal-case tracking-normal">
						{variant}
					</span>
				) : null}
			</p>
			<h2
				className={cn(
					"break-words",
					compact ? "line-clamp-2 text-xl" : "text-3xl"
				)}
			>
				{name ?? info.label}
			</h2>
		</header>
	);
}
