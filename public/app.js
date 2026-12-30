import { LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, Popup } from './vendor/maplibre/maplibre-gl.mjs';
import { buildRoute, formatDistance, isKeyToken, lastToken, LONG_HOP_METERS, nodesInRegion, readNodes, replaceLastToken, replaceToken, splitTokens, suggest, tokenFor } from './lib/route.js';

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const REGION_KEY = 'routeMapperRegion';
const TYPE_NAMES = { 1: 'Client', 2: 'Repeater', 3: 'Room server', 4: 'Sensor' };
const MS_PER_DAY = 86400000;
const EMPTY = { type: 'FeatureCollection', features: [] };

const el = id => document.getElementById(id);
const form = el('form');
const regionSelect = el('region');
const input = el('route');
const suggestions = el('suggestions');
const message = el('message');
const hopList = el('hops');
const share = el('share');

let regions = {};
let allNodes = [];
let nodes = [];
let marks = [];
let line = EMPTY;

const make = (tag, className, text) => {
	const element = document.createElement(tag);
	if (className) element.className = className;
	if (text !== undefined) element.textContent = text;

	return element;
};

// Storage is blocked in some private windows; the page works without it.
const readRegion = () => { try { return localStorage.getItem(REGION_KEY); } catch { return null; } };
const saveRegion = value => { try { localStorage.setItem(REGION_KEY, value); } catch { /* not remembered */ } };

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let map = null;
try {
	map = new MapLibreMap({ container: 'map', style: MAP_STYLE, center: [10, 15], zoom: 1, attributionControl: { compact: false } });
	map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
	map.on('load', () => {
		map.addSource('route', { type: 'geojson', data: line });
		map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#0b6e4f', 'line-width': 4 } });
	});
} catch {
	el('map').textContent = 'The map needs WebGL, which this browser does not provide. The route is still listed.';
}

const regionName = code => {
	const region = regions[code];
	if (!region) return code || 'Unknown place';

	return region.country ? `${region.name}, ${regions[region.country]?.name ?? region.country}` : region.name;
};

const selectedRegionName = () => {
	const { value } = regionSelect;
	if (!value) return 'the whole world';

	return value.startsWith('c:') ? value.slice(2) : regionName(value);
};

const lastHeard = node => {
	const days = Math.floor(Date.now() / MS_PER_DAY) - node.seenDay;
	if (days <= 0) return 'heard today';

	return `heard ${days} ${days === 1 ? 'day' : 'days'} ago`;
};

// Keys are shown as long as they were typed, and with 2 bytes elsewhere.
const describe = (node, keyLength = 4) => `${TYPE_NAMES[node.type] ?? 'Node'} ${node.key.slice(0, keyLength).toUpperCase()}, ${regionName(node.region)}, ${lastHeard(node)}`;

const fillRegions = () => {
	const count = {};
	const add = code => { count[code] = (count[code] ?? 0) + 1; };
	for (const node of allNodes) {
		if (!node.region) continue;
		add(node.country);
		if (node.region !== node.country) add(node.region);
		add(`c:${regions[node.country].continent}`);
	}

	const option = (value, label) => new Option(`${label} (${count[value].toLocaleString()})`, value);
	const byName = (a, b) => regions[a].name.localeCompare(regions[b].name);
	const group = (label, options) => {
		const element = make('optgroup');
		element.label = label;
		element.append(...options);
		return element;
	};
	const codes = Object.keys(count).filter(code => regions[code]);
	const countries = codes.filter(code => !regions[code].country).sort(byName);

	regionSelect.replaceChildren(
		new Option(`Whole world (${allNodes.length.toLocaleString()})`, ''),
		group('Continents', Object.keys(count).filter(code => code.startsWith('c:')).sort().map(code => option(code, code.slice(2)))),
		group('Countries', countries.map(code => option(code, regions[code].name))),
		...countries.flatMap(country => {
			const states = codes.filter(code => regions[code].country === country).sort(byName);
			return states.length ? [group(`${regions[country].name} by state`, states.map(code => option(code, regions[code].name)))] : [];
		})
	);
};

