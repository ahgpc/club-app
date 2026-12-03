// AHGPC Club App — committee hub rules of thumb shared by the home page and committee.html.
// Pure functions only (no page or cloud access), so they are easy to test.
export const STATUSES = ['Open', 'In progress', 'Blocked', 'Done', 'Closed'];
export const TZ = 'Pacific/Auckland';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_L = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
export const pd = s => (/^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? new Date(String(s).slice(0, 10) + 'T12:00:00') : null);
export const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export function fmtDate(s, long) {
  const d = pd(s); if (!d) return String(s || '');
  return d.toLocaleDateString('en-NZ', long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' });
}
export const fmtShort = s => { const d = pd(s); return d ? d.getDate() + ' ' + MONTHS[d.getMonth()] : String(s || ''); };
export const mLabel = m => (/^\d{4}-\d{2}$/.test(m || '') ? MONTHS_L[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4) : String(m || ''));
export const mShort = m => (/^\d{4}-\d{2}$/.test(m || '') ? MONTHS[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4) : String(m || ''));
export const mMonth = m => (/^\d{4}-\d{2}$/.test(m || '') ? MONTHS_L[+m.slice(5, 7) - 1] : String(m || ''));
export function thirdWed(y, m) { const d = new Date(y, m, 1, 12); let n = 0; for (;;) { if (d.getDay() === 3 && ++n === 3) return d; d.setDate(d.getDate() + 1); } }
export function daysBetween(a, b) { const x = pd(a), y = pd(b); return x && y ? Math.round((y - x) / 864e5) : null; }

// the meeting that updates are being collected for: the next meeting date's year-month
export function meetingId(settings) {
  const d = settings && settings.nextMeetingDate;
  return /^\d{4}-\d{2}/.test(d || '') ? d.slice(0, 7) : todayIso().slice(0, 7);
}
export const isOpen = a => a && a.status !== 'Done' && a.status !== 'Closed';
// "TR", "TS / ER", "CC, TR", "All", "Committee / CC" → does the person with these initials own it?
export function owns(owner, initials) {
  const o = String(owner || '');
  if (/^\s*(all|committee)\b/i.test(o)) return true;
  if (!initials) return false;
  return o.toUpperCase().split(/[^A-Z]+/).includes(String(initials).toUpperCase());
}
export const isShared = owner => /^\s*(all|committee)\b/i.test(String(owner || ''));
export const updId = (a, m) => (a.id || a) + '__' + m;
export function overdue(a, today) { return isOpen(a) && !!pd(a.due) && a.due.slice(0, 10) < (today || todayIso()); }
// "TS / ER" → "Tony Seaman / Elliot Revell-Nash" using the roster
export function ownerNames(owner, roster) {
  const o = String(owner || '').trim(); if (!o) return '—';
  return o.replace(/\b[A-Z]{2,4}\b/g, i => { const p = (roster || []).find(r => r.i === i); return p ? p.name : i; });
}
// sort for a to-do list: not yet updated first, then overdue, then by due date, then by id
export function todoSort(list, upd, today) {
  const k = a => [upd(a) ? 1 : 0, overdue(a, today) ? 0 : 1, a.due || '9999', a.id];
  return list.slice().sort((x, y) => { const a = k(x), b = k(y); for (let i = 0; i < a.length; i++) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; } return 0; });
}
// next action number for actions added in the app between meetings: A-YYMM-51 upwards (meetings use 01–50)
export function nextActionId(actions, today) {
  const t = today || todayIso(), p = 'A-' + t.slice(2, 4) + t.slice(5, 7) + '-';
  let n = 50; (actions || []).forEach(a => { if (String(a.id).startsWith(p)) n = Math.max(n, +String(a.id).slice(p.length) || 0); });
  return p + String(n + 1).padStart(2, '0');
}
export function nextMeetingAfter(dateIso) { const d = pd(dateIso); if (!d) return ''; return iso(thirdWed(d.getFullYear(), d.getMonth() + 1)); }
// counts for a person's "to update" badge
export function myCounts(actions, updates, settings, initials) {
  const m = meetingId(settings), open = (actions || []).filter(a => isOpen(a) && owns(a.owner, initials));
  const todo = open.filter(a => !updates[updId(a, m)]);
  return { m, open: open.length, todo: todo.length };
}

