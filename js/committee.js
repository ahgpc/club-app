// AHGPC Club App — Committee hub (committee.html).
// My actions · All actions · Meetings (next meeting, who has updated, AI summaries, decisions, incidents) · Admin.
import C from './cloud.js';
import { APP } from './config.js';
import * as H from './hub-core.js';
import * as Nav from './nav.js';
const { esc, STATUSES } = H;
const $ = id => document.getElementById(id);
const ST_IC = { Open: '○', 'In progress': '▶', Blocked: '⛔', Done: '✓', Closed: '■' };
const stCls = s => 'st-' + String(s || 'Open').replace(/\s+/g, '');
const AI_WARN = '<div class="aiwarn"><b>⚠ AI summary — check before relying on it.</b> AI makes mistakes: it can mishear names, numbers, sites and who agreed to what. Check it against the recording and your own notes. The approved minutes are the club’s official record.</div>';

const S = { tab: 'mine', actions: [], byId: new Map(), updates: {}, roster: [], access: {}, settings: {}, decisions: [], further: [], incidents: [], notes: [], log: [],
  f: { show: 'open', owner: '', q: '' }, ready: {}, unsub: [], deferred: false };
const TABS = [['mine', '✅', 'My actions'], ['all', '📋', 'All actions'], ['meet', '📅', 'Meetings'], ['admin', '⚙', 'Admin']];

/* ---------------------------------------------------------------- small helpers */
function toast(t, ms) { const e = $('toast'); e.innerHTML = t; e.style.display = 'block'; clearTimeout(e._t); e._t = setTimeout(() => { e.style.display = 'none'; }, ms || 4000); }
const meeting = () => H.meetingId(S.settings);
const upd = (a, m) => S.updates[H.updId(a, m || meeting())];
const histOf = a => Object.values(S.updates).filter(u => u.a === a.id).sort((x, y) => y.m.localeCompare(x.m));
const mineOwner = a => H.owns(a.owner, C.initials());
const canUpdate = a => C.isAdmin() || (C.isCommittee() && mineOwner(a));
const person = i => S.roster.find(r => r.i === i);
const meName = () => (person(C.initials()) || {}).name || (C.user && C.user.name) || '';
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const logOp = what => ({ coll: 'log', id: new Date().toISOString().replace(/[:.]/g, '-') + '-' + rid(), data: { at: new Date().toISOString(), byEmail: C.user.email, by: C.initials() || C.user.email, what: String(what).slice(0, 900) }, stamp: false });
function whenText() {
  const s = S.settings; if (!s.nextMeetingDate) return '';
  return H.fmtDate(s.nextMeetingDate, true).replace(/ \d{4}$/, '') + (s.nextMeetingTime ? ', ' + s.nextMeetingTime : '');
}
function awayText() {
  const n = H.daysBetween(H.todayIso(), S.settings.nextMeetingDate);
  if (n === null) return ''; if (n < 0) return 'date has passed — ask the Secretary to set the next one'; if (n === 0) return 'today'; if (n === 1) return 'tomorrow'; return 'in ' + n + ' days';
}
async function save(ops, okMsg) {
  try {
    const r = await C.commit(ops);
    toast(r === 'queued' ? '📶 Saved on this phone — it will send to the club when you have signal.' : (okMsg || '✓ Saved'));
    return true;
  } catch (e) {
    const code = String(e && (e.code || e.message) || e);
    toast(/permission/.test(code) ? '⚠ Not saved — you can only change your own actions. Ask the President or Secretary if this should be yours.' : '⚠ Not saved: ' + esc(code), 7000);
    return false;
  }
}
async function fileText(file) {
  if (/\.docx$/i.test(file.name)) await loadScript('lib/jszip.min.js');
  if (/\.docx$/i.test(file.name)) return file.arrayBuffer().then(b => window.JSZip.loadAsync(b)).then(z => z.file('word/document.xml').async('string')).then(x =>
    x.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\n{3,}/g, '\n\n').trim());
  return file.text();
}
function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function loadScript(src) { return new Promise((res, rej) => { if (document.querySelector('script[src="' + src + '"]')) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); }); }

/* ---------------------------------------------------------------- sheets (pop-ups); the phone's Back button closes them (js/nav.js) */
let sheetOpen = false;
function openSheet(title, html, mount) {
  $('shTitle').textContent = title; $('shBody').innerHTML = html; $('veil').style.display = 'block'; $('sheet').style.display = 'flex';
  document.body.classList.add('noscroll'); $('shBody').scrollTop = 0;
  if (!sheetOpen) { sheetOpen = true; Nav.open('sheet', () => closeSheet(true)); }
  if (mount) mount($('shBody'));
}
function closeSheet(fromPop) {
  if (!sheetOpen) return; sheetOpen = false;
  $('veil').style.display = 'none'; $('sheet').style.display = 'none'; $('shBody').innerHTML = ''; document.body.classList.remove('noscroll');
  if (!fromPop) Nav.closed('sheet');
  if (S.deferred) { S.deferred = false; render(); }
}
Nav.initPage();   // Back (on screen or the phone's) returns to the club app home; pop-ups close first
$('shClose').onclick = () => closeSheet(); $('veil').onclick = () => closeSheet();
// a "tap again to confirm" button instead of browser pop-ups
function armed(btn, label, fn) {
  btn.onclick = () => {
    if (btn.dataset.armed) { fn(); return; }
    const was = btn.innerHTML; btn.dataset.armed = 1; btn.innerHTML = label; btn.classList.add('armed');
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.innerHTML = was; btn.classList.remove('armed'); } }, 4000);
  };
}

/* ---------------------------------------------------------------- header, tabs, sign-in */
function renderTop() {
  const u = C.user;
  $('acct').innerHTML = u ? esc((C.initials() ? C.initials() + ' · ' : '') + (meName() || u.name)) : 'Sign in';
  $('acct').style.display = C.mode === 'local' ? 'none' : '';
  const show = C.isCommittee();
  $('tabs').style.display = show ? '' : 'none';
  document.body.classList.toggle('hastabs', show);
  $('tabs').innerHTML = TABS.filter(t => t[0] !== 'admin' || C.isAdmin()).map(([k, ic, l]) => {
    let n = '';
    if (k === 'mine' && S.ready.actions) { const c = H.myCounts(S.actions, S.updates, S.settings, C.initials()); if (c.todo) n = '<span class="n">' + c.todo + '</span>'; }
    return '<button type="button" class="' + (S.tab === k ? 'on' : '') + '" data-tab="' + k + '"><span class="ti">' + ic + '</span><span class="tl">' + l + '</span>' + n + '</button>';
  }).join('');
  $('tabs').querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => go(b.dataset.tab); });
}
function go(tab) {
  if (tab === 'admin' && !C.isAdmin()) tab = 'mine';
  S.tab = tab; try { localStorage.setItem('ahgpc-com-tab', tab); } catch (e) {}
  if (location.hash !== '#' + tab) history.replaceState(history.state, '', '#' + tab);
  render(); scrollTo(0, 0);
}
function signInView() {
  return '<div class="hero"><div class="hic">🔒</div><h2>Committee hub</h2><p>Your actions, the action register and the meeting record for the AHGPC committee. Sign in with the email address the club has for you.</p>' +
    '<button class="big gbtn" id="gIn" type="button">' + GLOGO + 'Sign in with Google</button>' +
    '<div class="or">or get a sign-in link by email</div><input type="email" id="linkEmail" class="bigin" placeholder="Your email address" autocomplete="email">' +
    '<button class="big dark" id="linkBtn" type="button">Email me a sign-in link</button><p class="muted" id="signMsg"></p></div>';
}
const GLOGO = '<svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
function wireSignIn() {
  const g = $('gIn'); if (!g) return;
  g.onclick = async () => { try { await C.signInGoogle(); } catch (e) { $('signMsg').textContent = 'Sign-in did not finish: ' + (e.code || e.message); } };
  $('linkBtn').onclick = async () => {
    const em = $('linkEmail').value.trim(); if (!/^\S+@\S+\.\S+$/.test(em)) { $('signMsg').textContent = 'Type your email address first.'; return; }
    try { await C.sendLink(em); $('signMsg').innerHTML = '✉ Link sent to <b>' + esc(em) + '</b>. Open it on this phone or computer to finish signing in.'; } catch (e) { $('signMsg').textContent = 'Could not send the link: ' + (e.code || e.message); }
  };
}
$('acct').onclick = () => {
  if (!C.user) { go('mine'); const e = $('linkEmail'); if (e) e.focus(); return; }
  const p = person(C.initials());
  openSheet('Your account', '<p><b>' + esc(meName()) + '</b><br>' + esc(C.user.email) + '</p><p>Role: <b>' + esc(C.roleLabel()) + '</b>' + (C.initials() ? ' · Initials <b>' + esc(C.initials()) + '</b>' : '') + (p && p.position ? '<br>' + esc(p.position) : '') + '</p>' +
    (C.isCommittee() && !C.initials() ? '<div class="note">Your initials are not set, so the app can’t tell which actions are yours. Ask the President or Secretary to add them in Admin › Committee members.</div>' : '') +
    '<a class="big line" href="index.html">⌂ Club app home</a><button class="big line" id="outBtn" type="button">Sign out</button>', b => {
    $('outBtn').onclick = async () => { await C.signOut(); closeSheet(); toast('Signed out.'); };
  });
};

