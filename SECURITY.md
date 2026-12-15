# Security

Megacharged is an unofficial mo.co fan database, live at https://mc.jiaweing.com.
It has no sign-in, no accounts and no payments, and it stores no personal data
about visitors.

## Supported versions

Only the live site and the `main` branch of this repo get security fixes. Older
commits and tags are not patched.

## Report a problem

Please report security problems privately, not in a public issue:

1. Open https://github.com/jiaweing/megacharged/security/advisories/new
   (GitHub's private vulnerability reporting).
2. Say what is affected (a page, an API route or a file in this repo), how to
   reproduce it, and what an attacker could do with it.

You should hear back within 7 days. Fixes ship to the live site as soon as the
checks pass, and the advisory is published after the fix is live.

## In scope

- The site at mc.jiaweing.com and its API.
- The code, build scripts and GitHub Actions workflows in this repo.

## Out of scope

- The mo.co game itself and Supercell's services. Report those to Supercell.
- Denial-of-service or load testing against the live site.
- Reports that only come from automated scanners, with no working example.
