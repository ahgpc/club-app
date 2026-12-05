// AHGPC Club App — site details on the flying sites map.
// The launches, landings, parking, access routes, hazards, no-go areas and so on that Site Monitors draw in the
// Site plan builder also show here, for every pilot, when their "Map" switch is on in the builder. Each kind can be
// turned on or off in the Map Layers panel; the choice is remembered on this device.
import C from './cloud.js';

export const TYPES = {
  launch:   { label: 'Take-offs', one: 'Take-off', color: '#F5A623', text: '#0D1117', sym: 'TO', kind: 'point' },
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
  // ---- club take-off points: where a Site Monitor has moved one (here or in the Site plan builder), every pilot sees it there
  const marks = {}, items = () => (window.allSiteMarkers || []);
  const idOf = s => C.siteId(s.name);
  function place(list) {
    list.forEach(d => { try { marks[d.id] = { name: d.name, m: JSON.parse(d.markup) }; } catch (e) {} });
    items().forEach(it => { const k = marks[idOf(it.site)], ll = k && k.m && k.m.siteLL;
      if (!it.home) it.home = [it.site.lat, it.site.lng];
      if (moving && moving.it === it) return;
      const to = ll || it.home; it.marker.setLatLng(to); it.site.lat = to[0]; it.site.lng = to[1]; });
  }
  let moving = null;
  const bar = document.createElement('div'); bar.id = 'moveBar';
  bar.style.cssText = 'display:none;position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:2000;background:#0D1117;color:#fff;border:2px solid #F5A623;border-radius:14px;padding:12px;width:min(420px,calc(100vw - 20px));font:15px Arial,sans-serif;box-shadow:0 6px 20px #0008;text-align:center';
  document.body.appendChild(bar);
  const btn = (id, t, bg, fg) => '<button id="' + id + '" type="button" style="flex:1;min-height:48px;border:0;border-radius:10px;font:bold 16px Arial;background:' + bg + ';color:' + fg + ';cursor:pointer">' + t + '</button>';
  function startMove(it) {
    map.closePopup(); moving = { it, from: it.marker.getLatLng() };
    it.marker.dragging.enable(); it.marker.setOpacity(1);
    bar.innerHTML = '<div style="margin-bottom:10px"><b style="color:#F5A623">Moving the take-off for ' + esc(it.site.name) + '</b><br>Drag the gold TO to the right spot, then Save.</div><div style="display:flex;gap:8px">' + btn('mvSave', '✓ Save', '#F5A623', '#0D1117') + btn('mvCancel', 'Cancel', '#fff', '#0D1117') + '</div>' +
      (it.home && (Math.abs(it.home[0] - it.marker.getLatLng().lat) > 1e-6 || Math.abs(it.home[1] - it.marker.getLatLng().lng) > 1e-6) ? '<button id="mvReset" type="button" style="margin-top:10px;background:none;border:0;color:#F5A623;text-decoration:underline;font:14px Arial;cursor:pointer">Put it back where it was originally</button>' : '');
    bar.style.display = 'block'; map.setView(it.marker.getLatLng(), Math.max(map.getZoom(), 16));
    document.getElementById('mvCancel').onclick = () => endMove(false);
    document.getElementById('mvSave').onclick = () => endMove(true);
    const r = document.getElementById('mvReset'); if (r) r.onclick = () => { it.marker.setLatLng(it.home); endMove(true, true); };
  }
  async function endMove(save, reset) {
    const it = moving.it; it.marker.dragging.disable(); bar.style.display = 'none';
    if (!save) { it.marker.setLatLng(moving.from); moving = null; return; }
    const ll = it.marker.getLatLng(), id = idOf(it.site), k = marks[id] || { name: it.site.name, m: { features: [], title: it.site.name, by: '', date: '', dir: '', views: { overview: null, detail: null } } };
    const m = Object.assign({}, k.m, { siteLL: reset ? null : [+ll.lat.toFixed(6), +ll.lng.toFixed(6)] });
    moving = null;
    try { await C.put('sites', id, { name: k.name || it.site.name, markup: JSON.stringify(m) }); it.site.lat = ll.lat; it.site.lng = ll.lng; flash(reset ? 'Take-off put back where it was originally.' : 'Take-off saved for everyone: ' + ll.lat.toFixed(6) + ', ' + ll.lng.toFixed(6)); }
    catch (e) { it.marker.setLatLng([it.site.lat, it.site.lng]); flash('⚠ Not saved — only this site’s Site Monitor or the committee can move it.'); }
  }
  function flash(t) { bar.innerHTML = t; bar.style.display = 'block'; clearTimeout(bar._t); bar._t = setTimeout(() => { if (!moving) bar.style.display = 'none'; }, 3500); }
  // add the Move button under "View Full Site Guide" for people who may change that site
  map.on('popupopen', e => {
    const it = items().find(x => x.marker === e.popup._source); if (!it || moving) return;
    if (!C.canEditSite || !C.canEditSite(idOf(it.site))) return;
    const el = e.popup.getElement().querySelector('.leaflet-popup-content'); if (!el || el.querySelector('.mvBtn')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mvBtn'; b.textContent = '✥ Move this take-off';
    b.style.cssText = 'display:block;margin-top:8px;padding:6px 13px;background:#fff;color:#0D1117;border:2px solid #0D1117;border-radius:3px;font:bold 11px Arial;cursor:pointer';
    b.onclick = () => startMove(it); el.appendChild(b); try { e.popup._updateLayout(); e.popup._updatePosition(); } catch (x) {}
  });
  C.ready.then(() => { if (C.mode !== 'local') C.watch('sites', l => { draw(l); place(l); }); });
  // ---- find a site: type part of a name, tap a match, and the map flies there and opens its details
  (function search() {
    const holder = document.getElementById('map'); if (!holder || document.getElementById('siteFind')) return;
    const box = document.createElement('div'); box.id = 'siteFind';
    box.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);top:54px;z-index:850;width:min(360px,calc(100% - 20px));font-family:Arial,sans-serif';
    box.innerHTML = '<input type="search" id="siteFindIn" placeholder="🔍 Find a flying site…" autocomplete="off" aria-label="Find a flying site" style="width:100%;height:42px;border-radius:21px;border:2px solid #F5A623;background:rgba(13,17,23,.94);color:#fff;font-size:16px;padding:0 16px;outline:none;box-shadow:0 2px 8px rgba(0,0,0,.5)"><div id="siteFindList" style="display:none;margin-top:4px;background:#0D1117;border:2px solid #F5A623;border-radius:12px;overflow:hidden;max-height:50vh;overflow-y:auto"></div>';
    holder.appendChild(box); L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box);
    // sit between the two panels when there is room (wide screens, website embed); otherwise just under their title bars (phones)
    const place = () => {
      const w = document.getElementById('wind-filter'), c = document.getElementById('controls'), h = holder.getBoundingClientRect();
      if (!w || !c) return;
      const wr = w.getBoundingClientRect(), cr = c.getBoundingClientRect(), gap = cr.left - wr.right - 16;
      if (gap >= 200) { const wd = Math.min(360, gap); box.style.transform = 'none'; box.style.width = wd + 'px'; box.style.left = (wr.right + 8 + (gap - wd) / 2 - h.left) + 'px'; box.style.top = Math.max(6, wr.top - h.top - 4) + 'px'; }
      else { box.style.transform = 'translateX(-50%)'; box.style.left = '50%'; box.style.width = 'min(360px,calc(100% - 20px))'; box.style.top = '54px'; }
    };
    place(); window.addEventListener('resize', place);
    if (window.ResizeObserver) { const ro = new ResizeObserver(place); ['wind-filter', 'controls'].forEach(i => { const e = document.getElementById(i); if (e) ro.observe(e); }); }
    const inp = box.querySelector('#siteFindIn'), list = box.querySelector('#siteFindList');
    const paint = () => { const q = inp.value.trim().toLowerCase(); if (!q) { list.style.display = 'none'; return; }
      const hits = items().filter(it => it.site.name.toLowerCase().includes(q)).sort((a, b) => (b.site.name.toLowerCase().startsWith(q) - a.site.name.toLowerCase().startsWith(q)) || a.site.name.localeCompare(b.site.name)).slice(0, 8);
      list.innerHTML = hits.map((it, i) => '<button type="button" data-i="' + i + '" style="display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #2a2f38;color:#fff;font-size:16px;padding:11px 14px;min-height:46px;cursor:pointer"><b>' + esc(it.site.name) + '</b><span style="display:block;font-size:12px;color:#F5A623">Wind: ' + esc(it.site.wind || '—') + '</span></button>').join('') || '<div style="padding:11px 14px;color:#b9b2a2;font-size:14px">No site with that name.</div>';
      list.style.display = 'block';
      list.querySelectorAll('button').forEach(b => { b.onpointerdown = e => e.preventDefault(); b.onclick = () => { const it = hits[+b.dataset.i]; inp.value = ''; list.style.display = 'none'; inp.blur();
        try { it.marker.setOpacity(1); } catch (e) {} map.setView(it.marker.getLatLng(), Math.max(map.getZoom(), 14)); setTimeout(() => it.marker.openPopup(), 400); }; }); };
    inp.addEventListener('input', paint); inp.addEventListener('focus', paint); inp.addEventListener('blur', () => setTimeout(() => { list.style.display = 'none'; }, 250));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = list.querySelector('button'); if (b) b.click(); } });
  })();
  window.__takeoff = { startMove, marks, get moving() { return moving; } };
  window.__siteDetail = { counts, groups, pref, MINZ };
}
