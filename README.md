# MeshCore Route Mapper

Plots a MeshCore route on a map from node names or keys. Choose a region first, so that names used in several places around the world lead to the right nodes.

A fork of [meshcore-profiles/map](https://github.com/meshcore-profiles/map), cut down to its "Route by node names or keys" tool.

## How it works

- **Region:** the whole world, a continent, a country, or a state (Australia, Brazil, Canada, China, India, Indonesia, Russia, South Africa and the US). Only nodes there are used.
- **Nodes:** names, or the start of a public key (2 characters or more), separated by commas, `>` or new lines. An exact name wins over a key. Text that reads as a key (an even number of the characters 0-9 and a-f, like `ABBA`) is not looked for inside other names; anything else may be a part of a name.
- **Several matches:** the page picks the combination that makes the shortest route, and lists the others so you can choose. This is a guess, since packets do not always take the shortest way.
- **Links:** "Copy link" shares the route together with its region.

Borders are simplified, so a node within a few kilometers of one may count to the wrong side. Choose the country instead of the state for a route near a state border.

## Run it

Needs Node.js 22 or later.

```bash
npm install
npm run nodes   # downloads the node list
npm start       # http://127.0.0.1:8080
```

## Publish it

`.github/workflows/pages.yml` publishes the page to GitHub Pages and refreshes the node list every 6 hours. To turn it on, set **Settings > Pages > Source** to **GitHub Actions** and enable workflows in the **Actions** tab. GitHub stops scheduled workflows after 60 days without a commit; enable it again there.

## Credits

Nodes: [map.meshcore.io](https://map.meshcore.io). Map: [OpenFreeMap](https://openfreemap.org), © OpenMapTiles, data from OpenStreetMap. Borders: [Natural Earth](https://www.naturalearthdata.com). Map library: [MapLibre GL JS](https://maplibre.org). Code under the MIT license, see [LICENSE](LICENSE).
