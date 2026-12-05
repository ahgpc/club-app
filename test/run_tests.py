"""Headless tests for the AHGPC Club App (python3 test/run_tests.py).
Serves the app at https://app.test/ from this folder, stands in for Firebase with an in-memory database that applies
the same permissions as firestore.rules, and checks the pages on a laptop and a phone, packs, and live sharing between people."""
import json, os, re, sys, base64, struct, zlib
from urllib.parse import urlparse, unquote
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'test', 'out'); os.makedirs(OUT, exist_ok=True)
def png(rgb):
    raw = b''.join(b'\x00' + bytes(rgb) * 256 for _ in range(256))
    c = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', 256, 256, 8, 2, 0, 0, 0)) + c(b'IDAT', zlib.compress(raw)) + c(b'IEND', b'')
TILE = png((92, 140, 82))
TYPES = {'.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
         '.pdf': 'application/pdf', '.webmanifest': 'application/manifest+json'}

DB = {'access': {'tony@cloudbase.org.nz': {'role': 'admin', 'sites': []}, 'robbo@example.com': {'role': 'monitor', 'sites': ['te-arai-point']},
                 'sam@example.com': {'role': 'committee', 'sites': []}}, 'sites': {}, 'packs': {}, 'people': {}, 'workdays': {}, 'admin': {}, 'invites': {}, 'seen': {},
      'actions': {}, 'updates': {}, 'roster': {}, 'hub': {}, 'decisions': {}, 'further': {}, 'incidents': {}, 'notes': {}, 'log': {}}
STAT = ['Open', 'In progress', 'Blocked', 'Done', 'Closed']
COMMITTEE_COLLS = ('actions', 'updates', 'roster', 'hub', 'decisions', 'further', 'incidents', 'notes')
def acc(who, db=None): return (db or DB)['access'].get(who) if who else None
def role(who, db=None): a = acc(who, db); return a['role'] if a else ''
def can_site(who, sid): r = role(who); return r in ('admin', 'committee') or (r == 'monitor' and sid in acc(who).get('sites', []))
def team(who): return role(who) in ('admin', 'committee', 'monitor')
def committee(who, db=None): return role(who, db) in ('admin', 'committee')
def initials(who, db=None): a = acc(who, db); return a.get('initials', '') if a and committee(who, db) and isinstance(a.get('initials'), str) else ''
def owns(who, owner, db=None):     # mirrors owns() in firestore.rules
    if not committee(who, db) or not isinstance(owner, str): return False
    if re.match(r'^ *(all|committee)([^a-z].*)?$', owner.lower()): return True
    i = initials(who, db); return bool(i) and i in re.split(r'[^A-Z]+', owner.upper())
def txt(d, k, n): return k not in d or (isinstance(d[k], str) and len(d[k]) <= n)
def valid_action(d): return isinstance(d.get('text'), str) and 0 < len(d['text']) <= 4000 and d.get('status') in STAT and all(txt(d, k, n) for k, n in (('owner', 200), ('closeNote', 4000), ('lastNote', 4000), ('due', 20), ('dueNote', 200), ('item', 500)))
def outcome_ok(d): return d.get('status') not in ('Done', 'Closed') or (isinstance(d.get('closeNote'), str) and d['closeNote'].strip() != '')
def affected(old, new): return {k for k in set(old) | set(new) if old.get(k, object()) != new.get(k, object())}
def ok_role(d): return d.get('role') in ('admin', 'committee', 'monitor') and isinstance(d.get('sites', []), list) and ('initials' not in d or (isinstance(d['initials'], str) and re.match(r'^[A-Z]{0,4}$', d['initials'])))
def may_read(coll, who):
    if coll == 'sites': return True
    if coll in ('access', 'log', 'admin', 'seen'): return role(who) == 'admin'
    if coll in ('packs', 'people', 'workdays'): return team(who)
    if coll in COMMITTEE_COLLS: return committee(who)
    return False
def may_get(coll, sid, who):
    if coll == 'invites': return bool(who)
    if coll == 'access': return sid == who or role(who) == 'admin'
    return may_read(coll, who)
def may_write(coll, sid, who, old, new):   # new is None for a delete; mirrors firestore.rules
    adm = role(who) == 'admin'
    if coll == 'invites':
        if new is None: return adm
        if old is None: return adm and new.get('role') in ('monitor', 'committee') and new.get('usedBy') == '' and isinstance(new.get('sites'), list) and isinstance(new.get('expiresMs'), (int, float))
        return bool(who) and old.get('usedBy') == '' and old.get('expiresMs', 0) > __import__('time').time() * 1000 and affected(old, new) <= {'usedBy', 'usedAt'} and new.get('usedBy') == who
    if coll == 'access' and new is not None and old is None and not adm:
        inv = DB['invites'].get(new.get('invite')) if isinstance(new.get('invite'), str) else None
        return bool(who and sid == who and inv and inv.get('usedBy') == '' and inv.get('expiresMs', 0) > __import__('time').time() * 1000 and new.get('role') == inv.get('role') and new.get('role') in ('monitor', 'committee') and new.get('sites') == inv.get('sites') and ok_role(new))
    if coll == 'access': return (adm and sid != who) if new is None else (adm and ok_role(new))
    if coll == 'admin': return adm
    if coll == 'seen':
        if new is None: return adm
        return bool(acc(who)) and new.get('e') == who and isinstance(new.get('d'), str) and sid == who + '__' + new['d'] and set(new) <= {'e', 'd', 'at', 'ver', 'updated', 'updatedBy'}
    if coll == 'sites': return adm if new is None else can_site(who, sid)
    if coll == 'packs': return adm if new is None else can_site(who, sid)
    if coll == 'people': return committee(who) if new is None else team(who)
    if coll == 'workdays':
        if new is None: return adm
        return (team(who) and isinstance(new.get('siteId'), str) and isinstance(new.get('date'), str) and bool(re.match(r'^\d{4}-\d{2}-\d{2}$', new['date']))
                and bool(re.match('^' + re.escape(new['siteId'] + '__') + r'\d{4}-\d{2}-\d{2}__[a-z0-9]{1,8}$', sid))
                and all(txt(new, k, n) for k, n in (('sm01', 200000), ('sm02', 200000), ('sm04', 300000), ('sm05', 200000)))
                and (old is None or old.get('siteId') == new['siteId']))
    if coll == 'actions':
        if new is None: return adm
        if old is None: return adm and valid_action(new)
        return (adm and valid_action(new)) or (owns(who, old.get('owner')) and valid_action(new) and outcome_ok(new)
                and affected(old, new) <= {'status', 'closeNote', 'lastNote', 'lastBy', 'lastAt', 'updated', 'updatedBy'})
    if coll == 'updates':
        if new is None: return adm
        a, m = new.get('a'), new.get('m')
        return (committee(who) and isinstance(a, str) and isinstance(m, str) and re.match(r'^[0-9]{4}-[0-9]{2}$', m) and sid == a + '__' + m
                and new.get('status') in STAT and txt(new, 'note', 4000) and new.get('byEmail') == who
                and (adm or (a in DB['actions'] and owns(who, DB['actions'][a].get('owner')))))
    if coll in ('roster', 'hub', 'decisions', 'further', 'incidents'): return adm
    if coll == 'notes': return adm and (new is None or txt(new, 'text', 400000))
    if coll == 'log': return new is not None and old is None and committee(who) and new.get('byEmail') == who and txt(new, 'what', 1000)
    return False
REFUSED = []

def handler(route, request, mock):
    u = urlparse(request.url)
    if u.hostname != 'app.test':
        if any(h in u.hostname for h in ('arcgisonline', 'openstreetmap', 'openaip', 'linz', 'tile')): return route.fulfill(body=TILE, content_type='image/png', headers={'Access-Control-Allow-Origin': '*'})
        return route.abort()
    path = unquote(u.path)
    if path.startswith('/__db/'):
        who = request.headers.get('x-as', ''); parts = path[6:].split('/', 1); coll = parts[0]; sid = parts[1] if len(parts) > 1 else None
        if coll == '__batch':          # all or nothing, checked against the data as it was before the batch (like Firestore)
            ops = json.loads(request.post_data); staged = json.loads(json.dumps(DB))
            for o in ops:
                c, i = o['coll'], o['id']; old = DB.get(c, {}).get(i)
                new = None if o['del'] else ({**(old or {}), **o['data']} if o['merge'] else o['data'])
                if c not in DB or not may_write(c, i, who, old, new): REFUSED.append((who, c, i)); return route.fulfill(status=403, body='refused ' + c + '/' + i)
                if new is None: staged[c].pop(i, None)
                else: staged[c][i] = {**(staged[c].get(i) or {}), **o['data']} if o['merge'] else o['data']
            DB.clear(); DB.update(staged); return route.fulfill(body='ok')
        if request.method == 'GET':
            if sid is None:
                if not may_read(coll, who): return route.fulfill(status=403, body='[]')
                return route.fulfill(body=json.dumps([{'id': k, **v} for k, v in sorted(DB[coll].items())]), content_type='application/json')
            if not may_get(coll, sid, who) or sid not in DB[coll]: return route.fulfill(status=404, body='null')
            return route.fulfill(body=json.dumps(DB[coll][sid]), content_type='application/json')
        old = DB[coll].get(sid); new = None if request.method == 'DELETE' else {**(old or {}), **json.loads(request.post_data)}
        if not may_write(coll, sid, who, old, new): REFUSED.append((who, coll, sid)); return route.fulfill(status=403, body='refused')
        if new is None: DB[coll].pop(sid, None)
        else: DB[coll][sid] = new
        return route.fulfill(body='ok')
    if path == '/' or path.endswith('/'): path += 'index.html'
    if mock and path == '/js/cloud.js': path = '/test/mock-cloud.js'
    f = os.path.join(ROOT, path.lstrip('/'))
    if not os.path.isfile(f): return route.fulfill(status=404, body='missing')
    return route.fulfill(path=f, content_type=TYPES.get(os.path.splitext(f)[1], 'application/octet-stream'))

RESULTS = []
def check(name, ok, detail=''):
    ok = bool(ok); RESULTS.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name + (('  — ' + str(detail)) if detail else ''))

