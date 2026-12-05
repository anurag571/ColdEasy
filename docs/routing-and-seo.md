# Routing and SEO

Public pages use real paths (`/products/coldeasy-box`). Admin stays on the hash at the site root (`/#/admin`, `/#/admin/leads?ref=...`, `/#/admin/settings/alerts`). A path such as `/admin/leads?ref=...` is rewritten to that hash before the staff page stores the return link.

`npm run build` runs Vite, then `scripts/generate-static-routes.ts`. That script copies `dist/index.html` to `dist/<path>/index.html` and injects the route's title, description, canonical, Open Graph, Twitter tags, robots, and JSON-LD. The page body is still rendered by React.

## Vercel

`vercel.json` rewrites unknown paths to `/index.html` and turns trailing slashes off. Vercel serves a real file, including `dist/<route>/index.html`, before that rewrite. Generated pages and images under the same folder both win. Check a preview by viewing source on `/products/coldeasy-box` (the product title is in the HTML) and opening an image such as `/products/coldeasy-box/studio-front.jpg`.

## Cloudflare Pages

Cloudflare Pages falls back to `index.html` for unknown paths only while the build has no top-level `404.html`. Do not add `404.html`. That file turns off the fallback and breaks a direct visit to a path that was not generated.

Product images already live at `public/products/<slug>/`. The generator writes `dist/products/<slug>/index.html` beside them. It stops if that `index.html` is already in `dist/` from something else.
