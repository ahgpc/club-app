/**
 * AHGPC Club App — committee reminder emails.
 * Runs in Google Apps Script under a club account that is an Owner of the Firebase project "ahgpc-club-app"
 * (president@ or ahgpc@cloudbase.org.nz). It reads the committee hub straight from the club database.
 *
 * Set up once:
 *  1. script.google.com › New project › name it "AHGPC committee reminders".
 *  2. Paste this file over Code.gs. Project Settings › tick "Show appsscript.json", paste appsscript.json from this folder.
 *  3. Run testReminders() and approve. Every email goes to you, marked [TEST], so you can check them.
 *  4. Run installTrigger() once. From then on it checks every morning at about 8 am.
 *
 * On the reminder days (Admin › Next meeting, default 7 and 2 days before the meeting) each committee member with open
 * actions that have no update for the coming meeting gets one email listing them with a big "Update my actions" button.
 * On the last reminder day the "not yet updated" list goes to the addresses in Admin › Next meeting.
 */
const PROJECT = 'ahgpc-club-app';
const APP_URL = 'https://ahgpc.github.io/club-app/committee.html#mine';
const TZ = 'Pacific/Auckland';

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendReminders').timeBased().everyDays(1).atHour(8).inTimezone(TZ).create();
  return 'Daily reminder check installed';
}
function testReminders() { return sendReminders(true); }
/** Reads the hub without sending anything: shows what the next reminder run would do. */
function checkDatabase() {
  const S = getDoc_('hub/settings') || {}, acts = list_('actions'), ups = list_('updates'), people = list_('roster').filter(r => r.i && r.committee !== false);
  const m = String(S.nextMeetingDate || '').slice(0, 7), done = {}; ups.forEach(u => { if (u.m === m) done[u.a] = true; });
  const open = acts.filter(a => a.status !== 'Done' && a.status !== 'Closed');
  const lines = people.map(p => { const mine = open.filter(a => owns_(a.owner, p.i)); return p.i + ' ' + mine.filter(a => !done[a.id]).length + '/' + mine.length + (p.email ? '' : ' (no email)'); });
  const msg = 'Next meeting ' + S.nextMeetingDate + ' · ' + acts.length + ' actions (' + open.length + ' open) · ' + ups.length + ' updates · to update: ' + lines.join(', ');
  console.log(msg); return msg;
}

