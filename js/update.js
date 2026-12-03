// AHGPC Club App — keeps the offline copy of the app, and offers a one-tap reload when a newer version is published.
const AT = new URL('../sw.js', import.meta.url).href;
function banner() {
  if (document.getElementById('updBar')) return;
  const b = document.createElement('button');
  b.id = 'updBar'; b.type = 'button'; b.textContent = '🔄 A new version of the club app is ready — tap to update';
  b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(10px + env(safe-area-inset-top));z-index:9999;background:#F5A623;color:#0D1117;border:0;border-radius:12px;padding:12px 16px;font:bold 15px Arial,sans-serif;box-shadow:0 4px 16px #0005;max-width:calc(100vw - 24px);cursor:pointer';
  b.onclick = () => location.reload();
  document.body.appendChild(b);
}
if ('serviceWorker' in navigator && location.protocol === 'https:' && window.top === window) {
  const had = !!navigator.serviceWorker.controller;      // first visit: the copy is new anyway, no banner
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) banner(); });
  navigator.serviceWorker.register(AT).then(r => {
    const check = () => r.update().catch(() => {});
    check(); setInterval(check, 30 * 60 * 1000);
    addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }).catch(() => {});
}
