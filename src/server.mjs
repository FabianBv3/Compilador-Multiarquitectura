import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, extname, sep } from 'node:path';
import { compileC, CompileError, TARGETS } from './compiler.mjs';
import { generateRom } from './rom.mjs';
import { compileCToRom } from './elf-rom.mjs';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3001);
const MAX_BODY = 80 * 1024;
const COMPILATION_ENABLED =
  process.env.COMPILATION_ENABLED === 'true' ||
  (process.env.COMPILATION_ENABLED !== 'false' &&
   process.env.NODE_ENV !== 'production');

const MAX_ACTIVE_COMPILATIONS = 1;
const MAX_COMPILATIONS_PER_MINUTE = 12;
let activeCompilations = 0;
let compilationTimes = [];

const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const STATIC_TYPES = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml' };
async function serveStatic(pathname, res) {
  const relative = pathname === '/' ? '/index.html' : pathname;
  const filename = resolve(PUBLIC_DIR, '.' + relative);
  if (filename !== PUBLIC_DIR && !filename.startsWith(PUBLIC_DIR + sep)) return false;
  const type = STATIC_TYPES[extname(filename)];
  if (!type) return false;
  try { const data = await readFile(filename); res.writeHead(200, { 'Content-Type': type, 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'Content-Security-Policy':"default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" }); res.end(data); return true; } catch { return false; }
}
const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'"
};

function send(res, status, payload) {
  res.writeHead(status, HEADERS);
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  // Comparamos la ruta, no la URL completa: acepta parámetros ?utm_source=...
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  if (req.method === 'GET' && !pathname.startsWith('/api/')) {
    if (await serveStatic(pathname,res)) return;
    send(res,404,{ok:false,error:{code:'NOT_FOUND',message:'Archivo no encontrado.'}});
    return;
  }
  if (req.method === 'GET' && pathname === '/api/health') {
    send(res, 200, { ok: true, status: 'running', architectures: Object.keys(TARGETS) });
    return;
  }
  if (req.method !== 'POST' || !['/api/compile', '/api/rom', '/api/rom/from-c'].includes(pathname)) {
    send(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Ruta no encontrada.' } });
    return;
  }
  if (!COMPILATION_ENABLED) {
    send(res, 503, {
      ok: false,
      error: {
        code: 'COMPILATION_DISABLED',
        message: 'La compilación está temporalmente deshabilitada en esta vista previa.'
      }
    });
    return;
  }
  if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) {
    send(res, 415, { ok: false, error: { code: 'CONTENT_TYPE', message: 'Usa Content-Type: application/json.' } });
    return;
  }
  const now = Date.now();
  compilationTimes = compilationTimes.filter(t => now - t < 60_000);
  if (compilationTimes.length >= MAX_COMPILATIONS_PER_MINUTE) {
    send(res, 429, { ok: false, error: {
      code: 'RATE_LIMIT', message: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.'
    } });
    return;
  }
  if (activeCompilations >= MAX_ACTIVE_COMPILATIONS) {
    send(res, 503, { ok: false, error: {
      code: 'SERVER_BUSY', message: 'El compilador está ocupado. Intenta nuevamente.'
    } });
    return;
  }
  compilationTimes.push(now);
  activeCompilations++;
  let data = '';
  let total = 0;
  try {
    for await (const part of req) {
      total += part.length;
      if (total > MAX_BODY) throw new CompileError('Solicitud demasiado grande.', 413, 'BODY_TOO_LARGE');
      data += part.toString('utf8');
    }
    let payload;
    try { payload = JSON.parse(data); }
    catch { throw new CompileError('JSON incorrecto.', 400, 'INVALID_JSON'); }
    send(res, 200, pathname === '/api/rom' ? generateRom(payload) : pathname === '/api/rom/from-c' ? await compileCToRom(payload) : await compileC(payload));
  } catch (err) {
    const known = err instanceof CompileError;
    if (!known) console.error('Error inesperado del backend:', err);
    send(res, known ? err.status : 500, { ok: false, error: { code: known ? err.code : 'INTERNAL_ERROR', message: known ? err.message : 'Ocurrió un error interno.' } });
  } finally {
    activeCompilations--;
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Compilador web: http://${HOST}:${PORT}`);
  console.log('POST /api/compile | POST /api/rom | POST /api/rom/from-c | GET /api/health');
});
