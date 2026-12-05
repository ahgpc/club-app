// AHGPC Club App — Site packs & work days (workday.html).
//  • the site pack, readable on a phone (the same content as the PDF pack);
//  • the work-day forms SM-01, SM-02, SM-04 and SM-05 filled in on the phone and saved for the team;
//  • SM-03, the tool competency register, kept from the club people list;
//  • every completed work day stays on record and can be read, printed or saved as a PDF.
// Site packs, people and work days are for the signed-in team (Site Monitors, committee, administrators).
import C from './cloud.js';
import { APP } from './config.js';
import * as Nav from './nav.js';
import * as P from './pack-core.js';
import { TYPES } from './sitedetail.js';
import { picker } from './picker.js';
const { esc, fmt } = P;
const $ = id => document.getElementById(id);
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
function toast(t, ms) { const e = $('toast'); e.innerHTML = t; e.style.display = 'block'; clearTimeout(e._t); e._t = setTimeout(() => { e.style.display = 'none'; }, ms || 3500); }
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const nowT = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const nice = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); if (!m) return d || ''; return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };

const S = { sites: [], packs: {}, marks: {}, days: [], people: [], members: [], ready: false };
// club member names (from the membership list, loaded by an administrator) so names can be picked, not typed
const allNames = () => { const seen = new Set(), out = []; S.people.concat(S.members).forEach(p => { const k = String(p.name || '').toLowerCase(); if (k && !seen.has(k)) { seen.add(k); out.push(p.name); } }); return out.sort((a, b) => a.localeCompare(b)); };
const memberList = () => '<datalist id="memList">' + allNames().filter(n => !S.people.some(p => p.name.toLowerCase() === n.toLowerCase())).map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>';
let stack = [];                 // screens above the site list: [{v:'site',id}, {v:'day',id}, {v:'form',id,f}, …]
let cur = null, saveT = null, mapObj = null;
const top = () => stack[stack.length - 1] || { v: 'home' };
const siteName = id => (S.sites.find(s => C.siteId(s.name) === id) || {}).name || (S.packs[id] && S.packs[id].site) || id;
const dayOf = id => S.days.find(d => d.id === id);
const formOf = (d, f) => (d && parse(d[f])) || null;

// ---------------------------------------------------------------- moving between screens (the phone's Back steps back one screen)
function remember() { try { sessionStorage.setItem('ahgpc-wd-stack', JSON.stringify(stack)); } catch (e) {} }
let homeY = 0;
function push(view) {
  flush();
  const cur0 = stack[stack.length - 1]; if (cur0) cur0.y = scrollY; else homeY = scrollY;   // so Back returns to the same spot
  stack.push(view); remember();
  Nav.open('wd' + stack.length, popped);
  cur = null; render(); scrollTo(0, 0);
}
function popped() { flush(); stack.pop(); remember(); cur = null; render(); const t = stack[stack.length - 1]; const y = t ? t.y : homeY; requestAnimationFrame(() => scrollTo(0, y || 0)); }
// tapping a reference (SM-01, SM-03, Site Annex §5, §7.2b, SMP-00 §13, TS-02 …) takes you there; Back brings you back
function follow(ref) {
  const t = top(), here = stack.slice().reverse(), day = here.find(x => x.v === 'day' || x.v === 'form' || x.v === 'print');
  const site = (here.find(x => x.v === 'pack' || x.v === 'site') || {}).id || (day && dayOf(day.id) && dayOf(day.id).siteId);
  if (/^(smp|ts)/.test(ref)) { window.open(P.refPdf(ref), '_blank'); return; }
  if (ref === 'sm03') { push({ v: 'people' }); return; }
  if (/^sm0[1245]$/.test(ref)) {
    if (day && dayOf(day.id)) { const d = dayOf(day.id); if (ref === 'sm04') push({ v: 'form', id: d.id, f: 'sm04', n: (formOf(d, 'sm04') || []).length }); else push({ v: 'form', id: d.id, f: ref }); }
    else push({ v: 'formref', f: ref, site });
    return;
  }
  if (ref.startsWith('sa:')) {
    const k = P.annexSection(ref.slice(3)); if (!site || !S.packs[site]) { toast('Open a site first to see its Site Annex.'); return; }
    push({ v: 'pack', id: site, open: k }); return;
  }
}
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[data-ref]'); if (!a) return; e.preventDefault(); follow(a.dataset.ref); });
function back() { history.back(); }
function render() {
  const t = top(), v = $('view');
  if (mapObj) { try { mapObj.remove(); } catch (e) {} mapObj = null; }
  document.body.classList.toggle('printing', t.v === 'print');
  $('ver').textContent = APP.name + ' ' + APP.version;
  $('acct').innerHTML = C.user ? esc(C.user.name) + ' · <b>' + esc(C.roleLabel()) + '</b>' : 'Sign in';
  if (C.mode === 'local') { v.innerHTML = hero('☁', 'The club’s cloud is not connected', 'Site packs and work-day forms are shared through the club’s cloud, which is not set up on this copy of the app.') + safetyHTML(); return; }
  if (!C.isTeam()) {
    v.innerHTML = hero('🔒', C.user ? 'For Site Monitors and the committee' : 'Sign in to open site packs', (C.user ? 'You are signed in as <b>' + esc(C.user.email) + '</b>, but you have not been added as a Site Monitor or committee member yet. Ask a club administrator to add you.' :
      'Site packs and work-day forms hold people’s contact details, so they are for Site Monitors and the committee. Sign in on the home screen first.') +
      '<a class="big gold" href="index.html">' + (C.user ? '‹ Back to the club app' : 'Go to the home screen to sign in') + '</a><a class="big line" href="map.html">🗺 Open the flying sites map</a>') + safetyHTML(); return;
  }
  if (!S.ready) { v.innerHTML = '<div class="loading">Loading…</div>'; return; }
  ({ home: vHome, site: vSite, pack: vPack, day: vDay, form: vForm, print: vPrint, people: vPeople, formref: vFormRef }[t.v] || vHome)(t, v);
  Nav.wireBack(v);
}
// the club safety plan and tool safety sheets: open to everyone, signed in or not
const safetyHTML = () => '<h3 class="sec">Safety plans (open to everyone)</h3>' + P.SAFETY.map(d => '<a class="big line formb" href="' + d[0] + '" target="_blank" rel="noopener"><span class="fc">' + d[1] + '</span><span class="grow">' + esc(d[2]) + (d[3] ? '<br><span class="muted">' + esc(d[3]) + '</span>' : '') + '</span><span class="go">›</span></a>').join('');
const hero = (ic, h, p) => '<div class="hero"><div class="hic">' + ic + '</div><h2>' + h + '</h2><p>' + p + '</p></div>';
const backBtn = label => '<button class="backbtn in" type="button" data-up>‹ ' + esc(label || 'Back') + '</button>';
function wireUp(v) { v.querySelectorAll('[data-up]').forEach(b => b.onclick = back); }

// ---------------------------------------------------------------- 1. choose a site
function vHome(t, v) {
  const ids = S.sites.map(s => C.siteId(s.name));
  const withPack = S.sites.filter(s => S.packs[C.siteId(s.name)]), without = S.sites.filter(s => !S.packs[C.siteId(s.name)]);
  const mine = (C.role() === 'monitor' ? (C.access.sites || []) : []);
  const open = S.days.filter(d => d.status !== 'Completed').sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const row = s => { const id = C.siteId(s.name), n = S.days.filter(d => d.siteId === id).length;
    return '<button class="big line siteb" type="button" data-site="' + esc(id) + '"><span class="grow">' + esc(s.label || s.name) + (mine.includes(id) ? ' <span class="pill sm st-Done">your site</span>' : '') + '<br><span class="muted">' + (S.packs[id] ? 'Site pack ready' : 'No site pack yet') + (n ? ' · ' + n + ' work day' + (n === 1 ? '' : 's') : '') + '</span></span><span class="go">›</span></button>'; };
  v.innerHTML = '<p class="lead">Choose a site to read its site pack or fill in the work-day forms.</p>' +
    (open.length ? '<h3 class="sec">Work days in progress</h3>' + open.map(dayCard).join('') : '') +
    '<h3 class="sec">Sites with a site pack</h3>' + (withPack.map(row).join('') || '<div class="empty">No site packs yet. Build one in the Site plan builder.</div>') +
    (without.length ? '<details class="more"><summary>Other club sites (' + without.length + ')</summary>' + without.map(row).join('') + '</details>' : '') +
    '<h3 class="sec">People</h3><button class="big line" type="button" id="goPeople">👥 Tool competency register (SM-03)</button>' + safetyHTML();
  v.querySelectorAll('[data-site]').forEach(b => b.onclick = () => push({ v: 'site', id: b.dataset.site }));
  v.querySelectorAll('[data-day]').forEach(b => b.onclick = () => push({ v: 'day', id: b.dataset.day }));
  $('goPeople').onclick = () => push({ v: 'people' });
}
const stCls = s => 'st-' + ({ Planned: 'Open', 'Under way': 'Inprogress', Completed: 'Done' }[s] || 'Open');
function dayCard(d) {
  const reg = (formOf(d, 'sm02') || {}).reg || [], on = reg.filter(r => r.on).length, inc = (formOf(d, 'sm04') || []).length;
  return '<div class="acard' + (d.status === 'Completed' ? ' done' : '') + '" role="button" tabindex="0" data-day="' + esc(d.id) + '"><div class="arow"><span class="pill ' + stCls(d.status) + '">' + esc(d.status || 'Planned') + '</span><span class="due">' + esc(nice(d.date)) + '</span></div>' +
    '<div class="atext">' + esc(d.site || siteName(d.siteId)) + '</div><div class="ameta">' + (on ? on + ' signed on' : 'Nobody signed on yet') + (inc ? ' · ' + inc + ' incident report' + (inc === 1 ? '' : 's') : '') + '</div><span class="abtn">Open this work day ›</span></div>';
}

