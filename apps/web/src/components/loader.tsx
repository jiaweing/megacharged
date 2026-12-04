import { Loader2 } from "lucide-react";

export default function Loader() {
	return (
		<div className="flex h-full flex-1 items-center justify-center py-16">
			<span className="flex size-14 -rotate-6 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-[0_5px_0_var(--primary-lip)]">
				<Loader2 className="size-7 animate-spin stroke-[3]" />
				<span className="sr-only">Loading</span>
			</span>
		</div>
	);
}
