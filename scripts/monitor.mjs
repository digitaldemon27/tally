import { readFileSync, readdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

const client = new URL('../client/', import.meta.url);
const pages = readdirSync(client).filter(file => file.endsWith('.html'));
const script = readFileSync(new URL('./observe.js', import.meta.url));
const metrics = ['load', 'paint', 'api', 'apiFailure', 'error', 'overflow', 'longTask'];
export const tag = '<script src="/__tally/observe.js"></script>';

export function createMonitor() {
  const report = { api: null, pages: {} };
  let lastCheck = 0;
  async function check() {
    const start = performance.now();
    if (lastCheck && start - lastCheck < 10000) return;
    lastCheck = start;
    let up = false;
    try {
      const response = await fetch('http://localhost:4000/health', {
        signal: AbortSignal.timeout(4000), redirect: 'error'
      });
      up = response.ok && (await response.json()).status === 'UP';
    } catch { /* API still starting or offline */ }
    if (report.api?.up !== up) console.log('[Tally] API ' + (up ? 'ready' : 'unavailable'));
    report.api = {up, ms: Math.round(performance.now() - start), checked: new Date()};
  }
  function start(server) {
    void check();
    const timer = setInterval(check, 15000);
    timer.unref();
    server.once('close', () => clearInterval(timer));
    console.log('[Tally] Performance summary at /__tally/status');
  }
  function middleware(req, res, next) {
    if (!req.url.startsWith('/__tally/')) return next();
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/__tally/status' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(report, null, 2));
    }
    if (req.url === '/__tally/observe.js' && req.method === 'GET') {
      res.setHeader('Content-Type', 'text/javascript');
      return res.end(script);
    }
    const match = /^\/__tally\/sample\/([a-z-]+\.html)\/([A-Za-z]+)\/(\d{1,7})$/.exec(req.url);
    if (match && req.method === 'POST' && pages.includes(match[1]) && metrics.includes(match[2])
        && req.headers['x-tally-monitor'] === '1') {
      const [,page,key,value] = match;
      const entry = report.pages[page] ??= {};
      const data = entry[key] ??= {count: 0, max: 0};
      data.count++;
      data.last = Number(value);
      data.max = Math.max(data.max, data.last);
      data.at = new Date();
      if (['apiFailure','overflow','error'].includes(key) || (key === 'api' && data.last > 1500)) {
        console.warn('[Tally]', page, key, data.last);
      }
      res.writeHead(204);
      return res.end();
    }
    res.writeHead(404);
    res.end();
  }
  return {start, middleware};
}
