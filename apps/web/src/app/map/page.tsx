import { redirect } from "next/navigation";

/** The map lives on the home page now; old links to /map land there. */
export default function MapPage(): never {
	redirect("/");
}
