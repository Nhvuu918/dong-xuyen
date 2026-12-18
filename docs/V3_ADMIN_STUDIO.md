# Đông Xuyên Studio — V3 Admin Contract

Two equal Admin seats. Admin-only server actions and RPCs are the only write path for global content, media metadata, and publication. Do not expose service-role credentials to the browser.

## Current editable homepage content

- Vietnamese and Chinese brand names
- Slogan, quote, eyebrow, discover CTA, section heading, footer
- Homepage section title and description (up to 12)
- Logo, hero image, background image, brand avatar
- Default palette, default font, default color mode

## Media Library

Route: `/studio/media`.

Bucket: `dx-site-media` (public read; server-only upload using service role).
Allowed: JPEG, PNG, WebP; max 8 MiB per file. No SVG uploads. Storage paths are generated server-side as `{admin-user-uuid}/{random-uuid}.{jpg|png|webp}`. Asset registry is in `dx_private.media_assets`, inaccessible through direct client table grants.

Archive is soft archive and is blocked while an asset is referenced by the currently published homepage or any Admin draft. Physical object deletion/garbage collection is intentionally not implemented in this release.

## Draft and publication behavior

Drafts remain per Admin and server-persisted. Publication is revision-checked. A stale draft must not overwrite newer published content. Successful publication consumes only the publishing Admin's own draft.

## Still outside current scope

Full multi-page CMS, reusable navigation/menu editor, user-owned profile avatar upload, image crop/resize pipeline, permanent object deletion, audit UI, approval workflows, and all moderation/account/game/commerce administration.