/* ---------------------------------------------------------------- Meeting Hub data files (AHGPC_Meeting_YYYY-MM.json)
   The laptop Meeting Hub keeps one data file per meeting (schema "ahgpc-meeting/1"). These two functions move the action
   register between that file and the club app without losing anything:
   • planImport(file, cloud) — what bringing a meeting file into the app would change
   • mergeIntoFile(file, cloud) — the same file with the app's action updates written into it */
export function itemLabelOf(file, itemId) {
  for (const s of (file.sections || [])) for (const it of (s.items || [])) if (it.id === itemId) {
    const num = s.kind === 'new' ? (s.num + '.' + (s.items.indexOf(it) + 1) + ' ') : '';
    return num + (it.title || '');
  }
  return '';
}
export function planImport(file, cloud) {
  if (!file || file.schema !== 'ahgpc-meeting/1' || !file.meeting || !/^\d{4}-\d{2}$/.test(file.meeting.id || '')) throw new Error('This is not a Meeting Hub data file (AHGPC_Meeting_YYYY-MM.json).');
  const fm = file.meeting.id, ops = [], notes = [];
  const have = new Map((cloud.actions || []).map(a => [a.id, a]));
  const ups = cloud.updates || {};
  let added = 0, changed = 0, kept = 0, replaced = 0, upCount = 0;
  (file.actions || []).forEach((a, idx) => {
    if (!a || !a.id) return;
    const c = have.get(a.id);
    const laterInApp = Object.values(ups).some(u => u.a === a.id && u.m > fm);
    const fu = (a.updates || []).filter(u => u && /^\d{4}-\d{2}$/.test(u.m || '') && u.m <= fm && (String(u.note || '').trim() || u.status));
    const last = fu.filter(u => String(u.note || '').trim()).slice(-1)[0];
    const data = { id: a.id, text: String(a.text || '').trim() || '(no wording)', owner: a.owner || '', due: a.due || '', dueNote: a.dueNote || '', raised: a.raised || fm,
      item: itemLabelOf(file, a.item) || a.itemLabel || '', order: idx };
    if (!laterInApp || !c) Object.assign(data, { status: STATUSES.includes(a.status) ? a.status : 'Open', closeNote: a.closeNote || '', lastNote: last ? last.note : (c && c.lastNote) || '', lastM: last ? last.m : '' });
    else kept++;
    if (!c) added++; else changed++;
    ops.push({ coll: 'actions', id: a.id, data });
    fu.forEach(u => {
      const id = a.id + '__' + u.m, cur = ups[id];
      const d = { a: a.id, m: u.m, status: STATUSES.includes(u.status) ? u.status : (STATUSES.includes(a.status) ? a.status : 'Open'), note: String(u.note || ''), by: cur && cur.note === u.note ? cur.by : 'Minutes', at: cur && cur.note === u.note ? (cur.at || '') : '' };
      if (cur && cur.byEmail && cur.by !== 'Minutes' && (cur.note !== d.note || cur.status !== d.status)) replaced++;
      if (!cur || cur.note !== d.note || cur.status !== d.status) { ops.push({ coll: 'updates', id, data: d, upd: true }); upCount++; }
    });
  });
  (file.roster || []).forEach((p, i) => { if (p && p.i) ops.push({ coll: 'roster', id: p.i, data: { i: p.i, name: p.name || p.i, position: p.role || '', committee: p.committee !== false, order: i } }); });
  (file.decisions || []).forEach(x => { if (x && x.id) ops.push({ coll: 'decisions', id: x.id, data: { id: x.id, m: x.m || fm, text: x.text || '', item: itemLabelOf(file, x.item) || x.itemLabel || '' } }); });
  (file.further || []).forEach(x => { if (x && x.id) { const u = (x.updates || []).filter(z => String(z.note || '').trim()); ops.push({ coll: 'further', id: x.id, data: { id: x.id, raised: x.raised || '', text: x.text || '', status: x.status || 'Open', item: itemLabelOf(file, x.item) || x.itemLabel || '', updates: u.map(z => ({ m: z.m, note: z.note })), lastNote: u.length ? u[u.length - 1].note : '' } }); } });
  (file.incidents || []).forEach(x => { if (x && x.id) ops.push({ coll: 'incidents', id: x.id, data: { id: x.id, m: x.m || fm, disc: x.disc || '', site: x.site || '', summary: x.summary || '', airs: x.airs || '', followUp: x.followUp || '', status: x.status || 'Open' } }); });
  // the next meeting: an agenda file is the next meeting itself; a held (or live) meeting's file points to the one after it
  const s = cloud.settings || {}, mt = file.meeting;
  const next = mt.stage === 'agenda' ? mt.date : (pd(mt.nextMeeting) ? mt.nextMeeting.slice(0, 10) : nextMeetingAfter(mt.date));
  let settings = null;
  if (next && (!s.nextMeetingDate || s.nextMeetingDate < next)) {
    settings = { nextMeetingDate: next, nextMeetingTime: s.nextMeetingTime || mt.time || '7:00 pm', nextMeetingPlace: s.nextMeetingPlace || mt.location || '', nextMeetingLink: s.nextMeetingLink || mt.link || '' };
    ops.push({ coll: 'hub', id: 'settings', data: settings });
  }
  if (kept) notes.push(kept + ' action' + (kept === 1 ? ' has' : 's have') + ' newer progress in the app, so the app’s status is kept for ' + (kept === 1 ? 'it' : 'them') + '.');
  if (replaced) notes.push(replaced + ' update' + (replaced === 1 ? '' : 's') + ' typed in the app for ' + mLabel(fm) + ' or earlier will be replaced by the version in this file (the meeting record).');
  return { ops, meeting: fm, stage: mt.stage || '', counts: { added, changed, updates: upCount, roster: (file.roster || []).length, decisions: (file.decisions || []).length, further: (file.further || []).length, incidents: (file.incidents || []).length }, settings, notes };
}
export function mergeIntoFile(file, cloud) {
  if (!file || file.schema !== 'ahgpc-meeting/1') throw new Error('Choose a Meeting Hub data file (AHGPC_Meeting_YYYY-MM.json).');
  const f = JSON.parse(JSON.stringify(file)), fm = f.meeting.id, ups = Object.values(cloud.updates || {});
  f.actions = f.actions || []; f.meeting.carriedActions = f.meeting.carriedActions || [];
  let updated = 0, added = 0, notes = 0;
  (cloud.actions || []).slice().sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || String(a.id).localeCompare(String(b.id))).forEach(c => {
    let a = f.actions.find(x => x.id === c.id);
    if (!a) { a = { id: c.id, text: c.text, owner: c.owner || '', due: c.due || '', dueNote: c.dueNote || '', raised: c.raised || fm, item: '', itemLabel: c.item || '', status: c.status, closeNote: c.closeNote || '', updates: [] }; f.actions.push(a); added++; }
    else {
      const before = JSON.stringify([a.text, a.owner, a.due, a.dueNote, a.status, a.closeNote]);
      Object.assign(a, { text: c.text, owner: c.owner || '', due: c.due || '', dueNote: c.dueNote || '', status: c.status, closeNote: c.closeNote || '' });
      if (!a.item && c.item) a.itemLabel = c.item;
      if (JSON.stringify([a.text, a.owner, a.due, a.dueNote, a.status, a.closeNote]) !== before) updated++;
    }
    a.updates = a.updates || [];
    ups.filter(u => u.a === c.id).sort((x, y) => x.m.localeCompare(y.m)).forEach(u => {
      let h = a.updates.find(x => x.m === u.m);
      if (!h) { h = { m: u.m, status: u.status, note: u.note || '', touched: true }; a.updates.push(h); notes++; }
      else if (h.note !== (u.note || '') || h.status !== u.status) { h.status = u.status; h.note = u.note || ''; h.touched = true; notes++; }
    });
    a.updates.sort((x, y) => x.m.localeCompare(y.m));
    if (isOpen(a) && !f.meeting.carriedActions.includes(a.id) && a.raised !== fm) f.meeting.carriedActions.push(a.id);
  });
  (f.log = f.log || []).push({ t: new Date().toISOString(), what: 'Action updates brought in from the club app (' + updated + ' changed, ' + added + ' added, ' + notes + ' progress notes)' });
  return { file: f, counts: { updated, added, notes } };
}