/* ---------------------------------------------------------------- data */
function stopWatches() { S.unsub.forEach(u => { try { u(); } catch (e) {} }); S.unsub = []; S.ready = {}; }
function startWatches() {
  stopWatches();
  if (!C.isCommittee()) return;
  const w = (coll, fn) => S.unsub.push(C.watch(coll, list => { fn(list); S.ready[coll] = true; schedule(); }));
  w('actions', l => { S.actions = l.sort((a, b) => String(a.id).localeCompare(String(b.id))); S.byId = new Map(l.map(a => [a.id, a])); });
  w('updates', l => { const o = {}; l.forEach(u => { o[u.id] = u; }); S.updates = o; });
  w('roster', l => { S.roster = l.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || String(a.i).localeCompare(String(b.i))); });
  w('hub', l => { S.settings = (l.find(d => d.id === 'settings') || {}); });
  w('decisions', l => { S.decisions = l; });
  w('further', l => { S.further = l; });
  w('incidents', l => { S.incidents = l; });
  w('notes', l => { S.notes = l.sort((a, b) => String(b.id).localeCompare(String(a.id))); });
  if (C.isAdmin()) w('access', l => { const o = {}; l.forEach(d => { o[d.id] = d; }); S.access = o; });
  if (C.isAdmin()) w('log', l => { S.log = l.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 60); });
}
let tmr = null;
function schedule() { clearTimeout(tmr); tmr = setTimeout(render, 60); }
function typing() { const ae = document.activeElement; return ae && $('view').contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName); }
$('view').addEventListener('focusout', () => setTimeout(() => { if (S.deferred && !typing() && !sheetOpen) { S.deferred = false; render(); } }, 120));

/* ---------------------------------------------------------------- main render */
function render() {
  renderTop();
  const v = $('view');
  if (C.mode === 'local') { v.innerHTML = '<div class="hero"><div class="hic">☁</div><h2>Committee hub</h2><p>The club’s cloud isn’t connected on this copy of the app, so the committee hub can’t open. Use the club app at <b>ahgpc.github.io/club-app</b>.</p><a class="big gold" href="index.html">⌂ Club app home</a></div>'; return; }
  if (!C._authKnown) { v.innerHTML = '<div class="loading">Loading…</div>'; return; }
  if (!C.user) { v.innerHTML = signInView(); wireSignIn(); return; }
  if (!C.isCommittee()) {
    v.innerHTML = '<div class="hero"><div class="hic">🔒</div><h2>For the committee</h2><p>You’re signed in as <b>' + esc(C.user.email) + '</b>, which isn’t on the committee list.</p><p>If you’re on the committee, ask the President or Secretary to add this address — or sign out and sign in with the address the club has for you.</p>' +
      '<button class="big line" id="outBtn2" type="button">Sign out</button><a class="big gold" href="index.html">⌂ Club app home</a></div>';
    $('outBtn2').onclick = () => C.signOut(); return;
  }
  if (sheetOpen || typing()) { S.deferred = true; return; }
  if (!S.ready.actions || !S.ready.updates || !S.ready.hub) { v.innerHTML = '<div class="loading">Loading the action register…</div>'; return; }
  const y = scrollY;
  ({ mine: viewMine, all: viewAll, meet: viewMeet, admin: viewAdmin }[S.tab] || viewMine)(v);
  scrollTo(0, y);
}

/* ---------------------------------------------------------------- action cards */
function card(a, opts) {
  const m = meeting(), u = upd(a, m), od = H.overdue(a), mine = mineOwner(a);
  const last = histOf(a).find(h => String(h.note || '').trim());
  let btn = '';
  if (H.isOpen(a) && (mine || C.isAdmin())) btn = u ? '<span class="abtn ok">✓ Updated for ' + esc(H.mMonth(m)) + ' — tap to change</span>' : '<span class="abtn">Update this action ›</span>';
  else btn = '<span class="abtn view">View ›</span>';
  return '<div class="acard' + (u && H.isOpen(a) ? ' done' : '') + (od ? ' od' : '') + '" role="button" tabindex="0" data-open="' + esc(a.id) + '">' +
    '<div class="arow"><span class="aid">' + esc(a.id) + '</span><span class="pill ' + stCls(a.status) + '">' + ST_IC[a.status] + ' ' + esc(a.status) + '</span>' +
    (a.due ? '<span class="due' + (od ? ' over' : '') + '">' + (od ? '⏰ Was due ' : 'Due ') + esc(H.fmtShort(a.due)) + '</span>' : (a.dueNote ? '<span class="due">' + esc(a.dueNote) + '</span>' : '')) + '</div>' +
    '<div class="atext">' + esc(a.text) + '</div>' +
    '<div class="ameta">' + (opts && opts.owner === false ? '' : '👤 ' + esc(H.ownerNames(a.owner, S.roster)) + (a.item ? ' · ' : '')) + esc(a.item || '') + '</div>' +
    (last ? '<div class="alast"><b>' + esc(H.mShort(last.m)) + ':</b> ' + esc(String(last.note).slice(0, 220)) + (String(last.note).length > 220 ? '…' : '') + '</div>' : '') +
    (!H.isOpen(a) && a.closeNote ? '<div class="alast"><b>Outcome:</b> ' + esc(a.closeNote) + '</div>' : '') + btn + '</div>';
}
function wireCards(root) {
  root.querySelectorAll('[data-open]').forEach(el => {
    el.onclick = () => openAction(el.dataset.open);
    el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAction(el.dataset.open); } };
  });
}
function meetBanner() {
  const m = meeting();
  if (!S.settings.nextMeetingDate) return '<div class="banner">📅 <span>No next meeting date set yet.' + (C.isAdmin() ? ' <a href="#admin" data-go="admin">Set it in Admin</a>.' : '') + '</span></div>';
  return '<div class="banner">📅 <span>Next meeting <b>' + esc(whenText()) + '</b> · ' + esc(awayText()) + '<br><span class="muted">Updates you make now are recorded for the ' + esc(H.mLabel(m)) + ' meeting.</span></span></div>';
}

