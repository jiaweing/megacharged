import { Shards } from "@mocodb/ui/components/shards";
import { Tag } from "@mocodb/ui/components/tag";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { BILLING_ENABLED } from "@/lib/billing";

import Dashboard from "./dashboard";

export default async function DashboardPage() {
	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect("/login");
	}

	const customerState = BILLING_ENABLED
		? (
				await authClient.customer.state({
					fetchOptions: {
						headers: await headers(),
					},
				})
			).data
		: null;

	return (
		<>
			<section className="moco-band overflow-hidden">
				<Shards />
				<div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-5 px-5 pt-12 pb-28 md:px-8 md:pt-16 md:pb-40">
					<Tag tone="mint">Hunter profile</Tag>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,5rem)] text-white">
						Welcome
						<span className="block break-words text-moco-cyan">
							{session.user.name}
						</span>
					</h1>
				</div>
				<div className="moco-slash" />
			</section>
			<section className="mx-auto w-full max-w-6xl px-5 pt-4 pb-20 md:px-8 md:pb-28">
				<Dashboard
					billingEnabled={BILLING_ENABLED}
					customerState={customerState}
					session={session}
				/>
			</section>
		</>
	);
}
