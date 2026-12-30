// Turning route text into nodes. No DOM here, so it runs in the tests too.

export const KEY_LENGTH = 16;
// Repeaters and room servers pass packets on; clients and sensors do not.
const FORWARDING_TYPES = [2, 3];
// More nodes than this for one entry say nothing about which is meant.
export const MAX_CANDIDATES = 600;
// Longer hops are possible over LoRa but rare, so they are pointed out.
export const LONG_HOP_METERS = 250000;
const SAME_NODE_COST = 1e9;
// A node that has gone quiet is chosen only if it saves more than this much of the way: people often set a node up again under the same name.
const QUIET_DAYS = 30;
const QUIET_COST = 20000;

const EARTH_RADIUS = 6371000;
const toRad = deg => deg * Math.PI / 180;

export const distance = (a, b) => {
	const h = Math.sin(toRad(b.lat - a.lat) / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lon - a.lon) / 2) ** 2;

	return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
};

export const readNodes = rows => rows.map(([key, name, type, lat, lon, seenDay, region]) =>
	({ key, name, lower: name.toLowerCase(), type, lat, lon, seenDay, region, country: region.split('-')[0] }));

const SEPARATOR = /->|→|[\n,>]/;

export const splitTokens = text => text.split(SEPARATOR).map(token => token.trim()).filter(Boolean);

// region: '' for the world, 'c:Oceania' for a continent, 'AU' for a country, 'AU-QLD' for a state.
export const nodesInRegion = (nodes, region, regions) => {
	if (!region) return nodes;
	if (region.startsWith('c:')) {
		const continent = region.slice(2);
		return nodes.filter(node => regions[node.country]?.continent === continent);
	}
	if (region.includes('-')) return nodes.filter(node => node.region === region);

	return nodes.filter(node => node.country === region);
};

// Whole bytes in hex ("abba"), as paths in MeshCore are written with 1, 2 or 3 bytes per hop.
export const isKeyToken = token => (/^(?:[0-9a-f]{2}){1,32}$/i).test(token.trim());

// Every node an entry may mean: those with exactly that name, else for a key those that start with it (repeaters and room servers first),
// and for other text those whose name contains it. A key is never looked for inside names: "abba" is not "Cabbage Repeater".
// The most recently heard come first.
export const findCandidates = (token, nodes) => {
	const lower = token.trim().toLowerCase();
	if (!lower) return [];

	let found = nodes.filter(node => node.lower === lower);
	if (!found.length && isKeyToken(lower)) {
		const prefix = lower.slice(0, KEY_LENGTH);
		const byKey = nodes.filter(node => node.key.startsWith(prefix));
		const forwarding = byKey.filter(node => FORWARDING_TYPES.includes(node.type));
		found = forwarding.length ? forwarding : byKey;
	} else if (!found.length) found = nodes.filter(node => node.lower.includes(lower));

	return found.sort((a, b) => b.seenDay - a.seenDay);
};

// Picks one candidate per hop so that the whole route is as short as possible. hops: non-empty lists of candidates.
export const pickShortest = (hops, today = Math.floor(Date.now() / 86400000)) => {
	if (!hops.length) return [];

	const ownCost = node => today - node.seenDay > QUIET_DAYS ? QUIET_COST : 0;
	let costs = hops[0].map(ownCost);
	const previous = [];
	for (let i = 1; i < hops.length; i++) {
		const from = [];
		costs = hops[i].map((node, j) => {
			let best = Infinity;
			hops[i - 1].forEach((other, k) => {
				// A packet does not hop from a node to itself.
				const cost = costs[k] + (other === node ? SAME_NODE_COST : distance(other, node));
				if (cost < best) [best, from[j]] = [cost, k];
			});
			return best + ownCost(node);
		});
		previous.push(from);
	}

	let index = costs.indexOf(Math.min(...costs));
	const picked = [hops.at(-1)[index]];
	for (let i = previous.length - 1; i >= 0; i--) {
		index = previous[i][index];
		picked.unshift(hops[i][index]);
	}

	return picked;
};

// Returns { hops, total }. A hop is { token, status, node, candidates, meters } with status 'found', 'missing' or 'vague';
// meters is the distance from the hop found before it.
export const buildRoute = (text, nodes) => {
	const hops = splitTokens(text).map(token => {
		const candidates = findCandidates(token, nodes);
		const status = !candidates.length ? 'missing' : candidates.length > MAX_CANDIDATES ? 'vague' : 'found';

		return { token, status, candidates, node: null, meters: null };
	});

	const found = hops.filter(hop => hop.status === 'found');
	pickShortest(found.map(hop => hop.candidates)).forEach((node, i) => {
		found[i].node = node;
		if (i) found[i].meters = distance(found[i - 1].node, node);
	});

	return { hops, total: found.reduce((sum, hop) => sum + (hop.meters ?? 0), 0) };
};

// How a chosen node is written into the route: its name while that means only this node, else the start of its key.
export const tokenFor = (node, nodes) => {
	const clear = splitTokens(node.name).length === 1 && splitTokens(node.name)[0] === node.name && findCandidates(node.name, nodes).length === 1;

	return clear ? node.name : node.key.slice(0, 12);
};

export const replaceToken = (text, index, token) => splitTokens(text).with(index, token).join(', ');

export const lastToken = text => text.split(SEPARATOR).at(-1).trim();

export const replaceLastToken = (text, token) => [...splitTokens(text).slice(0, lastToken(text) ? -1 : undefined), token].join(', ');

// The nodes offered while typing, names that start with the text first.
export const suggest = (query, nodes, limit = 8) => {
	const lower = query.toLowerCase();
	if (lower.length < 2) return [];

	const rank = node => node.lower.startsWith(lower) ? 0 : node.lower.includes(lower) ? 1 : 2;

	return nodes
		.filter(node => node.lower.includes(lower) || node.key.startsWith(lower.slice(0, KEY_LENGTH)))
		.map(node => ({ node, rank: rank(node) }))
		.sort((a, b) => a.rank - b.rank || b.node.seenDay - a.node.seenDay)
		.slice(0, limit)
		.map(({ node }) => node);
};

export const formatDistance = meters => meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(meters < 100000 ? 1 : 0)} km`;