// ---------------------------------------------------------------- 2. one site
function vSite(t, v) {
  const id = t.id, p = S.packs[id], name = siteName(id), days = S.days.filter(d => d.siteId === id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  v.innerHTML = backBtn('All sites') + '<h2 class="ttl">' + esc(name) + '</h2>' +
    (p ? '<button class="big gold" type="button" id="goPack">📖 Read the site pack</button><div class="hintl">Rules, hazards, how to get there, emergency card, contacts and the plan.</div>'
       : '<div class="note"><b>No site pack for this site yet.</b> You can still run a work day and fill in the forms. To make the pack, use the Site plan builder.</div>') +
    '<h3 class="sec">Work days</h3>' +
    '<div class="card"><label class="lbl" for="newDate" style="margin-top:0">Date of the work day</label><input type="date" id="newDate" value="' + today() + '"><button class="big dark" type="button" id="newDay">➕ Start a work day</button></div>' +
    (days.map(dayCard).join('') || '<div class="empty">No work days recorded for this site yet.</div>') +
    '<h3 class="sec">More</h3><button class="big line" type="button" id="goPeople">👥 Tool competency register (SM-03)</button>' +
    '<button class="big line" type="button" id="goBuilder">🛠 Open in the Site plan builder (edit the pack, make the PDF)</button>' + safetyHTML();
  wireUp(v);
  if (p) $('goPack').onclick = () => push({ v: 'pack', id });
  $('goPeople').onclick = () => push({ v: 'people' });
  $('goBuilder').onclick = () => { try { localStorage.setItem('ahgpc-siteplan:last', 'n:' + name); } catch (e) {} location.href = 'maintenance.html'; };
  v.querySelectorAll('[data-day]').forEach(b => b.onclick = () => push({ v: 'day', id: b.dataset.day }));
  $('newDay').onclick = async () => {
    const date = $('newDate').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Choose the date of the work day.'); return; }
    const same = days.find(d => d.date === date);
    if (same) { toast('There is already a work day for that date — opening it.'); push({ v: 'day', id: same.id }); return; }
    const did = id + '__' + date + '__' + Math.random().toString(36).slice(2, 6);
    const doc = { siteId: id, site: name, date, status: 'Planned', created: new Date().toISOString(), createdBy: (C.realUser || C.user).email };
    S.days.push(Object.assign({ id: did }, doc));
    try { await C.put('workdays', did, doc); } catch (e) { S.days = S.days.filter(d => d.id !== did); toast('Could not start the work day: ' + esc(e.code || e.message)); return; }
    push({ v: 'day', id: did });
  };
}

// ---------------------------------------------------------------- 3. the site pack on screen
function sect(title, body, open, key) { return body ? '<details class="pk"' + (key ? ' id="sec-' + key + '"' : '') + (open ? ' open' : '') + '><summary>' + title + '</summary><div class="pkb">' + body + '</div></details>' : ''; }
const PLACE = /^(Address|Nearest ED|Nearest hospital|Nearest AED|First aid kit|Fire extinguisher|Ambulance meeting point|Parking GPS|Launch GPS|Launch \/ work site GPS|Meeting point)/i;
const val = (k, x) => PLACE.test(k) ? P.place(x) : fmt(x);
const kv = rows => { const r = rows.filter(x => x[1] && String(x[1]).trim()); return r.length ? '<dl class="kv">' + r.map(x => '<dt>' + esc(x[0]) + '</dt><dd>' + val(x[0], x[1]) + '</dd>').join('') + '</dl>' : ''; };
// a contact row: "—" names and values are placeholders from the paper form
const conRow = c => { const name = String(c[0] || '').trim(), rest = [c[1], c[2]].map(x => String(x || '').trim()).filter(x => x && x !== '—');
  const n = (/^[—-]?$/.test(name) && rest.includes('111')) ? 'Emergency — Police / Fire / Ambulance' : name;
  return '<div class="con' + (rest.includes('111') ? ' c111' : '') + '"><div class="cn">' + esc(n) + '</div><div class="cp">' + fmt(rest.join(' · ')) + '</div></div>'; };
const ul = a => { const l = (a || []).filter(x => x && String(x).trim()); return l.length ? '<ul class="plan">' + l.map(x => '<li>' + fmt(x) + '</li>').join('') + '</ul>' : ''; };
function packHTML(p, id) {
  const tk = p.ticks || {}, cc = P.pv(p, 'card_con') || [];
  const card = '<div class="qrc"><div class="qrh">Quick reference card</div>' + P.lines(P.pv(p, 'card_info')).map(l => { const i = l.indexOf(': '); return i > 0 ? '<div class="qrl"><b>' + esc(l.slice(0, i)) + '</b><span>' + val(l.slice(0, i), l.slice(i + 2)) + '</span></div>' : '<div class="qrl"><span>' + fmt(l) + '</span></div>'; }).join('') + '</div>' +
    '<div class="e111"><div class="e111h">🚨 Emergency — call 111</div>' + fmt(P.pv(p, 'call111')) + '<a class="big red111" href="tel:111">📞 Call 111</a></div>' +
    (cc.length ? '<div class="cons">' + cc.map(r => '<div class="con"><div class="cr">' + esc(r[0]) + '</div><div class="cn">' + esc(r[1]) + '</div><div class="cp">' + fmt(r[2]) + '</div></div>').join('') + '</div>' : '') +
    (p.dir_link ? '<a class="big line" href="' + esc(p.dir_link) + '" target="_blank" rel="noopener">🧭 Directions to the car park</a>' : '');
  const haz = (p.haz || []).filter(r => r && (r[0] || r[1]));
  return card +
    sect('🚫 Site rules', '<div class="rules">' + P.lines(P.pv(p, 'rules')).map(l => '<p>' + fmt(l) + '</p>').join('') + '</div>', true, 'rules') +
    sect('🗓 ' + esc(P.pv(p, 'steps_title')), P.lines(P.pv(p, 'steps')).map(l => '<p>' + fmt(l) + '</p>').join(''), false, 'steps') +
    sect('📍 The site and permission', kv([['Site', p.site_full || p.site], ['Region', p.region], ['Launch and landing areas', p.areas], ['Landowner', p.owner_org], ['Permission', p.permission], ['Site Monitor', [p.sm, p.sm_ph].filter(Boolean).join(' · ')], ['Alternate', [p.alt, p.alt_ph].filter(Boolean).join(' · ')], ['Review', p.review], ['Prepared by', p.prep]]), false, 'site') +
    sect('📣 Who to notify, and conditions', kv([['Who must be notified', p.notify_who], ['Notice', p.notice], ['Phone', p.notify_ph], ['How', p.notify_how], ['Report incidents to', p.landowner_notify]]) + (p.conditions ? '<div class="sub">Permission conditions</div>' + ul(P.lines(p.conditions).map(l => l.replace(/^\d+\.\s*/, ''))) : ''), false, 'notify') +
    sect('🧰 Work areas and tools', kv([['Approved maintenance areas', p.work_areas], ['Tool notes', p.tool_notes], ['Cuttings', p.cuttings]]) + ((tk.tools || []).length ? '<div class="sub">Approved tools</div>' + ul(tk.tools) : '') + ((tk.chainsaw || []).length ? '<p><b>Chainsaw:</b> ' + esc(tk.chainsaw.join(', ')) + '</p>' : ''), false, 'work') +
    sect('⚠ Hazards and controls', (haz.length ? haz.map(r => '<div class="hz"><div class="hzh"><b>' + fmt(r[0]) + '</b>' + (r[2] ? '<span class="pill sm risk-' + esc(String(r[2]).toLowerCase()) + '">' + esc(r[2]) + '</span>' : '') + '</div><div>' + fmt(r[1]) + '</div></div>').join('') : '') + ((tk.haz || []).length ? '<div class="sub">Also at this site</div>' + ul(tk.haz) : ''), false, 'haz') +
    sect('🐦 Wildlife and environment', kv([['Wildlife and biosecurity', p.wildlife], ['Season', p.season], ['Kauri', (tk.kauri || []).join(', ')]]), false, 'wild') +
    sect('🚗 Getting there', kv([['Address', p.address], ['Route', p.route], ['Gate / hours', p.gate], ['Walk-in', p.walkin], ['Parking GPS', p.park_gps], ['Access', (tk.access || []).join(', ')], ['Notes', p.plan_notes]]), false, 'getting') +
    sect('🚑 Emergency', kv([['Launch / work site GPS', p.gps], ['Ambulance meeting point', [p.meet, p.meet_gps].filter(Boolean).join(' · ')], ['Nearest hospital / medical', p.hospital], ['Nearest AED', p.aed], ['First aid kit', p.fak], ['Fire extinguisher', p.ext], ['Cell coverage', (tk.cell || []).join(', ')]]), false, 'emerg') +
    sect('☎ Contacts', (p.con || []).filter(c => c && (c[0] || c[1] || c[2])).map(conRow).join(''), false, 'contacts') +
    sect('🗺 Site plan', '<div id="pkmap"></div><div id="pklegend" class="legend"></div>', true, 'plan');
}
function vPack(t, v) {
  const p = S.packs[t.id]; if (!p) { v.innerHTML = backBtn() + '<div class="empty">No site pack for this site yet.</div>'; wireUp(v); return; }
  v.innerHTML = backBtn(siteName(t.id)) + '<h2 class="ttl">' + esc(p.site_full || p.site || siteName(t.id)) + '</h2><div class="hintl">Site pack · the same content as the PDF pack. Tap a heading to open it.</div>' + packHTML(p, t.id) +
    '<button class="big line" type="button" id="pkPrint">🖨 Print or save this pack as a PDF</button>';
  wireUp(v);
  $('pkPrint').onclick = () => { v.querySelectorAll('details.pk').forEach(d => { d.open = true; }); setTimeout(() => window.print(), 300); };
  drawPlan(t.id);
  if (t.open && t.y === undefined) { const d = $('sec-' + t.open); if (d) { d.open = true; d.classList.add('flash'); setTimeout(() => d.scrollIntoView({ block: 'start' }), 60); if (t.open === 'plan' && mapObj) setTimeout(() => mapObj.invalidateSize(), 300); } }
}
function drawPlan(id) {
  const box = $('pkmap'), m = S.marks[id]; if (!box || !window.L) return;
  const feats = (m && m.features) || [];
  if (!feats.length) { box.outerHTML = '<div class="empty">No plan has been drawn for this site yet.</div>'; return; }
  const L = window.L, map = mapObj = L.map(box, { zoomControl: true, scrollWheelZoom: false, tap: false });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: 'Imagery © Esri' }).addTo(map);
  const pts = [], used = {};
  feats.forEach(f => {
    const tt = TYPES[f.type]; if (!tt) return; used[f.type] = 1;
    const far = f.type === 'medical';
    if (tt.kind === 'point' && f.ll) { if (!far) pts.push(f.ll);
      L.marker(f.ll, { icon: L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13], html: '<div class="mk" style="background:' + tt.color + ';color:' + tt.text + (tt.ring ? ';box-shadow:0 0 0 2px ' + tt.ring : '') + '">' + tt.sym + '</div>' }) }).bindPopup('<b>' + esc(f.label) + '</b><br>' + (+f.ll[0]).toFixed(6) + ', ' + (+f.ll[1]).toFixed(6)).addTo(map); }
    else if (f.pts) { if (f.type !== 'nogo') f.pts.forEach(x => pts.push(x));
      if (tt.kind === 'line') { L.polyline(f.pts, { color: '#fff', weight: 7, opacity: .85 }).addTo(map); L.polyline(f.pts, { color: tt.color, weight: 4, dashArray: '10 6' }).bindPopup('<b>' + esc(f.label) + '</b>').addTo(map); }
      else L.polygon(f.pts, f.type === 'nogo' ? { color: '#D62828', weight: 3, fillColor: '#D62828', fillOpacity: .35 } : { color: tt.color, weight: 3, fillOpacity: .22 }).bindPopup('<b>' + esc(f.label) + '</b>').addTo(map); }
  });
  if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 19 }); else if (m.siteLL) map.setView(m.siteLL, 17);
  $('pklegend').innerHTML = Object.keys(TYPES).filter(k => used[k]).map(k => '<span><i style="background:' + TYPES[k].color + ';border-radius:' + (TYPES[k].kind === 'point' ? '50%' : '2px') + '"></i>' + esc(TYPES[k].one) + '</span>').join('') + '<div class="muted">Tap a marker for its name. Hospitals may be off the edge of the plan.</div>';
  setTimeout(() => map.invalidateSize(), 200);
}

