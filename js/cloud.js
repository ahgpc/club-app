// AHGPC Club App — cloud layer shared by every page.
//  firebase : Google / email-link sign-in and Firestore (with an offline copy on the device)
//  local    : no Firebase settings yet — everything stays on this device (the app still works)
// Pages use window.AHGPC (set below) so classic scripts can reach it too.
import { firebaseConfig } from './firebase-config.js';

export const canon = e => { e = String(e || '').trim().toLowerCase(); const m = /^([^@]+)@(gmail|googlemail)\.com$/.exec(e); return m ? m[1].split('+')[0].replace(/\./g, '') + '@gmail.com' : e; };
const lower = s => String(s || '').trim().toLowerCase();
export const siteId = name => lower(name).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site';
const listeners = { auth: [], status: [], access: [] };
import * as VA from './viewas.js';
import { ping, pageKey, nzDay } from './ping.js';
const emit = (ev, v) => (listeners[ev] || []).forEach(f => { try { f(v); } catch (e) { console.error(e); } });
const delay = ms => new Promise(r => setTimeout(r, ms));
const mode = firebaseConfig && firebaseConfig.apiKey ? 'firebase' : 'local';

const C = {
  mode, user: null, access: null, siteId, canon,
  on(ev, cb) { (listeners[ev] = listeners[ev] || []).push(cb); if (ev === 'auth' && C._authKnown) cb(C.user); },
  role() { return (C.access && C.access.role) || ''; },
  isAdmin() { return C.role() === 'admin'; },
  isCommittee() { return ['admin', 'committee'].includes(C.role()); },
  isTeam() { return ['admin', 'committee', 'monitor'].includes(C.role()); },
  canEditSite(id) { return C.isCommittee() || (C.role() === 'monitor' && (C.access.sites || []).includes(id)); },
  roleLabel() { return { admin: 'Administrator', committee: 'Committee', monitor: 'Site Monitor' }[C.role()] || (C.user ? 'Signed in (view only)' : 'Not signed in'); },
  initials() { return (C.access && C.access.initials) || ''; },
  realUser: null, realAccess: null, viewAs: null,
  isRealAdmin() { return !!(C.realAccess && C.realAccess.role === 'admin'); },
  setViewAs(v) { VA.set(v); },
  _pending: 0,
  _status() { emit('status', !navigator.onLine ? (C._pending ? 'offline-pending' : 'offline') : (C._pending ? 'saving' : 'saved')); },
};
addEventListener('online', () => C._status()); addEventListener('offline', () => C._status());

