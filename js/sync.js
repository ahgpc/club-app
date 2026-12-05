// AHGPC Club App — keeps the Site Plan Builder (maintenance.html) in step with the club's cloud.
// The builder saves everything through store(key, value). This wraps store() so that:
//  • a site's plan (map markup) and site pack details go to the cloud when the person may change that site;
//  • the people list and tool competency go to the cloud for the team;
//  • changes made by others arrive live and the open site refreshes when the person is not mid-edit.
import C from './cloud.js';

const PRE = 'ahgpc-siteplan:', LOCAL = new Set([PRE + 'last', PRE + 'air', PRE + 'test', PRE + 'custom']);
const W = window, $ = id => document.getElementById(id);
const sent = {}, timers = {}, warned = {};
let applying = false, pendingRefresh = false, status = 'saved', packsReady = false;
const noUnderscore = (k, v) => (k && k[0] === '_' ? undefined : v);
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const nameOf = {}; (W.SITES || []).forEach(s => { nameOf[C.siteId(s.name)] = s.name; });

// ---------------------------------------------------------------- status chip in the builder header and phone bar
// Only this site's Site Monitor, the committee and administrators can change a site. Everyone else sees it view only.
function readOnly() {
  const site = W.state && W.state.site; if (C.mode === 'local') return false;
  return !site || (site.custom ? !C.isTeam() : !C.canEditSite(C.siteId(site.name)));
}
function chipHTML() {
  const site = W.state && W.state.site, id = site ? C.siteId(site.name) : '';
  const ro = readOnly(); W.READONLY = ro; document.body.classList.toggle('readonly', ro);
  const rb = $('robanner'); if (rb) rb.innerHTML = !ro ? '' : '👁 <b>View only.</b> ' + (!C.user ? 'Sign in on the home screen if you are this site’s Site Monitor or on the committee.' : C.role() === 'monitor' ? 'This is not one of your sites. You can look at everything; only its Site Monitor or the committee can change it.' : 'Only this site’s Site Monitor or the committee can change it.');
  if (C.mode === 'local') return '<span class="cc dev">Saved on this device</span>';
  if (!C.user) return '<a class="cc view" href="index.html">View only · Sign in</a>';
  if (ro) return '<span class="cc dev" title="Only this site’s Site Monitor or the committee can change it">👁 View only</span>';
  const t = { saved: '☁ Saved for the team', saving: '☁ Saving…', offline: '☁ Offline — saved here', 'offline-pending': '☁ Offline — will sync', refused: '⚠ Not saved to the team' }[status] || '☁ Saved for the team';
  return '<span class="cc ' + (status === 'refused' ? 'bad' : 'ok') + '">' + t + '</span>';
}
function paintChip() { document.querySelectorAll('.cloudchip').forEach(e => { e.innerHTML = chipHTML(); }); }
C.on('status', s => { status = s; paintChip(); });

// ---------------------------------------------------------------- sending
function schedule(key, fn, ms) { clearTimeout(timers[key]); timers[key] = setTimeout(() => { delete timers[key]; fn(); }, ms || 1200); }
function siteValue(name) {
  let d = parse(W.store(PRE + name));
  if (!d && W.SEEDS && W.SEEDS[name]) d = JSON.parse(JSON.stringify(W.SEEDS[name]));
  return d;
}
async function pushSite(name) {
  const id = C.siteId(name), d = siteValue(name);
  if (!d) return;
  if (!C.canEditSite(id)) { if (C.user && !warned[id]) { warned[id] = 1; W.toast && W.toast('Saved on this device. Only this site’s Site Monitor or the committee can change it for everyone.'); } paintChip(); return; }
  const markup = JSON.stringify({ features: d.features || [], title: d.title || '', by: d.by || '', date: d.date || '', dir: d.dir || '', views: d.views || { overview: null, detail: null }, siteLL: d.siteLL || null }, noUnderscore);
  try {
    if (markup !== sent['m:' + id]) { sent['m:' + id] = markup; await C.put('sites', id, { name, markup }); }
    // site packs hold contact details that only the team sees; never send one before the club's copy has arrived
    if (d.pack && C.isTeam() && !packsReady) { schedule('site:' + name, () => pushSite(name), 1500); return; }
    if (d.pack) { const pk = JSON.stringify(d.pack); if (pk !== sent['p:' + id]) { sent['p:' + id] = pk; await C.put('packs', id, { name, pack: pk }); } }
  } catch (e) { console.warn('site save', e); }
}
async function pushPeople() {
  if (!C.isTeam()) return;
  const list = parse(W.store(PRE + 'people')) || [];
  for (const p of list) {
    if (!p || !p.name) continue;
    const id = C.siteId(p.name), js = JSON.stringify(p);
    if (js === sent['person:' + id]) continue;
    sent['person:' + id] = js;
    try { await C.put('people', id, JSON.parse(js)); } catch (e) { console.warn('person save', e); }
  }
}

