import { S, on, t, h, call, toast, card, empty, head, input, select, bdi, esc, icon, $, $$ as all } from '../ui.js';
let map = null;
export function dropMap() { map?.remove(); map = null; }
const KINDS = ['building', 'hall', 'food', 'library', 'pharmacy', 'gate'];
const CAMPUS = [30.14324, 31.71867]; // OpenStreetMap, way 772046957
export function mapPage(list, staff) {
  let kind = '', query = '', picked = null, layer, draft;
  const shown = () => list.filter(p => (!kind || p.kind === kind) && `${p.name} ${p.info}`.toLowerCase().includes(query));
  const paint = () => {
    const items = shown();
    $('#places').innerHTML = items.map(p => `<div class="line"><span><button class="link" data-do="focus" data-id="${p.id}"><bdi>${esc(p.name)}</bdi></button><small>${h(p.kind)}${p.info ? ' · <bdi>' + esc(p.info) + '</bdi>' : ''}</small></span>
      <a class="btn" target="_blank" rel="noopener" href="https://www.openstreetmap.org/directions?to=${p.lat}%2C${p.lng}">${h('directions')}</a>${staff ? `<button class="danger" data-do="dropplace" data-id="${p.id}">${h('remove')}</button>` : ''}</div>`).join('') || empty('no_places', 'pin');
    if (!map) return;
    layer.clearLayers();
    for (const p of items) window.L.marker([p.lat, p.lng], { icon: window.L.divIcon({ className: 'pin k-' + p.kind, html: icon('pin'), iconSize: [34, 34], iconAnchor: [17, 32] }), title: p.name })
      .bindPopup(`<b><bdi>${esc(p.name)}</bdi></b><br><bdi>${esc(p.info)}</bdi>`).addTo(layer).placeId = p.id;
  };
  on.kind = b => { kind = b.dataset.kind; all('[data-do=kind]').forEach(x => x.classList.toggle('on', x === b)); paint(); };
  on.focus = b => { const p = list.find(v => v.id === b.dataset.id); if (!map) return; map.setView([p.lat, p.lng], 18); layer.eachLayer(m => m.placeId === p.id && m.openPopup()); $('#map').scrollIntoView({ block: 'center' }); };
  on.locate = () => map?.locate({ setView: true, maxZoom: 18 });
  on.place = async f => { if (await call('addPlace', { kind: f.kind.value, name: f.place_name.value, info: f.place_info.value, lat: picked?.lat, lng: picked?.lng })) render(); };
  on.dropplace = async b => { if (await call('removePlace', { place: b.dataset.id })) render(); };
  on.after = () => {
    if (window.L) {
      map = window.L.map('map', { scrollWheelZoom: false }).setView(CAMPUS, 17);
      window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
      layer = window.L.layerGroup().addTo(map);
      map.on('locationfound', e => window.L.circleMarker(e.latlng, { radius: 9 }).addTo(map));
      map.on('locationerror', () => toast(t('e_network'), true));
      if (staff) map.on('click', e => { picked = e.latlng; draft?.remove(); draft = window.L.circleMarker(e.latlng, { radius: 10, color: '#b4121b' }).addTo(map); $('#adder').open = true; toast(t('picked')); });
    }
    $('#find').oninput = e => { query = e.target.value.toLowerCase(); paint(); };
    paint();
  };
  return `${head(h('map'))}${S.api.limited ? `<p class="warn">${h('no_tiles')}</p>` : ''}
    <div class="chips">${['', ...KINDS].map(k => `<button data-do="kind" data-kind="${k}" class="${k ? '' : 'on'}">${h(k || 'all')}</button>`).join('')}</div>
    <div id="map" dir="ltr"></div>${S.api.limited ? '' : `<button data-do="locate">${icon('pin')}${h('my_location')}</button>`}
    ${card(`<input id="find" placeholder="${h('search_place')}" aria-label="${h('search_place')}"><div id="places"></div>`)}
    ${staff ? card(`<details id="adder"><summary>${icon('plus')}${h('add_place')}</summary><p class="muted">${h('pick_hint')}</p><form data-do="place">${select('kind', KINDS.map(k => [k, t(k)]), t('type'))}${input('place_name', 'required maxlength="60"')}${input('place_info', 'maxlength="200"')}<button class="primary">${h('add')}</button></form></details>`) : ''}`;
}

export async function campus() {
  const list = await call('places'); if (!list) return '';
  return mapPage(list, S.me.role === 'ta');
}
