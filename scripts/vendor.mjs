// Copie carte et police dans public/, pour que ce dossier se suffise à lui-même une fois déployé.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/vendor', { recursive: true });
for (const [from, to] of [
  ['maplibre-gl/dist/maplibre-gl.js', 'maplibre-gl.js'],
  ['maplibre-gl/dist/maplibre-gl.css', 'maplibre-gl.css'],
  ['@fontsource-variable/host-grotesk/files/host-grotesk-latin-wght-normal.woff2', 'host-grotesk.woff2'],
  ['@fontsource-variable/host-grotesk/files/host-grotesk-latin-ext-wght-normal.woff2', 'host-grotesk-ext.woff2'],
]) cpSync(`node_modules/${from}`, `public/vendor/${to}`);
