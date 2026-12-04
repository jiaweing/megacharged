import { Shards } from "@mocodb/ui/components/shards";
import { Tag } from "@mocodb/ui/components/tag";
import type * as React from "react";

/** The white form card used by sign in and sign up, on a navy band. */
export function AuthPanel({ children }: { children: React.ReactNode }) {
	return (
		<div className="moco-band flex flex-1 items-start justify-center overflow-hidden px-4 pt-10 pb-28 md:pt-16 md:pb-40">
			<Shards />
			<div className="relative w-full max-w-md rounded-3xl bg-card p-6 text-card-foreground shadow-[0_8px_0_rgb(0_0_0/0.35)] md:p-8">
				{children}
			</div>
			<div className="moco-slash" />
		</div>
	);
}

export function AuthTitle({ children }: { children: React.ReactNode }) {
	return (
		<div className="mb-7 flex flex-col items-center gap-3 text-center">
			<Tag tone="violet">Hunter login</Tag>
			<h1 className="text-4xl md:text-5xl">{children}</h1>
		</div>
	);
}
