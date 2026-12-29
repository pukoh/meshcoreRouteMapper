// Rebuilds data/regions.json from Natural Earth (public domain). Only needed when borders should change.
// Usage: node scripts/build-regions.mjs <ne_50m_admin_0_countries.geojson> <ne_50m_admin_1_states_provinces.geojson>
import { readFileSync, writeFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(path, 'utf8')).features;
const round = value => Math.round(value * 1000) / 1000;
const polygons = ({ type, coordinates }) => (type === 'Polygon' ? [coordinates] : coordinates)
	.map(rings => rings.map(ring => ring.map(([lon, lat]) => [round(lon), round(lat)])));

const [countriesPath, statesPath] = process.argv.slice(2);

// Some territories stand apart under the code of their country (Ashmore and Cartier Islands are AU too). They belong to the part with the most people.
const byCode = new Map();
for (const { properties: p, geometry } of read(countriesPath).sort((a, b) => b.properties.POP_EST - a.properties.POP_EST)) {
	const code = p.ISO_A2_EH === '-99' ? p.ADM0_A3 : p.ISO_A2_EH;
	const country = byCode.get(code);
	if (country) country.polygons.push(...polygons(geometry));
	else byCode.set(code, { code, name: p.NAME_LONG, continent: p.CONTINENT, polygons: polygons(geometry) });
}
const countries = [...byCode.values()];

// Natural Earth marks codes it made up with a "~".
const states = read(statesPath).map(({ properties: p, geometry }) => ({
	code: p.iso_3166_2.replace('~', ''),
	name: p.name,
	country: p.iso_a2,
	polygons: polygons(geometry),
}));

writeFileSync(new URL('../data/regions.json', import.meta.url), JSON.stringify({ countries, states }));
console.log(`${countries.length} countries, ${states.length} states`);
