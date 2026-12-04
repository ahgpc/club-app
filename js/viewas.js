// AHGPC Club App — "View the app as…" for administrators.
// An administrator can look at every screen the way a committee member, a Site Monitor, a signed-in person with no
// role, or a member of the public sees it. It changes what this device shows; it lasts until the tab or app is closed,
// or until the administrator taps the "Viewing as…" label. It does not change anyone's access in the club's database.
const KEY = 'ahgpc-viewas';
export const VIEWS = [
  ['committee', 'Committee member', 'Committee hub and every site. No access list, no admin tools.'],
  ['monitor', 'Site Monitor', 'Site packs, forms and people list. Can change only their own sites. No committee hub.'],
  ['member', 'Signed in, no role', 'Someone who has signed in but has not been given a role.'],
  ['public', 'Not signed in', 'What anyone sees when they open the app.'],
];
export function get() { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
export function set(v) { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); } catch (e) {} location.reload(); }
export function label(v) {
  const row = VIEWS.find(x => x[0] === v.role); let t = row ? row[1] : v.role;
  if (v.role === 'monitor') t += (v.siteNames && v.siteNames.length ? ' · ' + v.siteNames.join(', ') : ' · no sites');
  return t;
}
// Call whenever the real sign-in and access are known. Keeps the real ones on C.realUser / C.realAccess.
export function apply(C) {
  C.realUser = C.user; C.realAccess = C.access; C.viewAs = null;
  const v = get();
  if (!v || !C.access || C.access.role !== 'admin') { const b = document.getElementById('viewAsBar'); if (b) b.remove(); return; }
  C.viewAs = v;
  if (v.role === 'public') { C.user = null; C.access = null; }
  else if (v.role === 'member') C.access = null;
  else if (v.role === 'monitor') C.access = { role: 'monitor', sites: v.sites || [], name: C.access.name || '' };
  else if (v.role === 'committee') C.access = Object.assign({}, C.access, { role: 'committee' });
  bar(v);
}
function bar(v) {
  const make = () => {
    let b = document.getElementById('viewAsBar');
    if (!b) {
      b = document.createElement('button'); b.id = 'viewAsBar'; b.type = 'button';
      b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(74px + env(safe-area-inset-bottom));z-index:9998;background:#B00000;color:#fff;border:2px solid #fff;border-radius:24px;padding:10px 16px;font:bold 14px Arial,sans-serif;box-shadow:0 4px 16px #0006;max-width:calc(100vw - 20px);cursor:pointer;line-height:1.25;text-align:center';
      b.onclick = () => set(null);
      document.body.appendChild(b);
    }
    b.innerHTML = '👁 Viewing as: ' + label(v).replace(/[&<>]/g, '') + '<br><span style="font-weight:normal;font-size:12px">Tap to go back to Administrator</span>';
  };
  if (document.body) make(); else addEventListener('DOMContentLoaded', make);
}
