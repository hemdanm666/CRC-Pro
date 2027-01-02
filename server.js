/* Minimal zero-dependency HTTP static server for Cloud Run deployment of MA PRO Cloud */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

const BLOCKED_FILES = new Set(['server.js', 'package.json', 'firestore.rules', 'firebase-blueprint.json', '.firebaserc', '.gcloudignore']);

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('ok');
  }

  let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const safePath = path.normalize(path.join(ROOT, rel));
  if (!safePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  const baseName = path.basename(safePath);
  if (BLOCKED_FILES.has(baseName) || rel.startsWith('scripts/') || baseName.startsWith('.')) {
    res.writeHead(404);
    return res.end('Not found');
  }

  fs.stat(safePath, (err, stats) => {
    const target = (!err && stats.isFile()) ? safePath : path.join(ROOT, 'index.html');
    const ext = path.extname(target).toLowerCase();
    const isCode = ['.html', '.js', '.css', '.json'].includes(ext);
    fs.readFile(target, (readErr, data) => {
      if (readErr) {
        res.writeHead(404);
        return res.end('Not found');
      }
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': isCode ? 'no-store, max-age=0' : 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
      });
      res.end(data);
    });
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`MA PRO Cloud listening on port ${PORT}`);
});
