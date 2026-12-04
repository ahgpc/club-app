// AHGPC Club App — a name search that shows its matches as a list under the box (phone keyboards hide the built-in one).
// picker(input, () => [{name, sub}], item => …): type to narrow, tap a row to choose.
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function picker(input, items, onPick) {
  if (!input || input._picker) return; input._picker = 1;
  input.removeAttribute('list'); input.setAttribute('autocomplete', 'off');
  const box = document.createElement('div'); box.className = 'picklist'; box.style.display = 'none';
  (input.closest('.withbtn') || input).insertAdjacentElement('afterend', box);
  let hits = [];
  const paint = () => {
    const q = input.value.trim().toLowerCase(), all = items() || [];
    const m = q ? all.filter(x => x.name.toLowerCase().includes(q)).sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name)) : all;
    hits = m.slice(0, 8);
    box.innerHTML = hits.map((x, i) => '<button type="button" class="pickrow" data-i="' + i + '"><b>' + esc(x.name) + '</b>' + (x.sub ? '<span>' + esc(x.sub) + '</span>' : '') + '</button>').join('') +
      (m.length > hits.length ? '<div class="pickmore">' + (m.length - hits.length) + ' more — keep typing to narrow</div>' : '') + (!m.length && q ? '<div class="pickmore">No match on the member list. You can still type the name in full.</div>' : '');
    box.style.display = (hits.length || q) ? 'block' : 'none';
    box.querySelectorAll('.pickrow').forEach(b => { b.onpointerdown = e => e.preventDefault(); b.onclick = () => { const it = hits[+b.dataset.i]; input.value = it.name; box.style.display = 'none'; onPick && onPick(it); }; });
  };
  input.addEventListener('input', paint); input.addEventListener('focus', paint);
  input.addEventListener('blur', () => setTimeout(() => { box.style.display = 'none'; }, 250));
}
