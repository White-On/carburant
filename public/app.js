import { FUELS } from './data-model.js';
import { drawMap } from './map.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const euro = n => n.toFixed(3).replace('.', ',');
const kmText = n => (n < 10 ? n.toFixed(1).replace('.', ',') : Math.round(n)) + ' km';
const day = iso => new Date(iso.slice(0, 10) + 'T12:00').toLocaleDateString('fr', { day: 'numeric', month: 'long' });
const fuelLabel = id => FUELS.find(f => f.id === id).label;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.2,.9,.25,1)';
const animate = (el, frames, opts) => calm.matches ? null : el.animate(frames, { easing: EASE, ...opts });
// Recherche sans accents ni tirets ; un caractère reste un caractère, pour garder les positions.
const fold = s => [...s].map(c => /[-'’]/.test(c) ? ' ' : c.normalize('NFD')[0].toLowerCase()).join('');

const app = $('app');
let data, towns = [], byId = new Map();

// ---------- Préférences ----------
const RADII = [5, 10, 20, 30, 50];
const prefs = { fuel: 'gazole', radius: 10, sort: 'price' };
try {
  const saved = JSON.parse(localStorage.carburant ?? '{}');
  if (FUELS.some(f => f.id === saved.fuel)) prefs.fuel = saved.fuel;
  if (RADII.includes(saved.radius)) prefs.radius = saved.radius;
} catch { /* stockage indisponible : valeurs par défaut */ }
const setPref = (k, v) => {
  prefs[k] = v;
  try { localStorage.carburant = JSON.stringify({ fuel: prefs.fuel, radius: prefs.radius }); } catch { /* idem */ }
};

// ---------- Données ----------
const DAY = 864e5;
const isStale = date => !date || new Date(data.extractedAt) - new Date(date) > 30 * DAY;
function distance([lon1, lat1], [lon2, lat2]) {
  const r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2) ** 2
    + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
const dept = cp => cp.startsWith('97') ? cp.slice(0, 3) : cp.slice(0, 2);

function indexTowns() {
  const map = new Map();
  for (const s of data.stations) {
    byId.set(s.id, s);
    const key = fold(s.v) + dept(s.cp);
    if (!map.has(key)) map.set(key, { key, name: s.v, dept: dept(s.cp), list: [] });
    map.get(key).list.push(s);
  }
  towns = [...map.values()];
  for (const t of towns) {
    t.fold = fold(t.name);
    t.ll = [0, 1].map(i => t.list.reduce((sum, s) => sum + s.ll[i], 0) / t.list.length);
  }
  towns.sort((a, b) => b.list.length - a.list.length);
}
function lowest(list) {
  let min = Infinity;
  for (const s of list) { const p = s.p[prefs.fuel]; if (p && !isStale(p[1]) && p[0] < min) min = p[0]; }
  return min;
}
function nearby(place) {
  const all = [];
  for (const s of data.stations) {
    const p = s.p[prefs.fuel];
    if (!p || Math.abs(s.ll[1] - place.ll[1]) > prefs.radius / 110) continue;
    const km = distance(place.ll, s.ll);
    if (km <= prefs.radius) all.push({ s, km, price: p[0], date: p[1], stale: isStale(p[1]) });
  }
  return all.sort((a, b) => a.stale - b.stale || a.price - b.price || a.km - b.km);
}

// ---------- Recherche : les lettres s'alignent ----------
const ROW = 46, PAD = 7, SIZE = 26;
const ctx = document.createElement('canvas').getContext('2d');
const width = t => { ctx.font = `500 ${SIZE}px "Host Grotesk"`; return ctx.measureText(t).width - t.length * SIZE * .03; };
let shown = new Map(), addresses = [], geoState = '', geoAbort, geoTimer;

function search(q) {
  if (!q) return towns.slice(0, 12).map(t => ({ t, at: 0 }));
  const hits = [];
  for (const t of towns) {
    let at = t.fold.startsWith(q) ? 0 : t.fold.indexOf(' ' + q) + 1;
    if (!at && !t.fold.startsWith(q)) at = t.fold.indexOf(q);
    if (at < 0) continue;
    const rank = t.fold === q ? 1e6 : at === 0 ? 2.5 : at > 11 ? .1 : t.fold[at - 1] === ' ' ? 2 : 1;
    hits.push({ t, at, score: t.list.length * rank });
  }
  hits.total = hits.length;
  hits.sort((a, b) => b.score - a.score);
  return Object.assign(hits.slice(0, 12), { total: hits.length });
}

function renderSearch() {
  const stage = document.querySelector('.stage'), W = app.clientWidth, X0 = Math.round(W * .3);
  const head = document.querySelector('.head').offsetHeight, top = head + 12;
  const raw = $('q').value, q = fold(raw.trimStart()).replace(/ +$/, ' ');
  const hits = search(q.trim() ? q : ''), n = q.trim() ? q.length : 0;
  const band = n ? Math.min(width(raw) + PAD * 2, W - X0) : 2;
  const A = $('layerA'), B = $('layerB'), next = new Map();

  hits.forEach(({ t, at }, i) => {
    // Le département ne s'affiche que si deux homonymes sont à l'écran.
    const label = hits.some(h => h.t !== t && h.t.fold === t.fold) ? `${t.name} (${t.dept})` : t.name;
    const parts = [label.slice(0, n ? at : 0), n ? label.slice(at, at + n) : '', n ? label.slice(at + n) : label];
    const [pw, mw, sw] = parts.map(width);
    const room = W - 78 - X0 - band - (n ? 0 : 5);
    const k = Math.max(.58, Math.min(1, (X0 - 14) / (pw || 1), room / (sw || 1)));
    const xs = [X0 - pw * k, X0 + (band - mw * k) / 2, X0 + band + (n ? 0 : 5)];
    const x = n ? (at ? xs[0] : xs[1]) : xs[2], y = top + i * ROW;
    const low = lowest(t.list), price = low < Infinity ? euro(low) : '–';
    const html = parts.map((p, j) => p && `<span style="left:${xs[j]}px;font-size:${SIZE * k}px">${esc(p)}</span>`).join('')
      + `<span class="price">${price}</span>`;
    let r = shown.get(t.key);
    const fresh = !r;
    if (fresh) {
      r = { a: document.createElement('button'), b: document.createElement('div') };
      r.a.onclick = () => openPlace({ name: t.name, ll: t.ll });
    }
    r.a.setAttribute('aria-label', `${label}, dès ${price} euro`);
    for (const el of [r.a, r.b]) {
      el.className = 'row' + (i ? '' : ' first');
      el.innerHTML = html;
      el.style.top = y + 'px';
      if (fresh) animate(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: i * 14, fill: 'backwards' });
      else if (r.x !== x || r.y !== y) animate(el, [{ transform: `translate(${r.x - x}px,${r.y - y}px)` }, { transform: 'none' }], { duration: 300, delay: i * 10, fill: 'backwards' });
    }
    next.set(t.key, Object.assign(r, { x, y }));
  });
  for (const [k, r] of shown) if (!next.has(k)) { r.a.remove(); r.b.remove(); }
  // Ordre du DOM = ordre visuel, pour le clavier et les lecteurs d'écran.
  for (const r of next.values()) { if (A.lastChild !== r.a) A.append(r.a); if (!r.b.parentNode) B.append(r.b); }
  shown = next;

  const end = n ? (hits.length ? top + hits.length * ROW + 8 : head) : null;
  const known = new Set(hits.map(h => h.t.key));
  const list = n ? addresses.filter(a => !known.has(a.key)) : [];
  const box = $('addresses');
  box.style.top = (end ?? 0) + 14 + 'px';
  box.replaceChildren(...list.map(a => {
    const b = document.createElement('button');
    b.innerHTML = `${esc(a.name)}<small>${esc(a.context)}</small>`;
    b.onclick = () => openPlace({ name: a.full, ll: a.ll });
    return b;
  }));
  if (n && !list.length && (geoState === 'error' || (geoState === 'done' && !hits.length))) {
    const p = document.createElement('p');
    p.textContent = geoState === 'error' ? 'La recherche d’adresses ne répond pas. Les villes ayant une station restent accessibles.' : 'Aucun lieu trouvé. Vérifiez l’orthographe ou ajoutez le code postal.';
    box.append(p);
  }
  const H = Math.max(stage.clientHeight, n ? end + 14 + box.offsetHeight : top + hits.length * ROW + 12);
  A.style.height = B.style.height = H + 'px';
  B.style.clipPath = `inset(0 ${W - X0 - band}px ${end === null ? 0 : H - end}px ${X0}px)`;
  $('count').textContent = n && band < W * .32 ? `${hits.total} ville${hits.total > 1 ? 's' : ''}` : '';
}

function askGeocoder() {
  clearTimeout(geoTimer); geoAbort?.abort();
  addresses = []; geoState = '';
  const q = $('q').value.trim();
  if (q.length < 3) return;
  geoTimer = setTimeout(async () => {
    geoAbort = new AbortController();
    const { signal } = geoAbort;
    try {
      const res = await fetch(`https://data.geopf.fr/geocodage/search?limit=5&q=${encodeURIComponent(q)}`, { signal });
      if (!res.ok) throw new Error(res.status);
      addresses = (await res.json()).features.map(({ geometry: g, properties: p }) => ({
        name: p.type === 'municipality' ? p.city : p.name,
        full: p.type === 'municipality' ? p.city : `${p.name}, ${p.city}`,
        context: p.type === 'municipality' ? p.context : `${p.postcode} ${p.city}`,
        key: p.type === 'municipality' ? fold(p.city) + dept(p.postcode ?? '') : null, ll: g.coordinates,
      }));
      geoState = 'done';
    } catch (e) {
      if (signal.aborted) return;
      geoState = 'error';
    }
    renderSearch();
  }, 300);
}

$('q').addEventListener('input', () => { $('notice').hidden = true; askGeocoder(); renderSearch(); });
$('q').addEventListener('keydown', e => {
  if (e.key === 'Enter' && $('q').value.trim()) (document.querySelector('#layerA .row') ?? document.querySelector('#addresses button'))?.click();
});

$('locate').onclick = () => {
  const say = t => { $('notice').textContent = t; $('notice').hidden = false; };
  $('notice').hidden = true;
  if (!isSecureContext || !navigator.geolocation) return say('La localisation demande une connexion https. Entrez une ville ou une adresse.');
  const btn = $('locate');
  btn.textContent = 'Localisation…'; btn.disabled = true;
  const done = () => { btn.textContent = 'Me localiser'; btn.disabled = false; };
  navigator.geolocation.getCurrentPosition(
    ({ coords: c }) => { done(); openPlace({ name: 'ma position', ll: [c.longitude, c.latitude] }); },
    e => { done(); say(e.code === 1 ? 'Localisation refusée. Entrez une ville ou une adresse, ou autorisez-la dans le navigateur.' : 'Position introuvable. Réessayez, ou entrez une ville ou une adresse.'); },
    { timeout: 12000, maximumAge: 60000 },
  );
};

// ---------- Résultats ----------
let place, found = [];

function renderResults() {
  found = nearby(place);
  $('place').textContent = place.name === 'ma position' ? 'Autour de moi' : place.name;
  $('place').classList.toggle('long', $('place').textContent.length > 20);
  $('total').textContent = `${found.length} station${found.length > 1 ? 's' : ''}`;
  const rows = prefs.sort === 'distance' ? [...found].sort((a, b) => a.km - b.km) : found;
  $('list').scrollTop = 0;
  if (rows.length) {
    $('list').innerHTML = `<ol>${rows.map(({ s, km, price, date, stale }) => `<li><button data-id="${s.id}">
      <span class="where"><span class="town${s.v.length > 16 ? ' long' : ''}">${esc(s.v)}</span><small>${esc(s.a)}</small></span>
      <span class="value">${euro(price)}${stale ? `<small>${date ? day(date) : 'non daté'}</small>` : ''}</span>
      <span class="km">${kmText(km)}</span></button></li>`).join('')}</ol>`;
  } else {
    const wider = RADII.find(r => r > prefs.radius);
    $('list').innerHTML = `<div class="empty"><p>Aucune station ne vend de ${fuelLabel(prefs.fuel)} à moins de ${prefs.radius}\u00a0km.</p>${wider ? `<button class="cta" data-wider="${wider}">Chercher à ${wider} km</button>` : ''}</div>`;
  }
  drawMap(place, prefs.radius, found.map((f, i) => ({
    id: f.s.id, ll: f.s.ll, text: euro(f.price), best: i === 0 && !f.stale, label: `${f.s.v}, ${f.s.a}, ${euro(f.price)} euro`,
  })), openStation).catch(() => { $('map').textContent = ''; });
}
$('list').onclick = e => {
  const row = e.target.closest('[data-id]'), wider = e.target.closest('[data-wider]');
  if (row) openStation(+row.dataset.id);
  if (wider) { setPref('radius', +wider.dataset.wider); syncSelects(); renderResults(); }
};

// ---------- Station : la colonne s'ouvre et devient la page ----------
const SHORT = { gazole: 'Gazole', e10: 'E10', sp95: 'SP95', sp98: 'SP98', e85: 'E85', gplc: 'GPL' };
let current, picked;

function pickFuel(id) {
  if (id === picked) return;
  picked = id;
  for (const b of $('bars').children) b.setAttribute('aria-pressed', b.dataset.fuel === id);
  const p = current.p[id];
  $('dPrice').textContent = p ? `${euro(p[0])} €` : 'Rupture';
  $('dDate').textContent = p ? `le litre, ${p[1] ? 'prix du ' + day(p[1]) : 'date inconnue'}` : `${fuelLabel(id)} indisponible en ce moment`;
  const around = data.stations.filter(s => s.p[id] && !isStale(s.p[id][1]) && distance(place.ll, s.ll) <= prefs.radius).map(s => s.p[id][0]);
  let text = '';
  if (p && isStale(p[1])) text = 'Ce prix a plus d’un mois : vérifiez-le avant de vous déplacer.';
  else if (p && around.length > 2) {
    const cents = Math.round((p[0] - around.reduce((a, b) => a + b) / around.length) * 100), n = Math.abs(cents);
    text = cents ? `${n} centime${n > 1 ? 's' : ''} ${cents < 0 ? 'sous' : 'au-dessus de'} la moyenne à ${prefs.radius}\u00a0km.` : `Dans la moyenne à ${prefs.radius}\u00a0km.`;
  }
  $('dCompare').textContent = text;
}

function renderStation(s) {
  current = s; picked = null;
  $('detail').scrollTop = 0;
  const title = $('dTown'), room = app.clientWidth - 40;
  title.textContent = s.v;
  title.style.cssText = 'font-size:100px;white-space:nowrap;max-width:none';
  const fit = Math.min(88, 100 * room / title.offsetWidth);
  title.style.cssText = fit >= 42 ? `font-size:${fit}px;white-space:nowrap` : 'font-size:44px';
  $('dAddress').textContent = [s.a, `à ${kmText(distance(place.ll, s.ll))} à vol d’oiseau`, s.auto && 'sur autoroute', s.h24 && 'automate 24h/24'].filter(Boolean).join(', ');
  const fuels = FUELS.filter(f => s.p[f.id] || s.out?.includes(f.id)), max = Math.max(...fuels.map(f => s.p[f.id]?.[0] ?? 0), 1);
  $('bars').innerHTML = fuels.map(({ id }) => {
    const p = s.p[id];
    return `<button data-fuel="${id}" class="${p ? '' : 'off'}" aria-label="${fuelLabel(id)}, ${p ? euro(p[0]) + ' euro' : 'rupture'}"><i style="flex:0 1 ${p ? p[0] / max * 100 : 40}%"></i><span>${SHORT[id]}</span></button>`;
  }).join('');
  [...$('bars').querySelectorAll('i')].forEach((b, i) => animate(b, [{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 420, delay: 120 + i * 35, fill: 'backwards' }));
  $('dServices').textContent = s.s ? `Sur place : ${s.s.map(i => data.services[i]).join(', ')}.` : '';
  pickFuel(s.p[prefs.fuel] || s.out?.includes(prefs.fuel) ? prefs.fuel : fuels[0].id);
}

// Liens universels : ils ouvrent l'application si elle est installée, sinon son site.
const isApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
$('go').onclick = () => {
  const [lon, lat] = current.ll, at = `${lat},${lon}`;
  const apps = [
    isApple && ['Plans', `https://maps.apple.com/?daddr=${at}&dirflg=d`],
    ['Waze', `https://waze.com/ul?ll=${at}&navigate=yes`],
    ['Google Maps', `https://www.google.com/maps/dir/?api=1&destination=${at}&travelmode=driving`],
    /Android/.test(navigator.userAgent) && ['Autre application', `geo:${at}?q=${at}`],
  ].filter(Boolean);
  $('navApps').innerHTML = apps.map(([name, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${name}</a>`).join('')
    + '<button class="minor">Copier l’adresse pour une autre application</button>';
  $('nav').showModal();
  animate($('nav'), [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 280 });
};
$('navApps').onclick = async e => {
  if (e.target.closest('a')) return $('nav').close();
  const copy = e.target.closest('button');
  if (!copy) return;
  try {
    await navigator.clipboard.writeText(`${current.a}, ${current.cp} ${current.v}`);
    copy.textContent = 'Adresse copiée';
  } catch { copy.textContent = `${current.a}, ${current.cp} ${current.v}`; }
};
$('navClose').onclick = () => $('nav').close();
$('nav').onclick = e => { if (e.target === $('nav') && e.clientY < $('nav').getBoundingClientRect().top) $('nav').close(); };

const barAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('#bars button');
$('bars').onclick = e => { const b = e.target.closest('button'); if (b) pickFuel(b.dataset.fuel); };
$('bars').onpointerdown = e => e.target.releasePointerCapture?.(e.pointerId);
$('bars').onpointermove = e => { if (e.buttons) { const b = barAt(e); if (b) pickFuel(b.dataset.fuel); } };

// Point de départ de l'ouverture : la colonne des prix, ou l'étiquette touchée sur la carte.
function origin(id, mark) {
  const base = app.getBoundingClientRect(), rel = r => ({ l: r.left - base.left, t: r.top - base.top, r: r.right - base.left, b: r.bottom - base.top });
  const row = document.querySelector(`#list [data-id="${id}"]`), box = rel($('list').getBoundingClientRect());
  if (mark?.isConnected) return { clip: rel(mark.getBoundingClientRect()) };
  if (!row) return { clip: { l: base.width / 2, r: base.width / 2, t: 0, b: base.height } };
  const col = rel(row.querySelector('.value').getBoundingClientRect()), ol = rel(row.closest('ol').getBoundingClientRect());
  const town = row.querySelector('.town'), range = document.createRange();
  range.selectNodeContents(town);
  const text = rel(range.getBoundingClientRect());
  const visible = text.t >= box.t - 4 && text.b <= box.b + 4;
  return { clip: { l: col.l, r: col.r, t: box.t, b: Math.min(box.b, ol.b) }, title: visible && text };
}
let lastMark, moving = 0;
async function morph(id, opening) {
  const turn = ++moving, W = app.clientWidth, H = app.clientHeight, { clip: c, title } = origin(id, lastMark);
  const small = `inset(${c.t}px ${W - c.r}px ${H - c.b}px ${c.l}px)`, order = f => opening ? f : f.reverse();
  const opts = { duration: opening ? 480 : 340, fill: 'both' };
  document.getElementById('ghost')?.remove();
  const runs = [animate($('detail'), order([{ clipPath: small }, { clipPath: 'inset(0)' }]), opts)];
  if (title && !calm.matches) {
    const base = app.getBoundingClientRect(), h = $('dTown').getBoundingClientRect();
    const k = (title.b - title.t) / 1.2 / parseFloat(getComputedStyle($('dTown')).fontSize) * .82;
    const from = { transform: `translate(${Math.max(20, title.l) - (h.left - base.left)}px,${title.t - (h.top - base.top)}px) scale(${k})` };
    // Même titre en blanc sous la page : les lettres changent de couleur en passant le bord de la colonne.
    const ghost = document.createElement('div');
    ghost.id = 'ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.innerHTML = '<div class="back">Retour</div>';
    ghost.firstChild.style.visibility = 'hidden';
    const copy = $('dTown').cloneNode(true);
    copy.removeAttribute('id');
    ghost.append(copy);
    $('detail').before(ghost);
    for (const el of [$('dTown'), copy]) runs.push(animate(el, order([from, { transform: 'none' }]), opts));
  }
  runs.push(animate($('results'), order([{ opacity: 1 }, { opacity: 0 }]), { duration: opts.duration * .6, fill: 'both' }));
  await Promise.all(runs.map(r => r?.finished)).catch(() => {});
  if (turn !== moving) return;
  runs.forEach(r => r?.cancel());
  document.getElementById('ghost')?.remove();
}

// ---------- Navigation (le bouton retour du téléphone fonctionne) ----------
let view = 'home';
async function show(state) {
  $('nav').close();
  const before = view, wasId = current?.id;
  view = state?.v ?? 'home';
  if (view === 'home') {
    for (const id of ['results', 'detail']) $(id).hidden = true;
    $('home').hidden = false;
    place = null;
    return renderSearch();
  }
  $('home').hidden = true;
  $('results').hidden = false;
  const samePlace = place && place.ll[0] === state.place.ll[0] && place.ll[1] === state.place.ll[1] && place.name === state.place.name;
  place = state.place;
  if (!samePlace || !found.length) renderResults();
  if (before === 'home') animate($('results'), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
  const s = view === 'detail' && byId.get(state.id);
  if (s) {
    $('detail').hidden = false;
    renderStation(s);
    if (before === 'results') await morph(s.id, true);
  } else if (before === 'detail') {
    await morph(wasId, false);
    if (view === 'results') $('detail').hidden = true;
  } else $('detail').hidden = true;
}
const go = state => { history.pushState(state, ''); show(state); };
const openPlace = p => { document.activeElement?.blur(); go({ v: 'results', place: p }); };
const openStation = (id, mark) => { lastMark = mark; go({ v: 'detail', place, id }); };
addEventListener('popstate', e => show(e.state));
document.querySelectorAll('[data-back]').forEach(b => { b.onclick = () => history.back(); });

// ---------- Démarrage ----------
function syncSelects() { $('homeFuel').value = $('fuel').value = prefs.fuel; $('radius').value = prefs.radius; $('sort').value = prefs.sort; }
$('homeFuel').innerHTML = $('fuel').innerHTML = FUELS.map(f => `<option value="${f.id}">${f.label}</option>`).join('');
$('radius').innerHTML = RADII.map(r => `<option value="${r}">${r} km</option>`).join('');
syncSelects();
$('homeFuel').onchange = e => { setPref('fuel', e.target.value); syncSelects(); renderSearch(); };
$('fuel').onchange = e => { setPref('fuel', e.target.value); syncSelects(); renderResults(); };
$('radius').onchange = e => { setPref('radius', +e.target.value); renderResults(); };
$('sort').onchange = e => { prefs.sort = e.target.value; renderResults(); };
let lastW = app.clientWidth;
addEventListener('resize', () => {
  if (view === 'home' && data) renderSearch();
  else if (view === 'detail' && app.clientWidth !== lastW) renderStation(current);
  lastW = app.clientWidth;
});

let loadedAt = 0;
async function loadData() {
  const res = await fetch('data/stations.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  const next = await res.json();
  loadedAt = Date.now();
  if (next.extractedAt === data?.extractedAt) return false;
  data = next;
  byId = new Map();
  indexTowns();
  $('asOf').textContent = `Prix du ${new Date(data.extractedAt).toLocaleString('fr', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
  return true;
}
// Rouverte depuis l'écran d'accueil, l'application reprend où elle était : on recharge alors les prix.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !loadedAt || Date.now() - loadedAt < 30 * 60e3) return;
  if (!await loadData().catch(() => false)) return;
  if (view === 'home') renderSearch(); else renderResults();
  if (view === 'detail' && byId.has(current.id)) renderStation(byId.get(current.id));
});

try {
  await Promise.all([loadData(), document.fonts.load('500 26px "Host Grotesk"')]);
  show(history.state);
} catch (e) {
  console.error(e);
  $('notice').textContent = 'Les prix n’ont pas pu être chargés. Rechargez la page.';
  $('notice').hidden = false;
}
