# Development notes

A static page that plots a MeshCore route from node names or keys within a chosen region. No framework, bundler or server.

- `public/` is the site. `public/lib/route.js` holds the matching and routing logic without DOM, `public/app.js` the page.
- `scripts/fetch-nodes.mjs` writes `public/nodes.json` (not committed). The page cannot call `map.meshcore.io` itself: its CORS header allows only its own site.
- `scripts/locate.mjs` gives each node its region from `data/regions.json`, which `scripts/build-regions.mjs` makes from Natural Earth.
- `public/vendor/maplibre` is MapLibre GL JS 6.23.1, copied unchanged.
- Node names are written by strangers: put them on the page with `textContent`, never as HTML.
- `npm test` needs no network.