function sendReminders(test) {
  test = test === true;
  const S = getDoc_('hub/settings') || {};
  if (!S.nextMeetingDate) return 'No next meeting date set in the app';
  const meet = new Date(S.nextMeetingDate + 'T12:00:00');
  const today = new Date(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd') + 'T12:00:00');
  const days = Math.round((meet - today) / 864e5);
  const remind = String(S.reminderDays || '7,2').split(/[,\s]+/).map(Number).filter(n => n > 0);
  if (!test && remind.indexOf(days) < 0) return 'Not a reminder day (' + days + ' days to go)';
  const lastDay = Math.min.apply(null, remind);
  const m = S.nextMeetingDate.slice(0, 7);
  const when = Utilities.formatDate(meet, TZ, 'EEEE d MMMM') + (S.nextMeetingTime ? ', ' + S.nextMeetingTime : '');
  const updated = {}; list_('updates').forEach(u => { if (u.m === m) updated[u.a] = true; });
  const open = list_('actions').filter(a => a.status !== 'Done' && a.status !== 'Closed');
  const people = list_('roster').filter(r => r.i && r.committee !== false);
  const me = Session.getEffectiveUser().getEmail();
  const outstanding = []; let sent = 0;
  people.forEach(p => {
    const mine = open.filter(a => owns_(a.owner, p.i)), todo = mine.filter(a => !updated[a.id]);
    if (todo.length) outstanding.push({ p, todo: todo.length, total: mine.length });
    if (!todo.length || !p.email) return;
    const rows = todo.map(a => '<tr><td style="padding:6px 8px;color:#666;font-family:Consolas,monospace;white-space:nowrap">' + esc_(a.id) + '</td><td style="padding:6px 8px">' + esc_(a.text) +
      '</td><td style="padding:6px 8px;white-space:nowrap">' + (a.due ? esc_(Utilities.formatDate(new Date(a.due + 'T12:00:00'), TZ, 'd MMM')) : esc_(a.dueNote || '')) + '</td></tr>').join('');
    const html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#0D1117;max-width:640px">' +
      '<p>Hi ' + esc_(String(p.name).split(' ')[0]) + ',</p>' +
      '<p>The next AHGPC committee meeting is <b>' + esc_(when) + '</b> (' + days + ' day' + (days === 1 ? '' : 's') + ' away). ' +
      'You have <b>' + todo.length + '</b> open action' + (todo.length === 1 ? '' : 's') + ' without an update yet. Tap the button, choose where each one is at and add a line — it takes a minute and keeps the meeting short.</p>' +
      '<p><a href="' + APP_URL + '" style="display:inline-block;background:#F5A623;color:#0D1117;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold;font-size:17px">Update my actions</a></p>' +
      '<table style="border-collapse:collapse;border:1px solid #E3D3B0;font-size:14px"><tr style="background:#FDEAB0"><th style="padding:6px 8px;text-align:left">ID</th><th style="padding:6px 8px;text-align:left">Action</th><th style="padding:6px 8px;text-align:left">Due</th></tr>' + rows + '</table>' +
      '<p style="color:#666;font-size:12px">Auckland Hang Gliding &amp; Paragliding Club · committee hub in the club app</p></div>';
    MailApp.sendEmail({ to: test ? me : p.email, subject: (test ? '[TEST to ' + p.email + '] ' : '') + 'AHGPC committee — ' + todo.length + ' action' + (todo.length === 1 ? '' : 's') + ' to update before ' + Utilities.formatDate(meet, TZ, 'EEE d MMM'),
      htmlBody: html, name: 'AHGPC Committee', replyTo: 'committee@cloudbase.org.nz' });
    sent++;
  });
  const digestTo = S.digestTo || 'president@cloudbase.org.nz, secretary@cloudbase.org.nz';
  if (test || days === lastDay) {
    const rowsH = outstanding.sort((a, b) => b.todo - a.todo).map(o => '<tr><td style="padding:6px 8px">' + esc_(o.p.name) + ' (' + esc_(o.p.i) + ')</td><td style="padding:6px 8px">' + o.todo + ' of ' + o.total + ' not updated</td><td style="padding:6px 8px;color:#B00000">' + (o.p.email ? '' : 'no email in the app') + '</td></tr>').join('');
    MailApp.sendEmail({ to: test ? me : digestTo, subject: (test ? '[TEST] ' : '') + 'AHGPC committee — updates still outstanding before ' + Utilities.formatDate(meet, TZ, 'EEE d MMM'),
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:15px"><p>Action updates still outstanding for the meeting on <b>' + esc_(when) + '</b>:</p>' +
        (rowsH ? '<table style="border-collapse:collapse;border:1px solid #E3D3B0">' + rowsH + '</table>' : '<p>Everyone is up to date.</p>') + '<p><a href="' + APP_URL.replace('#mine', '#meet') + '">Open the committee hub</a></p></div>', name: 'AHGPC Committee' });
    sent++;
  }
  console.log((test ? 'TEST: ' : '') + sent + ' email(s), ' + days + ' days before the meeting');
  return sent + ' email(s) sent';
}

/* ---------------- reading the club database (Firestore REST, as this Google account) */
function req_(path) {
  const r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents/' + path,
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT }, muteHttpExceptions: true });
  if (r.getResponseCode() === 404) return null;
  if (r.getResponseCode() !== 200) throw new Error('Database said ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
function val_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue; if ('nullValue' in v) return null; if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val_);
  if ('mapValue' in v) return obj_(v.mapValue.fields || {});
  return null;
}
function obj_(f) { const o = {}; Object.keys(f || {}).forEach(k => { o[k] = val_(f[k]); }); return o; }
function doc_(d) { const o = obj_(d.fields); o.id = d.name.split('/').pop(); return o; }
function getDoc_(path) { const d = req_(path); return d ? doc_(d) : null; }
function list_(coll) {
  let out = [], token = '';
  do { const r = req_(coll + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : '')) || {}; (r.documents || []).forEach(d => out.push(doc_(d))); token = r.nextPageToken || ''; } while (token);
  return out;
}
function owns_(owner, initials) {
  const o = String(owner || '');
  if (/^\s*(all|committee)\b/i.test(o)) return true;
  return o.toUpperCase().split(/[^A-Z]+/).indexOf(String(initials).toUpperCase()) >= 0;
}
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
