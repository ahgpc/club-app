// AHGPC Club App — "last seen". Once a day, per device, a signed-in team member's visit is noted (date and app version only,
// never which screens). Administrators see it under Team activity. Nothing is recorded for the public or while viewing-as.
import { APP } from './config.js';
// anonymous visit tally: one count per page per browser session, split public / team. No names, addresses or device details.
export const PAGES = ['home', 'map', 'web', 'seen', 'workday', 'committee', 'builder'];
export function pageKey() {
  const f = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
  let framed = false; try { framed = window.top !== window.self; } catch (e) { framed = true; }
  return f === 'map' && framed ? 'web' : ({ index: 'home', map: 'map', seen: 'seen', workday: 'workday', committee: 'committee', maintenance: 'builder' })[f] || '';
}
export const nzDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Auckland' });

export function ping(C) {
  try {
    const u = C.realUser || C.user, a = C.realAccess || C.access;
    if (!u || !a || C.viewAs || C.mode !== 'firebase') return;
    const d = new Date(), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), key = u.email + '|' + day;
    if (localStorage.getItem('ahgpc-seen') === key) return;
    C.put('seen', u.email + '__' + day, { e: u.email, d: day, at: d.toISOString(), ver: APP.version }, true).then(() => localStorage.setItem('ahgpc-seen', key), () => {});
  } catch (e) {}
}
