// Downloads the public MeshCore node list and writes the part the page needs to public/nodes.json, each node with its region.
// The page cannot ask map.meshcore.io itself, because that API answers browsers of other sites with a CORS error.
import { readFileSync, writeFileSync } from 'node:fs';
import { unpack } from 'msgpackr';
import { createLocator } from './locate.mjs';

const SOURCE = 'https://map.meshcore.io/api/v1/nodes?binary=1&short=1';
// 8 of the 32 bytes of a key tell all nodes apart and keep the file small.
const KEY_BYTES = 8;
const MIN_NODES = 1000;
const MS_PER_DAY = 86400000;

const response = await fetch(SOURCE, { signal: AbortSignal.timeout(120000) });
if (!response.ok) throw new Error(`The node list answered with ${response.status}`);
const raw = unpack(new Uint8Array(await response.arrayBuffer()));
// Better to keep the last good list online than to publish an empty map.
if (!Array.isArray(raw) || raw.length < MIN_NODES) throw new Error('The node list looks incomplete');

const { countries, states } = JSON.parse(readFileSync(new URL('../data/regions.json', import.meta.url), 'utf8'));
const locate = createLocator({ countries, states });

const nodes = [];
for (const { pk, n, t, lat, lon, la, ud } of raw) {
	const name = n?.trim();
	if (!name || !pk || !Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) continue;

	const seen = Math.max(new Date(la ?? 0).getTime() || 0, new Date(ud ?? 0).getTime() || 0);
	nodes.push([Buffer.from(pk.subarray(0, KEY_BYTES)).toString('hex'), name, t, Number(lat.toFixed(5)), Number(lon.toFixed(5)), Math.floor(seen / MS_PER_DAY), locate(lon, lat)]);
}

const used = new Set(nodes.flatMap(node => [node[6], node[6].split('-')[0]]));
const regions = {};
for (const { code, name, continent } of countries) if (used.has(code)) regions[code] = { name, continent };
for (const { code, name, country } of states) if (used.has(code)) regions[code] = { name, country };

writeFileSync(new URL('../public/nodes.json', import.meta.url), JSON.stringify({ updated: new Date().toISOString(), regions, nodes }));
console.log(`${nodes.length} nodes, ${nodes.filter(node => !node[6]).length} of them in no region`);