/* ---------------------------------------------------------------- My actions */
function viewMine(v) {
  const i = C.initials(), m = meeting();
  if (!i) {
    // this sign-in isn't linked to a person on the committee list (e.g. a club role address such as president@)
    const people = S.roster.filter(r => r.committee !== false);
    const role = /^(president|secretary|treasurer|committee|info|ahgpc)@cloudbase\.org\.nz$/i.test(C.user.email);
    v.innerHTML = meetBanner() + '<div class="hero"><div class="hic">👤</div><h2>Who are you?</h2><p>You’re signed in as <b>' + esc(C.user.email) + '</b>, which isn’t linked to anyone on the committee list, so the app can’t show “your” actions.</p>' +
      (C.isAdmin() && people.length ? '<p class="muted">Tap your name to link this sign-in to you' + (role ? ' — but this is a club address that passes to the next office-holder, so signing in with your own account is better' : '') + '.</p><div class="whois">' +
        people.map(r => '<button class="big line" type="button" data-me="' + esc(r.i) + '"><span class="ini">' + esc(r.i) + '</span><span class="pn"><b>' + esc(r.name) + '</b><br><span class="muted">' + esc(r.position || '') + (r.email ? ' · signs in as ' + esc(r.email) : '') + '</span></span></button>').join('') + '</div>'
        : C.isAdmin() ? '<p>The committee list is empty. Add yourself first.</p>'
        : '<p>Ask the President or Secretary to link this address to you in <b>Admin › Committee members</b>. Until then you can see every action under <b>All actions</b>.</p>') +
      '<button class="big gold" id="switchAcc" type="button">Sign in with a different account</button>' +
      '<button class="big line" type="button" data-go="all">📋 See all actions</button>' + (C.isAdmin() ? '<button class="big line" type="button" id="newMe">I’m not on the list — add me</button>' : '') + '</div>';
    v.querySelectorAll('[data-me]').forEach(btn => { btn.onclick = async () => {
      const r = S.roster.find(x => x.i === btn.dataset.me); if (!r) return;
      if (await save([{ coll: 'access', id: C.user.email, data: { initials: r.i, name: r.name } }, logOp(C.user.email + ' linked to ' + r.i + ' ' + r.name)], '✓ Linked to ' + esc(r.name) + (r.email && r.email !== C.user.email ? '. ' + esc(r.email) + ' still works too.' : ''))) render();
    }; });
    $('switchAcc').onclick = async () => { await C.signOut(); toast('Signed out. Sign in with your own account.'); };
    const nm = $('newMe'); if (nm) nm.onclick = () => editPerson(null, { email: C.user.email, access: 'admin' });
    wireGo(v); return;
  }
  const mine = S.actions.filter(a => H.owns(a.owner, i)), open = mine.filter(H.isOpen);
  const todo = H.todoSort(open.filter(a => !upd(a, m)), a => upd(a, m)), done = H.todoSort(open.filter(a => upd(a, m)), a => upd(a, m));
  const closed = mine.filter(a => !H.isOpen(a)).sort((a, b) => String(b.id).localeCompare(String(a.id)));
  const pct = open.length ? Math.round(100 * done.length / open.length) : 100;
  let h = meetBanner() + '<div class="progress card"><div class="ph"><b>Hi ' + esc((meName() || '').split(' ')[0] || i) + '</b> — ' +
    (open.length ? (todo.length ? 'you have <b>' + todo.length + '</b> action' + (todo.length === 1 ? '' : 's') + ' to update before the meeting.' : '✓ all your actions are updated for ' + esc(H.mMonth(m)) + '. Thank you!') : 'you have no open actions.') +
    '</div>' + (open.length ? '<div class="bar"><span style="width:' + pct + '%"></span></div><div class="muted">' + done.length + ' of ' + open.length + ' updated for ' + esc(H.mLabel(m)) + '</div>' : '') + '</div>';
  if (todo.length) h += '<h3 class="sec">To update (' + todo.length + ')</h3>' + todo.map(a => card(a, { owner: H.isShared(a.owner) })).join('');
  if (done.length) h += '<h3 class="sec">Updated for ' + esc(H.mMonth(m)) + ' (' + done.length + ')</h3>' + done.map(a => card(a, { owner: H.isShared(a.owner) })).join('');
  if (!open.length) h += '<div class="empty">🎉 Nothing open with your initials (' + esc(i) + ').</div>';
  if (closed.length) h += '<details class="more"><summary>Done &amp; closed (' + closed.length + ')</summary>' + closed.map(a => card(a)).join('') + '</details>';
  h += '<button class="big line" type="button" data-go="all" style="margin-top:18px">📋 See everyone’s actions</button>';
  v.innerHTML = h; wireCards(v); wireGo(v);
}
function wireGo(root) { root.querySelectorAll('[data-go]').forEach(b => { b.onclick = e => { e.preventDefault(); go(b.dataset.go); }; }); }

/* ---------------------------------------------------------------- All actions */
function filtered() {
  const f = S.f, m = meeting(), q = f.q.trim().toLowerCase();
  let l = S.actions.slice();
  if (f.show === 'open') l = l.filter(H.isOpen);
  if (f.show === 'todo') l = l.filter(a => H.isOpen(a) && !upd(a, m));
  if (f.show === 'overdue') l = l.filter(a => H.overdue(a));
  if (f.show === 'closed') l = l.filter(a => !H.isOpen(a));
  if (f.owner) l = l.filter(a => f.owner === '*' ? H.isShared(a.owner) : String(a.owner || '').toUpperCase().split(/[^A-Z]+/).includes(f.owner));
  if (q) l = l.filter(a => (a.id + ' ' + a.text + ' ' + a.owner + ' ' + H.ownerNames(a.owner, S.roster) + ' ' + (a.item || '') + ' ' + (a.lastNote || '') + ' ' + (a.closeNote || '')).toLowerCase().includes(q));
  return f.show === 'closed' || f.show === 'all' ? l.sort((a, b) => String(b.id).localeCompare(String(a.id))) : H.todoSort(l, a => upd(a, m));
}
function viewAll(v) {
  const m = meeting(), f = S.f, all = S.actions;
  const n = { open: all.filter(H.isOpen).length, todo: all.filter(a => H.isOpen(a) && !upd(a, m)).length, overdue: all.filter(a => H.overdue(a)).length, closed: all.filter(a => !H.isOpen(a)).length, all: all.length };
  const chips = [['open', 'Open'], ['todo', 'Not updated'], ['overdue', 'Overdue'], ['closed', 'Done & closed'], ['all', 'All']];
  const owners = S.roster.filter(r => all.some(a => H.isOpen(a) && String(a.owner || '').toUpperCase().split(/[^A-Z]+/).includes(r.i)));
  v.innerHTML = meetBanner() + '<div class="filters"><div class="chips">' + chips.map(([k, l]) => '<button type="button" class="chipf' + (f.show === k ? ' on' : '') + '" data-show="' + k + '">' + l + ' <b>' + n[k] + '</b></button>').join('') + '</div>' +
    '<div class="frow"><select id="fOwner" aria-label="Owner"><option value="">Everyone</option>' + owners.map(r => '<option value="' + esc(r.i) + '"' + (f.owner === r.i ? ' selected' : '') + '>' + esc(r.name) + ' (' + esc(r.i) + ')</option>').join('') + '<option value="*"' + (f.owner === '*' ? ' selected' : '') + '>All / Committee</option></select>' +
    '<input type="search" id="fQ" placeholder="Search actions" value="' + esc(f.q) + '"></div></div>' +
    (C.isAdmin() ? '<button class="big gold" type="button" id="addA">＋ Add an action</button>' : '') + '<div id="alist"></div>';
  const list = () => { const l = filtered(); $('alist').innerHTML = '<div class="muted count">' + l.length + ' action' + (l.length === 1 ? '' : 's') + '</div>' + (l.map(a => card(a)).join('') || '<div class="empty">Nothing matches.</div>'); wireCards($('alist')); };
  v.querySelectorAll('[data-show]').forEach(b => { b.onclick = () => { S.f.show = b.dataset.show; viewAll(v); }; });
  $('fOwner').onchange = e => { S.f.owner = e.target.value; list(); };
  $('fQ').oninput = e => { S.f.q = e.target.value; list(); };
  const ad = $('addA'); if (ad) ad.onclick = () => editAction(null);
  list(); wireGo(v);
}

