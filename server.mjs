// Serveur statique minimal avec gzip.
// npm run dev : http sur cet ordinateur. npm run phone : https sur le réseau local, pour tester sur un téléphone.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { networkInterfaces } from 'node:os';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('./public', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

async function handle(req, res) {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(join(root, path.endsWith('/') ? path + 'index.html' : path));
    if (!file.startsWith(root + sep)) throw new Error('hors racine');
    let body = await readFile(file);
    const headers = { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' };
    if (extname(file) !== '.woff2' && /gzip/.test(req.headers['accept-encoding'] ?? '')) {
      body = gzipSync(body);
      headers['content-encoding'] = 'gzip';
    }
    res.writeHead(200, headers).end(body);
  } catch {
    res.writeHead(404).end('Introuvable');
  }
}

// Certificat auto-signé : la localisation exige https. Un par adresse IP, conservé d'un lancement à l'autre.
function certificate(ip) {
  const dir = fileURLToPath(new URL('./.certs/', import.meta.url)), key = `${dir}${ip}.key`, cert = `${dir}${ip}.crt`;
  if (!existsSync(cert)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365', '-keyout', key, '-out', cert,
      '-subj', '/CN=Carburant test local', '-addext', `subjectAltName=IP:${ip}`, '-addext', 'extendedKeyUsage=serverAuth'], { stdio: 'pipe' });
  }
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

if (process.argv.includes('--phone')) {
  const nets = networkInterfaces();
  const ip = [...(nets.en0 ?? []), ...Object.values(nets).flat()].find(n => n.family === 'IPv4' && !n.internal)?.address;
  if (!ip) throw new Error('Aucun réseau local trouvé : connectez cet ordinateur au Wi-Fi.');
  const port = process.env.PORT ?? 5443;
  createSecureServer(certificate(ip), handle).listen(port, ip, () => console.log(`Sur le téléphone, même Wi-Fi : https://${ip}:${port}`));
} else {
  const port = process.env.PORT ?? 5180;
  createServer(handle).listen(port, 'localhost', () => console.log(`http://localhost:${port}`));
}
