// AHGPC Club App — "last seen". Once a day, per device, a signed-in team member's visit is noted (date and app version only,
// never which screens). Administrators see it under Team activity. Nothing is recorded for the public or while viewing-as.
import { APP } from './config.js';
export function ping(C) {
  try {
    const u = C.realUser || C.user, a = C.realAccess || C.access;
    if (!u || !a || C.viewAs || C.mode !== 'firebase') return;
    const d = new Date(), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), key = u.email + '|' + day;
    if (localStorage.getItem('ahgpc-seen') === key) return;
    C.put('seen', u.email + '__' + day, { e: u.email, d: day, at: d.toISOString(), ver: APP.version }, true).then(() => localStorage.setItem('ahgpc-seen', key), () => {});
  } catch (e) {}
}
