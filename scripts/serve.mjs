// Serves public/ on this computer for trying the page out.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../public', import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
	try {
		const { pathname } = new URL(req.url, 'http://localhost');
		const path = normalize(join(ROOT, decodeURIComponent(pathname.endsWith('/') ? `${pathname}index.html` : pathname)));
		if (!path.startsWith(ROOT + sep)) throw new Error('Outside public/');

		const body = await readFile(path);
		res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
	} catch {
		res.writeHead(404).end('Not found');
	}
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`));
