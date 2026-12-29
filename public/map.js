// Carte deux tons dessinée à partir des tuiles vectorielles OpenFreeMap (données OpenStreetMap).
const white = a => `rgba(255,255,255,${a})`;
const line = (id, classes, width, alpha, minzoom = 0) => ({
  id, type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom,
  filter: ['match', ['get', 'class'], classes, true, false],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': white(alpha), 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 7, width * .35, 11, width, 16, width * 6] },
});
const STYLE = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#1733d5' } },
    { id: 'wood', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': '#132cc0' } },
    { id: 'water', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': '#0c1f96' } },
    { id: 'river', type: 'line', source: 'osm', 'source-layer': 'waterway', paint: { 'line-color': '#0c1f96', 'line-width': 1.5 } },
    line('minor', ['minor', 'service'], .5, .16, 12),
    line('secondary', ['secondary', 'tertiary'], .8, .24, 9),
    line('primary', ['primary', 'trunk'], 1.2, .38),
    line('motorway', ['motorway'], 1.8, .6),
    {
      id: 'towns', type: 'symbol', source: 'osm', 'source-layer': 'place',
      filter: ['match', ['get', 'class'], ['city', 'town', 'village'], true, false],
      layout: {
        'text-field': ['coalesce', ['get', 'name:fr'], ['get', 'name']], 'text-font': ['Noto Sans Regular'],
        'text-size': ['match', ['get', 'class'], 'city', 15, 'town', 12.5, 11], 'text-padding': 8,
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
      },
      paint: { 'text-color': white(.85), 'text-halo-color': '#1733d5', 'text-halo-width': 1.4 },
    },
  ],
};

let lib, map, marks = [], me;
const loadLib = () => lib ??= new Promise((ok, ko) => {
  const s = document.createElement('script');
  s.src = 'vendor/maplibre-gl.js'; s.onload = () => ok(window.maplibregl); s.onerror = ko;
  document.head.append(s);
});

function circle([lon, lat], km) {
  const ring = [];
  for (let i = 0; i <= 96; i++) {
    const a = i / 96 * 2 * Math.PI;
    ring.push([lon + km / (111.32 * Math.cos(lat * Math.PI / 180)) * Math.cos(a), lat + km / 110.57 * Math.sin(a)]);
  }
  return { type: 'Feature', geometry: { type: 'LineString', coordinates: ring }, properties: {} };
}

// Les moins chères gardent leur étiquette ; celles qui se chevauchent deviennent des points.
function declutter() {
  const taken = [];
  for (const m of marks) {
    const { x, y } = map.project(m.ll), w = m.best ? 40 : 28, h = m.best ? 18 : 14;
    const free = !taken.some(t => Math.abs(t.x - x) < t.w + w && Math.abs(t.y - y) < t.h + h);
    if (free) taken.push({ x, y, w, h });
    m.el.classList.toggle('dot', !free);
    m.el.style.zIndex = m.best ? 3 : free ? 2 : 1;
  }
}

let latest = 0;
/** items : du moins cher au plus cher, [{ id, ll, text, label, best }] */
export async function drawMap(place, km, items, onPick) {
  const turn = ++latest, gl = await loadLib();
  if (turn !== latest) return;
  const ring = circle(place.ll, km);
  const c = ring.geometry.coordinates, bounds = [[c[48][0], c[72][1]], [c[0][0], c[24][1]]];
  if (!map) {
    map = new gl.Map({ container: 'map', style: STYLE, bounds, fitBoundsOptions: { padding: 12 }, dragRotate: false, pitchWithRotate: false, attributionControl: false });
    map.touchZoomRotate.disableRotation();
    map.addControl(new gl.AttributionControl({ compact: true }));
    map.on('moveend', declutter);
    map.on('load', () => {
      map.addSource('ring', { type: 'geojson', data: map._ring });
      map.addLayer({ id: 'ring', type: 'line', source: 'ring', paint: { 'line-color': '#fff', 'line-width': 1.5 } });
      document.querySelector('.maplibregl-ctrl-attrib')?.removeAttribute('open');
      document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    });
  } else {
    map.resize();
    map.fitBounds(bounds, { padding: 12, animate: false });
  }
  map._ring = ring;
  map.getSource('ring')?.setData(ring);

  marks.forEach(m => m.marker.remove());
  marks = items.map(it => {
    const el = document.createElement('button');
    el.className = 'mark' + (it.best ? ' best' : '');
    el.setAttribute('aria-label', it.label);
    el.innerHTML = `<b>${it.text}</b>`;
    el.onclick = e => { e.stopPropagation(); onPick(it.id, el.firstChild); };
    return { ...it, el, marker: new gl.Marker({ element: el }).setLngLat(it.ll).addTo(map) };
  });
  me?.remove();
  const dot = document.createElement('div');
  dot.className = 'me';
  me = new gl.Marker({ element: dot }).setLngLat(place.ll).addTo(map);
  declutter();
}