/* ------------------------------------------------------------------ Firebase */
async function firebaseBackend() {
  const A = await import('../lib/firebase/firebase-app.js');
  const U = await import('../lib/firebase/firebase-auth.js');
  const F = await import('../lib/firebase/firebase-firestore.js');
  const app = A.initializeApp(firebaseConfig);
  const auth = U.getAuth(app);
  try { await U.setPersistence(auth, U.browserLocalPersistence); } catch (e) {}
  let db;
  try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch (e) { db = F.getFirestore(app); }
  const D = (...p) => F.doc(db, ...p);
  const home = () => new URL('index.html', location.href).href;

  Object.assign(C, {
    async signInGoogle() {
      const p = new U.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      // a pop-up, not a redirect: on ahgpc.github.io the browser keeps Google's sign-in page and the app apart, so a redirect never finishes
      try { await U.signInWithPopup(auth, p); }
      catch (e) {
        const c = e.code || '';
        if (/popup-blocked/.test(c)) throw new Error('your browser blocked the Google window. Allow pop-ups for this site, or use “Email me a sign-in link”.');
        if (/popup-closed|cancelled-popup/.test(c)) throw new Error('the Google window was closed before it finished. Try again.');
        if (/operation-not-supported|web-storage/.test(c)) throw new Error('this browser can’t open Google sign-in here. Use “Email me a sign-in link”.');
        throw e;
      }
    },
    async sendLink(email) { await U.sendSignInLinkToEmail(auth, email, { url: location.href.split('#')[0].split('?')[0], handleCodeInApp: true }); localStorage.setItem('ahgpc-link-email', email); },
    async completeLink() {
      if (!U.isSignInWithEmailLink(auth, location.href)) return false;
      let email = localStorage.getItem('ahgpc-link-email') || prompt('Please confirm the email address you used to sign in');
      if (!email) return false;
      await U.signInWithEmailLink(auth, email, location.href);
      localStorage.removeItem('ahgpc-link-email'); history.replaceState(null, '', location.pathname); return true;
    },
    async signOut() { try { sessionStorage.removeItem('ahgpc-viewas'); } catch (e) {} await U.signOut(auth); },
    // live list of a collection; cb gets [{id, ...data}] each time anything changes (from the device copy first, then the server)
    watch(coll, cb) {
      return F.onSnapshot(F.collection(db, coll), { includeMetadataChanges: false },
        s => cb(s.docs.map(d => ({ id: d.id, ...d.data() })), s.docChanges().map(c => ({ type: c.type, id: c.doc.id, local: c.doc.metadata.hasPendingWrites }))),
        e => console.warn('watch ' + coll, e.code || e));
    },
    // Firestore saves to the device copy at once and to the server when there is signal; we count it as saved locally.
    async put(coll, id, data, quiet) {
      C._pending++; C._status();
      const p = F.setDoc(D(coll, id), { ...data, updated: new Date().toISOString(), updatedBy: (C.realUser || C.user || {}).email || '' }, { merge: true });
      p.catch(e => { console.warn('save', e); if (!quiet) emit('status', 'refused'); }).finally(() => { C._pending--; C._status(); });
      if (quiet) return p;
      await Promise.race([p, delay(navigator.onLine ? 2500 : 50)]);
    },
    async remove(coll, id) { await F.deleteDoc(D(coll, id)); },
    count() {
      try { const p = pageKey(); if (!p || C.viewAs) return; const k = (C.isTeam() ? 'team_' : 'pub_') + p, sk = 'ahgpc-v-' + nzDay() + '-' + k;
        if (sessionStorage.getItem(sk)) return; sessionStorage.setItem(sk, 1);
        F.setDoc(D('visits', nzDay()), { [k]: F.increment(1) }, { merge: true }).catch(() => {}); } catch (e) {}
    },
    // several changes that must all happen or none: [{coll, id, data, merge?:true, del?:true, stamp?:true}]
    // Resolves 'saved' when the club's server has accepted them, 'queued' when there is no signal yet
    // (they are kept on this device and sent later). Throws if the server refuses them.
    async commit(ops) {
      const stamp = { updated: new Date().toISOString(), updatedBy: (C.realUser || C.user || {}).email || '' };
      const b = F.writeBatch(db);
      ops.forEach(o => o.del ? b.delete(D(o.coll, o.id)) : b.set(D(o.coll, o.id), o.stamp === false ? o.data : { ...o.data, ...stamp }, { merge: o.merge !== false }));
      C._pending++; C._status();
      const p = b.commit();
      p.catch(e => { console.warn('commit', e); emit('status', 'refused'); }).finally(() => { C._pending--; C._status(); });
      if (!navigator.onLine) return 'queued';
      return Promise.race([p.then(() => 'saved'), delay(12000).then(() => 'queued')]);
    },
    async claimAdmin() {   // first administrator on a brand-new database (club address only)
      const me = C.user.email, b = F.writeBatch(db);
      b.set(D('access', me), { role: 'admin', sites: [], name: C.user.name || '', added: new Date().toISOString(), addedBy: me });
      b.set(D('system', 'bootstrap'), { by: me, at: new Date().toISOString() });
      await b.commit(); await loadAll(C.realUser || C.user);
    },
    // invitations: an administrator makes a one-use link; the person who opens it and signs in is approved with that role
    async getInvite(t) { try { const s = await F.getDoc(D('invites', t)); return s.exists() ? s.data() : null; } catch (e) { return null; } },
    async acceptInvite(t) {
      const inv = await C.getInvite(t), me = (C.realUser || C.user).email; if (!inv) throw new Error('not-found');
      const b = F.writeBatch(db), now = new Date().toISOString();
      b.set(D('access', me), { role: inv.role, sites: inv.sites || [], name: (C.realUser || C.user).name || inv.name || '', invite: t, added: now, addedBy: inv.createdBy || '' });
      b.update(D('invites', t), { usedBy: me, usedAt: now });
      await b.commit(); await loadAll(C.realUser || C.user); emit('access', C.access);
    },
    async bootstrapped() { try { return (await F.getDoc(D('system', 'bootstrap'))).exists(); } catch (e) { return true; } },
  });
  async function loadAccess() {
    C.access = null;
    if (!C.user) return;
    try { const s = await F.getDoc(D('access', C.user.email)); C.access = s.exists() ? s.data() : null; }
    catch (e) { try { const s = await F.getDocFromCache(D('access', C.user.email)); C.access = s.exists() ? s.data() : null; } catch (x) {} }
  }
  // an administrator may be looking at the app as someone else (js/viewas.js); the real sign-in is kept on C.realUser
  async function loadAll(ru) { C.user = ru; await loadAccess(); VA.apply(C); }
  try { await C.completeLink(); } catch (e) { console.warn(e); }
  await new Promise(res => {
    let unMe = null;
    U.onAuthStateChanged(auth, async u => {
      const ru = u && u.email ? { uid: u.uid, email: canon(u.email), name: u.displayName || u.email.split('@')[0], verified: !!u.emailVerified } : null;
      await loadAll(ru); C._authKnown = true; emit('auth', C.user); res();
      // an administrator may change this person's role or initials while they have the app open
      if (unMe) { unMe(); unMe = null; }
      if (ru) unMe = F.onSnapshot(D('access', ru.email), s => {
        const a = s.exists() ? s.data() : null;
        if (JSON.stringify(a) !== JSON.stringify(C.realAccess)) { C.user = ru; C.access = a; VA.apply(C); emit('access', C.access); }
      }, () => {});
    });
  });
}

/* ------------------------------------------------------------------ device only */
function localBackend() {
  Object.assign(C, { async signInGoogle() {}, async sendLink() {}, async signOut() {}, async getInvite() { return null; }, async acceptInvite() {}, watch() { return () => {}; }, async put() {}, async remove() {}, async commit() { return 'local'; }, async claimAdmin() {}, async bootstrapped() { return true; } });
  C._authKnown = true;
}

C.ready = (mode === 'firebase' ? firebaseBackend() : Promise.resolve(localBackend()))
  .catch(e => { console.error('cloud', e); C.mode = 'local'; localBackend(); })
  .then(() => { emit('auth', C.user); C._status(); ping(C); if (C.count) C.count(); C.on('access', () => ping(C)); return C; });
window.AHGPC = C;
export default C;