// ---------------------------------------------------------------- receiving
function busy() {
  const ae = document.activeElement;
  return (W.active) || (W.drawPts && W.drawPts.length) || (W.editId !== null && W.editId !== undefined) ||
    (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && $('side') && $('side').contains(ae)) || document.querySelector('.leaflet-dragging');
}
function refreshCurrent() {
  if (busy()) { pendingRefresh = true; return; }
  pendingRefresh = false;
  const c = W.map.getCenter(), z = W.map.getZoom(), sc = $('scroll') ? $('scroll').scrollTop : 0;
  applying = true;
  try { W.selectSite($('site').value); } finally { applying = false; }
  W.map.setView(c, z, { animate: false }); if ($('scroll')) $('scroll').scrollTop = sc;
  paintChip();
}
setInterval(() => { if (pendingRefresh && !busy()) refreshCurrent(); }, 1500);
function apply(name, kind, str) {
  if (!name || !str) return;
  const key = PRE + name, id = C.siteId(name);
  if (timers['site:' + name]) return;                       // this device has unsent changes to that site; they win
  const remote = parse(str); if (!remote) return;
  const local = parse(W.store(key)) || (W.SEEDS && W.SEEDS[name] ? JSON.parse(JSON.stringify(W.SEEDS[name])) : {});
  let next;
  if (kind === 'markup') {
    const cur = JSON.stringify({ features: local.features || [], title: local.title || '', by: local.by || '', date: local.date || '', dir: local.dir || '', views: local.views || { overview: null, detail: null }, siteLL: local.siteLL || null }, noUnderscore);
    sent['m:' + id] = str;
    if (cur === str) return;
    next = Object.assign({}, local, remote);
  } else {
    sent['p:' + id] = str;
    if (JSON.stringify(local.pack || null) === str) return;
    next = Object.assign({}, local, { pack: remote });
  }
  applying = true; try { W.store(key, JSON.stringify(next)); } finally { applying = false; }
  if (W.state && W.state.site && W.state.site.name === name) refreshCurrent();
}
function applyPeople(list) {
  const local = parse(W.store(PRE + 'people')) || [], byId = {};
  local.forEach(p => { byId[C.siteId(p.name)] = p; });
  let changed = false;
  list.forEach(d => {
    const { id, updated, updatedBy, ...p } = d;
    const js = JSON.stringify(p); sent['person:' + id] = js;
    if (timers.people) return;
    if (JSON.stringify(byId[id] || null) !== js) { byId[id] = p; changed = true; }
  });
  if (!changed) return;
  const merged = Object.values(byId).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  applying = true; try { W.store(PRE + 'people', JSON.stringify(merged)); } finally { applying = false; }
  W.PEOPLE = merged;
  const ae = document.activeElement;
  if (W.peopleRender && !(ae && $('pkpeople') && $('pkpeople').contains(ae))) W.peopleRender();
  // anyone added on this device before the cloud knew them goes up now
  if (merged.length > list.length) schedule('people', pushPeople, 500);
}

// Site Monitor phone numbers are not in the public app; the team gets them from the club's cloud
function contacts(str) {
  const c = parse(str); if (!c || !c.monitors || !W.SITES) return;
  let changed = false;
  W.SITES.forEach(s => { const m = c.monitors[s.name]; if (m && s.monitor !== m) { s.monitor = m; changed = true; } });
  if (changed && W.state && W.state.site && c.monitors[W.state.site.name]) refreshCurrent();
}

