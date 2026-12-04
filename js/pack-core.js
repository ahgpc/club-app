// AHGPC Club App — helpers for showing a site pack on screen (the same words the PDF pack prints).
export const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// pack text uses **bold** and !!red!!; phone numbers and email addresses become tappable
export const gmaps = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
// pack text uses **bold** and !!red!!; phone numbers, email addresses, GPS points and references to the forms,
// the Site Annex sections, SMP-00 and the Tool Safety Sheets all become tappable
export function fmt(s) {
  let h = esc(s);
  h = h.replace(/!!(.+?)!!/g, '<b class="red">$1</b>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  h = h.replace(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, '<a href="mailto:$1">$1</a>');
  h = h.replace(/(^|[^\d.,-])(\(0\d\) ?\d{3} ?\d{4}|0\d{2,3}[ -]?\d{3}[ -]?\d{3,4}|\b111\b)(?![\d.])/g, (m, a, n) => a + '<a href="tel:' + n.replace(/[^\d]/g, '') + '">' + n + '</a>');
  h = h.replace(/\bSMP-00(?:\s*§\s*(\d+))?/g, (m, n) => '<a href="#" class="ref" data-ref="smp' + (n ? ':' + n : '') + '">' + m + '</a>');
  h = h.replace(/\bTS-0([1-5])\b/g, (m, n) => '<a href="#" class="ref" data-ref="ts' + n + '">' + m + '</a>');
  h = h.replace(/\bSM-0([1-5])\b/g, (m, n) => '<a href="#" class="ref" data-ref="sm0' + n + '">' + m + '</a>');
  h = h.replace(/(Site Annex\s*)?(?<!data-ref="smp:)§\s*(\d+(?:\.\d+[a-z]?)?)/g, (m, a, n) => '<a href="#" class="ref" data-ref="sa:' + n + '">' + m + '</a>');
  h = h.replace(/(?<![\d.])(-?\d{1,2}\.\d{4,}),\s*(-?\d{1,3}\.\d{4,})(?![\d])/g, (m, a, b) => '<a href="' + gmaps(a + ',' + b) + '" target="_blank" rel="noopener" class="gps">📍 ' + m + '</a>');
  return h.replace(/\n/g, '<br>');
}
// an address or place name: tap to open it in Google Maps (GPS points inside it are linked by fmt)
export function place(s) {
  const t = String(s || '').trim(); if (!t) return '';
  if (/-?\d{1,2}\.\d{4,},\s*-?\d{1,3}\.\d{4,}/.test(t)) return fmt(t);
  return t.split(/\s+·\s+/).map(part => { const q = part.replace(/\s+[-–(].*$/, '').trim();
    return '<a href="' + gmaps(q) + '" target="_blank" rel="noopener" class="gps">📍 ' + esc(part) + '</a>'; }).join('<br>');
}
// which part of the site pack a Site Annex section number points to
export function annexSection(n) {
  const m = String(n), top = m.split('.')[0];
  if (m === '7.2a' || m === '7.2b' || m === '7.2') return 'plan';
  if (m === '7.3') return 'emerg';
  if (m === '7.1') return 'getting';
  return { 1: 'site', 2: 'notify', 3: 'work', 4: 'work', 5: 'haz', 6: 'wild', 7: 'getting', 8: 'contacts', 9: 'site' }[top] || '';
}
// pages in the reference PDF (assets/pack_base.pdf)
export const SMP_PAGE = { 1: 20, 2: 20, 3: 20, 4: 21, 5: 23, 6: 23, 7: 23, 8: 23, 9: 24, 10: 24, 11: 25, 12: 25, 13: 26, 14: 26, 15: 26, 16: 26, 17: 26, 18: 26, 19: 27 };
export const SAFETY = [['assets/SMP-00.pdf', 'SMP-00', 'Site Maintenance Safety Management Plan', 'The club-wide safety plan for every work day'],
  ['assets/TS-01.pdf', 'TS-01', 'Tool Safety Sheet — Hand tools', ''], ['assets/TS-02.pdf', 'TS-02', 'Tool Safety Sheet — Brushcutter / weedeater', ''],
  ['assets/TS-03.pdf', 'TS-03', 'Tool Safety Sheet — Chainsaw', ''], ['assets/TS-04.pdf', 'TS-04', 'Tool Safety Sheet — Hedge trimmer', ''], ['assets/TS-05.pdf', 'TS-05', 'Tool Safety Sheet — Pole saw / pole pruner', '']];
export const refPdf = r => { const m = /^(smp|ts)(?::?(\d+))?$/.exec(r); if (!m) return '';
  return m[1] === 'ts' ? 'assets/TS-0' + m[2] + '.pdf' : 'assets/SMP-00.pdf' + (SMP_PAGE[m[2]] ? '#page=' + (SMP_PAGE[m[2]] - 19) : ''); };
export const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
// suggested text for the card when a box was left empty (same wording as the Site plan builder)
export function sugg(p, k) {
  const sh = p.short || p.site;
  if (k === 'steps_title') return 'How a ' + sh + ' work day runs';
  if (k === 'steps') return ['**Before (2+ days):** ' + (p.notify_who ? 'notify ' + p.notify_who + (p.notify_ph ? ' (' + p.notify_ph + ')' : '') + '; ' : '') + 'complete SM-01 Part A; confirm tools and operators against SM-03.',
    '**Morning:** meet at ' + (p.fmeet || p.meet || 'the meeting point') + '; SM-01 Part B equipment checks; SM-02 briefing and sign-on.',
    '**On site:** no flying while maintenance is under way; work only in the marked maintenance area; keep the public clear of powered tools (15 m).',
    '**After:** sign everyone off; SM-05 within 7 days; any incident or hazard on SM-04' + (p.landowner_notify ? ' and to ' + p.landowner_notify : '') + '.'].join('\n');
  if (k === 'rules_line') return '**Site rules that never change:** ' + (p.notify_who ? p.notify_who + ' notified before every work day  ·  ' : '') + 'no flying during maintenance  ·  stay in the maintenance area  ·  leave gates as found.';
  if (k === 'card_info') {
    const cell = ((p.ticks || {}).cell || [])[0] || '';
    const L0 = [['Address', p.address], ['Getting there', String(p.route || '').split('\n').join(' ')], ['Gate / hours', p.gate], ['Parking GPS', p.park_gps], ['Launch GPS', p.gps],
      ['Ambulance meeting point', (p.meet || '') + (p.meet && p.meet_gps ? ' · ' : '') + (p.meet_gps || '')], ['Nearest ED', p.hospital], ['Nearest AED', p.aed],
      ['First aid kit & extinguisher', (p.fak === p.ext || !p.ext) ? p.fak : (p.fak || '') + ' / ' + p.ext], ['Cell coverage', cell.replace(/ —.*$/, '')]];
    return L0.filter(x => x[1] && String(x[1]).trim()).map(x => x[0] + ': ' + x[1]).join('\n');
  }
  if (k === 'call111') return '!!When calling 111 say:!! “We have an emergency at ' + p.site + (p.address ? ', ' + p.address : '') + '. GPS is (read launch GPS above). Meet us at ' + (p.meet ? 'the ' + p.meet.replace(/^the /i, '') : 'the meeting point') + '. The problem is …”\n' +
    '**Send someone to the meeting point to meet the ambulance.**' + (p.walkin ? ' ' + p.walkin + ' — tell the dispatcher.' : '');
  if (k === 'card_con') {
    const R = [], roles = ['Site Monitor', 'Landowner / site manager', 'Ranger check-in (before work)', 'Incident and hazard reporting', 'Club committee', 'Emergency', 'Other'];
    (p.con || []).forEach((c, i) => { if (i === 5 || /^[—-]?$/.test(String(c[0] || '').trim()) && String(c[1]).trim() === '111') { R.push(['Emergency', 'Police / Fire / Ambulance', '111']); return; } if (!(c[0] || c[1] || c[2])) return; R.push([roles[i] || 'Other', c[0], [c[1], c[2]].filter(Boolean).join(' · ')]); });
    return R;
  }
  return '';
}
export function pv(p, k) {
  const v = p[k];
  if (k === 'card_con') return (v && v.some(r => r.join(''))) ? v.filter(r => r.join('')) : sugg(p, k);
  return (v === undefined || v === null || String(v).trim() === '') ? sugg(p, k) : v;
}
export const emails = s => (String(s || '').match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []);
export const TOOLS = ['Hand tools (TS-01)', 'Brushcutter / weedeater (TS-02)', 'Chainsaw (TS-03)', 'Hedge trimmer (TS-04)', 'Pole saw / pole pruner (TS-05)', 'Other'];
export const TOOLCOLS = [['ts02', 'Brushcutter', 'TS-02'], ['ts03', 'Chainsaw', 'TS-03'], ['ts04', 'Hedge trimmer', 'TS-04'], ['ts05', 'Pole saw', 'TS-05']];
export const LEVELS = [['', '—'], ['L', 'L · Learner'], ['S', 'S · Supervised'], ['I', 'I · Independent'], ['T', 'T · Trainer']];
export function toolSummary(c) {
  const L = (c && c.lv) || {}, a = TOOLCOLS.filter(t => L[t[0]]).map(t => t[1] + ' ' + L[t[0]]);
  if (c && c.otherTool && L.other) a.push(c.otherTool + ' ' + L.other);
  return a.length ? a.join(' · ') : 'Hand tools';
}

// ------------------------------------------------------------------ the work-day forms (same questions as the paper SM forms)
// item kinds: h (section), text/tel/date/time/num/area, choice, checks, rows, insp (tool pre-use inspection), signon, notif
export function forms(p) {
  p = p || {};
  const extra = k => (p[k] || []).filter(x => x && String(x).trim());
  return {
    sm01: { code: 'SM-01', title: 'Work day plan & pre-start checklist', when: 'Part A: 2+ days before · Part B: on the morning', items: [
      ['h', 'Work day'],
      ['text', 'sm', 'Site Monitor (in charge)'], ['tel', 'sm_ph', 'Site Monitor phone'],
      ['time', 'start', 'Start time'], ['time', 'finish', 'Finish time'], ['num', 'vols', 'Volunteers expected (minimum 2)'],
      ['h', 'Part A — Plan (at least 2 days before)'],
      ['h2', '1 · Landowner / ranger notification'],
      ['choice', 'notified', 'Notified as required by the Site Annex?', ['Yes', 'No — do not proceed']],
      ['text', 'notify_person', 'Person notified'], ['text', 'notify_when', 'Date and time notified'], ['text', 'notify_method', 'Method (phone / email)'],
      ['area', 'notify_notes', 'Anything the landowner / ranger advised', 'Operational considerations or changes to known hazards'],
      ['h2', '2 · Planned tasks'],
      ['area', 'tasks', 'Tasks and work areas', 'Refer to the approved areas in the Site Annex'],
      ['h2', '3 · Tools to be used today'],
      ['checks', 'tools', 'Tick only tools approved in the Site Annex for this site', TOOLS],
      ['rows', 'operators', 'Powered tools: who is operating', [['tool', 'Powered tool'], ['ops', 'Operator(s) and level (L, S, I or T)'], ['sup', 'Supervisor for L / S (must be I or T)']], 'Add a powered tool'],
      ['h2', '4 · Conditions checked'],
      ['checks', 'cond', '', ['Weather forecast checked (wind, rain, heat)', 'Volunteers confirmed (minimum 2)', 'Track closures / site access checked', 'Tides checked (coastal sites, or N/A)', 'Pilots advised of work (club WhatsApp)', 'Site Annex reviewed — still current'].concat(extra('chk'))],
      ['h2', '5 · Equipment and safety gear to take'],
      ['checks', 'gear', '', ['First aid kit', 'Fire extinguisher (powered tools)', 'Fuel in approved containers + rags', 'Batteries charged + charger', 'PPE for each tool (SMP-00 §13)', 'Tool Safety Sheets for tools in use', 'Hand tools + blade covers', 'Phone charged; RT / PLB if poor coverage', 'Water, sunscreen, hats', 'Site pack + emergency card (in this app)', 'Boot / tool cleaning gear (biosecurity)'].concat(extra('gear'))],
      ['h', 'Part B — On the morning'],
      ['h2', '6 · Equipment pre-use inspection', 'Tick each check for every powered tool before it is used. Any fail = tool not used and tagged out.'],
      ['insp', 'insp'],
      ['h2', '7 · Site check on arrival'],
      ['checks', 'arrive', '', ['Walked the work area — wildlife checked', 'New hazards identified (record on SM-02)', 'Refuelling area set up away from long grass', 'Fire extinguisher placed at refuelling area', 'Boots and tools clean (biosecurity)', 'Emergency meeting point confirmed']],
      ['h2', '8 · Go / no-go decision'],
      ['choice', 'decision', 'Decision', ['PROCEED', 'POSTPONE']],
      ['area', 'reason', 'Reason / comments'],
      ['text', 'signed', 'Site Monitor name (this is your sign-off)'], ['time', 'signed_at', 'Time'],
    ] },
    sm02: { code: 'SM-02', title: 'Daily briefing & sign-on', when: 'On the day', items: [
      ['h', 'Briefing'],
      ['text', 'by', 'Briefing given by'],
      ['h2', '1 · Briefing topics covered', 'Tick each topic as it is covered.'],
      ['checks', 'topics', '', ['Tasks and work areas', 'Site hazards (Site Annex §5)', 'Tools in use, operators and levels (SM-03)', 'PPE for each tool', '15 m exclusion zone — public kept clear', 'No flying while maintenance is under way', 'Wildlife — stop work and call ranger', 'Refuelling area and fire extinguisher', 'First aid kit and first aider', 'Emergency card read out (Site Annex §7)', 'Weather and stop-work triggers', 'Breaks, water and sun protection', 'Report all incidents and near misses', 'Boots and tools clean (biosecurity)'].concat(extra('topics'))],
      ['text', 'firstaider', 'First aider today'], ['text', 'meet', 'Emergency meeting point'],
      ['h2', '2 · Briefing notes'],
      ['area', 'notes', 'Today’s briefing', 'Who is working where, task allocation, supervision pairs, site-specific points, anything agreed'],
      ['h2', '3 · On-the-day risk assessment'],
      ['rows', 'newhaz', 'New hazards found today', [['haz', 'New hazard'], ['ctl', 'Control agreed'], ['who', 'By whom']], 'Add a new hazard'],
      ['h', 'Sign-on / sign-off'],
      ['signon', 'reg'],
    ] },
    sm04: { code: 'SM-04', title: 'Incident / near-miss report', when: 'On the day · report to the landowner by email', items: [
      ['h', 'The event'],
      ['date', 'date', 'Date'], ['time', 'time', 'Time'], ['text', 'by', 'Reported by'],
      ['h2', '1 · What type of event?'],
      ['checks', 'type', '', ['Injury', 'Near miss', 'Property / equipment damage', 'New hazard identified', 'Wildlife disturbed', 'Public involved']],
      ['h2', '2 · Person(s) involved'],
      ['rows', 'people', '', [['name', 'Name'], ['role', 'Role (volunteer / public / other)'], ['phone', 'Phone']], 'Add a person'],
      ['h2', '3 · What happened'],
      ['area', 'what', 'Describe what happened', 'Where on the site, and the tool or task involved'],
      ['h2', '4 · Injury details (if any)'],
      ['choice', 'treatment', 'Treatment', ['None', 'First aid', 'Doctor / medical', 'Emergency services (111)']],
      ['text', 'injury', 'Nature of injury and body part'],
      ['choice', 'severity', 'Severity', ['Minor', 'Moderate', 'Serious']],
      ['h2', '5 · Immediate action taken'],
      ['area', 'action', 'What was done straight away'],
      ['h2', '6 · Notifications'],
      ['notif', 'notif'],
      ['choice', 'notifiable', 'Possible notifiable event? (committee to assess)', ['Yes', 'No']],
      ['h2', '7 · Causes and prevention'],
      ['area', 'causes', 'What contributed to the event', 'Conditions, actions, equipment, planning'],
      ['rows', 'prevent', 'Actions to prevent a recurrence', [['act', 'Action'], ['owner', 'Owner'], ['due', 'Due']], 'Add an action'],
      ['h2', '8 · Review and sign-off'],
      ['checks', 'review', '', ['Hazard controls reassessed (SMP-00 §6)', 'Site Annex updated if needed', 'Topic for next briefing (SM-02)']],
      ['text', 'sm', 'Site Monitor name (this is your sign-off)'], ['date', 'sm_date', 'Date'],
      ['text', 'reviewer', 'Committee reviewer'], ['date', 'rev_date', 'Date reviewed'],
    ] },
    sm05: { code: 'SM-05', title: 'Work completed report', when: 'Site Monitor · within 7 days of the work day', items: [
      ['h', 'The work day'],
      ['text', 'sm', 'Site Monitor (in charge)'], ['num', 'vols', 'Number of volunteers'], ['num', 'hours', 'Total volunteer hours'], ['date', 'told', 'Landowner notified of completion (date)'],
      ['h2', '1 · Work completed'],
      ['choice', 'asplanned', 'Completed as planned (SM-01)?', ['Yes', 'Partly', 'No']],
      ['area', 'done_text', 'The work done and the areas covered'],
      ['h2', '2 · Tools used'],
      ['checks', 'tools', '', TOOLS],
      ['h2', '3 · Incidents, near misses and hazards'],
      ['choice', 'incidents', 'Incidents or near misses?', ['None', 'Yes — SM-04 completed']],
      ['area', 'newhaz', 'New hazards found or changes to the site'],
      ['choice', 'annex', 'Site Annex update needed?', ['Yes', 'No']],
      ['choice', 'wildlife', 'Wildlife seen / work stopped for wildlife?', ['No', 'Yes — ranger contacted']],
      ['h2', '4 · Outstanding work and actions arising'],
      ['rows', 'actions', '', [['act', 'Action'], ['owner', 'Owner'], ['due', 'Due']], 'Add an action'],
      ['h2', '5 · Equipment and records'],
      ['checks', 'equip', '', ['Tools cleaned and stored', 'Fuel stored safely / batteries charged', 'Defects tagged and reported', 'Before / after photos taken', 'Sign-on register: everyone signed off']],
      ['area', 'defects', 'Defects / equipment notes'], ['text', 'photos', 'Photos saved to (location)'],
      ['text', 'signed', 'Site Monitor name (this is your sign-off)'], ['date', 'signed_date', 'Date'],
    ] },
  };
}
export const INSP = ['Guards fitted', 'Blade / chain / line sharp & secure', 'Controls & stop switch work', 'No leaks, cracks or damage', 'Harness / handles OK', 'OK to use'];
export const DECL = 'By signing on I confirm I have been briefed, understand the hazards and controls, will wear the required PPE, and will only use tools at the level recorded for me on SM-03.';
// what a new form starts with, taken from the site pack so nothing is typed twice
export function prefill(f, p, day, people) {
  p = p || {}; const o = {};
  if (f === 'sm01') {
    o.sm = (p.sm || '').trim(); o.sm_ph = (p.sm_ph || '').trim(); o.notify_person = p.notify || p.notify_who || ''; o.notify_method = p.notify_how || '';
    o.tools = {}; (((p.ticks || {}).tools) || []).forEach(t => { if (TOOLS.includes(t)) o.tools[t] = true; });
    o.insp = TOOLS.slice(1, 5).filter(t => o.tools[t]).map(t => ({ tool: t.replace(/ \(TS.*$/, '') }));
    o.operators = o.insp.map(r => ({ tool: r.tool }));
  }
  if (f === 'sm02') { o.by = (p.sm || '').trim(); o.meet = p.fmeet || p.meet || ''; o.reg = (p.crew || []).map(n => ({ name: typeof n === 'string' ? n : n.name })).filter(r => r.name); }
  if (f === 'sm04') { o.date = day.date; o.notif = [{ who: p.landowner_notify || 'Landowner / ranger' }, { who: 'AHGPC committee (committee@cloudbase.org.nz)' }, { who: 'Emergency services (if called)' }, { who: 'Other' }]; }
  if (f === 'sm05') { o.sm = (p.sm || '').trim(); }
  return o;
}
// how much of a form is filled in, for the progress label
export function filled(o) {
  let n = 0;
  const walk = v => { if (v === true || (typeof v === 'string' && v.trim()) || typeof v === 'number') n++; else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.keys(v).forEach(k => { if (k !== 'done') walk(v[k]); }); };
  walk(o); return n;
}
