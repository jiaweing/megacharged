import { Button } from "@mocodb/ui/components/button";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerGroup,
	DropDrawerItem,
	DropDrawerLabel,
	DropDrawerSeparator,
	DropDrawerTrigger,
} from "@mocodb/ui/components/drop-drawer";
import { Skeleton } from "@mocodb/ui/components/skeleton";
import { useRouter } from "next/navigation";

import { SignInLink } from "@/components/sign-in-link";
import { authClient } from "@/lib/auth-client";

export default function UserMenu() {
	const router = useRouter();
	const { data: session, isPending } = authClient.useSession();

	if (isPending) {
		return <Skeleton className="h-8 w-24 bg-white/15" />;
	}

	if (!session) {
		return <SignInLink />;
	}

	return (
		<DropDrawer>
			<DropDrawerTrigger
				render={
					<Button className="max-w-40 truncate" size="sm" variant="secondary" />
				}
			>
				{session.user.name}
			</DropDrawerTrigger>
			<DropDrawerContent align="end" className="min-w-56" title="My Account">
				<DropDrawerGroup>
					<DropDrawerLabel>
						My Account
						<span className="block truncate font-normal font-sans text-muted-foreground normal-case tracking-normal">
							{session.user.email}
						</span>
					</DropDrawerLabel>
					<DropDrawerSeparator />
					<DropDrawerItem onClick={() => router.push("/dashboard")}>
						Profile
					</DropDrawerItem>
					<DropDrawerItem
						onClick={() => {
							authClient.signOut({
								fetchOptions: {
									onSuccess: () => {
										router.push("/");
									},
								},
							});
						}}
						variant="destructive"
					>
						Sign Out
					</DropDrawerItem>
				</DropDrawerGroup>
			</DropDrawerContent>
		</DropDrawer>
	);
}
