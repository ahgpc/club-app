// AHGPC Club App — site details on the flying sites map.
// The launches, landings, parking, access routes, hazards, no-go areas and so on that Site Monitors draw in the
// Site plan builder also show here, for every pilot, when their "Map" switch is on in the builder. Each kind can be
// turned on or off in the Map Layers panel; the choice is remembered on this device.
import C from './cloud.js';

export const TYPES = {
  launch:   { label: 'Launches', one: 'Launch', color: '#F5A623', text: '#0D1117', sym: 'L', kind: 'point' },
  landing:  { label: 'Landings', one: 'Landing', color: '#2E9E4F', text: '#fff', sym: 'LZ', kind: 'point' },
  parking:  { label: 'Parking', one: 'Parking', color: '#1F6FD1', text: '#fff', sym: 'P', kind: 'point' },
  access:   { label: 'Access routes', one: 'Access route', color: '#00B4D8', kind: 'line' },
  gate:     { label: 'Gates and stiles', one: 'Gate / stile', color: '#7B4BB7', text: '#fff', sym: 'G', kind: 'point' },
  hazard:   { label: 'Hazards', one: 'Hazard', color: '#FFD60A', text: '#0D1117', sym: '!', kind: 'point' },
  nogo:     { label: 'No-go / protected areas', one: 'No-go / protected area', color: '#D62828', kind: 'area' },
  meet:     { label: 'Ambulance meeting points', one: 'Ambulance meeting point', color: '#D62828', text: '#fff', sym: '+', kind: 'point' },
  aed:      { label: 'AEDs (defibrillators)', one: 'AED (defibrillator)', color: '#00A651', text: '#fff', sym: '♥', kind: 'point' },
  medical:  { label: 'Hospitals and medical centres', one: 'Hospital / medical centre', color: '#ffffff', text: '#D62828', sym: 'H', kind: 'point', ring: '#D62828' },
  firstaid: { label: 'First aid / extinguisher', one: 'First aid / extinguisher', color: '#ffffff', text: '#D62828', sym: 'FA', kind: 'point', ring: '#D62828' },
  work:     { label: 'Maintenance areas', one: 'Maintenance area', color: '#F5A623', kind: 'area' },
  note:     { label: 'Notes', one: 'Note', color: '#0D1117', text: '#fff', sym: 'i', kind: 'point' },
};
const GUIDE_OFF = { firstaid: 1, work: 1, note: 1 };
export const onGuide = f => (f.guide === undefined ? !GUIDE_OFF[f.type] : !!f.guide);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PREF = 'ahgpc-map-sitedetail', MINZ = 13;
const pref = (() => { try { return JSON.parse(localStorage.getItem(PREF) || '{}'); } catch (e) { return {}; } })();
const savePref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch (e) {} };

export function start(map, L) {
  const groups = {}, counts = {};
  Object.keys(TYPES).forEach(k => { groups[k] = L.layerGroup(); });
  const want = k => pref.all !== false && !(pref.off && pref.off[k]);
  const sync = () => Object.keys(TYPES).forEach(k => { const show = want(k) && map.getZoom() >= MINZ && counts[k]; if (show) groups[k].addTo(map); else map.removeLayer(groups[k]); });
  const icon = t => L.divIcon({ className: '', iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -12],
    html: '<div style="width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:bold 11px Arial;background:' + t.color + ';color:' + t.text + ';border:2px solid #fff;box-shadow:0 0 0 ' + (t.ring ? '2px ' + t.ring : '1px #0008') + ',0 2px 5px #0008">' + t.sym + '</div>' });
  const pop = (f, t, site, ll) => '<div style="font-family:Arial;min-width:170px"><div style="font-weight:bold;font-size:13px;color:#0D1117">' + esc(f.label || t.one) + '</div>' +
    '<div style="font-size:11px;color:#666;margin:2px 0 6px">' + esc(t.one) + ' · ' + esc(site) + '</div>' +
    (ll ? '<a href="https://www.google.com/maps/dir/?api=1&destination=' + (+ll[0]).toFixed(6) + ',' + (+ll[1]).toFixed(6) + '" target="_blank" rel="noopener" style="display:inline-block;padding:5px 11px;background:#F5A623;color:#000;font-weight:bold;font-size:11px;border-radius:3px;text-decoration:none">Directions →</a>' : '') + '</div>';
  function draw(list) {
    Object.keys(TYPES).forEach(k => { groups[k].clearLayers(); counts[k] = 0; });
    list.forEach(d => {
      let m; try { m = JSON.parse(d.markup); } catch (e) { return; }
      (m.features || []).forEach(f => {
        const t = TYPES[f.type]; if (!t || !onGuide(f)) return;
        const g = groups[f.type], site = d.name || m.title || '';
        try {
          if (t.kind === 'point' && f.ll) L.marker(f.ll, { icon: icon(t), zIndexOffset: 400 }).bindPopup(pop(f, t, site, f.ll)).addTo(g);
          else if (t.kind === 'line' && f.pts) { L.polyline(f.pts, { color: '#fff', weight: 7, opacity: .85, interactive: false }).addTo(g); L.polyline(f.pts, { color: t.color, weight: 4, dashArray: '10 6' }).bindPopup(pop(f, t, site)).addTo(g); }
          else if (t.kind === 'area' && f.pts) L.polygon(f.pts, f.type === 'nogo' ? { color: '#D62828', weight: 3, fillColor: '#D62828', fillOpacity: .35 } : { color: t.color, weight: 3, fillOpacity: .2 }).bindPopup(pop(f, t, site)).addTo(g);
          else return;
          counts[f.type]++;
        } catch (e) {}
      });
    });
    panel(); sync();
  }
  function panel() {
    const box = document.getElementById('sd-group'); if (!box) return;
    const have = Object.keys(TYPES).filter(k => counts[k]);
    if (!have.length) { box.innerHTML = ''; box.style.display = 'none'; return; }
    box.style.display = 'block';
    box.innerHTML = '<div class="bg-title" style="margin-top:8px">Site details <span style="font-weight:normal;text-transform:none;letter-spacing:0">(zoom in to a site)</span></div>' +
      '<label><input type="checkbox" id="sd-all"' + (pref.all !== false ? ' checked' : '') + '> <b>Show site details</b></label>' +
      '<div id="sd-types" style="padding-left:10px' + (pref.all === false ? ';opacity:.45' : '') + '">' + have.map(k => { const t = TYPES[k];
        return '<label><input type="checkbox" data-sd="' + k + '"' + (!(pref.off && pref.off[k]) ? ' checked' : '') + '> <span style="display:inline-block;width:10px;height:10px;border-radius:' + (t.kind === 'point' ? '50%' : '2px') + ';background:' + t.color + ';border:1px solid #888;vertical-align:middle"></span> ' + esc(t.label) + '</label>'; }).join('') + '</div>';
    document.getElementById('sd-all').onchange = e => { pref.all = e.target.checked; savePref(); panel(); sync(); };
    box.querySelectorAll('[data-sd]').forEach(cb => cb.onchange = () => { pref.off = pref.off || {}; pref.off[cb.dataset.sd] = !cb.checked; savePref(); sync(); });
  }
  map.on('zoomend', sync);
  C.ready.then(() => { if (C.mode !== 'local') C.watch('sites', draw); });
  window.__siteDetail = { counts, groups, pref, MINZ };
}