// ---------------------------------------------------------------- 4. one work day
function status(d, over) {
  const g = f => (over && over[f]) || formOf(d, f) || {};
  if (g('sm05').done) return 'Completed';
  if ((g('sm02').reg || []).some(r => r.on) || g('sm01').decision === 'PROCEED') return 'Under way';
  return 'Planned';
}
function vDay(t, v) {
  const d = dayOf(t.id); if (!d) { v.innerHTML = backBtn() + '<div class="empty">That work day is no longer here.</div>'; wireUp(v); return; }
  const defs = P.forms(S.packs[d.siteId]), inc = formOf(d, 'sm04') || [];
  const fb = f => { const o = formOf(d, f), n = o ? P.filled(o) : 0, st = o && o.done ? ['done', '✓ Complete'] : n ? ['part', 'Started'] : ['', 'Not started'];
    const extra = f === 'sm02' && o ? (o.reg || []).filter(r => r.on).length + ' signed on · ' + (o.reg || []).filter(r => r.on && !r.off).length + ' still on site' : defs[f].when;
    return '<button class="big line formb ' + st[0] + '" type="button" data-form="' + f + '"><span class="fc">' + defs[f].code + '</span><span class="grow">' + esc(defs[f].title) + '<br><span class="muted">' + esc(extra) + '</span></span><span class="pill sm ' + (st[0] === 'done' ? 'st-Done' : st[0] === 'part' ? 'st-Inprogress' : 'st-Open') + '">' + st[1] + '</span></button>'; };
  v.innerHTML = backBtn(d.site || 'Back') + '<h2 class="ttl">' + esc(d.site || siteName(d.siteId)) + '</h2><div class="arow" style="margin-bottom:6px"><span class="pill ' + stCls(d.status) + '">' + esc(d.status || 'Planned') + '</span><span class="due">' + esc(nice(d.date)) + '</span><button class="nowb" type="button" id="chDate" style="min-height:40px;margin-left:auto">📅 Change date</button></div>' +
    '<div class="card" id="dateBox" style="display:none"><label class="lbl" for="newDayDate" style="margin-top:0">Correct date of the work day</label><input type="date" id="newDayDate" value="' + esc(d.date) + '"><div class="two"><button class="big gold" type="button" id="saveDate">Save date</button><button class="big line" type="button" id="cancelDate">Cancel</button></div></div>' +
    '<h3 class="sec">Before and on the day</h3>' + fb('sm01') + fb('sm02') +
    '<h3 class="sec">If something happens</h3>' + inc.map((o, i) => '<button class="big line formb ' + (o.done ? 'done' : 'part') + '" type="button" data-inc="' + i + '"><span class="fc">SM-04</span><span class="grow">Incident report ' + (i + 1) + '<br><span class="muted">' + esc(Object.keys(o.type || {}).filter(k => o.type[k]).join(', ') || 'Type not chosen yet') + '</span></span><span class="pill sm ' + (o.done ? 'st-Done' : 'st-Inprogress') + '">' + (o.done ? '✓ Complete' : 'Started') + '</span></button>').join('') +
    '<button class="big line red" type="button" id="newInc">⚠ Report an incident or near miss (SM-04)</button>' +
    '<h3 class="sec">Afterwards (within 7 days)</h3>' + fb('sm05') +
    '<h3 class="sec">The record</h3><button class="big dark" type="button" id="goPrint">📄 View the completed forms (print or save as PDF)</button>' +
    (S.packs[d.siteId] ? '<button class="big line" type="button" id="goPack">📖 Site pack and emergency card</button>' : '') +
    (C.isAdmin() ? '<button class="big line red" type="button" id="delDay">Delete this work day</button>' : '') +
    '<p class="muted" style="margin-top:14px">Started by ' + esc(d.createdBy || '') + (d.updatedBy ? ' · last changed by ' + esc(d.updatedBy) : '') + '. Everything saves as you go and is shared with the club team.</p>';
  wireUp(v);
  v.querySelectorAll('[data-form]').forEach(b => b.onclick = () => push({ v: 'form', id: d.id, f: b.dataset.form }));
  v.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => push({ v: 'form', id: d.id, f: 'sm04', n: +b.dataset.inc }));
  $('newInc').onclick = () => push({ v: 'form', id: d.id, f: 'sm04', n: inc.length });
  $('goPrint').onclick = () => push({ v: 'print', id: d.id });
  $('chDate').onclick = () => { $('dateBox').style.display = 'block'; $('chDate').style.display = 'none'; $('newDayDate').focus(); };
  $('cancelDate').onclick = () => { $('dateBox').style.display = 'none'; $('chDate').style.display = ''; };
  $('saveDate').onclick = async () => {
    const nd = $('newDayDate').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(nd)) { toast('Choose the date.'); return; }
    if (nd === d.date) { $('cancelDate').onclick(); return; }
    if (S.days.some(x => x.siteId === d.siteId && x.date === nd && x.id !== d.id)) { toast('There is already a work day at this site on that date.'); return; }
    const was = d.date; d.date = nd;
    try { await C.put('workdays', d.id, { date: nd }); toast('Date changed to ' + esc(nice(nd)) + '.'); render(); }
    catch (e) { d.date = was; toast('Could not change the date: ' + esc(e.code || e.message)); }
  };
  if ($('goPack')) $('goPack').onclick = () => push({ v: 'pack', id: d.siteId });
  const del = $('delDay'); if (del) del.onclick = async () => {
    if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = 'Tap again to delete this work day and its forms'; setTimeout(() => { del.classList.remove('armed'); del.textContent = 'Delete this work day'; }, 5000); return; }
    try { await C.remove('workdays', d.id); S.days = S.days.filter(x => x.id !== d.id); toast('Work day deleted.'); back(); } catch (e) { toast('Could not delete: ' + esc(e.code || e.message)); }
  };
}