const hasRegion = value => [...regionSelect.options].some(option => option.value === value);

const useRegion = value => {
	regionSelect.value = value;
	nodes = nodesInRegion(allNodes, value, regions);
};

// The country of the browser's language ("en-AU"), for a first visit.
const guessRegion = () => {
	const country = navigator.language?.split('-').at(-1);

	return country?.length === 2 && country === country.toUpperCase() && hasRegion(country) ? country : '';
};

const showOnMap = hops => {
	for (const mark of marks) mark.remove();
	marks = [];
	const found = hops.filter(hop => hop.node);
	const points = found.map(({ node }) => [node.lon, node.lat]);
	line = points.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points } } : EMPTY;
	if (!map) return;

	map.getSource('route')?.setData(line);
	marks = found.map(hop => {
		const { node, number } = hop;
		const element = make('div', 'stop', number);
		const content = make('div');
		content.append(make('strong', 'name', node.name), make('span', 'detail', describe(node, keyLengthOf(hop))));
		const popup = new Popup({ offset: 16 }).setDOMContent(content);
		return new Marker({ element }).setLngLat([node.lon, node.lat]).setPopup(popup).addTo(map);
	});
	if (!points.length) return;

	const bounds = points.reduce((box, point) => box.extend(point), new LngLatBounds());
	map.fitBounds(bounds, { padding: 60, maxZoom: 13, animate: !reducedMotion.matches });
};

const keyLengthOf = hop => isKeyToken(hop.token) ? Math.min(12, Math.max(4, hop.token.length)) : 4;

const missingNote = hop => {
	if (hop.status === 'vague') return `${hop.candidates.length.toLocaleString()} nodes match. Type more of the name or key.`;

	const elsewhere = nodes === allNodes ? 0 : buildRoute(hop.token, allNodes).hops[0].candidates.length;
	const what = isKeyToken(hop.token) ? 'No node with this key' : 'Not found';
	return `${what} in ${selectedRegionName()}.${elsewhere ? ` ${elsewhere.toLocaleString()} ${elsewhere === 1 ? 'match' : 'matches'} elsewhere.` : ''}`;
};

const hopItem = (hop, index) => {
	const item = make('li');
	const row = make('div', 'hop');
	const body = make('div');
	row.append(make('span', 'number', hop.number), body);
	item.append(row);

	if (!hop.node) {
		item.className = 'failed';
		body.append(make('span', 'name', hop.token), make('p', 'note', missingNote(hop)));
		return item;
	}

	body.append(make('span', 'name', hop.node.name), make('span', 'detail', describe(hop.node, keyLengthOf(hop))));
	if (hop.meters !== null) row.append(make('span', 'meters', formatDistance(hop.meters)));
	if (hop.meters > LONG_HOP_METERS) body.append(make('p', 'note', 'Very long hop. This may be the wrong node, so check the region.'));

	if (hop.candidates.length > 1) {
		const select = make('select', 'others');
		select.setAttribute('aria-label', `Node for ${hop.token}`);
		select.append(...hop.candidates.map((node, i) => new Option(`${node.name}, ${describe(node, Math.max(6, keyLengthOf(hop)))}`, i, false, node === hop.node)));
		select.addEventListener('change', () => {
			// The key pins the choice, also in a copied link.
			input.value = replaceToken(input.value, index, hop.candidates[select.value].key);
			draw();
		});
		const label = make('span', 'detail', `${hop.candidates.length} nodes match. Shortest route chosen:`);
		body.append(label, select);
	}

	return item;
};

const updateLink = () => {
	const query = new URLSearchParams();
	const tokens = splitTokens(input.value);
	if (tokens.length) {
		query.set('route', tokens.join(','));
		query.set('region', regionSelect.value);
	}
	history.replaceState(null, '', query.size ? `?${query}` : location.pathname);
	share.hidden = !tokens.length;
};

const say = (text, isError = false) => {
	message.textContent = text;
	message.className = isError ? 'error' : '';
};

