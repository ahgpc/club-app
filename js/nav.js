// AHGPC Club App — the Back button (Android back, browser back, and the on-screen "‹ Back" buttons).
//  • pop-ups close one at a time;
//  • on the home screen, going back asks "Leave the club app?" first (the same pattern as the Resero Site app);
//  • on the other pages (map, site maintenance, committee), Back returns to the home screen instead of leaving.
const stack = [];          // open pop-ups: {name, close}
let ignore = 0;
export function open(name, close) { stack.push({ name, close }); history.pushState({ ov: name, n: stack.length }, ''); }
// Called by a pop-up's own close: if that pop-up is on top, step the history back without closing it twice.
export function closed(name) { const i = stack.map(s => s.name).lastIndexOf(name); if (i < 0) return; stack.splice(i); if (history.state && history.state.ov) { ignore++; history.back(); } }
export function isOpen(name) { return stack.some(s => s.name === name); }

function guard() {
  if (!history.state || !history.state.guard) history.replaceState({ guard: 1 }, '', location.href);
  history.pushState({ root: 1 }, '', location.href);   // the page sits one step above the guard entry
}
function handle(e, atGuardAction) {
  const atGuard = !e.state || !!e.state.guard;
  if (ignore > 0) { ignore--; if (atGuard) history.pushState({ root: 1 }, '', location.href); return; }
  if (stack.length) { if (atGuard) history.pushState({ root: 1 }, '', location.href); const o = stack.pop(); try { o.close(); } catch (x) {} return; }
  if (e.state && e.state.ov) { history.back(); return; }   // a stale pop-up entry left by a race: step past it
  if (atGuard) atGuardAction();
}
// Home screen: never rest on the guard entry (one more Back would leave silently); ask first.
export function initHome(onLeave) {
  guard();
  addEventListener('popstate', e => handle(e, () => { history.pushState({ root: 1 }, '', location.href); onLeave(); }));
}
export function leave() { ignore++; history.go(-2); setTimeout(() => { try { window.close(); } catch (e) {} }, 300); }

// Other pages: Back (on screen or on the phone) goes to the home screen.
const homeUrl = () => new URL('index.html', location.href).href;
function cameFromHome() {
  try { const r = new URL(document.referrer); return r.origin === location.origin && /\/(index\.html)?$/.test(r.pathname); } catch (e) { return false; }
}
let fallback = null;
addEventListener('pagehide', () => { clearTimeout(fallback); fallback = null; });
export function goHome() {
  if (cameFromHome() && history.length > 2) {
    history.go(-(history.state && history.state.guard ? 1 : 2));
    fallback = setTimeout(() => location.replace(homeUrl()), 800);   // in case there was nothing to go back to
  } else location.replace(homeUrl());
}
export function initPage() {
  guard();
  addEventListener('popstate', e => handle(e, goHome));
  wireBack();
}
// any element marked data-back becomes a Back button
export function wireBack(root) {
  (root || document).querySelectorAll('[data-back]').forEach(b => {
    if (b.dataset.backWired) return; b.dataset.backWired = 1;
    b.addEventListener('click', ev => { ev.preventDefault(); if (stack.length) { history.back(); return; } goHome(); });
  });
}