// ---------------------------------------------------------------- 5. filling in a form
function field(it, o) {
  const [kind, k, label, a] = it, val = o[k] == null ? '' : o[k];
  if (kind === 'h') return '<h3 class="sec">' + esc(k) + '</h3>';
  if (kind === 'h2') return '<div class="fh2">' + esc(k) + '</div>' + (label ? '<div class="hintl">' + fmt(label) + '</div>' : '');
  const lab = label ? '<label class="lbl" for="f_' + k + '">' + fmt(label) + '</label>' : '';
  if (kind === 'area') return lab + '<textarea id="f_' + k + '" data-k="' + k + '" rows="3" placeholder="' + esc(a || '') + '">' + esc(val) + '</textarea>';
  if (kind === 'time') return lab + '<div class="withbtn"><input type="time" id="f_' + k + '" data-k="' + k + '" value="' + esc(val) + '"><button class="nowb" type="button" data-now="' + k + '">Now</button></div>';
  if (kind === 'when') { const ok = /^\d{4}-\d{2}-\d{2}/.test(val);   // date only; an older date-and-time answer keeps its date
    return lab + '<div class="withbtn"><input type="date" id="f_' + k + '" data-k="' + k + '" value="' + (ok ? esc(val.slice(0, 10)) : '') + '"><button class="nowb" type="button" data-today="' + k + '">Today</button></div>' + (val && !ok ? '<div class="hintl">Typed earlier: ' + esc(val) + '. Pick the date above to replace it.</div>' : ''); }
  if (kind === 'date') return lab + '<div class="withbtn"><input type="date" id="f_' + k + '" data-k="' + k + '" value="' + esc(val) + '"><button class="nowb" type="button" data-today="' + k + '">Today</button></div>';
  if (kind === 'text' || kind === 'tel' || kind === 'num') return lab + '<input type="' + (kind === 'num' ? 'number' : kind) + '"' + (kind === 'num' ? ' inputmode="decimal" min="0" step="any"' : '') + ' id="f_' + k + '" data-k="' + k + '" value="' + esc(val) + '" placeholder="' + esc(a || '') + '">';
  if (kind === 'choice') return '<div class="lbl">' + esc(label) + '</div><div class="seg wrap" data-choice="' + k + '">' + a.map(x => '<button type="button" data-v="' + esc(x) + '"' + (val === x ? ' class="on"' : '') + '>' + esc(x) + '</button>').join('') + '</div>';
  if (kind === 'checks') { const c = o[k] || {}, all = a.concat(Object.keys(c).filter(x => !a.includes(x)));
    return (label ? '<div class="lbl">' + esc(label) + '</div>' : '') + '<div class="cks" data-checks="' + k + '">' + all.map(x => '<div class="ckrow' + (c[x] === 'na' ? ' na' : '') + '"><label class="tick"><input type="checkbox" data-l="' + esc(x) + '"' + (c[x] === true ? ' checked' : '') + (c[x] === 'na' ? ' disabled' : '') + '><span>' + fmt(x) + '</span></label><button type="button" class="nab' + (c[x] === 'na' ? ' on' : '') + '" data-na="' + esc(x) + '" aria-pressed="' + (c[x] === 'na') + '">N/A</button></div>').join('') +
      '<div class="withbtn addrow"><input type="text" data-addto="' + k + '" placeholder="Add another…" aria-label="Add another"><button class="nowb" type="button" data-addbtn="' + k + '">Add</button></div></div>'; }
  if (kind === 'rows' && k === 'operators') return opsHTML(o[k] || []);
  if (kind === 'rows') { const rows = o[k] || [];
    return (label ? '<div class="lbl">' + esc(label) + '</div>' : '') + '<div data-rows="' + k + '">' + rows.map((r, i) => '<div class="rowc"><button class="rdel" type="button" data-rdel="' + i + '" aria-label="Remove">✕</button>' + a.map(c => '<label class="sl">' + esc(c[1]) + '</label><input type="text" data-c="' + c[0] + '" data-i="' + i + '" value="' + esc(r[c[0]] || '') + '">').join('') + '</div>').join('') +
      '<button class="big line small" type="button" data-radd>➕ ' + esc(it[4] || 'Add') + '</button></div>'; }
  if (kind === 'insp') { const rows = o[k] || [];
    return '<div data-insp="' + k + '">' + rows.map((r, i) => '<div class="rowc"><button class="rdel" type="button" data-rdel="' + i + '" aria-label="Remove">✕</button><label class="sl">Tool / ID</label><input type="text" data-c="tool" data-i="' + i + '" value="' + esc(r.tool || '') + '">' +
      P.INSP.map((x, j) => '<label class="tick"><input type="checkbox" data-ic="' + j + '" data-i="' + i + '"' + ((r.ok || [])[j] ? ' checked' : '') + '><span>' + esc(x) + '</span></label>').join('') + '</div>').join('') +
      '<button class="big line small" type="button" data-radd>➕ Add a powered tool</button></div>'; }
  if (kind === 'notif') { const rows = o[k] || [];
    return '<div data-notif="' + k + '">' + rows.map((r, i) => '<div class="rowc"><label class="tick"><input type="checkbox" data-nd="' + i + '"' + (r.done ? ' checked' : '') + '><span><b>' + esc(r.who) + '</b></span></label><label class="sl">Who / how</label><input type="text" data-c="how" data-i="' + i + '" value="' + esc(r.how || '') + '"><label class="sl">Date</label><input type="date" data-c="date" data-i="' + i + '" value="' + esc(r.date || '') + '"></div>').join('') + '</div>'; }
  if (kind === 'signon') return signonHTML(o, k);
  return '';
}
// SM-01 powered tools: pick operators and the supervisor from the people who hold a level for that tool on SM-03
const toolKey = t => /brush|weed/i.test(t) ? 'ts02' : /chain/i.test(t) ? 'ts03' : /hedge/i.test(t) ? 'ts04' : /pole/i.test(t) ? 'ts05' : '';
const opsText = r => (r.opl || []).map(x => x.n + ' (' + x.l + ')').concat(String(r.opx || '').trim() ? [r.opx.trim()] : []).join(', ');
function opsHTML(rows) {
  const lvOf = (n, key) => { const p = S.people.find(x => x.name.toLowerCase() === String(n).toLowerCase()); return (p && key && (p.lv || {})[key]) || ''; };
  return '<div class="lbl">Powered tools: who is operating</div><div class="hintl">Add the people operating each tool from the club list. Levels come from the tool competency register (<a href="#" class="ref" data-ref="sm03">SM-03</a>); a level you set here for someone new is saved to it.</div><div data-rows="operators">' + rows.map((r, i) => {
    const key = toolKey(r.tool || ''), opl = r.opl || [], needSup = opl.some(x => x.l === 'L' || x.l === 'S'), sups = opl.filter(x => /^[IT]$/.test(x.l));
    return '<div class="rowc"><button class="rdel" type="button" data-rdel="' + i + '" aria-label="Remove">✕</button><label class="sl">Powered tool</label><input type="text" data-c="tool" data-i="' + i + '" value="' + esc(r.tool || '') + '">' +
      '<label class="sl">Operators</label>' + (opl.length ? '<div class="chipset">' + opl.map(x => '<button type="button" class="oc on" data-op="' + i + '" data-n="' + esc(x.n) + '" title="Tap to remove">' + esc(x.n) + '<b>' + esc(x.l) + '</b> ✕</button>').join('') + '</div>' : '<div class="muted">Nobody added yet.</div>') +
      (r.opx ? '<label class="sl">Typed earlier</label><input type="text" data-c="opx" data-i="' + i + '" value="' + esc(r.opx) + '">' : '') +
      '<div class="opadd"><input type="text" data-opname="' + i + '" placeholder="Add an operator: start typing a name" autocomplete="off"><select data-oplv="' + i + '" aria-label="Level">' + [['L', 'L · Learner'], ['S', 'S · Supervised'], ['I', 'I · Independent'], ['T', 'T · Trainer']].map(l => '<option value="' + l[0] + '">' + l[1] + '</option>').join('') + '</select><button class="nowb" type="button" data-opadd="' + i + '">Add</button></div>' +
      '<label class="sl">Supervisor for L / S (must be I or T)' + (needSup && !String(r.sup || '').trim() ? ' <span class="req">needed</span>' : '') + '</label>' + (sups.length ? '<div class="chipset">' + sups.map(x => '<button type="button" class="oc' + (r.sup === x.n + ' (' + x.l + ')' ? ' on' : '') + '" data-sup="' + i + '" data-v="' + esc(x.n + ' (' + x.l + ')') + '">' + esc(x.n) + '<b>' + esc(x.l) + '</b></button>').join('') + '</div>' : '') +
      '<input type="text" data-c="sup" data-i="' + i + '" data-supname="' + i + '" value="' + esc(r.sup || '') + '" placeholder="Supervisor: start typing a name" autocomplete="off">' + '</div>'; }).join('') +
    '<button class="big line small" type="button" data-radd>➕ Add a powered tool</button></div>';
}
function signonHTML(o, k) {
  const reg = o[k] || [], known = allNames().filter(n => !reg.some(r => r.name.toLowerCase() === n.toLowerCase()));
  const person = n => S.people.find(p => p.name.toLowerCase() === String(n).toLowerCase());
  return '<div class="decl">' + esc(P.DECL) + '</div><div data-reg="' + k + '">' +
    (reg.map((r, i) => { const pp = person(r.name);
      return '<div class="regc' + (r.on ? (r.off ? ' off' : ' on') : '') + '"><div class="rn"><b>' + esc(r.name) + '</b><button class="rdel" type="button" data-regdel="' + i + '" aria-label="Remove">✕</button></div><div class="muted">' + esc(P.toolSummary(pp)) + (pp && pp.phone ? ' · ' + fmt(pp.phone) : '') + '</div>' +
        (!r.on ? '<button class="big gold" type="button" data-on="' + i + '">✔ Sign on ' + esc(r.name.split(' ')[0]) + '</button>'
          : '<div class="times"><span><b style="color:#1f6e37">✓</b> Signed on</span>' + (r.off ? '<span><b style="color:#1f6e37">✓</b> Signed off</span>' : '<span class="od" style="color:var(--red);font-weight:bold">Still signed on</span>') + '</div>' +
            (!r.off ? '<button class="big dark" type="button" data-off="' + i + '">Sign off ' + esc(r.name.split(' ')[0]) + '</button>' : '<button class="big line small" type="button" data-undo="' + i + '">Undo sign-off</button>') +
            '<div class="lbl" style="margin-top:10px">Injury or near miss?</div><div class="seg" data-inj="' + i + '"><button type="button" data-v="N"' + (r.inj === 'N' ? ' class="on"' : '') + '>No</button><button type="button" data-v="Y"' + (r.inj === 'Y' ? ' class="on"' : '') + '>Yes</button></div>') + '</div>'; }).join('') || '<div class="empty">Nobody on the list yet. Add each person below, then tick them on once they have been briefed.</div>') +
    '<div class="card" style="margin-top:10px"><label class="lbl" for="regName" style="margin-top:0">Add a person</label><div class="withbtn"><input type="text" id="regName" list="regList" placeholder="Name" autocomplete="off"><button class="nowb" type="button" id="regAdd">Add</button></div><datalist id="regList">' + known.map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>' +
      '<label class="tick" style="margin-top:10px"><input type="checkbox" id="regAfter"' + (S.regAfter ? ' checked' : '') + '><span><b>Recording after the day</b> — people I add attended and have gone home (signed on and off)</span></label></div>' +
    (reg.some(r => r.on && !r.off) ? '<button class="big dark" type="button" id="regOffAll">Sign everyone off</button>' : '') +
    '<label class="tick" style="margin-top:14px"><input type="checkbox" id="regAll"' + (o.all ? ' checked' : '') + '><span><b>All volunteers accounted for at finish</b></span></label>' + (o.all ? '<label class="lbl" for="regAllAt">Finish time</label><div class="withbtn"><input type="time" id="regAllAt" value="' + (/^\d\d:\d\d$/.test(o.all_at || '') ? esc(o.all_at) : '') + '"><button class="nowb" type="button" id="regAllNow">Now</button></div><div class="hintl">Set to the time you ticked it. Change it if you are recording this later.</div>' : '') + '</div>';
}
function vForm(t, v) {
  const d = dayOf(t.id); if (!d) { v.innerHTML = backBtn() + '<div class="empty">That work day is no longer here.</div>'; wireUp(v); return; }
  const pack = S.packs[d.siteId], def = P.forms(pack)[t.f];
  if (!cur) {
    if (t.f === 'sm04') { const all = formOf(d, 'sm04') || []; cur = { all, o: all[t.n] || P.prefill('sm04', pack, d) }; if (!all[t.n]) all[t.n] = cur.o; }
    else { let o = formOf(d, t.f); if (!o) { o = P.prefill(t.f, pack, d);
        if (t.f === 'sm05') { const a = formOf(d, 'sm01') || {}, b = formOf(d, 'sm02') || {}; o.tools = Object.assign({}, a.tools); const n = (b.reg || []).filter(r => r.on).length; if (n) o.vols = String(n); if (a.sm) o.sm = a.sm; } }
      cur = { o }; }
  }
  const o = cur.o;
  v.innerHTML = backBtn('Work day') + '<div class="fhead"><span class="fc">' + def.code + '</span><div><h2 class="ttl" style="margin:0">' + esc(def.title) + (t.f === 'sm04' ? ' ' + (t.n + 1) : '') + '</h2><div class="muted">' + esc(d.site) + ' · ' + esc(nice(d.date)) + '</div></div></div>' +
    '<div class="form">' + def.items.map(it => field(it, o)).join('') + '</div>' +
    (t.f === 'sm04' ? '<button class="big line" type="button" id="mailInc">✉ Email this report to the landowner and committee</button>' : '') +
    '<button class="big ' + (o.done ? 'line' : 'gold') + '" type="button" id="fDone">' + (o.done ? '↩ Reopen this form' : '✓ Mark this form as complete') + '</button>' +
    '<button class="big dark" type="button" data-up>Save and go back</button><p class="muted savenote" id="saveNote">Saves as you go.</p>';
  wireUp(v); bind(v, o, def, t, d);
}
function changed(t, d, now) {
  if (cur) cur.dirty = true;
  $('saveNote') && ($('saveNote').textContent = 'Saving…');
  clearTimeout(saveT); saveT = setTimeout(() => flush(), now ? 0 : 700);
}
async function flush() {
  clearTimeout(saveT); saveT = null;
  const t = top(); if (t.v !== 'form' || !cur || !cur.dirty) return;
  const d = dayOf(t.id); if (!d) return;
  const val = JSON.stringify(t.f === 'sm04' ? cur.all : cur.o);
  if (d[t.f] === val) { $('saveNote') && ($('saveNote').textContent = 'Saved for the team.'); return; }
  d[t.f] = val; const st = status(d); const data = { [t.f]: val, status: st }; d.status = st;
  try { await C.put('workdays', d.id, data); $('saveNote') && ($('saveNote').textContent = navigator.onLine ? 'Saved for the team.' : 'Saved on this phone — it will be sent when there is signal.'); }
  catch (e) { $('saveNote') && ($('saveNote').textContent = '⚠ Not saved: ' + (e.code || e.message)); toast('⚠ That did not save. Check you are signed in.'); }
}
function bind(v, o, def, t, d) {
  const ch = now => changed(t, d, now), redo = () => { const y = scrollY; render(); scrollTo(0, y); };
  v.querySelectorAll('[data-k]').forEach(e => e.oninput = () => { o[e.dataset.k] = e.value; ch(); });
  v.querySelectorAll('[data-now]').forEach(b => b.onclick = () => { o[b.dataset.now] = nowT(); ch(true); redo(); });
  v.querySelectorAll('[data-today]').forEach(b => b.onclick = () => { o[b.dataset.today] = today(); ch(true); redo(); });
  v.querySelectorAll('[data-choice]').forEach(g => g.querySelectorAll('button').forEach(b => b.onclick = () => { const k = g.dataset.choice; o[k] = o[k] === b.dataset.v ? '' : b.dataset.v; ch(true); g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === o[k])); }));
  v.querySelectorAll('[data-checks]').forEach(g => { const k = g.dataset.checks; o[k] = o[k] || {};
    g.querySelectorAll('[data-l]').forEach(cb => cb.onchange = () => { o[k][cb.dataset.l] = cb.checked; ch(true); });
    g.querySelectorAll('[data-na]').forEach(b => b.onclick = () => { const x = b.dataset.na, na = o[k][x] !== 'na'; o[k][x] = na ? 'na' : false; ch(true);
      const row = b.closest('.ckrow'), cb = row.querySelector('input'); row.classList.toggle('na', na); b.classList.toggle('on', na); b.setAttribute('aria-pressed', na); cb.checked = false; cb.disabled = na; });
    const add = () => { const inp = g.querySelector('[data-addto]'), x = inp.value.trim(); if (!x) return; o[k][x] = true; ch(true); redo(); };
    g.querySelector('[data-addbtn]').onclick = add; g.querySelector('[data-addto]').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }; });
  v.querySelectorAll('[data-rows],[data-insp],[data-notif]').forEach(g => { const k = g.dataset.rows || g.dataset.insp || g.dataset.notif; o[k] = o[k] || [];
    g.querySelectorAll('[data-c]').forEach(e => e.oninput = () => { o[k][+e.dataset.i][e.dataset.c] = e.value; ch(); });
    g.querySelectorAll('[data-c="opx"]').forEach(e => e.addEventListener('input', () => { const r = o[k][+e.dataset.i]; r.ops = opsText(r); }));
    g.querySelectorAll('[data-c="tool"]').forEach(e => e.addEventListener('change', () => { if (k === 'operators') redo(); }));
    g.querySelectorAll('[data-op]').forEach(b => b.onclick = () => { const r = o[k][+b.dataset.op]; r.opl = r.opl || []; const j = r.opl.findIndex(x => x.n === b.dataset.n); if (j >= 0) r.opl.splice(j, 1); else r.opl.push({ n: b.dataset.n, l: b.dataset.l }); r.ops = opsText(r); ch(true); redo(); });
    g.querySelectorAll('[data-opname]').forEach(inp => { const i = +inp.dataset.opname, r = o[k][i], key = toolKey(r.tool || ''), sel = g.querySelector('[data-oplv="' + i + '"]');
      const lv = n => { const p = S.people.find(x => x.name.toLowerCase() === String(n).toLowerCase()); return (p && key && (p.lv || {})[key]) || ''; };
      const setLv = () => { const l = lv(inp.value.trim()); if (l) sel.value = l; };
      const add = () => { const n = inp.value.replace(/\s+/g, ' ').trim(); if (!n) { toast('Type or pick the person’s name.'); return; }
        const known = allNames().find(x => x.toLowerCase() === n.toLowerCase()) || n; r.opl = r.opl || [];
        if (r.opl.some(x => x.n.toLowerCase() === known.toLowerCase())) { toast(esc(known) + ' is already an operator.'); return; }
        const l = sel.value; r.opl.push({ n: known, l }); r.ops = opsText(r);
        // someone new, or with no level for this tool yet: keep it on the competency register so nobody types it again
        if (key && !lv(known)) { let p = S.people.find(x => x.name.toLowerCase() === known.toLowerCase());
          if (!p) { const mem = S.members.find(m => m.name.toLowerCase() === known.toLowerCase()); p = { name: known, phone: (mem && mem.phone) || '', email: '', lv: {} }; S.people.push(p); }
          p.lv = Object.assign({}, p.lv, { [key]: l }); const { id, updated, updatedBy, ...rec } = p; C.put('people', C.siteId(known), rec).catch(() => {}); toast(esc(known) + ' added, and saved to the competency register at level ' + l + '.'); }
        ch(true); redo(); };
      picker(inp, () => allNames().filter(n => !(r.opl || []).some(x => x.n.toLowerCase() === n.toLowerCase())).map(n => ({ name: n, sub: lv(n) ? 'Level ' + lv(n) + ' on the register' : 'No level recorded for this tool' })), () => setLv());
      inp.addEventListener('change', setLv); inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      g.querySelector('[data-opadd="' + i + '"]').onclick = add; });
    g.querySelectorAll('[data-supname]').forEach(inp => { const r = o[k][+inp.dataset.supname], key = toolKey(r.tool || '');
      picker(inp, () => S.people.filter(p => key && /^[IT]$/.test((p.lv || {})[key] || '')).map(p => ({ name: p.name + ' (' + p.lv[key] + ')', sub: 'Level ' + p.lv[key] })), () => { r.sup = inp.value; ch(true); }); });
    g.querySelectorAll('[data-sup]').forEach(b => b.onclick = () => { const r = o[k][+b.dataset.sup]; r.sup = r.sup === b.dataset.v ? '' : b.dataset.v; ch(true); redo(); });
    g.querySelectorAll('[data-ic]').forEach(cb => cb.onchange = () => { const r = o[k][+cb.dataset.i]; r.ok = r.ok || []; r.ok[+cb.dataset.ic] = cb.checked; ch(true); });
    g.querySelectorAll('[data-nd]').forEach(cb => cb.onchange = () => { const r = o[k][+cb.dataset.nd]; r.done = cb.checked; if (cb.checked && !r.date) r.date = today(); ch(true); redo(); });
    g.querySelectorAll('[data-rdel]').forEach(b => b.onclick = () => { o[k].splice(+b.dataset.rdel, 1); ch(true); redo(); });
    const ad = g.querySelector('[data-radd]'); if (ad) ad.onclick = () => { o[k].push({}); ch(true); redo(); const ins = document.querySelectorAll('[data-' + (g.dataset.rows ? 'rows' : 'insp') + '="' + k + '"] .rowc:last-of-type input[type=text]'); if (ins[0]) ins[0].focus(); }; });
  const rg = v.querySelector('[data-reg]');
  if (rg) { const k = rg.dataset.reg; o[k] = o[k] || [];
    const add = () => { const n = $('regName').value.replace(/\s+/g, ' ').trim(); if (!n) { toast('Type the person’s name.'); return; }
      if (o[k].some(r => r.name.toLowerCase() === n.toLowerCase())) { toast(esc(n) + ' is already on the list.'); return; }
      o[k].push(S.regAfter ? { name: n, on: '✓', off: '✓', inj: 'N', by: (C.realUser || C.user).email, late: true } : { name: n }); ch(true); redo();
      if (!S.people.some(p => p.name.toLowerCase() === n.toLowerCase())) { const mem = S.members.find(m => m.name.toLowerCase() === n.toLowerCase()); const np = { name: n, phone: (mem && mem.phone) || '', email: '', lv: {} }; S.people.push(np); C.put('people', C.siteId(n), np).catch(() => {}); } };
    picker($('regName'), () => allNames().filter(n => !o[k].some(r => r.name.toLowerCase() === n.toLowerCase())).map(n => { const pp = S.people.find(p => p.name.toLowerCase() === n.toLowerCase()); return { name: n, sub: pp ? P.toolSummary(pp) : 'Club member' }; }), () => add());
    $('regAdd').onclick = add; $('regName').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    rg.querySelectorAll('[data-on]').forEach(b => b.onclick = () => { const r = o[k][+b.dataset.on]; r.on = nowT(); r.by = (C.realUser || C.user).email; if (!r.inj) r.inj = 'N'; ch(true); redo(); toast(esc(r.name) + ' signed on.'); });
    rg.querySelectorAll('[data-off]').forEach(b => b.onclick = () => { const r = o[k][+b.dataset.off]; r.off = nowT(); ch(true); redo(); toast(esc(r.name) + ' signed off.'); });
    $('regAfter').onchange = e => { S.regAfter = e.target.checked; };
    if ($('regOffAll')) $('regOffAll').onclick = () => { o[k].forEach(r => { if (r.on && !r.off) r.off = nowT(); }); ch(true); redo(); toast('Everyone is signed off.'); };
    rg.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => { delete o[k][+b.dataset.undo].off; ch(true); redo(); });
    rg.querySelectorAll('[data-inj]').forEach(g => g.querySelectorAll('button').forEach(b => b.onclick = () => { o[k][+g.dataset.inj].inj = b.dataset.v; ch(true); redo(); if (b.dataset.v === 'Y') toast('Record it on an SM-04 incident report from the work day screen.', 5000); }));
    rg.querySelectorAll('[data-regdel]').forEach(b => b.onclick = () => { const r = o[k][+b.dataset.regdel]; if (r.on && S.regDel !== r.name) { S.regDel = r.name; toast(esc(r.name) + ' is signed on. Tap ✕ again to take them off the register.', 5000); return; } S.regDel = ''; o[k].splice(+b.dataset.regdel, 1); ch(true); redo(); });
    if ($('regAllAt')) { $('regAllAt').oninput = e => { o.all_at = e.target.value; ch(); }; $('regAllNow').onclick = () => { o.all_at = nowT(); ch(true); redo(); }; }
    $('regAll').onchange = e => { o.all = e.target.checked; o.all_at = e.target.checked ? nowT() : ''; if (e.target.checked && o[k].some(r => r.on && !r.off)) toast('Some people are still signed on — sign them off too.', 5000); ch(true); redo(); };
  }
  $('fDone').onclick = () => {
    if (!o.done) { const miss = missing(t.f, o); if (miss) { toast('Before marking it complete: ' + miss, 6000); return; } }
    o.done = !o.done; if (o.done) o.done_by = (C.realUser || C.user).email, o.done_at = new Date().toISOString();
    ch(true); flush().then(() => { toast(o.done ? '✓ ' + def.code + ' marked complete.' : def.code + ' reopened.'); if (o.done) back(); else redo(); });
  };
  const ml = $('mailInc'); if (ml) ml.onclick = () => { flush(); const to = P.emails((S.packs[d.siteId] || {}).landowner_notify).join(',');
    location.href = 'mailto:' + to + '?cc=committee@cloudbase.org.nz&subject=' + encodeURIComponent('AHGPC incident / near-miss report — ' + d.site + ' — ' + (o.date || d.date)) + '&body=' + encodeURIComponent(textOf(def, o, d)); };
}
// the few things a form must have before it counts as complete
function missing(f, o) {
  if (f === 'sm01') { if (!o.decision) return 'choose PROCEED or POSTPONE.'; if (!String(o.signed || '').trim()) return 'type the Site Monitor’s name at the bottom.'; }
  if (f === 'sm02') { if (!(o.reg || []).some(r => r.on)) return 'sign on at least one person.'; if ((o.reg || []).some(r => r.on && !r.off)) return 'sign everyone off first.'; if (!o.all) return 'tick “All volunteers accounted for at finish”.'; }
  if (f === 'sm04') { if (!Object.values(o.type || {}).some(Boolean)) return 'tick what type of event it was.'; if (!String(o.what || '').trim()) return 'describe what happened.'; }
  if (f === 'sm05') { if (!o.asplanned) return 'say whether the work was completed as planned.'; if (!String(o.signed || '').trim()) return 'type the Site Monitor’s name at the bottom.'; }
  return '';
}