const draw = () => {
	const { hops, total } = buildRoute(input.value, nodes);
	hops.forEach((hop, i) => { hop.number = i + 1; });
	hopList.replaceChildren(...hops.map(hopItem));
	showOnMap(hops);
	updateLink();

	const found = hops.filter(hop => hop.node).length;
	if (!hops.length) say('');
	else if (found < hops.length) say(`${found} of ${hops.length} nodes found. ${found > 1 ? `The line skips the others: ${formatDistance(total)}.` : ''}`, true);
	else say(hops.length > 1 ? `Total length: ${formatDistance(total)}` : 'Add another node to draw a route.');
};

let offered = [];
let active = 0;

const hideSuggestions = () => { suggestions.hidden = true; };

const setActive = index => {
	active = (index + offered.length) % offered.length;
	[...suggestions.children].forEach((item, i) => item.setAttribute('aria-selected', i === active));
	suggestions.children[active].scrollIntoView({ block: 'nearest' });
};

const choose = node => {
	input.value = replaceLastToken(input.value, tokenFor(node, nodes));
	hideSuggestions();
	draw();
};

input.addEventListener('input', () => {
	offered = input.selectionEnd === input.value.length ? suggest(lastToken(input.value), nodes) : [];
	suggestions.replaceChildren(...offered.map(node => {
		const item = make('li');
		item.setAttribute('role', 'option');
		item.append(make('span', 'name', node.name), make('span', 'detail', describe(node)));
		return item;
	}));
	suggestions.hidden = !offered.length;
	// Nothing is preselected, so Enter keeps drawing what was typed.
	active = -1;
});

input.addEventListener('keydown', event => {
	const open = !suggestions.hidden;
	if (open && event.key === 'ArrowDown') setActive(active + 1);
	else if (open && event.key === 'ArrowUp') setActive(active < 0 ? -1 : active - 1);
	else if (open && event.key === 'Escape') hideSuggestions();
	else if (event.key === 'Enter' && !event.shiftKey) {
		if (open && active >= 0) choose(offered[active]);
		else form.requestSubmit(el('draw'));
	} else return;

	event.preventDefault();
});
input.addEventListener('blur', hideSuggestions);
// Keeps the focus in the field, or its blur would hide the list before the click arrives.
suggestions.addEventListener('mousedown', event => event.preventDefault());
suggestions.addEventListener('click', event => {
	const index = [...suggestions.children].indexOf(event.target.closest('li'));
	if (index >= 0) choose(offered[index]);
});

form.addEventListener('submit', event => {
	event.preventDefault();
	hideSuggestions();
	draw();
});

regionSelect.addEventListener('change', () => {
	useRegion(regionSelect.value);
	saveRegion(regionSelect.value);
	draw();
});

el('clear').addEventListener('click', () => {
	input.value = '';
	hideSuggestions();
	draw();
	input.focus();
});

share.addEventListener('click', async () => {
	try {
		await navigator.clipboard.writeText(location.href);
		share.textContent = 'Copied';
	} catch {
		share.textContent = 'Copy the address bar';
	}
	setTimeout(() => { share.textContent = 'Copy link'; }, 2000);
});

const start = async () => {
	const response = await fetch('nodes.json');
	if (!response.ok) throw new Error(`nodes.json answered with ${response.status}`);

	const data = await response.json();
	regions = data.regions;
	allNodes = readNodes(data.nodes);
	fillRegions();

	const query = new URLSearchParams(location.search);
	const wanted = [query.get('region'), query.has('route') ? null : readRegion()].find(value => value !== null && hasRegion(value));
	useRegion(wanted ?? guessRegion());
	regionSelect.disabled = false;
	el('draw').disabled = false;

	const source = make('a', '', 'map.meshcore.io');
	source.href = 'https://map.meshcore.io';
	el('updated').append('Nodes from ', source, `, updated ${new Date(data.updated).toLocaleString()}`);

	if (query.get('route')) input.value = query.get('route');
	if (input.value.trim()) draw();
};

start().catch(error => {
	console.error(error);
	regionSelect.replaceChildren(new Option('Nodes not loaded', ''));
	say('The node list could not be loaded. Reload the page to try again.', true);
});
