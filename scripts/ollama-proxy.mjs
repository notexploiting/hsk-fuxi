// Run on the Ollama Mac or on the dev machine with an existing tailnet endpoint.
import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { pipeline } from 'node:stream';

const appOrigin = new URL(process.env.FUXI_APP_ORIGIN ?? 'https://notexploiting.github.io').origin;
const port = 11435;
const remoteUrl = process.env.OLLAMA_UPSTREAM_URL;
const base = new URL(remoteUrl ?? 'http://127.0.0.1:11434');
if (remoteUrl !== undefined && (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash)) {
  throw new Error('OLLAMA_UPSTREAM_URL must be an HTTPS base URL without credentials, a query, or a fragment.');
}
base.pathname = base.pathname.replace(/\/+$/, '') + '/api/chat';
const sendToOllama = remoteUrl === undefined ? httpRequest : httpsRequest;

createServer((incoming, outgoing) => {
  if (incoming.url !== '/api/chat') {
    outgoing.writeHead(404).end();
    return;
  }
  if (incoming.headers.origin !== appOrigin) {
    outgoing.writeHead(403).end();
    return;
  }

  outgoing.setHeader('Access-Control-Allow-Origin', appOrigin);
  outgoing.setHeader('Vary', 'Origin');
  if (incoming.method === 'OPTIONS') {
    outgoing.setHeader('Access-Control-Allow-Methods', 'POST');
    outgoing.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    outgoing.writeHead(204).end();
    return;
  }
  if (incoming.method !== 'POST') {
    outgoing.writeHead(405, { Allow: 'POST, OPTIONS' }).end();
    return;
  }
  if (incoming.headers['content-type']?.split(';')[0] !== 'application/json') {
    outgoing.writeHead(415).end();
    return;
  }

  // A remote endpoint needs the tailnet name for TLS and Ollama's loopback Host for HTTP.
  const upstream = sendToOllama(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Host: 'localhost:11434' },
    ...(remoteUrl === undefined ? {} : { servername: base.hostname }),
  }, (response) => {
    outgoing.writeHead(response.statusCode ?? 502, {
      'Content-Type': response.headers['content-type'] ?? 'application/json',
    });
    pipeline(response, outgoing, () => {});
  });
  outgoing.on('close', () => upstream.destroy());
  upstream.on('error', () => {
    if (outgoing.headersSent || outgoing.destroyed) return;
    outgoing.writeHead(502, { 'Content-Type': 'application/json' });
    outgoing.end(JSON.stringify({ error: `Ollama is unavailable at ${base.origin}.` }));
  });
  incoming.on('error', () => upstream.destroy());
  incoming.pipe(upstream);
}).listen(port, '127.0.0.1', () => {
  console.log(`Ollama proxy listening on http://127.0.0.1:${port} for ${appOrigin}`);
});