// ---------------------------------------------------------------- 6. the completed forms, to read, print or save as a PDF
function show(it, o) {
  const [kind, k, label, a] = it, val = o[k];
  const row = (l, h) => '<tr><th>' + esc(l) + '</th><td>' + (h || '<span class="blank">—</span>') + '</td></tr>';
  if (kind === 'h') return '</table><h4>' + esc(k) + '</h4><table class="ro">';
  if (kind === 'h2') return '</table><h5>' + esc(k) + '</h5><table class="ro">';
  if (kind === 'checks') { const c = val || {}, all = a.concat(Object.keys(c).filter(x => !a.includes(x))); return '</table><ul class="rock">' + all.map(x => (c[x] === 'na' ? '<li class="n">N/A <s>' + esc(x) + '</s></li>' : '<li class="' + (c[x] ? 'y' : 'n') + '">' + (c[x] ? '☑' : '☐') + ' ' + esc(x) + '</li>')).join('') + '</ul><table class="ro">'; }
  if (kind === 'rows') { const rows = (val || []).filter(r => a.some(c => r[c[0]])); return '</table>' + (label ? '<div class="rol">' + esc(label) + '</div>' : '') + (rows.length ? '<table class="rot"><tr>' + a.map(c => '<th>' + esc(c[1]) + '</th>').join('') + '</tr>' + rows.map(r => '<tr>' + a.map(c => '<td>' + esc(r[c[0]] || '') + '</td>').join('') + '</tr>').join('') + '</table>' : '<div class="blank">None recorded</div>') + '<table class="ro">'; }
  if (kind === 'insp') { const rows = (val || []).filter(r => r.tool || (r.ok || []).some(Boolean)); return '</table>' + (rows.length ? '<table class="rot"><tr><th>Tool / ID</th>' + P.INSP.map(x => '<th>' + esc(x) + '</th>').join('') + '</tr>' + rows.map(r => '<tr><td>' + esc(r.tool || '') + '</td>' + P.INSP.map((x, j) => '<td class="c">' + ((r.ok || [])[j] ? '☑' : '☐') + '</td>').join('') + '</tr>').join('') + '</table>' : '<div class="blank">No powered tools inspected</div>') + '<table class="ro">'; }
  if (kind === 'notif') return '</table><table class="rot"><tr><th>Notified</th><th>Done</th><th>Who / how</th><th>Date</th></tr>' + (val || []).map(r => '<tr><td>' + esc(r.who) + '</td><td class="c">' + (r.done ? '☑' : '☐') + '</td><td>' + esc(r.how || '') + '</td><td>' + esc(nice(r.date)) + '</td></tr>').join('') + '</table><table class="ro">';
  if (kind === 'signon') { const reg = val || []; return '</table><div class="decl">' + esc(P.DECL) + '</div>' + (reg.length ? '<table class="rot"><tr><th>Name</th><th>Tools &amp; level</th><th>Signed on (ticked by)</th><th>Signed off</th><th>Injury / near miss?</th></tr>' + reg.map(r => { const pp = S.people.find(p => p.name.toLowerCase() === r.name.toLowerCase());
      return '<tr><td>' + esc(r.name) + '</td><td>' + esc(P.toolSummary(pp)) + '</td><td>' + (r.on ? '☑ ' + esc(r.by || '') + (r.late ? ' (recorded after the day)' : '') : '☐ not signed on') + '</td><td class="c">' + (r.off ? '☑' : (r.on ? '☐' : '')) + '</td><td class="c">' + esc(r.on ? (r.inj || 'N') : '') + '</td></tr>'; }).join('') + '</table>' : '<div class="blank">Nobody on the register</div>') +
      '<p>' + (o.all ? '☑' : '☐') + ' All volunteers accounted for at finish' + (o.all_at ? ' — ' + esc(o.all_at) : '') + '</p><table class="ro">'; }
  if (kind === 'when') return row(label, /^\d{4}-\d{2}-\d{2}/.test(val) ? esc(nice(val.slice(0, 10))) : esc(val));
  if (kind === 'date') return row(label, val ? esc(nice(val)) : '');
  return row(label, val ? esc(val).replace(/\n/g, '<br>') : '');
}
function formRO(def, o, d, n) {
  return '<section class="rof"><div class="roh"><span class="fc">' + def.code + '</span><div><b>' + esc(def.title) + (n ? ' ' + n : '') + '</b><br><span class="muted">' + esc(d.site) + ' · ' + esc(nice(d.date)) + ' · ' + (o.done ? 'Marked complete' + (o.done_by ? ' by ' + esc(o.done_by) : '') + (o.done_at ? ' on ' + esc(nice(o.done_at.slice(0, 10))) : '') : 'Not marked complete') + '</span></div></div><table class="ro">' + def.items.map(it => show(it, o)).join('') + '</table></section>';
}
function textOf(def, o, d) {   // plain words for an email
  const L = ['AHGPC ' + def.code + ' ' + def.title, 'Site: ' + d.site, ''];
  def.items.forEach(([kind, k, label, a]) => { const val = o[k];
    if (kind === 'h' || kind === 'h2') L.push('', k.toUpperCase());
    else if (kind === 'checks') Object.keys(val || {}).filter(x => val[x]).forEach(x => L.push((val[x] === 'na' ? '[N/A] ' : '[x] ') + x));
    else if (kind === 'rows') (val || []).forEach(r => { const s = a.map(c => r[c[0]]).filter(Boolean).join(' | '); if (s) L.push('- ' + s); });
    else if (kind === 'notif') (val || []).forEach(r => L.push((r.done ? '[x] ' : '[ ] ') + r.who + (r.how ? ' — ' + r.how : '') + (r.date ? ' — ' + r.date : '')));
    else if (val) L.push(label + ': ' + val); });
  return L.join('\n').replace(/\n{3,}/g, '\n\n');
}
function vPrint(t, v) {
  const d = dayOf(t.id); if (!d) { v.innerHTML = backBtn() + '<div class="empty">That work day is no longer here.</div>'; wireUp(v); return; }
  const defs = P.forms(S.packs[d.siteId]), inc = formOf(d, 'sm04') || [];
  const one = f => { const o = formOf(d, f); return o ? formRO(defs[f], o, d) : '<section class="rof"><div class="roh"><span class="fc">' + defs[f].code + '</span><div><b>' + esc(defs[f].title) + '</b><br><span class="muted">Not started</span></div></div></section>'; };
  v.innerHTML = '<div class="noprint">' + backBtn('Work day') + '<button class="big gold" type="button" id="doPrint">🖨 Print or save as a PDF</button><div class="hintl">On a phone, choose “Save as PDF” as the printer to keep or send a copy.</div></div>' +
    '<div class="rodoc"><div class="rotop"><img src="assets/logo.png" alt=""><div><div class="club">Auckland Hang Gliding &amp; Paragliding Club</div><h2>Work day record — ' + esc(d.site) + '</h2><div>' + esc(nice(d.date)) + ' · ' + esc(d.status || 'Planned') + '</div></div></div>' +
    one('sm01') + one('sm02') + inc.map((o, i) => formRO(defs.sm04, o, d, i + 1)).join('') + (inc.length ? '' : '<section class="rof"><div class="roh"><span class="fc">SM-04</span><div><b>Incident / near-miss report</b><br><span class="muted">No incidents or near misses reported</span></div></div></section>') + one('sm05') +
    '<p class="muted">Recorded in the AHGPC Club App. Names on the sign-on register were ticked on by the person named, after the briefing.</p></div>';
  wireUp(v); $('doPrint').onclick = () => window.print();
}

