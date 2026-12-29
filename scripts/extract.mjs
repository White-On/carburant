// Extrait unique du flux instantané : une seule requête d'export, puis un fichier local compact.
// Usage : npm run extract   (refuse de réinterroger l'API si l'extrait existe ; --force pour rafraîchir)
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { FIELDS, SOURCE, toDataset } from '../public/data-model.js';

const OUT = new URL('../public/data/stations.json', import.meta.url);
if (existsSync(OUT) && !process.argv.includes('--force')) {
  console.log("L'extrait existe déjà, aucune requête envoyée. Ajoutez --force pour le rafraîchir.");
  process.exit(0);
}
const res = await fetch(`${SOURCE}/exports/json?select=${encodeURIComponent(FIELDS)}`, { signal: AbortSignal.timeout(120_000) });
if (!res.ok) throw new Error(`API ${res.status} : ${await res.text()}`);
const rows = await res.json();
const data = toDataset(rows);
if (data.stations.length < 5000) throw new Error(`Extrait suspect : ${data.stations.length} stations seulement`);
mkdirSync(new URL('.', OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(data));
console.log(`${rows.length} lignes reçues, ${data.stations.length} stations gardées`);