with sync_playwright() as p:
    b = p.chromium.launch()
    def ctx(phone=False, mock=False):
        c = b.new_context(viewport={'width': 412, 'height': 820} if phone else {'width': 1440, 'height': 900}, is_mobile=phone, has_touch=phone,
                          device_scale_factor=2 if phone else 1, service_workers='block', accept_downloads=True)
        c.route('**/*', lambda r, q: handler(r, q, mock))
        return c
    def page(c, url):
        pg = c.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('https://app.test/' + url); pg.wait_for_timeout(900); pg._errs = errs
        return pg
    def no_install(pg):
        pg.wait_for_timeout(900)
        if pg.is_visible('#instSheet'): pg.click('#instLater'); pg.wait_for_timeout(300)
    def pick_site(pg, name):
        pg.evaluate("n => { const s=$('site'); s.value=[...s.options].find(o=>o.textContent.startsWith(n)).value; s.dispatchEvent(new Event('change')); }", name)
        pg.wait_for_timeout(500)

    # ---------------------------------------------------------------- 1. device-only mode (no Firebase settings yet)
    for phone in (False, True):
        c = ctx(phone); tag = 'phone' if phone else 'laptop'
        pg = page(c, '')
        check(f'home loads ({tag})', pg.locator('.tile').count() == 7 and not pg._errs, pg._errs)
        pg.wait_for_timeout(900)
        check(f'install pop-up comes up on opening ({tag})', pg.is_visible('#instSheet') and ('home screen' in pg.inner_text('#instSheet') or 'Install' in pg.inner_text('#instSheet')), pg.inner_text('#instSheet')[:120] if pg.is_visible('#instSheet') else 'not shown')
        pg.screenshot(path=f'{OUT}/install-{tag}.png')
        pg.go_back(); pg.wait_for_timeout(400)
        check(f'Back closes the install pop-up first ({tag})', not pg.is_visible('#instSheet') and not pg.is_visible('#leaveSheet') and 'app.test' in pg.url)
        pg.go_back(); pg.wait_for_timeout(400)
        check(f'Back on the home screen asks before leaving ({tag})', pg.is_visible('#leaveSheet') and 'app.test' in pg.url)
        pg.screenshot(path=f'{OUT}/leave-{tag}.png')
        pg.click('#leaveStay'); pg.wait_for_timeout(300)
        check(f'…Stay keeps you in the app ({tag})', not pg.is_visible('#leaveSheet') and 'app.test' in pg.url)
        pg.reload(); pg.wait_for_timeout(1000)
        check(f'install pop-up comes up again on reload ({tag})', pg.is_visible('#instSheet'))
        pg.click('#instLater'); pg.wait_for_timeout(300)
        pg.click('a.tile[href="map.html"]'); pg.wait_for_timeout(1500)
        check(f'map has a big Back button ({tag})', pg.is_visible('#header [data-back]') and 'Back' in pg.inner_text('#header [data-back]') and pg.evaluate("document.querySelector('#header [data-back]').getBoundingClientRect().height") >= 40)
        pg.click('#header [data-back]'); pg.wait_for_timeout(1200)
        check(f'…which returns to the home screen ({tag})', pg.url.rstrip('/').endswith('app.test') or pg.url.endswith('index.html'), pg.url)
        check(f'…without the install pop-up nagging again ({tag})', not pg.is_visible('#instSheet'))
        pg.click('a.tile[href="map.html"]'); pg.wait_for_timeout(1500)
        pg.go_back(); pg.wait_for_timeout(1200)
        check(f'phone Back on the map also returns home ({tag})', (pg.url.rstrip('/').endswith('app.test') or pg.url.endswith('index.html')) and pg.locator('.tile').count() == 7, pg.url)
        pd = page(c, 'map.html'); pd.wait_for_timeout(1200); pd.go_back(); pd.wait_for_timeout(1200)
        check(f'map opened directly: Back goes to the home screen, not out of the app ({tag})', pd.url.rstrip('/').endswith('app.test') or pd.url.endswith('index.html'), pd.url)
        pd.close()
        check(f'home says device only ({tag})', 'this device only' in pg.inner_text('#modeNote'))
        check(f'no sideways scroll ({tag})', pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        pg.screenshot(path=f'{OUT}/home-{tag}.png', full_page=True)
        pm = page(c, 'map.html'); pm.wait_for_timeout(1500)
        check(f'map loads ({tag})', pm.locator('#map .leaflet-marker-icon, #map path').count() > 5 and pm.locator('#header .homebtn').count() == 1, pm._errs[:2])
        pm.screenshot(path=f'{OUT}/map-{tag}.png')
        mt = page(c, 'maintenance.html')
        pick_site(mt, 'Te Arai Point')
        check(f'site maintenance has a Back button ({tag})', mt.locator('[data-back]:visible').count() >= 1)
        check(f'maintenance loads ({tag})', not mt._errs and mt.locator('.homebtn').count() >= 1, mt._errs[:2])
        check(f'chip says device ({tag})', 'device' in mt.inner_text('.cloudchip' if not phone else '#mtop .cloudchip'))
        check(f'device-only mode keeps the club-plan note ({tag})', mt.evaluate("getComputedStyle($('seednote')).display") != 'none' and 'Club plan' in mt.evaluate("$('seednote').textContent"))
        mt.screenshot(path=f'{OUT}/maint-{tag}.png')
        if not phone:
            with mt.expect_download(timeout=90000) as dlw: mt.evaluate("buildPack('pdf')")
            dlw.value.save_as(f'{OUT}/te-arai-pack.pdf')
            check('pack builds from app files (no internet)', os.path.getsize(f'{OUT}/te-arai-pack.pdf') > 200000, os.path.getsize(f'{OUT}/te-arai-pack.pdf'))
        c.close()

    # ---------------------------------------------------------------- 2. sharing between people (stand-in cloud)
    A = ctx(mock=True); B = ctx(phone=True, mock=True); V = ctx(mock=True); N = ctx(mock=True)
    a = page(A, 'maintenance.html?as=tony@cloudbase.org.nz'); pick_site(a, 'Te Arai Point')
    r = page(B, 'maintenance.html?as=robbo@example.com'); pick_site(r, 'Te Arai Point')
    n = page(N, 'maintenance.html'); pick_site(n, 'Te Arai Point')
    check('admin chip', 'team' in a.inner_text('.cloudchip'), a.inner_text('.cloudchip'))
    check('anonymous chip offers sign in', 'Sign in' in n.inner_text('.cloudchip'))
    a.evaluate("state.features.push({id:777,type:'hazard',label:'Wasp nest by the stile',ll:[-36.1625,174.6500]}); render(); persist();")
    a.wait_for_timeout(2500)
    check('admin edit reaches the cloud', 'te-arai-point' in DB['sites'] and 'Wasp nest' in DB['sites']['te-arai-point'].get('markup', ''))
    r.wait_for_timeout(1500)
    check('monitor sees it live', r.evaluate("state.features.some(f=>f.label==='Wasp nest by the stile')"))
    n.wait_for_timeout(500)
    check('public (not signed in) sees the plan', n.evaluate("state.features.some(f=>f.label==='Wasp nest by the stile')"))
    check('club app: no misleading "kept on this device / Reset to the club plan" note', all(x.evaluate("getComputedStyle($('seednote')).display") == 'none' for x in (a, r, n)))
    a.evaluate("store('ahgpc-siteplan:Te Arai Point','null')"); a.wait_for_timeout(2500)
    check('a wiped device copy never replaces the club plan in the cloud', 'Wasp nest' in DB['sites']['te-arai-point'].get('markup', ''))
    a.evaluate("persist()"); a.wait_for_timeout(1500)
    check('…and the plan saves again normally', 'Wasp nest' in DB['sites']['te-arai-point'].get('markup', '') and a.evaluate("state.features.some(f=>f.label==='Wasp nest by the stile')"))
    # a device with an old copy of the site (no markup, and a site pack with empty boxes the club details fill) opens straight onto it
    S = ctx(phone=True, mock=True)
    S.add_init_script("if(!sessionStorage.seeded){ localStorage.setItem('ahgpc-siteplan:last','n:Te Arai Point'); localStorage.setItem('ahgpc-siteplan:Te Arai Point', JSON.stringify({features:[],title:'Te Arai Point',views:{overview:null,detail:null},pack:{site:'Te Arai Point',walkin:'',fak:''}})); sessionStorage.seeded=1; }")
    st = page(S, 'maintenance.html?as=tony@cloudbase.org.nz'); st.wait_for_timeout(3500)
    check('an old copy on a phone never overwrites the newer team plan when the app opens', 'Wasp nest' in DB['sites']['te-arai-point'].get('markup', ''))
    check('…and that phone gets the team plan', st.evaluate("state.features.some(f=>f.label==='Wasp nest by the stile')"))
    st.evaluate("localStorage.setItem('ahgpc-siteplan:Te Arai Point', JSON.stringify({features:[],title:'Te Arai Point',views:{overview:null,detail:null},pack:{site:'Te Arai Point',walkin:'',fak:''}}))")
    pick_site(st, 'Muriwai'); pick_site(st, 'Te Arai Point'); st.wait_for_timeout(2500)
    check('…nor when someone switches to that site later', 'Wasp nest' in DB['sites']['te-arai-point'].get('markup', ''))
    S.close()
    check('people list says it is shared with the team', 'shared with the signed-in club team' in a.evaluate("document.getElementById('pkpeople').textContent"))
    check('…and anonymous people are told it stays on their device', 'this device only' in n.evaluate("document.getElementById('pkpeople').textContent"))
    r.evaluate("state.pack.aed='Toilet block wall cabinet'; persist();"); r.wait_for_timeout(2500)
    check('monitor edits own site pack', 'Toilet block wall cabinet' in DB['packs'].get('te-arai-point', {}).get('pack', ''))
    a.wait_for_timeout(1500)
    check('admin receives pack change', a.evaluate("state.pack.aed") == 'Toilet block wall cabinet', a.evaluate("state.pack.aed"))
    check('anonymous cannot read packs', n.evaluate("state.pack.aed") != 'Toilet block wall cabinet')
    pick_site(r, 'Whangaparaoa – Tiri Channel')
    r.evaluate("state.features.push({id:888,type:'note',label:'Not my site',ll:[-36.61,174.83]}); render(); persist();"); r.wait_for_timeout(2500)
    check('monitor cannot change another site', 'whangaparaoa-tiri-channel' not in DB['sites'] or 'Not my site' not in DB['sites']['whangaparaoa-tiri-channel'].get('markup', ''))
    check('…it is View only for them, with the tools locked', 'View only' in r.inner_text('#mtop .cloudchip') and r.evaluate("document.body.classList.contains('readonly') && getComputedStyle(document.getElementById('tools')).pointerEvents === 'none'"), r.inner_text('#mtop .cloudchip'))
    check('…and nothing they try is kept, even on their own phone', r.evaluate("(()=>{ const k='ahgpc-siteplan:Whangaparaoa – Tiri Channel'; return !(localStorage.getItem(k)||'').includes('Not my site'); })()"))
    check('not signed in: the builder is closed, with links to the map, site packs and safety plans', n.is_visible('#teamGate') and n.locator('#teamGate a[href="map.html"]').count() == 1 and a.locator('#teamGate').count() == 0 and r.locator('#teamGate').count() == 0)
    a.evaluate("addPeople([{name:'Mark Cousens',phone:'021641641'}]); personByName('Mark Cousens').lv.ts02='I'; savePeople();"); a.wait_for_timeout(2500)
    check('people list reaches the cloud', 'mark-cousens' in DB['people'] and DB['people']['mark-cousens'].get('lv', {}).get('ts02') == 'I')
    r.wait_for_timeout(1500)
    check('monitor receives people list', r.evaluate("!!personByName('Mark Cousens') && personByName('Mark Cousens').lv.ts02==='I'"))
    check('anonymous never gets people', not n.evaluate("!!personByName('Mark Cousens')"))
    DB['packs']['_contacts'] = {'name': '_contacts', 'pack': json.dumps({'monitors': {'Glover Park': 'Test Person 021 000 0000'}})}
    r.wait_for_timeout(1500); n.wait_for_timeout(300)
    check('team gets Site Monitor phone numbers from the cloud', r.evaluate("SITES.find(s=>s.name==='Glover Park').monitor") == 'Test Person 021 000 0000')
    check('…the public app has none', n.evaluate("SITES.find(s=>s.name==='Glover Park').monitor") == 'Scott Arrell' and not re.search(r'(?<![\d.])02\d[ -]?\d{3}[ -]?\d{3}(?!\d)', open(os.path.join(ROOT, 'maintenance.html'), encoding='utf-8').read() + open(os.path.join(ROOT, 'map.html'), encoding='utf-8').read()))
    # someone is typing: a remote change waits until they stop
    a.click('#ptitle'); r.evaluate("")
    a.screenshot(path=f'{OUT}/maint-admin.png')
    # home page as administrator: manage access
    h = page(A, '?as=tony@cloudbase.org.nz'); h.wait_for_timeout(1200); no_install(h)
    check('admin sees access list', h.is_visible('#adminBox') and h.locator('#accRows tr').count() >= 3)
    h.fill('#newEmail', 'jeremy@example.com'); h.select_option('#newRole', 'monitor'); h.click('#addAcc'); h.wait_for_timeout(1500)
    check('admin adds a site monitor', DB['access'].get('jeremy@example.com', {}).get('role') == 'monitor')
    h.set_input_files('#memFile', files=[{'name': 'members.json', 'mimeType': 'application/json', 'buffer': json.dumps([{'name': 'Kiri Pilot', 'email': 'kiri@example.com', 'phone': '021 555 0202'}, {'name': 'Ben Flyer', 'email': '', 'phone': ''}]).encode()}]); h.wait_for_timeout(1500)
    check('admin loads the member list: emails for administrators only, names for the team', DB['admin'].get('members', {}).get('count') == 2 and 'kiri@example.com' not in DB['packs']['_members']['pack'] and 'Kiri Pilot' in DB['packs']['_members']['pack'])
    check('…Site Monitors cannot read member emails', not may_read('admin', 'robbo@example.com') and not may_write('admin', 'members', 'robbo@example.com', None, {'list': []}))
    h.click('#memPick'); h.wait_for_timeout(200)
    check('member search: tapping the box shows the list', h.is_visible('.picklist .pickrow') and h.locator('.picklist .pickrow').count() == 2)
    h.type('#memPick', 'kir'); h.wait_for_timeout(200); h.click('.picklist .pickrow >> nth=0'); h.wait_for_timeout(200)
    check('picking a member fills in their email', h.input_value('#newEmail') == 'kiri@example.com' and 'kiri@example.com' in h.inner_text('#memInfo'))
    h.select_option('#newRole', 'monitor'); h.click('#addAcc'); h.wait_for_timeout(1500)
    check('…Add approves them straight away', DB['access'].get('kiri@example.com', {}).get('role') == 'monitor' and DB['access']['kiri@example.com'].get('name') == 'Kiri Pilot')
    href = h.get_attribute('#inviteBox a.gold', 'href'); tok = (re.search(r'invite%3D([a-z0-9]+)', href) or [None, ''])[1]
    check('…and offers to send their own one-use link by WhatsApp, message ready', 'wa.me/6421' in href and tok in DB['invites'] and DB['invites'][tok]['role'] == 'monitor', href[:120])
    I1 = ctx(phone=True, mock=True); iv = page(I1, '?invite=' + tok); iv.wait_for_timeout(1200)
    if iv.is_visible('#instSheet'): iv.click('#instLater')
    check('invitation link, not signed in yet: asked to sign in', 'invited' in iv.inner_text('#modeNote') and 'invite' not in iv.url)
    iv.goto('https://app.test/?as=kiri.gmail@example.com'); iv.wait_for_timeout(2200)
    check('…signing in with any account approves them automatically', DB['access'].get('kiri.gmail@example.com', {}).get('role') == 'monitor' and DB['invites'][tok]['usedBy'] == 'kiri.gmail@example.com' and 'Site Monitor' in iv.inner_text('#acct'), DB['access'].get('kiri.gmail@example.com'))
    I2 = ctx(phone=True, mock=True); iv2 = page(I2, '?invite=' + tok + '&as=sneaky@example.com'); iv2.wait_for_timeout(2200)
    check('the link works once only', 'sneaky@example.com' not in DB['access'] and 'already been used' in iv2.inner_text('#modeNote'))
    check('an invitation can never make an administrator, or a role it was not made for', not may_write('invites', 'x1', 'tony@cloudbase.org.nz', None, {'role': 'admin', 'usedBy': '', 'sites': [], 'expiresMs': 9e15}) and not may_write('access', 'sneaky@example.com', 'sneaky@example.com', None, {'role': 'committee', 'sites': [], 'invite': tok}) and not may_write('access', 'sneaky@example.com', 'sneaky@example.com', None, {'role': 'monitor', 'sites': []}))
    I1.close(); I2.close()
    check('every person in the list has a send-invitation button', h.locator('#accRows [data-inv]').count() == h.locator('#accRows tr[data-id]').count())
    h.screenshot(path=f'{OUT}/home-admin.png', full_page=True)
    # ---- team activity (administrators): last seen, actions assigned and closed
    day = __import__('datetime').date.today()
    check('opening the app notes that a signed-in team member was seen today (date and version only)', any(v.get('e') == 'tony@cloudbase.org.nz' and set(v) <= {'e', 'd', 'at', 'ver', 'updated', 'updatedBy'} for v in DB['seen'].values()), list(DB['seen'])[:3])
    check('…nobody can write a "seen" note for someone else, and only administrators can read them', not may_write('seen', 'tony@cloudbase.org.nz__2026-01-01', 'robbo@example.com', None, {'e': 'tony@cloudbase.org.nz', 'd': '2026-01-01'}) and may_write('seen', 'robbo@example.com__2026-01-01', 'robbo@example.com', None, {'e': 'robbo@example.com', 'd': '2026-01-01'}) and not may_read('seen', 'robbo@example.com') and not may_read('seen', 'sam@example.com'))
    keep = {k: dict(DB[k]) for k in ('actions', 'seen', 'access')}
    DB['access']['sam@example.com'] = dict(DB['access']['sam@example.com'], initials='SM', name='Sam Member')
    old = (day - __import__('datetime').timedelta(days=20)).isoformat()
    DB['seen']['sam@example.com__' + old] = {'e': 'sam@example.com', 'd': old, 'ver': '1.6.0'}
    DB['actions'].update({'T1': {'id': 'T1', 'text': 'a', 'owner': 'SM', 'status': 'Open', 'due': '2020-01-01'}, 'T2': {'id': 'T2', 'text': 'b', 'owner': 'SM / TR', 'status': 'Done', 'closeNote': 'x', 'lastAt': day.isoformat() + 'T00:00:00Z'},
                          'T3': {'id': 'T3', 'text': 'c', 'owner': 'All', 'status': 'Open'}})
    ta = page(A, 'activity.html?as=tony@cloudbase.org.nz'); ta.wait_for_timeout(2500)
    sm = ta.evaluate("__activity.people.find(p=>p.email==='sam@example.com')"); kk = ta.evaluate("__activity.k")
    check('team activity counts each person’s actions: assigned, open, overdue and closed out', sm and (sm['assigned'], sm['open'], sm['overdue'], sm['closed'], sm['closed90']) == (2, 1, 1, 1, 1), str(sm))
    check('…shows when they were last seen, and flags a quiet member', sm and sm['last'] == old and sm['state'] == 'q' and '20 days ago' in ta.inner_text('[data-p="sam@example.com"]'))
    check('…a member who has never opened the app shows as not seen yet', ta.evaluate("__activity.people.find(p=>p.email==='robbo@example.com').state") in ('n', 'a') and 'Tony' not in ta.inner_text('[data-p="robbo@example.com"] h4'))
    check('…and the totals include shared actions', kk['open'] >= 2 and kk['overdue'] >= 1 and kk['closed30'] >= 1, str(kk))
    with ta.expect_download() as dl: ta.click('#csv')
    check('…it exports to a spreadsheet file', dl.value.suggested_filename.startswith('AHGPC team activity') and 'Sam Member' in open(dl.value.path(), encoding='utf-8-sig').read())
    ta.screenshot(path=f'{OUT}/activity.png', full_page=True)
    tr = page(B, 'activity.html?as=robbo@example.com'); tr.wait_for_timeout(1500)
    check('team activity is closed to everyone but administrators', 'for administrators' in tr.inner_text('#view') and tr.locator('.pc').count() == 0)
    tr.close(); ta.close()
    for k in keep: DB[k].clear(); DB[k].update(keep[k])

    hv = page(B, '?as=robbo@example.com'); hv.wait_for_timeout(800); no_install(hv)
    check('monitor does not see access list', not hv.is_visible('#adminBox'))

    # ---------------------------------------------------------------- 2b. where each plan item shows: maintenance plan only, or the flying sites map too
    check('first aid kit, work areas and notes start as maintenance-plan only; launches and hazards show on the map', a.evaluate("!onGuide({type:'firstaid'}) && !onGuide({type:'work'}) && !onGuide({type:'note'}) && onGuide({type:'launch'}) && onGuide({type:'hazard'}) && onGuide({type:'firstaid',guide:true})"))
    a.evaluate("state.features.push({id:778,type:'firstaid',label:'First aid kit at the stile',ll:[-36.1626,174.6501]}); render(); persist();"); a.wait_for_timeout(2500)
    check('every item in the builder has a Map on/off switch', a.locator('#feats li [data-gd]').count() == a.evaluate("state.features.length") and a.locator('#feats li [data-gd]').count() >= 2)
    mp = page(N, 'map.html'); mp.wait_for_timeout(2500)
    check('flying sites map gets the published plan items (hazard yes, first aid kit no)', mp.evaluate("__siteDetail.counts.hazard") >= 1 and not mp.evaluate("__siteDetail.counts.firstaid"), mp.evaluate("JSON.stringify(__siteDetail.counts)"))
    check('…with switches in the Map Layers panel', mp.locator('#sd-all').count() == 1 and mp.locator('[data-sd="hazard"]').count() == 1)
    mp.evaluate("map.setView([-36.1625,174.6500], 16)"); mp.wait_for_timeout(600)
    check('site details show when zoomed in to a site', mp.evaluate("map.hasLayer(__siteDetail.groups.hazard)"))
    mp.evaluate("map.setZoom(9)"); mp.wait_for_timeout(600)
    check('…and not when zoomed out over the whole region', not mp.evaluate("map.hasLayer(__siteDetail.groups.hazard)"))
    mp.evaluate("map.setView([-36.1625,174.6500], 16)"); mp.wait_for_timeout(500)
    mp.evaluate("document.querySelector('[data-sd=\"hazard\"]').click()"); mp.wait_for_timeout(300)
    check('a pilot can switch one kind off', not mp.evaluate("map.hasLayer(__siteDetail.groups.hazard)"))
    mp.reload(); mp.wait_for_timeout(2500)
    check('…and the choice is remembered', not mp.evaluate("document.querySelector('[data-sd=\"hazard\"]').checked"))
    mp.evaluate("document.querySelector('[data-sd=\"hazard\"]').click()")
    a.evaluate("[...document.querySelectorAll('#feats li')].find(li=>li.querySelector('input').value==='First aid kit at the stile').querySelector('[data-gd]').click()"); a.wait_for_timeout(2500); mp.wait_for_timeout(900)
    check('Site Monitor switches an item on: it appears on the flying sites map', mp.evaluate("__siteDetail.counts.firstaid") == 1)
    a.evaluate("[...document.querySelectorAll('#feats li')].find(li=>li.querySelector('input').value==='First aid kit at the stile').querySelector('[data-gd]').click()"); a.wait_for_timeout(2500); mp.wait_for_timeout(900)
    check('…and off again: it is back to the maintenance plan only', not mp.evaluate("__siteDetail.counts.firstaid") and a.evaluate("state.features.some(f=>f.label==='First aid kit at the stile')"))
    mp.fill('#siteFindIn', 'glov'); mp.wait_for_timeout(300)
    check('map search box lists matching sites as you type', 'Glover Park' in mp.inner_text('#siteFindList'))
    mp.click('#siteFindList button >> nth=0'); mp.wait_for_timeout(1200)
    check('…and tapping one flies there and opens its details', 'Glover Park' in mp.inner_text('.leaflet-popup') and mp.evaluate("map.getZoom()") >= 14)
    mp.evaluate("map.closePopup()")
    check('on a wide screen the search box sits between the two panels, not over them', mp.evaluate("(()=>{const r=i=>document.getElementById(i).getBoundingClientRect(), s=r('siteFind'), w=r('wind-filter'), c=r('controls'); return s.left>=w.right && s.right<=c.left;})()"))
    fr = page(N, 'index.html'); fr.set_viewport_size({'width': 900, 'height': 760})
    fr.evaluate("document.body.innerHTML='<iframe id=f src=\"map.html\" style=\"width:780px;height:640px;border:0\"></iframe>'"); fr.wait_for_timeout(3500)
    ff = fr.frame_locator('#f')
    check('embedded in the club website: panels start closed, no Back button, and the button opens the app', ff.locator('#wf-body').is_hidden() and ff.locator('#ctrl-body').is_hidden() and ff.locator('#header .homebtn').is_hidden() and 'Open the app' in ff.locator('#fs-btn').inner_text())
    check('…and the search box is clear of both panels', fr.frames[1].evaluate("(()=>{const r=i=>document.getElementById(i).getBoundingClientRect(), s=r('siteFind'), w=r('wind-filter'), c=r('controls'); return s.left>=w.right && s.right<=c.left && s.width>=200;})()"))
    fr.screenshot(path=f'{OUT}/map-framed.png'); fr.close()
    check('take-offs are gold TO pins', mp.locator('.tko').count() >= 20 and mp.inner_text('.tko >> nth=0') == 'TO')
    check('soaring zones are off until switched on', not mp.evaluate("map.hasLayer(layerZones)") and mp.evaluate("(()=>{document.getElementById('tog-zones').click(); return map.hasLayer(layerZones);})()"))
    check('Locate me sits above the zoom buttons, clear of the map credits', mp.evaluate("(()=>{const b=document.querySelector('.locate-control button').getBoundingClientRect(), a=document.querySelector('.leaflet-control-attribution').getBoundingClientRect(); return b.height>=40 && (b.bottom<=a.top || b.left>=a.right || b.right<=a.left);})()"))
    check('…the public get no Move button', (mp.evaluate("(()=>{const it=allSiteMarkers.find(x=>x.site.name==='Te Arai Point'); it.marker.openPopup(); return !!document.querySelector('.mvBtn');})()") is False))
    mm = page(B, 'map.html?as=robbo@example.com'); mm.wait_for_timeout(2500)
    mm.evaluate("allSiteMarkers.find(x=>x.site.name==='Te Arai Point').marker.openPopup()"); mm.wait_for_timeout(300)
    check('Site Monitor gets Move this take-off on their site, under the Site Guide button', mm.locator('.leaflet-popup .mvBtn').count() == 1 and 'View Full Site Guide' in mm.inner_text('.leaflet-popup'))
    mm.evaluate("allSiteMarkers.find(x=>x.site.name==='Glover Park').marker.openPopup()"); mm.wait_for_timeout(300)
    check('…but not on someone else’s site', mm.locator('.leaflet-popup .mvBtn').count() == 0)
    mm.evaluate("allSiteMarkers.find(x=>x.site.name==='Te Arai Point').marker.openPopup()"); mm.wait_for_timeout(300)
    mm.click('.leaflet-popup .mvBtn'); mm.wait_for_timeout(500)
    check('Move shows Save / Cancel and the marker can be dragged', mm.is_visible('#mvSave') and mm.evaluate("allSiteMarkers.find(x=>x.site.name==='Te Arai Point').marker.dragging.enabled()"))
    mm.evaluate("allSiteMarkers.find(x=>x.site.name==='Te Arai Point').marker.setLatLng([-36.16300,174.65010])"); mm.click('#mvSave'); mm.wait_for_timeout(2000)
    tm = json.loads(DB['sites']['te-arai-point']['markup'])
    check('Save stores the new take-off for everyone, keeping the plan', tm.get('siteLL') == [-36.163, 174.6501] and any(f.get('label') == 'Wasp nest by the stile' for f in tm['features']), tm.get('siteLL'))
    mp.wait_for_timeout(1200)
    check('…a pilot’s map moves it live', abs(mp.evaluate("allSiteMarkers.find(x=>x.site.name==='Te Arai Point').marker.getLatLng().lat") + 36.163) < 1e-6)
    a.wait_for_timeout(1500); pick_site(a, 'Te Arai Point'); a.wait_for_timeout(500)
    check('…and the Site plan builder uses the same take-off', abs(a.evaluate("state.site.lat") + 36.163) < 1e-6)
    mm.evaluate("allSiteMarkers.find(x=>x.site.name==='Te Arai Point').marker.openPopup()"); mm.wait_for_timeout(300); mm.click('.leaflet-popup .mvBtn'); mm.wait_for_timeout(400)
    mm.click('#mvReset'); mm.wait_for_timeout(2000)
    check('Put it back returns it to the original spot', json.loads(DB['sites']['te-arai-point']['markup']).get('siteLL') is None)
    check('no script errors on the map', not mp._errs and not mm._errs, (mp._errs + mm._errs)[:2])

    # ---------------------------------------------------------------- 2c. site pack on the phone, and the work-day forms
    w = page(B, 'workday.html?as=robbo@example.com'); w.wait_for_timeout(1800)
    check('work days: Site Monitor sees the sites, their own marked', w.locator('[data-site="te-arai-point"]').count() == 1 and 'your site' in w.inner_text('[data-site="te-arai-point"]'), w.inner_text('#view')[:200])
    w.click('[data-site="te-arai-point"]'); w.wait_for_timeout(400)
    w.click('#goPack'); w.wait_for_timeout(1200)
    txt_pack = w.inner_text('#view')
    check('site pack reads on the phone: quick reference card, 111 script, rules', 'quick reference card' in txt_pack.lower() and 'when calling 111' in txt_pack.lower() and 'site rules' in txt_pack.lower(), txt_pack[:200])
    check('…phone numbers are tap-to-call', w.locator('#view a[href^="tel:"]').count() >= 2)
    check('…with the site plan drawn', w.locator('#pkmap.leaflet-container').count() == 1 and w.locator('#pkmap .mk').count() >= 1)
    check('…and no sideways scroll', w.evaluate('document.documentElement.scrollWidth <= innerWidth'))
    w.screenshot(path=f'{OUT}/pack-phone.png', full_page=True)
    check('GPS points open Google Maps', w.locator('#view a.gps[href*="google.com/maps"]').count() >= 3)
    check('Emergency 111 heading on the card and in contacts', w.locator('.e111h').count() == 1 and w.locator('.con.c111').count() >= 1 and '—' not in w.inner_text('.con.c111 >> nth=0'))
    w.evaluate("document.getElementById('sec-work').open = true; window.scrollTo(0, 900)"); w.wait_for_timeout(200); y0 = w.evaluate('scrollY')
    w.evaluate("[...document.querySelectorAll('a[data-ref^=\"sa:\"]')].find(a=>a.dataset.ref==='sa:7.2b').click()"); w.wait_for_timeout(700)
    check('§7.2b jumps to the site plan', w.evaluate("document.getElementById('sec-plan').open"))
    w.go_back(); w.wait_for_timeout(700)
    check('…and Back returns to the same spot', abs(w.evaluate('scrollY') - y0) < 60 and w.locator('#sec-work').count() == 1, (y0, w.evaluate('scrollY')))
    w.evaluate("document.querySelector('a[data-ref=\"sm01\"]').click()"); w.wait_for_timeout(500)
    check('SM-01 link from the pack shows what the form asks', 'Go / no-go' in w.inner_text('#view') or 'go / no-go' in w.inner_text('#view').lower())
    w.go_back(); w.wait_for_timeout(500)
    w.go_back(); w.wait_for_timeout(500)
    check('phone Back steps back one screen (pack → site)', w.locator('#newDay').count() == 1 and 'workday.html' in w.url)
    w.click('#newDay'); w.wait_for_timeout(1200)
    wd = [k for k in DB['workdays'] if k.startswith('te-arai-point__')]
    check('Start a work day creates the record for the team', len(wd) == 1 and DB['workdays'][wd[0]]['status'] == 'Planned' and w.locator('[data-form]').count() == 3, wd)
    WD = wd[0] if wd else ''
    w.click('[data-form="sm01"]'); w.wait_for_timeout(500)
    check('SM-01 opens already filled from the site pack', w.input_value('#f_sm') == 'Tony Seaman' and w.locator('[data-checks="tools"] input:checked').count() >= 1, w.input_value('#f_sm'))
    check('…big touch targets', w.evaluate("Math.min(...[...document.querySelectorAll('.form input[type=text], .form .seg button, .nowb')].map(e=>e.getBoundingClientRect().height))") >= 44)
    check('SM-01 powered tools: operators offered from SM-03 with their level', w.locator('[data-op][data-n="Mark Cousens"]').count() >= 1 and w.get_attribute('[data-op][data-n="Mark Cousens"] >> nth=0', 'data-l') == 'I')
    w.click('[data-op][data-n="Mark Cousens"] >> nth=0'); w.wait_for_timeout(300)
    check('…tapping a name records the operator and level', w.evaluate("window.__wd.top() && true") and 'on' in w.get_attribute('[data-op][data-n="Mark Cousens"] >> nth=0', 'class'))
    w.fill('#f_tasks', 'Cut the launch and drag the grass out'); w.click('[data-checks="cond"] label.tick >> nth=0'); w.click('[data-now="start"]'); w.wait_for_timeout(300)
    w.click('#fDone'); w.wait_for_timeout(400)
    check('cannot mark SM-01 complete without a go / no-go decision', 'PROCEED' in w.inner_text('#toast') and w.locator('#fDone').count() == 1)
    w.click('[data-choice="decision"] [data-v="PROCEED"]'); w.fill('#f_signed', 'Robbo Robinson'); w.wait_for_timeout(1200)
    s1 = json.loads(DB['workdays'][WD].get('sm01', '{}'))
    check('SM-01 saves as you go', s1.get('tasks', '').startswith('Cut the launch') and s1.get('decision') == 'PROCEED' and s1.get('start') and s1['operators'][0].get('ops') == 'Mark Cousens (I)', s1.get('operators'))
    w.screenshot(path=f'{OUT}/sm01-phone.png', full_page=True)
    w.click('#fDone'); w.wait_for_timeout(1200)
    check('SM-01 marked complete; work day is Under way', json.loads(DB['workdays'][WD]['sm01']).get('done') is True and DB['workdays'][WD]['status'] == 'Under way' and w.locator('[data-form="sm01"].done').count() == 1)
    w.click('[data-form="sm02"]'); w.wait_for_timeout(500)
    w.fill('#regName', 'Mark Cousens'); w.click('#regAdd'); w.wait_for_timeout(300)
    w.fill('#regName', 'New Helper'); w.click('#regAdd'); w.wait_for_timeout(300)
    check('sign-on register shows tool levels from SM-03', 'Brushcutter I' in w.inner_text('.regc >> nth=0'), w.inner_text('.regc >> nth=0'))
    w.click('[data-on="0"]'); w.wait_for_timeout(300); w.click('[data-on="1"]'); w.wait_for_timeout(1200)
    reg = json.loads(DB['workdays'][WD]['sm02'])['reg']
    check('ticking a name signs them on with the time and who ticked', all(re.match(r'^\d\d:\d\d$', x.get('on', '')) for x in reg) and reg[0].get('by') == 'robbo@example.com', reg)
    check('a new name joins the club people list', 'new-helper' in DB['people'])
    w.click('#fDone'); w.wait_for_timeout(400)
    check('cannot complete SM-02 while people are still signed on', 'sign everyone off' in w.inner_text('#toast'))
    w.click('[data-off="0"]'); w.wait_for_timeout(300); w.click('[data-off="1"]'); w.wait_for_timeout(300); w.click('#regAll'); w.wait_for_timeout(300)
    w.screenshot(path=f'{OUT}/sm02-phone.png', full_page=True)
    w.click('#fDone'); w.wait_for_timeout(1200)
    s2 = json.loads(DB['workdays'][WD]['sm02'])
    check('SM-02 complete: everyone signed off and accounted for', s2.get('done') is True and all(x.get('off') for x in s2['reg']) and s2.get('all') is True)
    w.click('#newInc'); w.wait_for_timeout(500)
    w.click('[data-checks="type"] label.tick >> nth=1'); w.fill('#f_what', 'Brushcutter line flicked a stone past a walker'); w.wait_for_timeout(300)
    check('incident report: email button goes to the landowner and committee', w.locator('#mailInc').count() == 1)
    w.click('#fDone'); w.wait_for_timeout(1200)
    s4 = json.loads(DB['workdays'][WD].get('sm04', '[]'))
    check('SM-04 incident report saved with the work day', len(s4) == 1 and s4[0].get('type', {}).get('Near miss') is True and s4[0].get('done') is True and w.locator('[data-inc="0"]').count() == 1, s4)
    w.click('[data-form="sm05"]'); w.wait_for_timeout(500)
    check('SM-05 picks up the head count and tools from the day', w.input_value('#f_vols') == '2' and w.locator('[data-checks="tools"] input:checked').count() >= 1, w.input_value('#f_vols'))
    w.click('[data-choice="asplanned"] [data-v="Yes"]'); w.fill('#f_signed', 'Robbo Robinson'); w.click('#fDone'); w.wait_for_timeout(1200)
    check('SM-05 complete: the work day is Completed', DB['workdays'][WD]['status'] == 'Completed' and json.loads(DB['workdays'][WD]['sm05']).get('done') is True)
    check('Site Monitor cannot delete a work day', w.locator('#delDay').count() == 0)
    w.click('#chDate'); w.wait_for_timeout(300)
    check('Change date opens a date box', w.is_visible('#newDayDate'))
    w.fill('#newDayDate', '2026-12-12'); w.click('#saveDate'); w.wait_for_timeout(1500)
    check('Change date corrects the work day for everyone, keeping the forms', DB['workdays'][WD]['date'] == '2026-12-12' and json.loads(DB['workdays'][WD]['sm05']).get('done') is True and '12 Dec 2026' in w.inner_text('#view'), DB['workdays'][WD]['date'])
    w.click('#goPrint'); w.wait_for_timeout(500)
    pr = w.inner_text('.rodoc')
    check('completed forms can be read back in full', 'Work day record' in pr and 'Mark Cousens' in pr and 'Cut the launch' in pr and 'Brushcutter line flicked' in pr and '☑' in pr and 'PROCEED' in pr, pr[:160])
    w.screenshot(path=f'{OUT}/record-phone.png', full_page=True)
    w.reload(); w.wait_for_timeout(1800)
    check('reloading the page keeps your place', w.locator('.rodoc').count() == 1)
    w.go_back(); w.wait_for_timeout(400); w.go_back(); w.wait_for_timeout(400); w.go_back(); w.wait_for_timeout(600)
    check('Back, Back, Back returns to the site list without leaving the app', w.locator('[data-site]').count() >= 1 and 'workday.html' in w.url, w.url)
    DB['packs']['_members'] = {'name': '_members', 'pack': json.dumps([{'name': 'Aroha Member', 'phone': '021 555 0101'}, {'name': 'Mark Cousens', 'phone': ''}])}
    w.wait_for_timeout(900)
    w.click('#goPeople'); w.wait_for_timeout(400)
    check('SM-03: one line per training level', w.locator('.note.lvl > div').count() >= 4)
    w.click('#ppName'); w.type('#ppName', 'aro'); w.wait_for_timeout(200)
    check('…typing a name shows matching members in a list you can tap', w.is_visible('.picklist .pickrow') and 'Aroha Member' in w.inner_text('.picklist'))
    w.click('.picklist .pickrow >> nth=0'); w.wait_for_timeout(200)
    check('…and their phone filled from the member list', w.input_value('#ppPhone') == '021 555 0101')
    w.evaluate("document.querySelector('details[data-pp=\"New Helper\"]').open = true"); w.select_option('details[data-pp="New Helper"] [data-lv="ts02"]', 'L'); w.wait_for_timeout(1200)
    check('SM-03: tool level set on the phone is saved for the team', DB['people']['new-helper'].get('lv', {}).get('ts02') == 'L' and DB['people']['new-helper'].get('lvBy'))
    check('no script errors in work days', not w._errs, w._errs[:3])
    wa = page(A, 'workday.html?as=tony@cloudbase.org.nz'); wa.wait_for_timeout(1800)
    wa.click('[data-site="te-arai-point"]'); wa.wait_for_timeout(400)
    check('administrator sees the completed work day on a laptop', wa.locator('[data-day]').count() == 1 and 'Completed' in wa.inner_text('[data-day]'))
    wa.click('[data-day]'); wa.wait_for_timeout(400)
    check('…and only an administrator can delete it (asks twice)', wa.locator('#delDay').count() == 1)
    wa.click('#delDay'); wa.wait_for_timeout(200)
    check('…first tap only arms the button', WD in DB['workdays'] and 'Tap again' in wa.inner_text('#delDay'))
    wn = page(N, 'workday.html'); wn.wait_for_timeout(1200)
    check('not signed in: asked to sign in, no pack or forms', 'Sign in' in wn.inner_text('#view') and wn.locator('[data-site]').count() == 0)
    check('…but everyone can open the safety plans', wn.locator('a[href="assets/SMP-00.pdf"]').count() == 1 and wn.locator('a[href^="assets/TS-0"]').count() == 5 and os.path.getsize(os.path.join(ROOT, 'assets', 'SMP-00.pdf')) > 20000)
    check('…and the database refuses work days and people to the public', wn.evaluate("fetch('/__db/workdays').then(r=>r.status)") == 403 and wn.evaluate("fetch('/__db/people').then(r=>r.status)") == 403)
    check('database refuses a work day filed under the wrong site or date', not may_write('workdays', 'te-arai-point__2026-12-05__ab12', 'robbo@example.com', None, {'siteId': 'moirs-hill', 'date': '2026-12-05'}) and not may_write('workdays', WD, 'robbo@example.com', DB['workdays'][WD], {**DB['workdays'][WD], 'siteId': 'moirs-hill'}) and not may_write('workdays', WD, 'robbo@example.com', DB['workdays'][WD], None))

    # ---------------------------------------------------------------- 2d. administrator: view the app as someone else
    def nav(pg, url, ms=1700): pg.goto('https://app.test/' + url); pg.wait_for_timeout(ms)
    h.reload(); h.wait_for_timeout(1500); no_install(h)
    check('administrator has the “View the app as” buttons', h.locator('[data-va]').count() == 4)
    h.select_option('#vaSite', 'te-arai-point'); h.click('[data-va="monitor"]'); h.wait_for_timeout(1800); no_install(h)
    check('view as Site Monitor: label on screen, admin tools gone', h.is_visible('#viewAsBar') and 'Site Monitor' in h.inner_text('#viewAsBar') and 'Te Arai' in h.inner_text('#viewAsBar') and not h.is_visible('#adminBox') and 'Site Monitor' in h.inner_text('#acct'))
    h.screenshot(path=f'{OUT}/viewas-home.png')
    nav(h, 'committee.html')
    check('…the committee hub is closed to them', h.is_visible('#viewAsBar') and not h.is_visible('#tabs'), h.inner_text('#view')[:120])
    nav(h, 'maintenance.html'); pick_site(h, 'Whangaparaoa – Tiri Channel'); h.wait_for_timeout(600)
    check('…another monitor’s site is view only', 'View only' in h.inner_text('.cloudchip'), h.inner_text('.cloudchip'))
    pick_site(h, 'Te Arai Point'); h.wait_for_timeout(600)
    check('…their own site saves for the team', 'team' in h.inner_text('.cloudchip'), h.inner_text('.cloudchip'))
    nav(h, 'workday.html')
    check('…work days open, with their site marked', 'your site' in h.inner_text('[data-site="te-arai-point"]'))
    check('nobody’s access was changed by viewing as', DB['access']['tony@cloudbase.org.nz']['role'] == 'admin')
    h.click('#viewAsBar'); h.wait_for_timeout(1800)
    check('tapping the label goes back to Administrator', h.locator('#viewAsBar').count() == 0 and 'Administrator' in h.inner_text('#acct'))
    nav(h, 'index.html'); no_install(h)
    h.click('[data-va="public"]'); h.wait_for_timeout(1800); no_install(h)
    check('view as Not signed in: Sign in button, no admin tools', h.inner_text('#acct').strip() == 'Sign in' and not h.is_visible('#adminBox') and h.is_visible('#viewAsBar'))
    nav(h, 'workday.html')
    check('…site packs ask them to sign in', 'Sign in' in h.inner_text('#view') and h.locator('[data-site]').count() == 0)
    h.click('#viewAsBar'); h.wait_for_timeout(1500)
    nav(h, 'index.html'); no_install(h)
    h.click('[data-va="committee"]'); h.wait_for_timeout(1800); no_install(h)
    check('view as Committee: no access list on the home screen', not h.is_visible('#adminBox') and 'Committee' in h.inner_text('#acct'))
    nav(h, 'committee.html')
    check('…the hub opens, with no Admin tab', h.is_visible('#tabs') and 'Admin' not in h.inner_text('#tabs'), h.inner_text('#tabs') if h.is_visible('#tabs') else h.inner_text('#view')[:100])
    h.click('#viewAsBar'); h.wait_for_timeout(1500)
    nav(h, 'index.html'); no_install(h)
    check('back as Administrator on the home screen', h.is_visible('#adminBox') and h.locator('#viewAsBar').count() == 0)
    DB['access']['jo.bloggs@gmail.com'.replace('.', '', 1)] = {'role': 'committee', 'sites': [], 'initials': 'JB'}
    gd = page(ctx(mock=True), '?as=Jo.Bloggs@gmail.com'); gd.wait_for_timeout(1500); no_install(gd)
    check('Gmail with or without dots is the same person', 'Committee' in gd.inner_text('#acct'), gd.inner_text('#acct'))
    hv2 = page(B, '?as=robbo@example.com'); hv2.wait_for_timeout(900); no_install(hv2)
    hv2.evaluate("sessionStorage.setItem('ahgpc-viewas', JSON.stringify({role:'committee'}))"); hv2.reload(); hv2.wait_for_timeout(1200)
    check('someone who is not an administrator cannot use View as', hv2.locator('#viewAsBar').count() == 0 and 'Site Monitor' in hv2.inner_text('#acct'))
    errs2 = wa._errs + wn._errs + hv2._errs
    check('no script errors while viewing as others', not errs2, errs2[:3])
    errs = a._errs + r._errs + n._errs + h._errs
    check('no script errors', not errs, errs[:3])

    # ---------------------------------------------------------------- 3. committee hub
    # A meeting file from the laptop Meeting Hub. The club's real file is used when it is on this machine (it is never put
    # in the public repo); otherwise a small made-up one.
    HUB = os.environ.get('HUB_FILE', '/mnt/user-data/uploads/NZHGPA/01 AHGPC - Committee Meetings/2026-11 November (18 Nov)/AHGPC_Meeting_2026-11.json')
    if not os.path.isfile(HUB):
        HUB = os.path.join(OUT, 'sample-meeting.json')
        json.dump({'schema': 'ahgpc-meeting/1', 'meeting': {'id': '2026-11', 'date': '2026-11-18', 'time': '7:00 pm', 'location': 'Online', 'stage': 'held', 'carriedActions': []},
                   'roster': [{'i': 'TR', 'name': 'Tony Ross', 'role': 'President', 'committee': True}, {'i': 'CC', 'name': 'Chris Cavanagh', 'role': 'Treasurer', 'committee': True}, {'i': 'EK', 'name': 'Eva Keim', 'role': 'Member', 'committee': True}],
                   'sections': [{'num': 3, 'kind': 'new', 'items': [{'id': 'x1', 'title': 'Finance'}]}],
                   'actions': [{'id': 'A-2611-0%d' % n, 'text': 'Sample action %d' % n, 'owner': o, 'due': '2026-11-30', 'raised': '2026-11', 'item': 'x1', 'status': st, 'closeNote': 'done' if st == 'Closed' else '',
                                'updates': [{'m': '2026-11', 'status': st, 'note': 'note %d' % n}]} for n, o, st in ((1, 'TR', 'Open'), (2, 'CC', 'Open'), (3, 'CC / EK', 'In progress'), (4, 'All', 'Open'), (5, 'CC', 'Closed'))],
                   'decisions': [{'id': 'D-2611-01', 'm': '2026-11', 'text': 'Budget adopted'}], 'further': [], 'incidents': []}, open(HUB, 'w'))
    hubfile = json.load(open(HUB))
    def hub(c, who, phone=False):
        pg = page(c, 'committee.html?as=' + who); pg.wait_for_timeout(900); return pg
    def sheet_open(pg): return pg.is_visible('#sheet')
    A = ctx(mock=True)
    t = hub(A, 'tony@cloudbase.org.nz')
    check('admin without initials is asked who they are', 'Who are you?' in t.inner_text('#view') and t.is_visible('#newMe') and t.is_visible('#switchAcc'))
    t.click('#newMe'); t.fill('#pI', 'tr'); t.fill('#pN', 'Tony Ross'); t.fill('#pP', 'President'); t.click('#pSave'); t.wait_for_timeout(1500)
    check('admin sets own initials (access + committee list)', DB['access']['tony@cloudbase.org.nz'].get('initials') == 'TR' and DB['access']['tony@cloudbase.org.nz']['role'] == 'admin' and DB['roster'].get('TR', {}).get('email') == 'tony@cloudbase.org.nz', DB['access']['tony@cloudbase.org.nz'])
    t.click('[data-tab=admin]'); t.wait_for_timeout(300)
    with t.expect_file_chooser() as fc: t.click('label:has(#impF)')
    fc.value.set_files(HUB); t.wait_for_timeout(600)
    check('import shows what will change first', sheet_open(t) and 'new action' in t.inner_text('#shBody'), t.inner_text('#shBody')[:300])
    t.screenshot(path=f'{OUT}/hub-import-preview.png')
    t.click('#impGo'); t.wait_for_timeout(2500)
    na = len([a for a in hubfile['actions'] if a.get('id')])
    check('meeting file brought in: every action', len(DB['actions']) == na, (len(DB['actions']), na))
    check('…decisions, further items, incidents and people', len(DB['decisions']) == len(hubfile.get('decisions', [])) and len(DB['further']) == len(hubfile.get('further', [])) and len(DB['incidents']) == len(hubfile.get('incidents', [])) and all(p['i'] in DB['roster'] for p in hubfile['roster']))
    nup = sum(1 for a in hubfile['actions'] for u in a.get('updates', []) if u.get('m', '') <= hubfile['meeting']['id'] and (str(u.get('note', '')).strip() or u.get('status')))
    check('…and every progress note in the history', len(DB['updates']) == nup, (len(DB['updates']), nup))
    check('next meeting set from the file (third Wednesday)', DB['hub'].get('settings', {}).get('nextMeetingDate') == '2026-12-16', DB['hub'].get('settings'))
    check('own email and access kept after import', DB['roster']['TR'].get('email') == 'tony@cloudbase.org.nz' and DB['access']['tony@cloudbase.org.nz'].get('initials') == 'TR')
    snap = json.dumps({k: DB[k] for k in ('actions', 'updates', 'decisions')}, sort_keys=True)
    def strip_times(js): return re.sub(r'"(updated|updatedBy|at)": "[^"]*"', '', js)
    with t.expect_file_chooser() as fc: t.click('label:has(#impF)')
    fc.value.set_files(HUB); t.wait_for_timeout(600)
    check('importing the same file again changes nothing new', '0</b> new action' in t.inner_text('#shBody') or '<b>0</b> new' in t.inner_html('#shBody'), t.inner_text('#shBody')[:200])
    t.click('#impGo'); t.wait_for_timeout(2500)
    check('…no duplicates after a second import', len(DB['actions']) == na and len(DB['updates']) == nup and strip_times(json.dumps({k: DB[k] for k in ('actions', 'updates', 'decisions')}, sort_keys=True)) == strip_times(snap))
    # committee list: give Chris an email and committee access
    t.click('[data-tab=admin]'); t.wait_for_timeout(400)
    t.click('[data-person=CC]'); t.fill('#pE', 'chris@example.com'); t.click('#pA [data-acc=committee]'); t.click('#pSave'); t.wait_for_timeout(1500)
    # a second sign-in for the same person (e.g. a club address): link it instead of creating a duplicate
    DB['access']['pres@example.com'] = {'role': 'admin', 'sites': []}
    X = ctx(mock=True); x = hub(X, 'pres@example.com'); x.wait_for_timeout(800)
    check('unlinked sign-in lists the committee to choose from', 'Who are you?' in x.inner_text('#view') and x.locator('[data-me=TR]').count() == 1)
    x.click('#newMe'); x.wait_for_timeout(300); x.fill('#pI', 'TR'); x.fill('#pN', 'Tony Ross'); x.click('#pSave'); x.wait_for_timeout(300)
    check('…adding a duplicate explains what to do instead', 'tap your name' in x.inner_text('#pErr'))
    x.click('#pCancel'); x.wait_for_timeout(300)
    x.click('[data-me=TR]'); x.wait_for_timeout(1500)
    check('…tapping your name links the sign-in', DB['access']['pres@example.com'].get('initials') == 'TR' and DB['roster']['TR'].get('email') == 'tony@cloudbase.org.nz' and x.is_visible('.progress'))
    X.close()
    check('admin gives a committee member sign-in access', DB['access'].get('chris@example.com', {}).get('role') == 'committee' and DB['access']['chris@example.com'].get('initials') == 'CC')
    t.click('[data-person=EK]'); t.fill('#pE', 'eva@example.com'); t.click('#pA [data-acc=committee]'); t.click('#pSave'); t.wait_for_timeout(1500)
    t.click('[data-person=EK]'); t.fill('#pI', 'EK'); t.click('#pA [data-acc=committee]'); t.fill('#pE', 'bad email'); t.click('#pSave'); t.wait_for_timeout(300)
    check('bad email is caught', 'doesn’t look right' in t.inner_text('#pErr'))
    t.click('#pCancel'); t.wait_for_timeout(300)
    t.click('[data-person=CC]'); t.fill('#pI', 'TR'); t.click('#pSave'); t.wait_for_timeout(300)
    check('duplicate initials are caught', 'is already' in t.inner_text('#pErr'))
    t.click('#pCancel'); t.wait_for_timeout(300)
    # add an action between meetings
    t.click('#aAdd'); t.wait_for_timeout(300); t.click('#eSave'); t.wait_for_timeout(200)
    check('add action: needs wording', 'Say what needs doing' in t.inner_text('#eErr'))
    t.fill('#eText', 'Order new windsock for Te Arai'); t.click('#eSave'); t.wait_for_timeout(200)
    check('add action: needs an owner', 'Choose who owns it' in t.inner_text('#eErr'))
    t.click('.oc[data-oi=CC]'); t.fill('#eDue', '2026-12-10'); t.click('#eSave'); t.wait_for_timeout(1500)
    new_ids = [k for k in DB['actions'] if re.match(r'^A-\d{4}-5\d$', k)]
    check('new action numbered from 51 and owned by CC', len(new_ids) == 1 and DB['actions'][new_ids[0]]['owner'] == 'CC' and DB['actions'][new_ids[0]]['status'] == 'Open', new_ids)
    NEW = new_ids[0] if new_ids else ''
    t.click('[data-tab=admin]'); t.wait_for_timeout(300); t.click('#aMeet'); t.fill('#mL', 'meet.google.com/abc-defg-hij'); t.click('#mSave'); t.wait_for_timeout(1200)
    check('admin saves next meeting settings', DB['hub']['settings'].get('nextMeetingLink') == 'meet.google.com/abc-defg-hij' and DB['hub']['settings']['nextMeetingDate'] == '2026-12-16')
    t.screenshot(path=f'{OUT}/hub-admin-laptop.png', full_page=True)

    # ---- Chris on his phone
    P = ctx(phone=True, mock=True)
    c = hub(P, 'chris@example.com'); c.wait_for_timeout(800)
    mine_open = [a for a in DB['actions'].values() if a['status'] not in ('Done', 'Closed') and (re.match(r'^ *(all|committee)([^a-z].*)?$', a.get('owner', '').lower()) or 'CC' in re.split(r'[^A-Z]+', a.get('owner', '').upper()))]
    shown = c.evaluate("[...document.querySelectorAll('#view > .acard')].map(e=>e.dataset.open)")
    check('phone: My actions lists exactly Chris’s open actions', sorted(shown) == sorted(a['id'] for a in mine_open) and str(len(mine_open)) in c.inner_text('.progress'), (len(shown), len(mine_open)))
    check('phone: no Admin tab for committee', c.locator('[data-tab=admin]').count() == 0 and c.locator('[data-tab=mine]').count() == 1)
    check('phone: tabs are big (≥ 56 px tall)', c.evaluate("Math.min(...[...document.querySelectorAll('#tabs button')].map(b=>b.getBoundingClientRect().height))") >= 56)
    check('phone: no sideways scroll', c.evaluate('document.documentElement.scrollWidth <= innerWidth'))
    c.screenshot(path=f'{OUT}/hub-mine-phone.png', full_page=True)
    first = c.locator('#view .acard').first.get_attribute('data-open')
    c.locator('#view .acard').first.click(); c.wait_for_timeout(400)
    check('tapping an action opens the update sheet', sheet_open(c) and c.is_visible('#uSave'))
    check('phone: status buttons are big (≥ 56 px)', c.evaluate("Math.min(...[...document.querySelectorAll('.stbtn')].map(b=>b.getBoundingClientRect().height))") >= 56)
    c.screenshot(path=f'{OUT}/hub-update-phone.png')
    c.click('[data-st="In progress"]'); c.fill('#uNote', 'Quote requested from two suppliers'); c.click('#uSave'); c.wait_for_timeout(1500)
    uid = first + '__2026-12'
    check('owner update saved for the December meeting', DB['updates'].get(uid, {}).get('note') == 'Quote requested from two suppliers' and DB['updates'][uid].get('by') == 'CC' and DB['actions'][first]['status'] == 'In progress', DB['updates'].get(uid))
    check('…sheet closes and the card shows it is updated', not sheet_open(c) and 'Updated for December' in c.inner_text('#view'))
    c.locator('#view > .acard').nth(1).click(); c.wait_for_timeout(300)
    c.go_back(); c.wait_for_timeout(400)
    check('phone back button closes the pop-up and stays in the hub', 'committee.html' in c.url and not sheet_open(c) and c.is_visible('.progress'))
    # close one out: needs an outcome
    c.locator('.acard[data-open="%s"]' % NEW).first.click(); c.wait_for_timeout(400)
    c.click('[data-st=Done]'); c.fill('#uNote', 'Bought one'); c.fill('#uOut', ''); c.click('#uSave'); c.wait_for_timeout(300)
    check('closing without an outcome is stopped', 'Add the outcome' in c.inner_text('#uErr') and DB['actions'][NEW]['status'] == 'Open')
    c.fill('#uOut', 'Windsock bought and fitted 9 Dec'); c.click('#uSave'); c.wait_for_timeout(1500)
    check('closing with an outcome works', DB['actions'][NEW]['status'] == 'Done' and DB['actions'][NEW]['closeNote'] == 'Windsock bought and fitted 9 Dec')
    # someone else's action: view only
    c.click('[data-tab=all]'); c.wait_for_timeout(500)
    tr = next(k for k, a in DB['actions'].items() if a.get('owner') == 'TR' and a['status'] not in ('Done', 'Closed'))
    c.fill('#fQ', tr); c.wait_for_timeout(300); c.locator('.acard[data-open="%s"]' % tr).click(); c.wait_for_timeout(400)
    check('someone else’s action is view-only', sheet_open(c) and not c.is_visible('#uSave') and 'Only the owner' in c.inner_text('#shBody'))
    c.click('#shClose'); c.wait_for_timeout(300)
    # going round the app: the database still says no
    def try_ops(pg, ops): return pg.evaluate("ops => AHGPC.commit(ops).then(()=>'ok', e=>'refused')", ops)
    before = json.dumps(DB['actions'][tr])
    check('database refuses a committee member changing someone else’s action', try_ops(c, [{'coll': 'actions', 'id': tr, 'data': {'status': 'Closed', 'closeNote': 'x'}}]) == 'refused' and json.dumps(DB['actions'][tr]) == before)
    check('…or adding an update to it', try_ops(c, [{'coll': 'updates', 'id': tr + '__2026-12', 'data': {'a': tr, 'm': '2026-12', 'status': 'Done', 'note': 'x', 'byEmail': 'chris@example.com'}}]) == 'refused')
    check('…or rewording their own action', try_ops(c, [{'coll': 'actions', 'id': first, 'data': {'text': 'Something else'}}]) == 'refused')
    check('…or closing their own without an outcome', try_ops(c, [{'coll': 'actions', 'id': first, 'data': {'status': 'Closed', 'closeNote': ''}}]) == 'refused')
    check('…or pretending to be someone else', try_ops(c, [{'coll': 'updates', 'id': first + '__2026-12', 'data': {'a': first, 'm': '2026-12', 'status': 'Open', 'note': 'x', 'byEmail': 'tony@cloudbase.org.nz'}}]) == 'refused')
    check('…or making themselves an administrator', try_ops(c, [{'coll': 'access', 'id': 'chris@example.com', 'data': {'role': 'admin'}}]) == 'refused' and DB['access']['chris@example.com']['role'] == 'committee')
    check('…or changing the meeting settings', try_ops(c, [{'coll': 'hub', 'id': 'settings', 'data': {'nextMeetingDate': '2027-01-20'}}]) == 'refused')
    check('…or deleting an action', try_ops(c, [{'coll': 'actions', 'id': first, 'del': True}]) == 'refused' and first in DB['actions'])
    check('…and a refused batch changes nothing at all', try_ops(c, [{'coll': 'updates', 'id': first + '__2026-12', 'data': {'a': first, 'm': '2026-12', 'status': 'Blocked', 'note': 'half', 'byEmail': 'chris@example.com'}}, {'coll': 'actions', 'id': tr, 'data': {'status': 'Blocked'}}]) == 'refused' and DB['updates'][uid]['status'] == 'In progress')
    # no signal
    c.click('[data-tab=mine]'); c.wait_for_timeout(400)
    sec = next(a for a in c.evaluate("[...document.querySelectorAll('#view .acard')].map(e=>e.dataset.open)") if a not in (first, NEW))
    c.evaluate('window.__offline = true'); c.locator('.acard[data-open="%s"]' % sec).first.click(); c.wait_for_timeout(300)
    c.click('[data-st=Blocked]'); c.fill('#uNote', 'Waiting on council (typed at the hill, no signal)'); c.click('#uSave'); c.wait_for_timeout(800)
    check('no signal: told it is saved on the phone', 'Saved on this phone' in c.inner_text('#toast') and sec + '__2026-12' not in DB['updates'])
    c.evaluate('window.__goOnline()'); c.wait_for_timeout(1200)
    check('…and it reaches the club when the signal is back', DB['updates'].get(sec + '__2026-12', {}).get('status') == 'Blocked')
    # home page badge
    hp = page(P, '?as=chris@example.com'); hp.wait_for_timeout(1500); no_install(hp)
    cnt = hp.inner_text('#comBadge')
    check('home shows Chris how many actions still need an update', 'to update' in cnt or 'All your actions' in cnt, cnt)
    hp.screenshot(path=f'{OUT}/home-committee-phone.png', full_page=True)
    hp.click('#comTile'); hp.wait_for_timeout(1000)
    check('committee tile goes straight to My actions', 'committee.html' in hp.url and hp.is_visible('.progress'))
    check('committee hub has a big Back button', hp.is_visible('header [data-back]') and hp.evaluate("document.querySelector('header [data-back]').getBoundingClientRect().height") >= 44)
    hp.click('header [data-back]'); hp.wait_for_timeout(1200)
    check('…which returns to the home screen', hp.locator('.tile').count() == 7, hp.url)

    # ---- people who are not on the committee
    M = ctx(phone=True, mock=True)
    mm = hub(M, 'robbo@example.com')
    check('site monitor sees the committee lock, not the data', 'For the committee' in mm.inner_text('#view') and mm.locator('.acard').count() == 0)
    check('…and the database will not give them actions', mm.evaluate("fetch('/__db/actions',{headers:{'x-as':'robbo@example.com'}}).then(r=>r.status)") == 403)
    N2 = ctx(phone=True, mock=True)
    an = page(N2, 'committee.html?as='); an.wait_for_timeout(800)
    check('not signed in: big sign-in buttons', an.is_visible('#gIn') and an.is_visible('#linkBtn') and an.evaluate("document.getElementById('gIn').getBoundingClientRect().height") >= 56)
    an.click('#linkBtn'); an.wait_for_timeout(200)
    check('…email link asks for an address first', 'Type your email' in an.inner_text('#signMsg'))
    an.screenshot(path=f'{OUT}/hub-signin-phone.png')
    check('…and the database gives them nothing', an.evaluate("fetch('/__db/updates').then(r=>r.status)") == 403 and an.evaluate("fetch('/__db/notes').then(r=>r.status)") == 403)

    # ---- back to the administrator
    t.reload(); t.wait_for_timeout(1500)
    t.click('[data-tab=meet]'); t.wait_for_timeout(500)
    who = t.inner_text('table.who')
    check('Meetings: who has updated shows Chris', 'Chris' in who, who[:200])
    with t.expect_download() as d: t.click('#ics')
    ics = open(d.value.path()).read()
    check('Meetings: calendar file for the next meeting', 'DTSTART;TZID=Pacific/Auckland:20261216T190000' in ics and 'meet.google.com' in ics)
    t.click('[data-tab=admin]'); t.wait_for_timeout(300); t.click('#aNote'); t.wait_for_timeout(300)
    check('AI summary form carries the warning', 'AI makes mistakes' in t.inner_text('#shBody'))
    t.click('#nSave'); t.wait_for_timeout(200)
    check('AI summary: needs text', 'Paste the summary' in t.inner_text('#nErr'))
    t.select_option('#nM', '2026-11'); t.fill('#nText', 'Summary: the committee agreed to buy a windsock. Tony to email the ranger.'); t.click('#nSave'); t.wait_for_timeout(1200)
    check('AI summary saved as not checked', DB['notes'].get('2026-11', {}).get('checked') is False and DB['notes']['2026-11'].get('source') == 'AI summary')
    t.click('[data-tab=meet]'); t.wait_for_timeout(400)
    check('Meetings: summary shows “Not checked yet” and the warning', 'Not checked yet' in t.inner_text('#view') and 'AI makes mistakes' in t.inner_text('#view'))
    t.click('[data-note="2026-11"]'); t.wait_for_timeout(300); t.click('#nChk'); t.wait_for_timeout(1200)
    check('admin marks the summary as checked', DB['notes']['2026-11'].get('checked') is True and DB['notes']['2026-11'].get('checkedBy') == 'TR')
    c.click('[data-tab=meet]'); c.wait_for_timeout(1200)
    check('committee member sees the checked summary', 'Checked by TR' in c.inner_text('#view'))
    t.screenshot(path=f'{OUT}/hub-meetings-laptop.png', full_page=True)
    # private Site Monitor contacts file (made-up numbers)
    cf = os.path.join(OUT, 'contacts-test.json'); json.dump({'monitors': {'Glover Park': 'Scott Arrell 021 555 0001'}, 'packs': {'Te Arai Point': {'sm': 'Tony Seaman', 'sm_ph': '021 555 0002', 'con': [['Tony Seaman', '021 555 0002', '']]}}}, open(cf, 'w'))
    t.click('[data-tab=admin]'); t.wait_for_timeout(300)
    with t.expect_file_chooser() as fc: t.click('label:has(#conF)')
    fc.value.set_files(cf); t.wait_for_timeout(500)
    check('contacts file: preview before loading', 'Site Monitor phone numbers' in t.inner_text('#shBody'))
    t.click('#cGo'); t.wait_for_timeout(1500)
    check('contacts file loaded for the team only', '021 555 0001' in DB['packs'].get('_contacts', {}).get('pack', '') and '021 555 0002' in DB['packs'].get('te-arai-point', {}).get('pack', ''))
    # Meeting Hub file round trip
    t.click('[data-tab=admin]'); t.wait_for_timeout(300)
    with t.expect_download() as d:
        with t.expect_file_chooser() as fc: t.click('label:has(#mrgF)')
        fc.value.set_files(HUB)
    merged = json.load(open(d.value.path()))
    ma = {a['id']: a for a in merged['actions']}
    check('meeting file gets the app’s updates written in', any(u['m'] == '2026-12' and u['note'] == 'Quote requested from two suppliers' for u in ma[first]['updates']) and ma[first]['status'] == 'In progress')
    check('…and actions added in the app', NEW in ma and ma[NEW]['status'] == 'Done' and ma[NEW]['closeNote'].startswith('Windsock'))
    check('…without losing anything that was in the file', all(k in merged for k in hubfile) and len(merged['actions']) == na + 1 and merged['sections'] == hubfile['sections'])
    t.click('#okM'); t.wait_for_timeout(300)
    with t.expect_download() as d: t.click('#xlsx')
    xl = d.value.path(); import zipfile
    check('action tracker downloads as Excel', zipfile.is_zipfile(xl) and 'xl/worksheets/sheet1.xml' in zipfile.ZipFile(xl).namelist())
    with t.expect_download() as d: t.click('#bak')
    bak = json.load(open(d.value.path()))
    check('full backup holds everything', bak['schema'] == 'ahgpc-club-app-backup/1' and len(bak['actions']) == len(DB['actions']) and len(bak['updates']) == len(DB['updates']) and len(bak['notes']) == 1)
    bpath = d.value.path()
    # delete an action (two taps), then restore it from the backup
    t.click('[data-tab=all]'); t.wait_for_timeout(300); t.fill('#fQ', NEW); t.wait_for_timeout(200); t.click('#fQ'); t.locator('[data-show=all]').click(); t.wait_for_timeout(300)
    t.fill('#fQ', NEW); t.wait_for_timeout(300); t.locator('.acard[data-open="%s"]' % NEW).click(); t.wait_for_timeout(300)
    t.click('#delA'); t.wait_for_timeout(200)
    check('delete asks for a second tap', NEW in DB['actions'] and 'Tap again' in t.inner_text('#delA'))
    t.click('#delA'); t.wait_for_timeout(1200)
    check('…then deletes the action and its updates', NEW not in DB['actions'] and not any(k.startswith(NEW + '__') for k in DB['updates']))
    t.click('[data-tab=admin]'); t.wait_for_timeout(300)
    with t.expect_file_chooser() as fc: t.click('label:has(#resF)')
    fc.value.set_files(bpath); t.wait_for_timeout(500); t.click('#rGo'); t.wait_for_timeout(2500)
    check('restore from backup brings it back', NEW in DB['actions'] and DB['actions'][NEW]['status'] == 'Done' and DB['notes'].get('2026-11', {}).get('checked') is True)
    check('activity log records changes', len(DB['log']) >= 8 and any('Restored' in l['what'] for l in DB['log'].values()))
    # every button on every tab, on both screens, without a script error
    for pg in (t, c):
        for tab in ('mine', 'all', 'meet', 'admin'):
            if pg.locator('[data-tab=%s]' % tab).count(): pg.click('[data-tab=%s]' % tab); pg.wait_for_timeout(250)
        for k in ('open', 'todo', 'overdue', 'closed', 'all'):
            pg.click('[data-tab=all]'); pg.wait_for_timeout(150); pg.click('[data-show=%s]' % k); pg.wait_for_timeout(150)
        pg.click('#acct'); pg.wait_for_timeout(200); pg.click('#shClose'); pg.wait_for_timeout(200)
    check('no script errors in the committee hub', not (t._errs + c._errs + mm._errs + an._errs), (t._errs + c._errs)[:3])
    c.click('[data-tab=all]'); c.wait_for_timeout(300); c.screenshot(path=f'{OUT}/hub-all-phone.png', full_page=True)
    c.click('[data-tab=meet]'); c.wait_for_timeout(300); c.screenshot(path=f'{OUT}/hub-meet-phone.png', full_page=True)
    b.close()
print('\n%d of %d passed' % (sum(ok for _, ok in RESULTS), len(RESULTS)))
sys.exit(0 if all(ok for _, ok in RESULTS) else 1)