// a form looked up from a reference, with no work day open: what it asks, and a way to start one
function vFormRef(t, v) {
  const def = P.forms(S.packs[t.site])[t.f]; if (!def) { v.innerHTML = backBtn() + '<div class="empty">Form not found.</div>'; wireUp(v); return; }
  v.innerHTML = backBtn() + '<div class="hintl">This is what ' + def.code + ' asks. To fill it in, start a work day for the site.</div>' +
    '<div class="rodoc">' + formRO(def, {}, { site: t.site ? siteName(t.site) : 'Any site', date: '' }) + '</div>' +
    (t.site ? '<button class="big gold" type="button" id="toSite">Go to ' + esc(siteName(t.site)) + ' work days</button>' : '');
  wireUp(v); if ($('toSite')) $('toSite').onclick = () => push({ v: 'site', id: t.site });
}

// ---------------------------------------------------------------- 7. SM-03 tool competency register (the club people list)
function vPeople(t, v) {
  const q = (t.q || '').toLowerCase(), list = S.people.slice().sort((a, b) => a.name.localeCompare(b.name)).filter(p => !q || p.name.toLowerCase().includes(q));
  v.innerHTML = backBtn() + '<div class="fhead"><span class="fc">SM-03</span><div><h2 class="ttl" style="margin:0">Tool competency register</h2><div class="muted">Who can use which powered tool, and at what level</div></div></div>' +
    '<div class="note lvl"><div><b>T</b> Trainer — can train and assess others</div><div><b>I</b> Independent — operates on their own</div><div><b>S</b> Supervised — I or T nearby, checking in</div><div><b>L</b> Learner — I or T alongside at all times</div><div class="muted">Blank = does not use that tool. Levels are set by the Site Monitor or a Trainer after watching the person use the tool.</div>' +
    '<div class="card"><label class="lbl" for="ppName" style="margin-top:0">Add a person</label><input type="text" id="ppName" list="memList" placeholder="Start typing a name, e.g. Tony Ross" autocomplete="off">' + memberList() + '<input type="tel" id="ppPhone" placeholder="Phone (optional)" style="margin-top:8px"><button class="big dark" type="button" id="ppAdd">➕ Add to the register</button></div>' +
    '<input type="search" id="ppFind" placeholder="Find a person…" value="' + esc(t.q || '') + '" style="margin-top:12px">' +
    (list.map(p => '<details class="pk pp" data-pp="' + esc(p.name) + '"><summary>' + esc(p.name) + '<span class="muted" style="font-weight:normal"> · ' + esc(P.toolSummary(p)) + '</span></summary><div class="pkb">' + (p.phone ? '<p>' + fmt(p.phone) + '</p>' : '') +
      '<div class="lvgrid">' + P.TOOLCOLS.map(c => '<label class="sl">' + c[1] + ' (' + c[2] + ')<select data-lv="' + c[0] + '">' + P.LEVELS.map(l => '<option value="' + l[0] + '"' + (((p.lv || {})[c[0]] || '') === l[0] ? ' selected' : '') + '>' + l[1] + '</option>').join('') + '</select></label>').join('') + '</div>' +
      (p.lvBy ? '<p class="muted">Last set by ' + esc(p.lvBy) + (p.lvDate ? ' on ' + esc(nice(p.lvDate)) : '') + '</p>' : '') + '</div></details>').join('') || '<div class="empty">' + (q ? 'Nobody matches.' : 'Nobody on the register yet.') + '</div>');
  wireUp(v);
  picker($('ppName'), () => S.members.filter(m => !S.people.some(p => p.name.toLowerCase() === m.name.toLowerCase())).map(m => ({ name: m.name, sub: m.phone || '' })), () => $('ppName').oninput());
  $('ppName').oninput = () => { const mem = S.members.find(m => m.name.toLowerCase() === $('ppName').value.trim().toLowerCase()); if (mem && mem.phone && !$('ppPhone').value) $('ppPhone').value = mem.phone; };
  $('ppFind').oninput = e => { t.q = e.target.value; const pos = e.target.selectionStart; render(); const f = $('ppFind'); f.focus(); f.setSelectionRange(pos, pos); };
  $('ppAdd').onclick = async () => { const n = $('ppName').value.replace(/\s+/g, ' ').trim(); if (!n) { toast('Type the person’s name.'); return; }
    if (S.people.some(p => p.name.toLowerCase() === n.toLowerCase())) { toast(esc(n) + ' is already on the register.'); return; }
    const mem = S.members.find(m => m.name.toLowerCase() === n.toLowerCase());
    const np = { name: mem ? mem.name : n, phone: $('ppPhone').value.trim() || (mem && mem.phone) || '', email: '', lv: {} }; S.people.push(np);
    try { await C.put('people', C.siteId(n), np); toast(esc(n) + ' added.'); } catch (e) { toast('Could not add: ' + esc(e.code || e.message)); } render(); };
  v.querySelectorAll('[data-pp]').forEach(box => box.querySelectorAll('[data-lv]').forEach(sel => sel.onchange = async () => {
    const p = S.people.find(x => x.name === box.dataset.pp); if (!p) return; p.lv = Object.assign({}, p.lv); if (sel.value) p.lv[sel.dataset.lv] = sel.value; else delete p.lv[sel.dataset.lv];
    p.lvBy = (C.realUser || C.user).name; p.lvDate = today();
    const { id, updated, updatedBy, ...data } = p;
    try { await C.put('people', C.siteId(p.name), data); toast(esc(p.name) + ': ' + esc(P.toolSummary(p)) + '.'); } catch (e) { toast('Could not save: ' + esc(e.code || e.message)); }
    box.querySelector('summary .muted').textContent = ' · ' + P.toolSummary(p);
  }));
}

