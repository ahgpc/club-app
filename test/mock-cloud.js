// Test stand-in for js/cloud.js (the automated tests swap it in). Talks to /__db/ on the test server, which
// applies the same permissions as firestore.rules. Who you are comes from ?as=email in the address.
import * as VA from '../js/viewas.js';
import { ping } from '../js/ping.js';
export const canon = e => { e = String(e || '').trim().toLowerCase(); const m = /^([^@]+)@(gmail|googlemail)\.com$/.exec(e); return m ? m[1].split('+')[0].replace(/\./g, '') + '@gmail.com' : e; };
const lower = s => String(s || '').trim().toLowerCase();
export const siteId = name => lower(name).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site';
const listeners = { auth: [], status: [], access: [] };
const emit = (ev, v) => (listeners[ev] || []).forEach(f => f(v));
const q = new URLSearchParams(location.search);
if (q.get('as') !== null) { if (q.get('as')) sessionStorage.setItem('mock-as', q.get('as')); else sessionStorage.removeItem('mock-as'); }
const email = canon(sessionStorage.getItem('mock-as'));
window.__offline = false;
const api = (method, path, body) => window.__offline ? Promise.reject(new Error('offline')) :
  fetch('/__db/' + path, { method, headers: { 'content-type': 'application/json', 'x-as': email }, body: body ? JSON.stringify(body) : undefined });
const outbox = [];   // like Firestore's offline queue: kept on the device and sent when the signal is back
const C = {
  mode: 'firebase', canon, user: email ? { uid: email, email, name: email.split('@')[0], verified: true } : null, access: null, siteId, _pending: 0,
  on(ev, cb) { listeners[ev].push(cb); },
  role() { return (C.access && C.access.role) || ''; },
  isAdmin() { return C.role() === 'admin'; }, isCommittee() { return ['admin', 'committee'].includes(C.role()); }, isTeam() { return ['admin', 'committee', 'monitor'].includes(C.role()); },
  canEditSite(id) { return C.isCommittee() || (C.role() === 'monitor' && (C.access.sites || []).includes(id)); },
  roleLabel() { return { admin: 'Administrator', committee: 'Committee', monitor: 'Site Monitor' }[C.role()] || (C.user ? 'Signed in (view only)' : 'Not signed in'); },
  initials() { return (C.access && C.access.initials) || ''; },
  realUser: null, realAccess: null, viewAs: null, isRealAdmin() { return !!(C.realAccess && C.realAccess.role === 'admin'); }, setViewAs(v) { VA.set(v); },
  async signInGoogle() {}, async sendLink() {}, async signOut() { sessionStorage.removeItem('mock-as'); C.user = null; C.access = null; emit('auth', null); },
  watch(coll, cb) {
    let last = '', stop = false;
    const tick = async () => { if (stop) return; try { const r = await api('GET', coll); if (r.ok) { const t = await r.text(); if (t !== last) { last = t; cb(JSON.parse(t), []); } } } catch (e) {} setTimeout(tick, 300); };
    tick(); return () => { stop = true; };
  },
  async put(coll, id, data) {
    C._pending++; emit('status', 'saving');
    const r = await api('PUT', coll + '/' + encodeURIComponent(id), { ...data, updated: new Date().toISOString(), updatedBy: email });
    C._pending--; emit('status', r.ok ? 'saved' : 'refused'); if (!r.ok) throw new Error('permission-denied');
  },
  async remove(coll, id) { await api('DELETE', coll + '/' + encodeURIComponent(id)); },
  async commit(ops) {
    const stamp = { updated: new Date().toISOString(), updatedBy: email };
    const body = ops.map(o => ({ coll: o.coll, id: o.id, del: !!o.del, merge: o.merge !== false, data: o.del ? null : (o.stamp === false ? o.data : { ...o.data, ...stamp }) }));
    if (window.__offline) { outbox.push(body); return 'queued'; }
    const r = await api('POST', '__batch', body);
    if (!r.ok) { const e = new Error('permission-denied'); e.code = 'permission-denied'; throw e; }
    return 'saved';
  },
  async getInvite(t) { const r = await api('GET', 'invites/' + encodeURIComponent(t)); return r.ok ? await r.json() : null; },
  async acceptInvite(t) {
    const inv = await C.getInvite(t); if (!inv) throw new Error('not-found'); const now = new Date().toISOString();
    const r = await api('POST', '__batch', [{ coll: 'access', id: email, del: false, merge: false, data: { role: inv.role, sites: inv.sites || [], name: C.user.name, invite: t, added: now, addedBy: inv.createdBy || '' } },
      { coll: 'invites', id: t, del: false, merge: true, data: { usedBy: email, usedAt: now } }]);
    if (!r.ok) { const e = new Error('permission-denied'); e.code = 'permission-denied'; throw e; }
    const a = await api('GET', 'access/' + encodeURIComponent(email)); C.access = a.ok ? await a.json() : null; VA.apply(C); emit('access', C.access);
  },
  async claimAdmin() {}, async bootstrapped() { return true; },
};
window.__goOnline = async () => { window.__offline = false; while (outbox.length) await api('POST', '__batch', outbox.shift()); };
C.ready = (async () => { if (email) { const r = await api('GET', 'access/' + encodeURIComponent(email)); C.access = r.ok ? await r.json() : null; } VA.apply(C); C._authKnown = true; emit('auth', C.user); return C; })();
// like the real one: notice when an administrator changes this person's access
if (email) setInterval(async () => { try { const r = await api('GET', 'access/' + encodeURIComponent(email)); const a = r.ok ? await r.json() : null; if (JSON.stringify(a) !== JSON.stringify(C.realAccess)) { C.user = C.realUser; C.access = a; VA.apply(C); emit('access', C.access); } } catch (e) {} }, 700);
C.count = () => { window.__counted = 1; };
C.ready.then(() => { ping(C); C.count(); });
window.AHGPC = C;
export default C;
