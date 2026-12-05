// AHGPC Club App — Team activity (administrators only): who is using the app, and who is getting their actions and site work done.
import C from './cloud.js';
import * as H from './hub-core.js';
import { initPage } from './nav.js';
import './update.js';
initPage();
const $ = i => document.getElementById(i), esc = H.esc, V = $('view');
const S = { access: [], seen: [], actions: [], updates: [], workdays: [], sites: [], packs: [], invites: [], visits: [], sort: 'seen' };
let un = [], timer = null;
const ago = d => { const n = H.daysBetween(d, H.todayIso()); return n == null ? '' : n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'; };
const inits = o => String(o || '').toUpperCase().split(/[^A-Z]+/).filter(Boolean);
const closedDay = a => String(a.lastAt || a.updated || '').slice(0, 10);
const J = s => { try { return JSON.parse(s || 'null'); } catch (e) { return null; } };
const has = v => v != null && (Array.isArray(v) ? v.length > 0 : typeof v === 'object' ? Object.keys(v).length > 0 : String(v).trim() !== '');
const onTime = l => { const d = l.filter(x => !H.isOpen(x) && H.pd(x.due) && closedDay(x)); return { of: d.length, ok: d.filter(x => closedDay(x) <= x.due.slice(0, 10)).length }; };
const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
const raisedDay = a => /^\d{4}-\d{2}/.test(a.raised || '') ? String(a.raised).slice(0, 7) + '-01' : '';

export function build(S, today) {
  const since = n => H.iso(new Date(H.pd(today).getTime() - n * 864e5));
  const d30 = since(30), d90 = since(90), month = today.slice(0, 7);
  const people = S.access.map(a => {
    const seen = S.seen.filter(s => s.e === a.id).map(s => s.d).sort(), last = seen[seen.length - 1] || '', ver = (S.seen.filter(s => s.e === a.id && s.d === last)[0] || {}).ver || '';
    const i = (a.initials || '').toUpperCase(), mine = i ? S.actions.filter(x => !H.isShared(x.owner) && inits(x.owner).includes(i)) : [];
    const open = mine.filter(H.isOpen), done = mine.filter(x => !H.isOpen(x)), ups = S.updates.filter(u => u.byEmail === a.id);
    const nm = String(a.name || '').trim().toLowerCase();
    const wd = S.workdays.filter(w => w.createdBy === a.id).length;
    const on = nm ? S.workdays.filter(w => { try { return ((JSON.parse(w.sm02 || '{}').reg) || []).some(r => r.on && String(r.name || '').trim().toLowerCase() === nm); } catch (e) { return false; } }).length : 0;
    const ed = S.sites.concat(S.packs).filter(x => x.updatedBy === a.id && !String(x.id).startsWith('_')).length;
    const gap = last ? H.daysBetween(last, today) : null;
    return { email: a.id, name: a.name || a.id, role: a.role, initials: i, added: String(a.added || '').slice(0, 10), last, ver, days30: seen.filter(d => d >= d30).length,
      state: gap == null ? 'n' : gap <= 14 ? 'a' : gap <= 45 ? 'q' : 'i',
      onTimeOk: onTime(mine).ok, onTimeOf: onTime(mine).of,
      assigned: mine.length, open: open.length, overdue: open.filter(x => H.overdue(x, today)).length, closed: done.length, closed90: done.filter(x => closedDay(x) >= d90).length,
      updMonth: open.filter(x => S.updates.some(u => u.a === x.id && u.m === month)).length, lastUpd: ups.map(u => String(u.at || '').slice(0, 10)).sort().pop() || '',
      wdStarted: wd, wdOn: on, edits: ed };
  });
  const openAll = S.actions.filter(H.isOpen), weeks = [];
  for (let k = 7; k >= 0; k--) { const a = since(k * 7 + 6), b = since(k * 7); weeks.push({ to: b, n: new Set(S.seen.filter(s => s.d >= a && s.d <= b).map(s => s.e)).size }); }
  const ages = openAll.map(x => ({ id: x.id, text: x.text, owner: x.owner, due: x.due || '', days: raisedDay(x) ? Math.max(0, H.daysBetween(raisedDay(x), today)) : null })).filter(x => x.days != null).sort((a, b) => b.days - a.days);
  const months = []; for (let k = 5, d = H.pd(today.slice(0, 7) + '-15'); k >= 0; k--) { const x = new Date(d.getFullYear(), d.getMonth() - k, 15), m = H.iso(x).slice(0, 7), u = S.updates.filter(y => y.m === m); months.push({ m, actions: new Set(u.map(y => y.a)).size, people: new Set(u.map(y => y.byEmail)).size }); }
  const packs = S.packs.filter(p => !String(p.id).startsWith('_')).map(p => { const o = J(p.pack) || {}, ks = Object.keys(o); return { id: p.id, name: p.name || p.id, filled: ks.filter(k => has(o[k])).length, of: ks.length, updated: String(p.updated || '').slice(0, 10), by: p.updatedBy || '', days: S.workdays.filter(w => w.siteId === p.id).length }; }).sort((a, b) => a.name.localeCompare(b.name));
  const days = S.workdays.map(w => { const reg = ((J(w.sm02) || {}).reg) || [], inc = J(w.sm04); return { id: w.id, site: w.site || w.siteId, date: w.date || '', sm01: has(J(w.sm01)), sm02: reg.some(r => r.on), sm05: has(J(w.sm05)), on: reg.filter(r => r.on).length, stillOn: reg.filter(r => r.on && !r.off).length, incidents: Array.isArray(inc) ? inc.length : 0, by: w.createdBy || '' }; }).sort((a, b) => b.date.localeCompare(a.date));
  const now = Date.now(), inv = { sent: S.invites.length, used: S.invites.filter(i => i.usedBy).length, expired: S.invites.filter(i => !i.usedBy && (i.expiresMs || 0) < now).length };
  inv.waiting = inv.sent - inv.used - inv.expired; inv.list = S.invites.filter(i => !i.usedBy).map(i => ({ name: i.name || i.forEmail || '', expired: (i.expiresMs || 0) < now, exp: i.expiresMs ? H.iso(new Date(i.expiresMs)) : '' }));
  const ot = onTime(S.actions);
  const PG = [['map', 'Flying sites map (app)'], ['web', 'Map on the club website'], ['home', 'App home'], ['seen', 'See and be seen'], ['workday', 'Site packs & work days'], ['committee', 'Committee hub'], ['builder', 'Site plan builder']];
  const vis = (from, aud) => S.visits.filter(v => v.id >= from && v.id <= today).reduce((n, v) => n + Object.keys(v).filter(k => k.startsWith(aud + '_')).reduce((m, k) => m + (+v[k] || 0), 0), 0);
  const vpage = (from, key) => S.visits.filter(v => v.id >= from && v.id <= today).reduce((n, v) => n + (+v['pub_' + key] || 0) + (+v['team_' + key] || 0), 0);
  const vdays = []; for (let k = 13; k >= 0; k--) { const d = since(k), v = S.visits.find(x => x.id === d) || {}; vdays.push({ d, pub: Object.keys(v).filter(x => x.startsWith('pub_')).reduce((n, x) => n + (+v[x] || 0), 0), team: Object.keys(v).filter(x => x.startsWith('team_')).reduce((n, x) => n + (+v[x] || 0), 0) }); }
  const visits = { pub7: vis(since(6), 'pub'), pub30: vis(since(29), 'pub'), team30: vis(since(29), 'team'), days: vdays, pages: PG.map(([k, n]) => ({ k, n, d30: vpage(since(29), k) })), first: S.visits.map(v => v.id).sort()[0] || '' };
  return { visits, ages, months, packs, days, inv, onTime: ot, avgAge: ages.length ? Math.round(ages.reduce((n, x) => n + x.days, 0) / ages.length) : null, people, weeks, first: S.seen.map(s => s.d).sort()[0] || '',
    k: { team: people.length, seen7: people.filter(p => p.last && p.last >= since(7)).length, seen30: people.filter(p => p.last && p.last >= d30).length, never: people.filter(p => !p.last).length,
      open: openAll.length, overdue: openAll.filter(x => H.overdue(x, today)).length, closed30: S.actions.filter(x => !H.isOpen(x) && closedDay(x) >= d30).length,
      updPct: openAll.length ? Math.round(100 * openAll.filter(x => S.updates.some(u => u.a === x.id && u.m === month)).length / openAll.length) : null,
      wd90: S.workdays.filter(w => String(w.date || '') >= d90 && String(w.date || '') <= today).length } };
}
const TAG = { a: ['a', 'Active'], q: ['q', 'Quiet'], i: ['i', 'Inactive'], n: ['n', 'Not seen yet'] }, ROLE = { admin: 'Administrator', committee: 'Committee', monitor: 'Site Monitor' };
const SORTS = { seen: ['Least recently seen first', (a, b) => (a.last || '') .localeCompare(b.last || '')], overdue: ['Most overdue actions first', (a, b) => b.overdue - a.overdue || b.open - a.open],
  closed: ['Most actions closed first', (a, b) => b.closed - a.closed], name: ['Name', (a, b) => a.name.localeCompare(b.name)] };

function draw() {
  if (!C.isAdmin()) { V.innerHTML = '<div class="note">🔒 Team activity is for administrators. ' + (C.user ? 'You are signed in as <b>' + esc(C.user.email) + '</b>.' : '<a href="index.html">Sign in on the home screen</a>.') + '</div>'; return; }
  const today = H.todayIso(), R = build(S, today), k = R.k, max = Math.max(1, ...R.weeks.map(w => w.n));
  window.__activity = R;
  const kp = (n, t, c) => '<div class="kpi ' + (c || '') + '"><b>' + n + '</b><span>' + t + '</span></div>';
  const com = p => p.role !== 'monitor';
  V.innerHTML = '<p class="lead">How the team is using the app and keeping up with their work. ' + (R.first ? '“Last seen” has been recorded since <b>' + esc(H.fmtDate(R.first)) + '</b>; anyone who has not opened the app since then shows as “Not seen yet”.' : '“Last seen” starts from version 1.6.0: each person appears the next time they open the app.') + '</p>' +
    '<div class="kpis">' + kp(k.team, 'people with access') + kp(k.seen7, 'seen in the last 7 days', 'good') + kp(k.seen30, 'seen in the last 30 days') + kp(k.never, 'not seen yet', k.never ? 'bad' : '') +
      kp(k.open, 'committee actions open') + kp(k.overdue, 'of those overdue', k.overdue ? 'bad' : 'good') + kp(k.closed30, 'actions closed in the last 30 days', 'good') +
      kp(pct(R.onTime.ok, R.onTime.of), 'of dated actions closed on time (' + R.onTime.ok + ' of ' + R.onTime.of + ')') + kp(R.avgAge == null ? '–' : R.avgAge, 'days: average age of open actions') +
      kp(k.updPct == null ? '–' : k.updPct + '%', 'of open actions updated for ' + esc(H.mMonth(today.slice(0, 7)))) + kp(k.wd90, 'site work days in the last 90 days') + '</div>' +
    '<h3 class="sec">People using the app each week</h3><div class="wk">' + R.weeks.map(w => '<div><b>' + w.n + '</b><i style="height:' + Math.round(70 * w.n / max) + '%"></i>' + esc(H.fmtShort(w.to)) + '</div>').join('') + '</div>' +
    '<h3 class="sec">Person by person</h3><div class="row" style="align-items:center;gap:10px"><select class="srt" id="srt" aria-label="Sort by">' + Object.keys(SORTS).map(s => '<option value="' + s + '"' + (S.sort === s ? ' selected' : '') + '>' + SORTS[s][0] + '</option>').join('') + '</select>' +
    '<button class="btn ghost" id="csv" type="button">⬇ Export (spreadsheet)</button></div>' +
    R.people.slice().sort(SORTS[S.sort][1]).map(p => '<div class="pc" data-p="' + esc(p.email) + '"><h4>' + esc(p.name) + ' <span class="tag ' + TAG[p.state][0] + '">' + TAG[p.state][1] + '</span> <span class="r">' + esc(ROLE[p.role] || p.role) + (p.initials ? ' · ' + esc(p.initials) : '') + '</span></h4>' +
      '<div class="m"><span>Last seen: <b>' + (p.last ? esc(ago(p.last)) : 'not yet') + '</b>' + (p.last ? ' (' + esc(H.fmtShort(p.last)) + ')' : '') + '</span><span>Days used, last 30: <b>' + p.days30 + '</b></span>' + (p.ver ? '<span>App version: ' + esc(p.ver) + '</span>' : '') + '</div>' +
      (com(p) ? '<div class="m"><span>Actions assigned: <b>' + p.assigned + '</b></span><span>Open: <b>' + p.open + '</b></span><span' + (p.overdue ? ' class="od"' : '') + '>Overdue: <b>' + p.overdue + '</b></span><span>Closed out: <b>' + p.closed + '</b> (' + p.closed90 + ' in the last 90 days)</span>' + (p.onTimeOf ? '<span>On time: <b>' + pct(p.onTimeOk, p.onTimeOf) + '</b> (' + p.onTimeOk + ' of ' + p.onTimeOf + ')</span>' : '') +
        (p.open ? '<span>Updated this month: <b>' + p.updMonth + ' of ' + p.open + '</b></span>' : '') + (p.lastUpd ? '<span>Last update: ' + esc(ago(p.lastUpd)) + '</span>' : '') + (p.initials ? '' : '<span class="od">No initials set, so actions can’t be matched</span>') + '</div>' : '') +
      '<div class="m"><span>Work days started: <b>' + p.wdStarted + '</b></span><span>Work days signed on: <b>' + p.wdOn + '</b></span><span>Site plans / packs last changed by them: <b>' + p.edits + '</b></span></div></div>').join('') +
    '<h3 class="sec">Visits (anonymous)</h3><p class="muted">One count per page per browser per day; no names or details. ' + (R.visits.first ? 'Counting since ' + esc(H.fmtDate(R.visits.first)) + '.' : 'Counting starts from version 1.8.0.') + '</p>' +
    '<div class="kpis" id="kVis">' + kp(R.visits.pub7, 'public visits, last 7 days') + kp(R.visits.pub30, 'public visits, last 30 days') + kp(R.visits.team30, 'team visits, last 30 days') + '</div>' +
    (() => { const mx = Math.max(1, ...R.visits.days.map(x => x.pub + x.team)); return '<div class="wk" id="vDays">' + R.visits.days.map(x => '<div><b>' + (x.pub + x.team) + '</b><i style="height:' + Math.round(70 * (x.pub + x.team) / mx) + '%;background:linear-gradient(var(--dark) ' + Math.round(100 * x.team / Math.max(1, x.pub + x.team)) + '%,var(--gold) 0)"></i>' + esc(H.fmtShort(x.d).split(' ')[0]) + '</div>').join('') + '</div><p class="muted">Gold: public · dark: team. Last 14 days.</p>'; })() +
    '<div style="overflow-x:auto"><table class="acc" id="tVis"><thead><tr><th>Page</th><th>Visits, last 30 days</th></tr></thead><tbody>' + R.visits.pages.map(p => '<tr><td>' + esc(p.n) + '</td><td>' + p.d30 + '</td></tr>').join('') + '</tbody></table></div>' +
    '<h3 class="sec">Oldest open actions</h3>' + (R.ages.length ? R.ages.slice(0, 5).map(x => '<div class="pc" data-age="' + esc(x.id) + '"><h4><span class="r">' + esc(x.id) + '</span> ' + esc(String(x.text).slice(0, 140)) + '</h4><div class="m"><span>Open for <b>' + x.days + ' days</b></span><span>👤 ' + esc(x.owner || 'nobody') + '</span>' + (x.due ? '<span' + (x.due.slice(0, 10) < today ? ' class="od"' : '') + '>Due ' + esc(H.fmtShort(x.due)) + '</span>' : '<span>No due date</span>') + '</div></div>').join('') : '<p class="muted">No open actions.</p>') +
    '<h3 class="sec">Monthly updates before each meeting</h3><div style="overflow-x:auto"><table class="acc" id="tMonths"><thead><tr><th>Month</th><th>Actions updated</th><th>People who updated</th></tr></thead><tbody>' + R.months.map(m => '<tr><td>' + esc(H.mShort(m.m)) + '</td><td>' + m.actions + '</td><td>' + m.people + '</td></tr>').join('') + '</tbody></table></div>' +
    '<h3 class="sec">Site packs</h3>' + (R.packs.length ? '<div style="overflow-x:auto"><table class="acc" id="tPacks"><thead><tr><th>Site</th><th>Filled in</th><th>Last changed</th><th>Work days</th></tr></thead><tbody>' + R.packs.map(p => '<tr><td>' + esc(p.name) + '</td><td>' + p.filled + ' of ' + p.of + ' (' + pct(p.filled, p.of) + ')</td><td>' + (p.updated ? esc(ago(p.updated)) + '<br><span class="muted">' + esc(p.by) + '</span>' : '–') + '</td><td>' + p.days + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="muted">No site packs yet.</p>') +
    '<h3 class="sec">Work-day paperwork</h3>' + (R.days.length ? '<div style="overflow-x:auto"><table class="acc" id="tDays"><thead><tr><th>Work day</th><th>SM-01 plan</th><th>SM-02 sign-on</th><th>SM-05 close-out</th><th>Incidents</th></tr></thead><tbody>' + R.days.slice(0, 15).map(d => { const y = '<b style="color:#1f6e37">✓</b>', n = '<b class="od">✗</b>', past = d.date <= today; return '<tr><td>' + esc(d.site) + '<br><span class="muted">' + esc(H.fmtDate(d.date)) + '</span></td><td>' + (d.sm01 ? y : n) + '</td><td>' + (d.sm02 ? y + ' ' + d.on + (d.stillOn && d.date < today ? ' <span class="od">(' + d.stillOn + ' not signed off)</span>' : '') : (past ? n : '–')) + '</td><td>' + (d.sm05 ? y : (past ? n : '–')) + '</td><td>' + d.incidents + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted">No work days yet.</p>') +
    '<h3 class="sec">Invitations</h3><div class="kpis" id="kInv">' + kp(R.inv.sent, 'invitation links made') + kp(R.inv.used, 'accepted', 'good') + kp(R.inv.waiting, 'waiting') + kp(R.inv.expired, 'expired unused', R.inv.expired ? 'bad' : '') + '</div>' + R.inv.list.map(i => '<div class="muted">' + esc(i.name) + ': ' + (i.expired ? 'expired ' : 'expires ') + esc(H.fmtShort(i.exp)) + '</div>').join('') +
    '<p class="muted" style="margin-top:14px">Actions shared by “All” or “Committee” are in the totals at the top but not counted against any one person. Closed-out dates use the date the action was last updated.</p>';
  $('srt').onchange = e => { S.sort = e.target.value; draw(); };
  $('csv').onclick = () => {
    const cols = [['Name', 'name'], ['Email', 'email'], ['Role', 'role'], ['Initials', 'initials'], ['Added', 'added'], ['Last seen', 'last'], ['Days used (last 30)', 'days30'], ['App version', 'ver'], ['Actions assigned', 'assigned'], ['Open', 'open'], ['Overdue', 'overdue'], ['Closed', 'closed'], ['Closed (last 90 days)', 'closed90'], ['Open actions updated this month', 'updMonth'], ['Last update', 'lastUpd'], ['Work days started', 'wdStarted'], ['Work days signed on', 'wdOn'], ['Site plans/packs last changed', 'edits']];
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', csv = '﻿' + [cols.map(c => q(c[0])).join(',')].concat(R.people.map(p => cols.map(c => q(p[c[1]])).join(','))).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'AHGPC team activity ' + today + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
}
const later = () => { clearTimeout(timer); timer = setTimeout(draw, 80); };
function start() {
  un.forEach(u => u && u()); un = [];
  if (C.isAdmin()) ['access', 'seen', 'actions', 'updates', 'workdays', 'sites', 'packs', 'invites', 'visits'].forEach(c => un.push(C.watch(c, l => { S[c] = l; later(); })));
  draw();
}
C.on('access', start);
await C.ready; start();
