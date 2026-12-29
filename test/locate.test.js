import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createLocator } from '../scripts/locate.mjs';

const regions = JSON.parse(readFileSync(new URL('../data/regions.json', import.meta.url), 'utf8'));
const locate = createLocator(regions);

test('places lie in the right state or country', () => {
	const places = {
		'AU-QLD': [153.02, -27.47], 'AU-NSW': [151.21, -33.87], 'AU-ACT': [149.13, -35.28], 'AU-TAS': [147.33, -42.88],
		'US-CA': [-122.42, 37.77], DE: [13.4, 52.52], NZ: [174.78, -41.29], FR: [2.35, 48.86], NO: [10.75, 59.91],
	};
	for (const [code, [lon, lat]] of Object.entries(places)) assert.equal(locate(lon, lat), code);
});

test('a node just off the simplified coast still has a region, the open sea has none', () => {
	assert.equal(locate(153.62, -28.64), 'AU-NSW');
	assert.equal(locate(-30, 0), '');
});

test('every region has a code of its own and the name of the country, not of a territory', () => {
	const codes = [...regions.countries, ...regions.states].map(region => region.code);
	assert.equal(new Set(codes).size, codes.length);
	assert.equal(regions.countries.find(country => country.code === 'AU').name, 'Australia');
});