/* ---------------------------------------------------------------- one action: update (owners) / view (everyone) */
function openAction(id) {
  const a = S.byId.get(id); if (!a) { toast('That action has been removed.'); return; }
  const m = meeting(), u = upd(a, m), can = canUpdate(a), hist = histOf(a);
  const head = '<div class="arow"><span class="aid">' + esc(a.id) + '</span><span class="pill ' + stCls(a.status) + '">' + ST_IC[a.status] + ' ' + esc(a.status) + '</span>' +
    (a.due ? '<span class="due' + (H.overdue(a) ? ' over' : '') + '">' + (H.overdue(a) ? '⏰ Was due ' : 'Due ') + esc(H.fmtDate(a.due)) + '</span>' : (a.dueNote ? '<span class="due">' + esc(a.dueNote) + '</span>' : '')) + '</div>' +
    '<div class="stext">' + esc(a.text) + '</div><div class="ameta">👤 ' + esc(H.ownerNames(a.owner, S.roster)) + (a.item ? ' · ' + esc(a.item) : '') + (a.raised ? ' · raised ' + esc(H.mShort(a.raised)) : '') + '</div>';
  const histH = '<h4 class="sh">History</h4>' + (hist.length ? hist.map(h => '<div class="hist"><b>' + esc(H.mShort(h.m)) + '</b> <span class="pill sm ' + stCls(h.status) + '">' + esc(h.status) + '</span>' + (h.by && h.by !== 'Minutes' ? ' <span class="muted">by ' + esc(h.by) + '</span>' : '') + '<div>' + (esc(h.note) || '<span class="muted">(no note)</span>') + '</div></div>').join('') : '<div class="muted">No updates yet.</div>') +
    (a.closeNote ? '<div class="hist"><b>Outcome</b><div>' + esc(a.closeNote) + '</div></div>' : '');
  const adminBtns = C.isAdmin() ? '<div class="two"><button class="big line" id="edA" type="button">✎ Edit action</button><button class="big line red" id="delA" type="button">🗑 Delete</button></div>' : '';
  if (!can) {
    openSheet('Action ' + a.id, head + (H.isOpen(a) ? '<div class="note">Only the owner' + (H.isShared(a.owner) ? '' : ' (' + esc(H.ownerNames(a.owner, S.roster)) + ')') + ' or the President/Secretary can update this action.</div>' : '') + histH);
    return;
  }
  let st = u ? u.status : a.status;
  const form = '<h4 class="sh">Your update for the ' + esc(H.mLabel(m)) + ' meeting</h4>' + (u ? '<div class="note ok">✓ Already updated' + (u.by ? ' by ' + esc(u.by) : '') + '. Change it below if something has moved.</div>' : '') +
    '<div class="lbl">1. Where is it at?</div><div class="stgrid">' + STATUSES.map(s => '<button type="button" class="stbtn ' + stCls(s) + (s === st ? ' on' : '') + '" data-st="' + esc(s) + '"><span>' + ST_IC[s] + '</span>' + esc(s) + '</button>').join('') + '</div>' +
    '<label class="lbl" for="uNote">2. What’s happened? <span class="muted">(a line or two)</span></label><textarea id="uNote" rows="4" placeholder="e.g. Spoke to the ranger, waiting on a reply">' + esc(u ? u.note : '') + '</textarea>' +
    '<div id="outBox" style="display:none"><label class="lbl" for="uOut">3. Outcome — what was the result? <span class="req">needed to close it</span></label><textarea id="uOut" rows="3" placeholder="e.g. Signs installed 12 Dec">' + esc(a.closeNote || '') + '</textarea></div>' +
    '<p class="err" id="uErr"></p><button class="big gold" id="uSave" type="button">Save update</button><button class="big line" id="uCancel" type="button">Cancel</button>';
  openSheet('Update ' + a.id, head + form + adminBtns + histH, b => {
    const sync = () => { b.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x.dataset.st === st)); $('outBox').style.display = st === 'Done' || st === 'Closed' ? '' : 'none'; };
    b.querySelectorAll('[data-st]').forEach(x => { x.onclick = () => { st = x.dataset.st; sync(); $('uErr').textContent = ''; }; }); sync();
    $('uCancel').onclick = () => closeSheet();
    $('uSave').onclick = async () => {
      const note = $('uNote').value.trim(), out = $('uOut').value.trim(), closing = st === 'Done' || st === 'Closed';
      if (closing && !out) { $('uErr').textContent = 'Add the outcome (what was the result) before marking it ' + st + '.'; $('uOut').focus(); return; }
      if (!note && st === a.status && !(u) && !closing) { $('uErr').textContent = 'Add a short note, or change the status.'; $('uNote').focus(); return; }
      const by = C.initials() || C.user.email, at = new Date().toISOString();
      const ad = { status: st, lastBy: by, lastAt: at };
      if (note) ad.lastNote = note;
      if (closing || (a.closeNote && out !== a.closeNote)) ad.closeNote = out;
      const btn = $('uSave'); btn.disabled = true; btn.textContent = 'Saving…';
      const ok = await save([
        { coll: 'updates', id: H.updId(a, m), data: { a: a.id, m, status: st, note, by, byEmail: C.user.email, at } },
        { coll: 'actions', id: a.id, data: ad },
        logOp(a.id + ' → ' + st + (note ? ': ' + note : ''))
      ], closing ? '✓ ' + a.id + ' marked ' + st + '. Nice work!' : '✓ Update saved for ' + a.id);
      if (ok) closeSheet(); else { btn.disabled = false; btn.textContent = 'Save update'; }
    };
    if (C.isAdmin()) { $('edA').onclick = () => editAction(a.id); armed($('delA'), 'Tap again to delete', () => deleteAction(a)); }
  });
}
async function deleteAction(a) {
  const ops = [{ coll: 'actions', id: a.id, del: true }, ...histOf(a).map(h => ({ coll: 'updates', id: h.id, del: true })), logOp('Deleted ' + a.id + ': ' + a.text)];
  if (await save(ops, '🗑 ' + a.id + ' deleted')) closeSheet();
}

/* ---------------------------------------------------------------- add / edit an action (administrators) */
function ownerPicker(cur) {
  const parts = String(cur || '').split(/\s*[\/,&]\s*|\s+and\s+/i).map(s => s.trim()).filter(Boolean);
  const ini = new Set(parts.filter(p => S.roster.some(r => r.i === p)));
  const shared = parts.find(p => /^(all|committee)$/i.test(p));
  const other = parts.filter(p => !ini.has(p) && !/^(all|committee)$/i.test(p)).join(' / ');
  return '<div class="opick">' + S.roster.map(r => '<button type="button" class="oc' + (ini.has(r.i) ? ' on' : '') + '" data-oi="' + esc(r.i) + '"><b>' + esc(r.i) + '</b> ' + esc(String(r.name).split(' ')[0]) + '</button>').join('') +
    '<button type="button" class="oc' + (shared ? ' on' : '') + '" data-oi="All"><b>All</b> committee</button></div>' +
    '<input type="text" id="eOther" placeholder="Someone not on the list (name)" value="' + esc(other) + '">';
}
function readOwner(b) {
  const on = [...b.querySelectorAll('.oc.on')].map(x => x.dataset.oi), other = $('eOther').value.trim();
  const ini = on.filter(x => x !== 'All');
  return [...(on.includes('All') ? ['All'] : []), ...ini, ...(other ? [other] : [])].join(' / ');
}
function editAction(id) {
  const a = id ? S.byId.get(id) : null, isNew = !a;
  const nid = isNew ? H.nextActionId(S.actions) : a.id;
  const html = '<label class="lbl" for="eText">What needs doing?</label><textarea id="eText" rows="3">' + esc(a ? a.text : '') + '</textarea>' +
    '<div class="lbl">Who owns it? <span class="muted">(tap one or more)</span></div>' + ownerPicker(a ? a.owner : '') +
    '<div class="two"><div><label class="lbl" for="eDue">Due date</label><input type="date" id="eDue" value="' + esc(a && H.pd(a.due) ? a.due.slice(0, 10) : '') + '"></div><div><label class="lbl" for="eDueN">…or when</label><input type="text" id="eDueN" placeholder="e.g. Before the AGM" value="' + esc(a ? a.dueNote || '' : '') + '"></div></div>' +
    '<label class="lbl" for="eItem">Agenda item / topic <span class="muted">(optional)</span></label><input type="text" id="eItem" list="items" value="' + esc(a ? a.item || '' : '') + '"><datalist id="items">' + [...new Set(S.actions.map(x => x.item).filter(Boolean))].map(x => '<option value="' + esc(x) + '">').join('') + '</datalist>' +
    (isNew ? '' : '<div class="lbl">Status</div><select id="eSt">' + STATUSES.map(s => '<option' + (s === a.status ? ' selected' : '') + '>' + s + '</option>').join('') + '</select><label class="lbl" for="eOut">Outcome</label><textarea id="eOut" rows="2">' + esc(a.closeNote || '') + '</textarea>') +
    '<p class="err" id="eErr"></p><button class="big gold" id="eSave" type="button">' + (isNew ? 'Add action ' + esc(nid) : 'Save changes') + '</button><button class="big line" id="eCancel" type="button">Cancel</button>' +
    (isNew ? '<p class="muted">Actions added here between meetings are numbered from 51 (meeting actions use 01–50), so they never clash with the minutes.</p>' : '');
  openSheet(isNew ? 'Add an action' : 'Edit ' + a.id, html, b => {
    b.querySelectorAll('.oc').forEach(x => { x.onclick = () => x.classList.toggle('on'); });
    $('eCancel').onclick = () => closeSheet();
    $('eSave').onclick = async () => {
      const text = $('eText').value.trim(), owner = readOwner(b);
      if (!text) { $('eErr').textContent = 'Say what needs doing.'; $('eText').focus(); return; }
      if (!owner) { $('eErr').textContent = 'Choose who owns it.'; return; }
      const d = { id: nid, text, owner, due: $('eDue').value || '', dueNote: $('eDue').value ? '' : $('eDueN').value.trim(), item: $('eItem').value.trim() };
      if (isNew) Object.assign(d, { status: 'Open', closeNote: '', lastNote: '', raised: H.todayIso().slice(0, 7), order: 100000 + S.actions.length });
      else { d.status = $('eSt').value; d.closeNote = $('eOut').value.trim(); if ((d.status === 'Done' || d.status === 'Closed') && !d.closeNote) { $('eErr').textContent = 'Add the outcome before marking it ' + d.status + '.'; return; } }
      if (isNew && S.byId.has(nid)) { $('eErr').textContent = 'That number was just used — try again.'; return; }
      if (await save([{ coll: 'actions', id: nid, data: d }, logOp((isNew ? 'Added ' : 'Edited ') + nid + ': ' + text)], isNew ? '✓ ' + nid + ' added' : '✓ ' + nid + ' saved')) closeSheet();
    };
  });
}

