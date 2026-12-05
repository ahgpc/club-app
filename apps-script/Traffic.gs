/**
 * AHGPC Club App — live air traffic relay.
 * The free aircraft feeds don't let web pages read them directly, so the flying sites map asks this script instead.
 * It combines ADS-B (adsb.fi, then adsb.lol) with FLARM / OGN (live.glidernet.org) around Auckland and keeps the
 * answer for 15 seconds, so many pilots watching the map count as one request to the feeds.
 * Public aircraft positions only — nothing about members. Deployed as a web app: Execute as me, access: Anyone.
 */
function doGet(e) {
  var cache = CacheService.getScriptCache();
  var body = cache.get('traffic2');
  if (!body) {
    var ac = [], src = '', ok = false, H = { muteHttpExceptions: true, headers: { 'User-Agent': 'AHGPC Club App (cloudbase.org.nz)' } };
    var feeds = [['adsb.fi', 'https://opendata.adsb.fi/api/v2/lat/-36.85/lon/174.80/dist/150'], ['adsb.lol', 'https://api.adsb.lol/v2/point/-36.85/174.80/150']];
    for (var i = 0; i < feeds.length && !ok; i++) {
      try {
        var r = UrlFetchApp.fetch(feeds[i][1], H);
        if (r.getResponseCode() === 200) { var d = JSON.parse(r.getContentText()); ac = d.ac || d.aircraft || []; src = feeds[i][0]; ok = true; }
      } catch (err) {}
    }
    // FLARM / OGN: lat,lon,cn,reg,alt m,time,age s,track,speed km/h,vario m/s,type,receiver,icao hex,id
    var flarm = null;
    try {
      var o = UrlFetchApp.fetch('https://live.glidernet.org/lxml.php?a=0&b=-35.5&c=-38.5&d=176.5&e=173.0', H);
      if (o.getResponseCode() === 200) {
        flarm = 0; ok = true;
        var have = {}; ac.forEach(function (a) { if (a.hex) have[String(a.hex).toLowerCase()] = 1; });
        var re = /<m a="([^"]*)"/g, m;
        var CAT = { 1: 'B1', 2: 'A1', 3: 'A7', 6: 'B4', 7: 'B4', 8: 'A1', 9: 'A3' };
        while ((m = re.exec(o.getContentText()))) {
          var f = m[1].split(','); if (f.length < 12) continue;
          var age = +f[6]; if (age > 300) continue;                       // drop anything not heard for 5 minutes
          var hex = String(f[12] || '').toLowerCase(); if (hex && hex !== '0' && have[hex]) continue;   // already on ADS-B
          ac.push({ hex: 'ogn-' + (f[13] || f[3]), lat: +f[0], lon: +f[1], flight: (f[3] && f[3].charAt(0) !== '_' ? f[3] : f[2]) || '', alt_baro: Math.round(+f[4] * 3.28084),
            gs: Math.round(+f[8] / 1.852), track: +f[7], baro_rate: Math.round(+f[9] * 196.85), category: CAT[f[10]] || '', src: 'ogn', age: age, ogn_type: +f[10] });
          flarm++;
        }
      }
    } catch (err2) {}
    if (ok) { body = JSON.stringify({ ac: ac, now: Date.now(), src: src, flarm: flarm }); try { cache.put('traffic2', body, 15); } catch (big) {} }
  }
  return ContentService.createTextOutput(body || JSON.stringify({ ac: [], now: Date.now(), error: 'feeds unavailable' }))
    .setMimeType(ContentService.MimeType.JSON);
}