// ---------------------------------------------------------------- start
const orig = W.store;
W.store = function (k, v) {
  const r = orig(k, v);
  // a wiped device copy ('null') is never sent: the club's shared copy must not be replaced by the built-in starter plan
  if (v !== undefined && v !== 'null' && !applying && !W.AUTO_STORE && C.mode !== 'local' && k.indexOf(PRE) === 0 && !LOCAL.has(k)) {
    if (k === PRE + 'people') schedule('people', pushPeople, 800);
    else schedule('site:' + k.slice(PRE.length), () => pushSite(k.slice(PRE.length)));
  }
  return r;
};
const sel = $('site'); if (sel) sel.addEventListener('change', () => setTimeout(paintChip, 50));
// tell the builder its changes are shared through the club's cloud (hides the old 'kept on this device' notes)
const cloudOn = () => { W.CLOUD_SYNC = C.mode !== 'local'; if (W.seedNote && W.state && W.state.site) W.seedNote(); };
cloudOn(); paintChip();
await C.ready;
// The Site plan builder is for Site Monitors, the committee and administrators. Everyone else gets the flying sites map
// and the safety plans; site packs are read in Site packs & work days once signed in.
function gate() {
  let g = $('teamGate'); const shut = C.mode !== 'local' && !C.isTeam();
  if (!shut) { if (g) g.remove(); document.documentElement.style.overflow = ''; return; }
  if (!g) { g = document.createElement('div'); g.id = 'teamGate'; document.body.appendChild(g); }
  g.style.cssText = 'position:fixed;inset:0;z-index:99990;background:#F6F3EC;overflow:auto;font-family:Arial,sans-serif;padding:max(16px,env(safe-area-inset-top)) 16px 24px';
  document.documentElement.style.overflow = 'hidden';
  const b = (h, t, gold) => '<a href="' + h + '" style="display:flex;align-items:center;justify-content:center;min-height:56px;margin:10px 0;border-radius:14px;font-weight:bold;font-size:18px;text-decoration:none;' + (gold ? 'background:#F5A623;color:#0D1117' : 'background:#fff;color:#0D1117;border:2px solid #0D1117') + '">' + t + '</a>';
  g.innerHTML = '<div style="max-width:520px;margin:0 auto;text-align:center"><img src="icon-192.png" alt="" style="width:84px;height:84px;border-radius:50%;background:#fff;margin:20px 0 6px"><h1 style="font-size:24px;margin:6px 0">Site plan builder</h1>' +
    '<p style="font-size:16px;line-height:1.5;color:#333">' + (C.user ? 'You’re signed in as <b>' + C.user.email.replace(/[<>&]/g, '') + '</b>, but the Site plan builder is only for Site Monitors and the committee. Ask a club administrator if you should have access.' :
      'The Site plan builder is for Site Monitors and the committee. Sign in on the home screen if that’s you.') + '</p>' +
    b('index.html', C.user ? '‹ Back to the club app' : 'Sign in on the home screen', true) + b('map.html', '🗺 Flying sites map') + b('workday.html', '📋 Site packs, work days &amp; safety plans') + '</div>';
}
gate(); C.on('auth', gate); C.on('access', gate);
cloudOn(); paintChip();
if (C.mode !== 'local') {
  let unP = null, unK = null;
  C.watch('sites', list => list.forEach(d => apply(d.name || nameOf[d.id], 'markup', d.markup)));
  const team = () => {
    if (unP) { unP(); unP = null; } if (unK) { unK(); unK = null; } packsReady = false;
    if (C.isTeam()) {
      unK = C.watch('packs', list => {
        list.forEach(d => { if (d.id === '_contacts') contacts(d.pack); else if (d.id[0] !== '_') apply(d.name || nameOf[d.id], 'pack', d.pack); });
        packsReady = true;
      });
      unP = C.watch('people', applyPeople);
    }
    paintChip();
    try { if (W.peopleRender && $('pkpeople')) W.peopleRender(); } catch (e) {}
  };
  team(); C.on('auth', team);
}