/* ---------------------------------------------------------------- Meetings */
function viewMeet(v) {
  const m = meeting(), s = S.settings;
  const people = S.roster.filter(r => r.committee !== false);
  const rows = people.map(r => { const c = H.myCounts(S.actions, S.updates, S.settings, r.i); return { r, c }; }).filter(x => x.c.open);
  const decByM = {}; S.decisions.forEach(d => { (decByM[d.m] = decByM[d.m] || []).push(d); });
  const months = Object.keys(decByM).sort().reverse();
  const fOpen = S.further.filter(x => x.status !== 'Closed'), fClosed = S.further.filter(x => x.status === 'Closed');
  const iOpen = S.incidents.filter(x => x.status !== 'Closed'), iClosed = S.incidents.filter(x => x.status === 'Closed');
  let h = '<div class="card meet"><div class="mh">📅 Next meeting</div>' + (s.nextMeetingDate ? '<div class="mbig">' + esc(whenText()) + '</div><div class="muted">' + esc(awayText()) + (s.nextMeetingPlace ? ' · ' + esc(s.nextMeetingPlace) : '') + '</div>' +
    '<div class="two">' + (s.nextMeetingLink ? '<a class="big gold" target="_blank" rel="noopener" href="' + esc(/^https?:/.test(s.nextMeetingLink) ? s.nextMeetingLink : 'https://' + s.nextMeetingLink) + '">🎥 Join the meeting</a>' : '') + '<button class="big line" id="ics" type="button">🗓 Add to my calendar</button></div>' : '<div class="muted">Not set yet.</div>') + '</div>';
  h += '<h3 class="sec">Updates for ' + esc(H.mLabel(m)) + '</h3><div class="card"><table class="who"><tr><th>Person</th><th>Updated</th></tr>' +
    (rows.map(({ r, c }) => '<tr><td><b>' + esc(r.name) + '</b> <span class="muted">' + esc(r.i) + '</span></td><td>' + (c.todo ? '<span class="pill st-Blocked sm">' + (c.open - c.todo) + ' of ' + c.open + '</span>' : '<span class="pill st-Done sm">✓ ' + c.open + ' of ' + c.open + '</span>') + '</td></tr>').join('') || '<tr><td colspan="2" class="muted">No open actions.</td></tr>') + '</table></div>';
  h += '<h3 class="sec">AI summaries of meetings</h3>' + AI_WARN + (S.notes.length ? S.notes.map(n => '<div class="acard" role="button" tabindex="0" data-note="' + esc(n.id) + '"><div class="arow"><b>' + esc(H.mLabel(n.id)) + ' meeting</b>' + (n.checked ? '<span class="pill st-Done sm">✓ Checked' + (n.checkedBy ? ' by ' + esc(n.checkedBy) : '') + '</span>' : '<span class="pill st-Blocked sm">Not checked yet</span>') + '</div><div class="alast">' + esc(String(n.text || '').slice(0, 180)) + (String(n.text || '').length > 180 ? '…' : '') + '</div><span class="abtn view">Read ›</span></div>').join('') : '<div class="empty">No AI summaries yet.</div>');
  h += '<h3 class="sec">Decisions</h3>' + (months.length ? months.map((mm, k) => '<details class="more"' + (k === 0 ? ' open' : '') + '><summary>' + esc(H.mLabel(mm)) + ' (' + decByM[mm].length + ')</summary>' + decByM[mm].sort((a, b) => String(a.id).localeCompare(String(b.id))).map(d => '<div class="rec"><span class="aid">' + esc(d.id) + '</span> ' + esc(d.text) + (d.item ? '<div class="muted">' + esc(d.item) + '</div>' : '') + '</div>').join('') + '</details>').join('') : '<div class="empty">None recorded.</div>');
  const fur = x => '<div class="rec"><span class="aid">' + esc(x.id) + '</span> <span class="pill sm ' + (x.status === 'Closed' ? 'st-Closed' : 'st-Open') + '">' + esc(x.status) + '</span> ' + esc(x.text) + (x.lastNote ? '<div class="muted">Latest: ' + esc(x.lastNote) + '</div>' : '') + '</div>';
  h += '<h3 class="sec">For further discussion</h3>' + (fOpen.map(fur).join('') || '<div class="empty">Nothing open.</div>') + (fClosed.length ? '<details class="more"><summary>Closed (' + fClosed.length + ')</summary>' + fClosed.map(fur).join('') + '</details>' : '');
  const inc = x => '<div class="rec"><span class="aid">' + esc(x.id) + '</span> <span class="pill sm ' + (x.status === 'Closed' ? 'st-Closed' : 'st-Blocked') + '">' + esc(x.status) + '</span> <b>' + esc([x.disc, x.site].filter(Boolean).join(' · ')) + '</b><div>' + esc(x.summary) + '</div>' + (x.airs ? '<div class="muted">AIRS: ' + esc(x.airs) + '</div>' : '') + (x.followUp ? '<div class="muted">Follow-up: ' + esc(x.followUp) + '</div>' : '') + '</div>';
  h += '<h3 class="sec">Safety incidents</h3>' + (iOpen.map(inc).join('') || '<div class="empty">None open.</div>') + (iClosed.length ? '<details class="more"><summary>Closed (' + iClosed.length + ')</summary>' + iClosed.map(inc).join('') + '</details>' : '');
  v.innerHTML = h;
  v.querySelectorAll('[data-note]').forEach(el => { el.onclick = () => openNote(el.dataset.note); });
  const ics = $('ics'); if (ics) ics.onclick = calendarFile;
}
function calendarFile() {
  const s = S.settings, d = H.pd(s.nextMeetingDate); if (!d) return;
  const t = String(s.nextMeetingTime || '7:00 pm').match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i) || [];
  let hh = +(t[1] || 19), mm = +(t[2] || 0); if (/pm/i.test(t[3] || '') && hh < 12) hh += 12; if (/am/i.test(t[3] || '') && hh === 12) hh = 0;
  const p = n => String(n).padStart(2, '0'), day = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
  const st = day + 'T' + p(hh) + p(mm) + '00', en = day + 'T' + p(Math.min(23, hh + 2)) + p(mm) + '00';
  const link = s.nextMeetingLink ? (/^https?:/.test(s.nextMeetingLink) ? s.nextMeetingLink : 'https://' + s.nextMeetingLink) : '';
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AHGPC//Club App//EN', 'BEGIN:VEVENT', 'UID:ahgpc-committee-' + day + '@cloudbase.org.nz', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
    'DTSTART;TZID=Pacific/Auckland:' + st, 'DTEND;TZID=Pacific/Auckland:' + en, 'SUMMARY:AHGPC committee meeting', 'LOCATION:' + (s.nextMeetingPlace || link || '').replace(/[,;]/g, ' '),
    'DESCRIPTION:Update your actions first: ' + new URL('committee.html#mine', location.href).href + (link ? '\\nJoin: ' + link : ''), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  download('AHGPC committee meeting ' + s.nextMeetingDate + '.ics', ics, 'text/calendar');
}
function openNote(id) {
  const n = S.notes.find(x => x.id === id); if (!n) return;
  openSheet('AI summary · ' + H.mLabel(n.id), AI_WARN + '<div class="pillrow">' + (n.checked ? '<span class="pill st-Done">✓ Checked' + (n.checkedBy ? ' by ' + esc(n.checkedBy) : '') + (n.checkedAt ? ' on ' + esc(H.fmtDate(n.checkedAt.slice(0, 10))) : '') + '</span>' : '<span class="pill st-Blocked">Not checked yet — treat with care</span>') + '</div>' +
    '<div class="sumtext">' + esc(n.text) + '</div><p class="muted">Added by ' + esc(n.addedBy || '—') + (n.addedAt ? ' on ' + esc(H.fmtDate(n.addedAt.slice(0, 10))) : '') + '.</p>' +
    (C.isAdmin() ? (n.checked ? '' : '<button class="big gold" id="nChk" type="button">✓ I’ve checked it against the recording</button>') + '<div class="two"><button class="big line" id="nEd" type="button">✎ Replace text</button><button class="big line red" id="nDel" type="button">🗑 Delete</button></div>' : ''), () => {
    if (!C.isAdmin()) return;
    const ck = $('nChk'); if (ck) ck.onclick = async () => { if (await save([{ coll: 'notes', id, data: { checked: true, checkedBy: C.initials() || C.user.email, checkedAt: new Date().toISOString() } }, logOp('AI summary ' + id + ' marked checked')], '✓ Marked as checked')) closeSheet(); };
    $('nEd').onclick = () => editNote(id);
    armed($('nDel'), 'Tap again to delete', async () => { if (await save([{ coll: 'notes', id, del: true }, logOp('Deleted AI summary ' + id)], '🗑 Deleted')) closeSheet(); });
  });
}
function editNote(id) {
  const n = S.notes.find(x => x.id === id) || null;
  const cur = H.todayIso().slice(0, 7), opts = []; for (let k = 0; k < 14; k++) { const d = new Date(+cur.slice(0, 4), +cur.slice(5, 7) - 1 - k + 1, 1); opts.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); }
  const pick = id || (S.decisions.map(d => d.m).sort().slice(-1)[0]) || cur;
  if (!opts.includes(pick)) opts.push(pick);
  openSheet(n ? 'Replace AI summary' : 'Add an AI summary', AI_WARN +
    '<label class="lbl" for="nM">Which meeting?</label><select id="nM"' + (n ? ' disabled' : '') + '>' + opts.sort().reverse().map(o => '<option value="' + o + '"' + (o === pick ? ' selected' : '') + '>' + H.mLabel(o) + '</option>').join('') + '</select>' +
    '<label class="lbl" for="nText">Paste the AI summary</label><textarea id="nText" rows="10" placeholder="Paste the summary text here">' + esc(n ? n.text : '') + '</textarea>' +
    '<label class="big line filebtn">📄 …or load it from a file (.docx, .txt, .md)<input type="file" id="nFile" accept=".docx,.txt,.md,text/plain"></label>' +
    '<label class="tick"><input type="checkbox" id="nChk2"' + (n && n.checked ? ' checked' : '') + '> I have checked this summary against the recording or my notes</label>' +
    '<p class="err" id="nErr"></p><button class="big gold" id="nSave" type="button">Save AI summary</button><button class="big line" id="nCancel" type="button">Cancel</button>', () => {
    $('nCancel').onclick = () => closeSheet();
    $('nFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { $('nText').value = await fileText(f); toast('Loaded ' + esc(f.name)); } catch (x) { $('nErr').textContent = 'Could not read that file: ' + x.message; } };
    $('nSave').onclick = async () => {
      const m = $('nM').value, text = $('nText').value.trim(), chk = $('nChk2').checked;
      if (!text) { $('nErr').textContent = 'Paste the summary or load it from a file.'; return; }
      if (!n && S.notes.some(x => x.id === m)) { $('nErr').textContent = 'There is already a summary for ' + H.mLabel(m) + '. Open it and choose Replace.'; return; }
      const who = C.initials() || C.user.email, now = new Date().toISOString();
      const d = { m, text, source: 'AI summary', addedBy: who, addedAt: now, checked: chk, checkedBy: chk ? who : '', checkedAt: chk ? now : '' };
      if (await save([{ coll: 'notes', id: m, data: d, merge: false }, logOp('AI summary saved for ' + m + (chk ? ' (checked)' : ' (not checked)'))], '✓ AI summary saved')) closeSheet();
    };
  });
}

