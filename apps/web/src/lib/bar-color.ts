/**
 * The ground of the top bar, for the two places that cannot read a CSS
 * variable: the browser's own bar (the viewport tag in app/layout.tsx) and
 * the installed app's (app/manifest.ts). The value is the --moco-night token
 * of packages/ui/src/styles/tokens.css, the colour the top bar is drawn in;
 * bar-color.test.ts keeps the two the same.
 */
export const BAR_COLOR = "#0d0e10";
