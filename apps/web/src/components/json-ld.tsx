import { jsonLdText } from "@mocodb/game-data/seo";

/**
 * Structured data (schema.org JSON-LD) for search engines, in the page's
 * HTML. jsonLdText escapes "<" so a name can never close the script tag.
 */
export function JsonLd({ data }: { data: object }) {
	return (
		<script
			// biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD has to be raw text; jsonLdText escapes "<".
			dangerouslySetInnerHTML={{ __html: jsonLdText(data) }}
			type="application/ld+json"
		/>
	);
}
