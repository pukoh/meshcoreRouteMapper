// Finds which country and state a coordinate lies in.

// The borders are simplified, so a node on the coast may fall just outside them. It then belongs to the nearest region within this many degrees.
const COAST_TOLERANCE = 0.5;

const boundsOf = polygons => {
	const box = [Infinity, Infinity, -Infinity, -Infinity];
	for (const [outer] of polygons) {
		for (const [lon, lat] of outer) {
			box[0] = Math.min(box[0], lon);
			box[1] = Math.min(box[1], lat);
			box[2] = Math.max(box[2], lon);
			box[3] = Math.max(box[3], lat);
		}
	}

	return box;
};

const inBox = ([west, south, east, north], lon, lat, margin = 0) =>
	lon >= west - margin && lon <= east + margin && lat >= south - margin && lat <= north + margin;

const inRing = (ring, lon, lat) => {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i];
		const [xj, yj] = ring[j];
		if (yi > lat !== yj > lat && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
	}

	return inside;
};

const inPolygon = ([outer, ...holes], lon, lat) => inRing(outer, lon, lat) && !holes.some(hole => inRing(hole, lon, lat));

const distanceToRing = (ring, lon, lat) => {
	const scale = Math.cos(lat * Math.PI / 180);
	let best = Infinity;
	for (let i = 1; i < ring.length; i++) {
		const ax = (ring[i - 1][0] - lon) * scale;
		const ay = ring[i - 1][1] - lat;
		const dx = (ring[i][0] - lon) * scale - ax;
		const dy = ring[i][1] - lat - ay;
		const length = dx * dx + dy * dy;
		const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
		best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
	}

	return best;
};

const createFinder = regions => {
	// By polygon, because the box of a whole country with far islands covers half the world.
	const parts = regions.flatMap(region => region.polygons.map(polygon => ({ region, polygon, box: boundsOf([polygon]) })));

	return (lon, lat) => {
		const inside = parts.find(({ polygon, box }) => inBox(box, lon, lat) && inPolygon(polygon, lon, lat));
		if (inside) return inside.region;

		let nearest = null;
		let best = COAST_TOLERANCE;
		for (const { region, polygon, box } of parts) {
			if (!inBox(box, lon, lat, COAST_TOLERANCE * 2)) continue;

			const distance = distanceToRing(polygon[0], lon, lat);
			if (distance < best) [best, nearest] = [distance, region];
		}

		return nearest;
	};
};

// Returns (lon, lat) => the code of the state, or of the country where there are no states, or '' for the open sea.
export const createLocator = ({ countries, states }) => {
	const findCountry = createFinder(countries);
	const stateFinders = new Map();
	for (const country of new Set(states.map(state => state.country))) {
		stateFinders.set(country, createFinder(states.filter(state => state.country === country)));
	}

	return (lon, lat) => {
		const country = findCountry(lon, lat);
		if (!country) return '';

		return stateFinders.get(country.code)?.(lon, lat)?.code ?? country.code;
	};
};
