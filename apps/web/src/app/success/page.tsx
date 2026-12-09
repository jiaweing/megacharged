import { buttonVariants } from "@mocodb/ui/components/button";
import { Shards } from "@mocodb/ui/components/shards";
import { Tag } from "@mocodb/ui/components/tag";
import Link from "next/link";
import { redirect } from "next/navigation";

import { BILLING_ENABLED } from "@/lib/billing";

export default async function SuccessPage({
	searchParams,
}: {
	searchParams: Promise<{ checkout_id: string }>;
}) {
	if (!BILLING_ENABLED) {
		redirect("/dashboard");
	}
	const { checkout_id } = await searchParams;

	return (
		<div className="moco-band flex flex-1 items-start justify-center overflow-hidden px-4 pt-10 pb-28 md:pt-16 md:pb-40">
			<Shards />
			<div className="relative flex w-full max-w-md flex-col items-center gap-5 rounded-3xl bg-card p-6 text-center text-card-foreground shadow-[0_8px_0_rgb(0_0_0/0.35)] md:p-8">
				<Tag tone="orange">Payment</Tag>
				<h1 className="text-4xl md:text-5xl">Payment successful!</h1>
				<p className="font-medium text-base/snug text-muted-foreground">
					Thank you for backing Megacharged. Your plan is active.
				</p>
				{checkout_id ? (
					<p className="w-full break-all rounded-xl bg-muted px-4 py-3 font-semibold text-sm">
						Checkout ID: {checkout_id}
					</p>
				) : null}
				<Link
					className={buttonVariants({ size: "lg", variant: "cta" })}
					href="/dashboard"
				>
					Go to dashboard
				</Link>
			</div>
			<div className="moco-slash" />
		</div>
	);
}