/* ---------------------------------------------------------------- Admin */
function viewAdmin(v) {
  if (!C.isAdmin()) { go('mine'); return; }
  const s = S.settings;
  const accBadge = r => { const role = roleOf(r.email); return r.email ? '<span class="pill sm ' + (role === 'admin' ? 'st-Inprogress' : role === 'committee' ? 'st-Done' : 'st-Open') + '">' + ({ admin: 'Administrator', committee: 'Committee', monitor: 'Site Monitor' }[role] || 'No sign-in') + '</span>' : '<span class="pill sm st-Open">No email</span>'; };
  let h = '<h3 class="sec">Next meeting</h3><div class="card"><div class="mbig">' + (s.nextMeetingDate ? esc(whenText()) : 'Not set') + '</div><div class="muted">' + esc([s.nextMeetingPlace, s.nextMeetingLink].filter(Boolean).join(' · ')) + '</div>' +
    '<div class="muted">Reminder emails: ' + esc(s.reminderDays || '7,2') + ' days before · digest to ' + esc(s.digestTo || 'president@, secretary@') + '</div><button class="big gold" id="aMeet" type="button">📅 Change next meeting</button></div>';
  h += '<h3 class="sec">Actions</h3><div class="card"><button class="big gold" id="aAdd" type="button">＋ Add an action</button><p class="muted">To edit or delete an action, open it from <a href="#all" data-go="all">All actions</a>.</p></div>';
  h += '<h3 class="sec">Committee members</h3><div class="card"><p class="muted" style="margin-top:0">Initials link people to their actions. Give each person the email they sign in with so they can update their own actions.</p>' +
    S.roster.map(r => '<div class="prow" role="button" tabindex="0" data-person="' + esc(r.i) + '"><span class="ini">' + esc(r.i) + '</span><span class="pn"><b>' + esc(r.name) + '</b><br><span class="muted">' + esc(r.position || '') + (r.committee === false ? ' · not on the committee' : '') + '</span><br><span class="muted">' + esc(r.email || '') + '</span></span>' + accBadge(r) + '</div>').join('') +
    '<button class="big line" id="aPerson" type="button">＋ Add a person</button></div>';
  h += '<h3 class="sec">AI summaries</h3><div class="card">' + AI_WARN + '<button class="big gold" id="aNote" type="button">＋ Add an AI summary</button>' + (S.notes.length ? '<p class="muted">Open a summary under <a href="#meet" data-go="meet">Meetings</a> to check, replace or delete it.</p>' : '') + '</div>';
  h += '<h3 class="sec">The laptop Meeting Hub &amp; backups</h3><div class="card"><p class="muted" style="margin-top:0">The agenda and minutes are still prepared in the Meeting Hub on the President’s laptop. These buttons move the action register between the two.</p>' +
    '<label class="big gold filebtn">⬆ Bring in a meeting file (after the minutes)<input type="file" id="impF" accept=".json,application/json"></label>' +
    '<label class="big line filebtn">⬇ Put app updates into a meeting file (before the meeting)<input type="file" id="mrgF" accept=".json,application/json"></label>' +
    '<div class="two"><button class="big line" id="xlsx" type="button">📊 Action tracker (Excel)</button><button class="big line" id="bak" type="button">💾 Full backup</button></div>' +
    '<label class="big line filebtn">♻ Restore from a backup<input type="file" id="resF" accept=".json,application/json"></label></div>';
  h += '<h3 class="sec">Site Monitor contacts</h3><div class="card"><p class="muted" style="margin-top:0">Phone numbers and emails for Site Monitors are kept out of the public app. Load the private contacts file here; only signed-in Site Monitors and the committee can see them.</p>' +
    '<label class="big line filebtn">📇 Load the private contacts file<input type="file" id="conF" accept=".json,application/json"></label></div>';
  h += '<h3 class="sec">Recent changes</h3><div class="card log">' + (S.log.map(l => '<div><span class="muted">' + esc(new Date(l.at).toLocaleString('en-NZ', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) + ' · ' + esc(l.by) + '</span><br>' + esc(l.what) + '</div>').join('') || '<div class="muted">Nothing yet.</div>') + '</div>';
  v.innerHTML = h;
  $('aMeet').onclick = editMeeting; $('aAdd').onclick = () => editAction(null); $('aPerson').onclick = () => editPerson(null); $('aNote').onclick = () => editNote(null);
  v.querySelectorAll('[data-person]').forEach(el => { el.onclick = () => editPerson(el.dataset.person); });
  $('impF').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); };
  $('mrgF').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) mergeFile(f); };
  $('resF').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); };
  $('conF').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadContacts(f); };
  $('xlsx').onclick = tracker; $('bak').onclick = backup;
  wireGo(v);
}
function editMeeting() {
  const s = S.settings;
  openSheet('Next meeting', '<label class="lbl" for="mD">Date</label><input type="date" id="mD" value="' + esc(s.nextMeetingDate || '') + '">' +
    '<label class="lbl" for="mT">Time</label><input type="text" id="mT" value="' + esc(s.nextMeetingTime || '7:00 pm') + '">' +
    '<label class="lbl" for="mP">Where</label><input type="text" id="mP" placeholder="e.g. Virtual – Google Meet" value="' + esc(s.nextMeetingPlace || '') + '">' +
    '<label class="lbl" for="mL">Meeting link <span class="muted">(optional)</span></label><input type="text" id="mL" placeholder="meet.google.com/…" value="' + esc(s.nextMeetingLink || '') + '">' +
    '<label class="lbl" for="mR">Reminder emails — days before the meeting</label><input type="text" id="mR" value="' + esc(s.reminderDays || '7,2') + '">' +
    '<label class="lbl" for="mG">Who gets the “not yet updated” list</label><input type="text" id="mG" value="' + esc(s.digestTo || 'president@cloudbase.org.nz, secretary@cloudbase.org.nz') + '">' +
    '<p class="muted">Changing the date to a new month starts collecting updates for that meeting.</p><p class="err" id="mErr"></p><button class="big gold" id="mSave" type="button">Save</button><button class="big line" id="mCancel" type="button">Cancel</button>', () => {
    const quick = H.nextMeetingAfter(s.nextMeetingDate || H.todayIso());
    if (!s.nextMeetingDate) $('mD').value = H.iso(H.thirdWed(+H.todayIso().slice(0, 4), +H.todayIso().slice(5, 7) - 1)) >= H.todayIso() ? H.iso(H.thirdWed(+H.todayIso().slice(0, 4), +H.todayIso().slice(5, 7) - 1)) : quick;
    $('mCancel').onclick = () => closeSheet();
    $('mSave').onclick = async () => {
      const d = { nextMeetingDate: $('mD').value, nextMeetingTime: $('mT').value.trim(), nextMeetingPlace: $('mP').value.trim(), nextMeetingLink: $('mL').value.trim(), reminderDays: $('mR').value.trim() || '7,2', digestTo: $('mG').value.trim(), hubUrl: new URL('committee.html#mine', location.href).href };
      if (!d.nextMeetingDate) { $('mErr').textContent = 'Choose the date.'; return; }
      if (!/^\s*\d+(\s*,\s*\d+)*\s*$/.test(d.reminderDays)) { $('mErr').textContent = 'Reminder days should look like 7,2'; return; }
      if (await save([{ coll: 'hub', id: 'settings', data: d }, logOp('Next meeting set to ' + d.nextMeetingDate + ' ' + d.nextMeetingTime)], '✓ Next meeting saved')) closeSheet();
    };
  });
}
const roleOf = email => (email && S.access[email] && S.access[email].role) || '';
function editPerson(i, preset) {
  const r = i ? S.roster.find(x => x.i === i) : null, p = Object.assign({ i: '', name: '', position: '', email: '', committee: true, access: 'committee' }, preset || {}, r || {});
  const prevRole = r ? roleOf(r.email) : '';
  if (r) p.access = prevRole === 'monitor' ? '' : prevRole;
  if (!r && preset && preset.email === C.user.email) { p.name = C.user.name; }
  openSheet(r ? 'Edit ' + r.name : 'Add a person',
    '<div class="two"><div><label class="lbl" for="pI">Initials</label><input type="text" id="pI" maxlength="4" style="text-transform:uppercase" value="' + esc(p.i) + '"></div><div><label class="lbl" for="pN">Name</label><input type="text" id="pN" value="' + esc(p.name) + '"></div></div>' +
    '<label class="lbl" for="pP">Position</label><input type="text" id="pP" placeholder="e.g. Treasurer" value="' + esc(p.position) + '">' +
    '<label class="lbl" for="pE">Email they sign in with</label><input type="email" id="pE" placeholder="name@example.com" value="' + esc(p.email) + '">' +
    '<div class="lbl">In the app they are…</div><div class="seg" id="pA">' + [['', 'No sign-in'], ['committee', 'Committee'], ['admin', 'Administrator']].map(([k, l]) => '<button type="button" data-acc="' + k + '" class="' + ((p.access || '') === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
    '<p class="muted">Committee: updates their own actions and sees the meeting record. Administrator: also adds and edits actions, people and settings.' + (prevRole === 'monitor' ? ' <b>They are a Site Monitor now</b> — “No sign-in” leaves that as it is.' : '') + '</p>' +
    '<label class="tick"><input type="checkbox" id="pC"' + (p.committee !== false ? ' checked' : '') + '> On the committee (shows in the updates list)</label>' +
    '<p class="err" id="pErr"></p><button class="big gold" id="pSave" type="button">Save</button><button class="big line" id="pCancel" type="button">Cancel</button>' +
    (r ? '<button class="big line red" id="pDel" type="button">🗑 Remove from the list</button>' : ''), b => {
    let acc = p.access || '';
    b.querySelectorAll('[data-acc]').forEach(x => { x.onclick = () => { acc = x.dataset.acc; b.querySelectorAll('[data-acc]').forEach(y => y.classList.toggle('on', y === x)); }; });
    $('pCancel').onclick = () => closeSheet();
    $('pSave').onclick = async () => {
      const ni = $('pI').value.trim().toUpperCase(), name = $('pN').value.trim(), email = $('pE').value.trim().toLowerCase();
      if (!/^[A-Z]{2,4}$/.test(ni)) { $('pErr').textContent = 'Initials: 2 to 4 letters, e.g. TR.'; return; }
      if (!name) { $('pErr').textContent = 'Add their name.'; return; }
      if (ni !== (r && r.i) && S.roster.some(x => x.i === ni)) { $('pErr').textContent = ni + ' is already ' + S.roster.find(x => x.i === ni).name + '.' + (!r && preset && preset.email === C.user.email ? ' If that’s you, close this and tap your name on the “Who are you?” screen instead.' : ''); return; }
      if (email && !/^\S+@\S+\.\S+$/.test(email)) { $('pErr').textContent = 'That email doesn’t look right.'; return; }
      if (acc && !email) { $('pErr').textContent = 'Add their email so they can sign in, or choose No sign-in.'; return; }
      if (email && S.roster.some(x => x.email === email && x.i !== (r && r.i))) { $('pErr').textContent = 'That email is already used by ' + S.roster.find(x => x.email === email).name + '.'; return; }
      if (r && r.email === C.user.email && (acc !== 'admin' || email !== r.email)) { $('pErr').textContent = 'You can’t remove your own administrator access here — ask another administrator.'; return; }
      const ops = [{ coll: 'roster', id: ni, data: { i: ni, name, position: $('pP').value.trim(), email, committee: $('pC').checked, access: acc, order: r ? (r.order ?? 50) : 50 + S.roster.length } }];
      if (r && r.i !== ni) ops.push({ coll: 'roster', id: r.i, del: true });
      if (email && acc) ops.push({ coll: 'access', id: email, data: { role: acc, initials: ni, name } });
      const big = x => x === 'admin' || x === 'committee';
      if (email && !acc && r && r.email === email && big(prevRole) && email !== C.user.email) ops.push({ coll: 'access', id: email, del: true });
      if (r && r.email && r.email !== email && big(prevRole) && r.email !== C.user.email) ops.push({ coll: 'access', id: r.email, del: true });
      ops.push(logOp('Committee list: ' + ni + ' ' + name + (acc ? ' (' + acc + ')' : '')));
      if (await save(ops, '✓ ' + esc(name) + ' saved' + (r && r.i !== ni ? '. Actions owned by ' + r.i + ' keep the old initials — edit them if needed.' : ''))) closeSheet();
    };
    const del = $('pDel'); if (del) armed(del, 'Tap again to remove', async () => {
      if (r.email === C.user.email) { $('pErr').textContent = 'You can’t remove yourself.'; return; }
      const ops = [{ coll: 'roster', id: r.i, del: true }, logOp('Removed ' + r.i + ' ' + r.name + ' from the committee list')];
      if (r.email && (prevRole === 'admin' || prevRole === 'committee')) ops.push({ coll: 'access', id: r.email, del: true });
      if (await save(ops, '🗑 ' + esc(r.name) + ' removed')) closeSheet();
    });
  });
}

/* ---------------------------------------------------------------- import / export */
async function readJson(file) { try { return JSON.parse(await file.text()); } catch (e) { throw new Error('That file isn’t a data file the app can read.'); } }
const cloudNow = () => ({ actions: S.actions, updates: S.updates, settings: S.settings });
function chunks(ops) { const out = []; for (let k = 0; k < ops.length; k += 400) out.push(ops.slice(k, k + 400)); return out; }
async function runOps(ops, msg) {
  ops.forEach(o => { if (o.coll === 'updates' && o.data && !o.del) o.data.byEmail = C.user.email; });
  let all = 'saved';
  for (const part of chunks(ops)) { const r = await C.commit(part); if (r === 'queued') all = 'queued'; }
  toast(all === 'queued' ? '📶 Saved on this device — it will send when you have signal.' : msg, 6000);
}
async function importFile(file) {
  let j; try { j = await readJson(file); } catch (e) { toast('⚠ ' + esc(e.message), 6000); return; }
  if (j && j.schema === 'ahgpc-club-app-backup/1') return restoreBackup(j, file.name);
  let plan; try { plan = H.planImport(j, cloudNow()); } catch (e) { toast('⚠ ' + esc(e.message), 7000); return; }
  const c = plan.counts;
  openSheet('Bring in ' + H.mLabel(plan.meeting) + ' meeting file', '<p><b>' + esc(file.name) + '</b>' + (plan.stage ? ' · stage: ' + esc(plan.stage) : '') + '</p><ul class="plan">' +
    '<li><b>' + c.added + '</b> new action' + (c.added === 1 ? '' : 's') + ', <b>' + c.changed + '</b> already in the app (wording, owner and due dates updated from the file)</li>' +
    '<li><b>' + c.updates + '</b> progress note' + (c.updates === 1 ? '' : 's') + ' to add or correct</li><li>' + c.decisions + ' decisions, ' + c.further + ' further-discussion items, ' + c.incidents + ' safety incidents, ' + c.roster + ' people</li>' +
    (plan.settings ? '<li>Next meeting set to <b>' + esc(H.fmtDate(plan.settings.nextMeetingDate, true)) + '</b> (change it in Admin if that’s wrong)</li>' : '<li>Next meeting stays at ' + esc(S.settings.nextMeetingDate ? H.fmtDate(S.settings.nextMeetingDate, true) : 'not set') + '</li>') + '</ul>' +
    plan.notes.map(n => '<div class="note">' + esc(n) + '</div>').join('') + '<p class="muted">Email addresses and sign-in access already in the app are kept.</p>' +
    '<button class="big gold" id="impGo" type="button">Bring it in</button><button class="big line" id="impNo" type="button">Cancel</button>', () => {
    $('impNo').onclick = () => closeSheet();
    $('impGo').onclick = async () => {
      $('impGo').disabled = true; $('impGo').textContent = 'Bringing it in…';
      try { await runOps([...plan.ops, logOp('Brought in ' + file.name + ': ' + c.added + ' new, ' + c.changed + ' updated actions')], '✓ ' + esc(H.mLabel(plan.meeting)) + ' meeting brought in'); closeSheet(); }
      catch (e) { $('impGo').disabled = false; $('impGo').textContent = 'Bring it in'; toast('⚠ Not saved: ' + esc(e.code || e.message), 7000); }
    };
  });
}
async function loadContacts(file) {
  let j; try { j = await readJson(file); } catch (e) { toast('⚠ ' + esc(e.message), 6000); return; }
  if (!j || typeof j.monitors !== 'object') { toast('⚠ That isn’t the Site Monitor contacts file.', 6000); return; }
  const packs = j.packs || {}, names = Object.keys(packs);
  openSheet('Site Monitor contacts', '<p><b>' + esc(file.name) + '</b></p><ul class="plan"><li><b>' + Object.keys(j.monitors).length + '</b> Site Monitor phone numbers for the site list</li><li><b>' + names.length + '</b> site packs with contact details: ' + esc(names.join(', ')) + '</li></ul>' +
    '<div class="note">These replace the contact details the team sees. Site packs already changed by a Site Monitor in the app keep their other details; only these sites’ packs are replaced.</div>' +
    '<button class="big gold" id="cGo" type="button">Load contacts</button><button class="big line" id="cNo" type="button">Cancel</button>', () => {
    $('cNo').onclick = () => closeSheet();
    $('cGo').onclick = async () => {
      const ops = [{ coll: 'packs', id: '_contacts', data: { name: '_contacts', pack: JSON.stringify({ monitors: j.monitors }) } },
        ...names.map(n => ({ coll: 'packs', id: C.siteId(n), data: { name: n, pack: JSON.stringify(packs[n]) } })), logOp('Loaded Site Monitor contacts (' + Object.keys(j.monitors).length + ' monitors, ' + names.length + ' packs)')];
      $('cGo').disabled = true;
      try { await runOps(ops, '✓ Contacts loaded for the team'); closeSheet(); } catch (e) { $('cGo').disabled = false; toast('⚠ Not saved: ' + esc(e.code || e.message), 7000); }
    };
  });
}
async function mergeFile(file) {
  let j; try { j = await readJson(file); } catch (e) { toast('⚠ ' + esc(e.message), 6000); return; }
  let r; try { r = H.mergeIntoFile(j, cloudNow()); } catch (e) { toast('⚠ ' + esc(e.message), 7000); return; }
  download(file.name, JSON.stringify(r.file, null, 1));
  openSheet('Meeting file updated', '<p>Your copy of <b>' + esc(file.name) + '</b> has been downloaded with the app’s action register written into it:</p><ul class="plan"><li><b>' + r.counts.notes + '</b> progress notes</li><li><b>' + r.counts.updated + '</b> actions changed</li><li><b>' + r.counts.added + '</b> actions added in the app</li></ul>' +
    '<p>Put the downloaded file in that month’s folder (replace the old one), then open it in the Meeting Hub.</p><button class="big gold" type="button" id="okM">Done</button>', () => { $('okM').onclick = () => closeSheet(); });
}
function backupData() {
  const strip = o => { const { id, ...r } = o; return { id, ...r }; };
  return { schema: 'ahgpc-club-app-backup/1', at: new Date().toISOString(), by: C.user.email, actions: S.actions.map(strip), updates: Object.values(S.updates), roster: S.roster, settings: S.settings,
    decisions: S.decisions, further: S.further, incidents: S.incidents, notes: S.notes };
}
function backup() { download('AHGPC committee backup ' + H.todayIso() + '.json', JSON.stringify(backupData(), null, 1)); toast('💾 Backup downloaded — keep it in the club Drive.'); }
function restoreBackup(j, name) {
  const cols = ['actions', 'updates', 'roster', 'decisions', 'further', 'incidents', 'notes'];
  const ops = [];
  cols.forEach(k => (j[k] || []).forEach(d => { if (!d || !d.id) return; const { id, updated, updatedBy, ...data } = d; ops.push({ coll: k, id, data }); }));
  if (j.settings && j.settings.nextMeetingDate) { const { id, updated, updatedBy, ...data } = j.settings; ops.push({ coll: 'hub', id: 'settings', data }); }
  openSheet('Restore from backup', '<p><b>' + esc(name) + '</b> from ' + esc(new Date(j.at).toLocaleString('en-NZ')) + '</p><ul class="plan">' + cols.map(k => '<li>' + (j[k] || []).length + ' ' + k + '</li>').join('') + '</ul><div class="note">Everything in the backup is written back. Anything added since the backup is kept.</div>' +
    '<button class="big gold" id="rGo" type="button">Restore</button><button class="big line" id="rNo" type="button">Cancel</button>', () => {
    $('rNo').onclick = () => closeSheet();
    $('rGo').onclick = async () => { $('rGo').disabled = true; try { await runOps([...ops, logOp('Restored ' + name)], '✓ Restored'); closeSheet(); } catch (e) { $('rGo').disabled = false; toast('⚠ ' + esc(e.code || e.message), 7000); } };
  });
}
async function tracker() {
  try { await loadScript('lib/xlsx.bundle.js'); } catch (e) { toast('⚠ ' + esc(e.message)); return; }
  const m = meeting();
  const rows = S.actions.map(a => { const u = upd(a, m); return { ID: a.id, Action: a.text, Owner: a.owner, 'Owner names': H.ownerNames(a.owner, S.roster), Due: a.due || a.dueNote || '', Status: a.status, ['Updated for ' + H.mShort(m)]: u ? 'Yes' : (H.isOpen(a) ? 'No' : ''), ['Note for ' + H.mShort(m)]: u ? u.note : '', 'Latest note': a.lastNote || '', Outcome: a.closeNote || '', Raised: a.raised || '', 'Agenda item': a.item || '' }; });
  const X = window.XLSX, wb = X.utils.book_new(), ws = X.utils.json_to_sheet(rows);
  ws['!cols'] = [10, 60, 12, 26, 12, 12, 12, 50, 50, 40, 9, 30].map(w => ({ wch: w }));
  X.utils.book_append_sheet(wb, ws, 'Actions');
  const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
  download('AHGPC action tracker ' + H.todayIso() + '.xlsx', new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

/* ---------------------------------------------------------------- start */
$('ver').textContent = APP.name + ' ' + APP.version;
const h0 = location.hash.slice(1); if (TABS.some(t => t[0] === h0)) S.tab = h0; else { try { S.tab = localStorage.getItem('ahgpc-com-tab') || 'mine'; } catch (e) {} }
C.on('auth', () => { startWatches(); render(); });
C.on('access', () => { startWatches(); render(); });
render();
await C.ready;
startWatches(); render();
window.__hub = { S, render, go };   // for the automated tests
