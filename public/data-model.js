// Partagé entre le script d'extraction (Node) et l'application (navigateur).
export const SOURCE = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2';

export const FUELS = [
  { id: 'gazole', label: 'Gazole' },
  { id: 'e10', label: 'SP95-E10' },
  { id: 'sp95', label: 'SP95' },
  { id: 'sp98', label: 'SP98' },
  { id: 'e85', label: 'E85' },
  { id: 'gplc', label: 'GPLc' },
];

export const FIELDS = [
  'id', 'geom', 'cp', 'ville', 'adresse', 'pop', 'horaires_automate_24_24', 'services_service',
  ...FUELS.flatMap(f => [`${f.id}_prix`, `${f.id}_maj`, `${f.id}_rupture_type`]),
].join(',');

const clean = s => (s ?? '').replace(/\s+/g, ' ').trim();
// Les noms arrivent tantôt en MAJUSCULES, tantôt en minuscules : on uniformise.
export const titleCase = s => clean(s).toLocaleLowerCase('fr')
  .replace(/(^|[\s\-'’(/.])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('fr'))
  .replace(/(?<=[\s-])(De|Du|Des|La|Le|Les|Sur|Sous|En|Et|Aux?|Lès|D|L)(?=[\s\-'’])/g, m => m.toLowerCase())
  .replace(/(?<!\p{L})(R[nd]|Cd|Z[ai]|Zac|Zi|Cc|Gl)(?=\d|\s|$|[-,.])/gu, m => m === 'Gl' ? 'Gal' : m.toUpperCase());

const round5 = n => +n.toFixed(5);

// Format compact : prix = [valeur, 'AAAA-MM-JJ'], services = index dans une table commune.
function toStation(r, serviceIndex) {
  if (!r.geom || !r.ville) return null;
  const p = {}, out = [];
  for (const { id } of FUELS) {
    if (r[`${id}_prix`] != null) p[id] = [r[`${id}_prix`], r[`${id}_maj`]?.slice(0, 10) ?? null];
    // « definitive » = carburant non vendu ; seules les ruptures temporaires intéressent l'usager.
    if (r[`${id}_rupture_type`] === 'temporaire') out.push(id);
  }
  if (!Object.keys(p).length && !out.length) return null;
  const s = { id: r.id, ll: [round5(r.geom.lon), round5(r.geom.lat)], cp: r.cp, v: titleCase(r.ville), a: titleCase(r.adresse), p };
  if (out.length) s.out = out;
  if (r.pop === 'A') s.auto = 1;
  if (r.horaires_automate_24_24 === 'Oui') s.h24 = 1;
  if (r.services_service?.length) s.s = r.services_service.map(serviceIndex);
  return s;
}

export function toDataset(rows) {
  const services = [], seen = new Map();
  const serviceIndex = name => {
    if (!seen.has(name)) { seen.set(name, services.length); services.push(name); }
    return seen.get(name);
  };
  const stations = rows.map(r => toStation(r, serviceIndex)).filter(Boolean);
  return { extractedAt: new Date().toISOString(), services, stations };
}
