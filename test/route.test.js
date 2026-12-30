import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRoute, findCandidates, lastToken, nodesInRegion, pickShortest, readNodes, replaceLastToken, replaceToken, splitTokens, suggest, tokenFor } from '../public/lib/route.js';

const regions = {
	AU: { name: 'Australia', continent: 'Oceania' },
	'AU-QLD': { name: 'Queensland', country: 'AU' },
	'AU-VIC': { name: 'Victoria', country: 'AU' },
	NZ: { name: 'New Zealand', continent: 'Oceania' },
	DE: { name: 'Germany', continent: 'Europe' },
};

const nodes = readNodes([
	['aa00000000000001', 'Hilltop', 2, -27.5, 152.9, 100, 'AU-QLD'],
	['aa00000000000002', 'Hilltop', 2, 52.5, 13.4, 200, 'DE'],
	['aa00000000000003', 'Hilltop', 2, -37.8, 144.9, 150, 'AU-VIC'],
	['bb00000000000001', 'Brisbane River', 2, -27.4, 153.0, 100, 'AU-QLD'],
	['bb00000000000002', 'Pocket', 1, -27.4, 153.1, 300, 'AU-QLD'],
	['cc00000000000001', 'Berlin Mitte', 3, 52.52, 13.39, 100, 'DE'],
	['dd00000000000001', 'One, Two', 2, -41.3, 174.8, 100, 'NZ'],
]);
const keysOf = text => buildRoute(text, nodes).hops.map(hop => hop.node?.key);

test('commas, line breaks and arrows separate nodes', () => {
	assert.deepEqual(splitTokens('A, B > C -> D → E\nF,, '), ['A', 'B', 'C', 'D', 'E', 'F']);
});

test('a region keeps only its own nodes', () => {
	const count = region => nodesInRegion(nodes, region, regions).length;
	assert.deepEqual(['', 'c:Oceania', 'AU', 'AU-QLD', 'DE', 'FR'].map(count), [7, 5, 4, 3, 2, 0]);
});

test('a repeated name means the node that fits the rest of the route', () => {
	assert.deepEqual(keysOf('Hilltop, Brisbane River'), ['aa00000000000001', 'bb00000000000001']);
	assert.deepEqual(keysOf('Berlin Mitte > hilltop'), ['cc00000000000001', 'aa00000000000002']);
});

test('the region decides when the route alone does not', () => {
	const only = region => buildRoute('Hilltop', nodesInRegion(nodes, region, regions)).hops[0].node.key;
	assert.equal(only('AU-VIC'), 'aa00000000000003');
	assert.equal(only('AU-QLD'), 'aa00000000000001');
	assert.equal(buildRoute('Berlin Mitte', nodesInRegion(nodes, 'AU', regions)).hops[0].status, 'missing');
});

test('a key prefix prefers the nodes that forward packets, a full key still finds a client', () => {
	assert.deepEqual(findCandidates('BB', nodes).map(node => node.name), ['Brisbane River']);
	assert.equal(findCandidates(`bb00000000000002${'0'.repeat(48)}`, nodes)[0].name, 'Pocket');
});

test('a key is not looked for inside names, but an exact name and other text are', () => {
	const list = readNodes([
		['ce799a0000000000', 'Cabbage Repeater', 2, -23.3, 150.6, 100, 'AU-QLD'],
		['5500000000000000', 'Cafe', 2, -27, 152, 100, 'AU-QLD'],
	]);
	assert.deepEqual(findCandidates('ABBA', list), []);
	assert.equal(findCandidates('cafe', list)[0].name, 'Cafe');
	assert.equal(findCandidates('cabbage', list)[0].name, 'Cabbage Repeater');
	assert.equal(findCandidates('CE79', list)[0].name, 'Cabbage Repeater');
});

test('two hops in a row are never the same node when another one fits', () => {
	const [first, second] = keysOf('aa, aa');
	assert.notEqual(first, second);
});

test('a node gone quiet loses to a recent one nearby, but not to one far away', () => {
	const [start, old, near, far] = readNodes([
		['01', 'Start', 2, -27, 153, 1000, ''],
		['02', 'Twin', 2, -27.01, 153, 700, ''],
		['03', 'Twin', 2, -27.05, 153, 999, ''],
		['04', 'Twin', 2, 50, 10, 999, ''],
	]);
	assert.equal(pickShortest([[start], [old, near]], 1000)[1], near);
	assert.equal(pickShortest([[start], [old, far]], 1000)[1], old);
});

test('a missing node leaves a gap but not a wrong distance', () => {
	const { hops, total } = buildRoute('Hilltop, Nowhere, Brisbane River', nodes);
	assert.deepEqual(hops.map(hop => hop.status), ['found', 'missing', 'found']);
	assert.ok(total > 10000 && total < 20000);
	assert.equal(total, hops[2].meters);
});

test('a chosen node is written so that it leads back to it', () => {
	assert.equal(tokenFor(nodes[3], nodes), 'Brisbane River');
	assert.equal(tokenFor(nodes[0], nodes), 'aa0000000000');
	assert.equal(tokenFor(nodes[0], nodesInRegion(nodes, 'AU-QLD', regions)), 'Hilltop');
	assert.equal(tokenFor(nodes[6], nodes), 'dd0000000000');
});

test('only the entry being typed is completed', () => {
	assert.equal(lastToken('Alfa > bra'), 'bra');
	assert.equal(lastToken('Alfa, '), '');
	assert.equal(replaceLastToken('Alfa > bra', 'Bravo'), 'Alfa, Bravo');
	assert.equal(replaceLastToken('bra', 'Bravo'), 'Bravo');
	assert.equal(replaceToken('a, b, c', 1, 'X'), 'a, X, c');
	assert.deepEqual(suggest('hill', nodes).map(node => node.seenDay), [200, 150, 100]);
	assert.deepEqual(suggest('h', nodes), []);
});
