import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createMonitor, tag } from './monitor.mjs';

const monitor = createMonitor();
const root = fileURLToPath(new URL('../client/', import.meta.url));
const port = 5173;
let vite;
try {
  vite = await import('vite');
} catch (error) {
  if (!error.message.includes('native binding')) throw error;
}
if (vite) {
  const server = await vite.createServer({
    root, server: {open: true, port, strictPort: true},
    plugins: [{
      name: 'tally-dev-monitor',
      configureServer(dev) { dev.middlewares.use(monitor.middleware); },
      transformIndexHtml(html) { return html.replace('</head>', tag + '</head>'); }
    }]
  });
  await server.listen();
  monitor.start(server.httpServer);
  server.printUrls();
} else {
  // Static pages use classic scripts. They can run without a native bundler.
  const express = createRequire(new URL('../server/package.json', import.meta.url))('express');
  const app = express();
  app.use(monitor.middleware);
  app.get(/^\/(?:[a-z-]+\.html)?$/, async (req, res, next) => {
    try {
      const html = await readFile(root + (req.path.slice(1) || 'index.html'), 'utf8');
      res.set('Cache-Control', 'no-store').send(html.replace('</head>', tag + '</head>'));
    } catch (err) {
      if (err.code === 'ENOENT') return next();
      next(err);
    }
  });
  for (const dir of ['js', 'css']) app.use('/' + dir, express.static(root + dir));
  const server = app.listen(port, 'localhost', error => {
    if (error) throw error;
    console.warn('[Tally] Native Vite binding unavailable. Static mode without hot reload at http://localhost:5173');
    monitor.start(server);
  });
}