// ---------------------------------------------------------------- start
Nav.initPage();
$('acct').onclick = () => { location.href = 'index.html'; };
addEventListener('beforeunload', () => { flush(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
let un = [], restored = false;
function watch() {
  un.forEach(u => u && u()); un = [];
  if (C.mode === 'local') { render(); return; }
  un.push(C.watch('sites', l => { S.marks = {}; l.forEach(d => { const m = parse(d.markup); if (m) S.marks[d.id] = m; }); if (top().v === 'pack' && !mapObj) render(); }));
  if (C.isTeam()) {
    let got = 0; const ok = () => { if (++got >= 2) { S.ready = true; if (!restored) { restored = true; restore(); } else render(); } };
    let p1 = false, d1 = false;
    un.push(C.watch('packs', l => { S.packs = {}; l.forEach(d => { if (d.id === '_members') { S.members = parse(d.pack) || []; return; } if (d.id[0] !== '_') { const p = parse(d.pack); if (p) S.packs[d.id] = p; } }); if (!p1) { p1 = true; ok(); } else if (['home', 'site'].includes(top().v)) render(); }));
    un.push(C.watch('workdays', l => {
      // keep what is being typed on this phone; take everyone else's changes
      const t = top(), mine = t.v === 'form' ? dayOf(t.id) : null;
      S.days = l.map(d => (mine && d.id === mine.id) ? Object.assign({}, d, { [t.f]: mine[t.f], status: mine.status }) : d);
      if (!d1) { d1 = true; ok(); } else if (['home', 'site', 'day', 'print'].includes(top().v)) render(); }));
    un.push(C.watch('people', l => { S.people = l.map(({ id, updated, updatedBy, ...p }) => p).filter(p => p.name); if (top().v === 'people' && document.activeElement && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT') render(); }));
  }
  render();
}
function restore() {
  let want = []; try { want = JSON.parse(sessionStorage.getItem('ahgpc-wd-stack') || '[]'); } catch (e) {}
  const q = new URLSearchParams(location.search).get('site'); if (q && !want.length) want = [{ v: 'site', id: q }];
  stack = []; render();
  want.forEach(w => { if ((w.v === 'day' || w.v === 'form' || w.v === 'print') && !dayOf(w.id)) return; stack.push(w); Nav.open('wd' + stack.length, () => { flush(); stack.pop(); remember(); cur = null; render(); }); });
  remember(); render();
}
fetch('data/sites.json').then(r => r.json()).then(s => { S.sites = s; render(); }).catch(() => {});
C.on('auth', watch); C.on('access', watch);
await C.ready; watch();
window.__wd = { S, push, render, top, flush, status };
