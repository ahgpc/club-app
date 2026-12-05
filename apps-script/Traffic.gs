/**
 * AHGPC Club App — live air traffic relay.
 * The free aircraft feeds (adsb.fi, adsb.lol) don't let web pages read them directly, so the flying sites map asks
 * this script instead. It fetches aircraft around Auckland and keeps the answer for 15 seconds, so many pilots
 * watching the map count as one request to the feed. Public aircraft positions only — nothing about members.
 * Deployed as a web app: Execute as me, Who has access: Anyone.
 */
function doGet(e) {
  var cache = CacheService.getScriptCache();
  var body = cache.get('traffic');
  if (!body) {
    var feeds = [
      'https://opendata.adsb.fi/api/v2/lat/-36.85/lon/174.80/dist/150',
      'https://api.adsb.lol/v2/point/-36.85/174.80/150'
    ];
    for (var i = 0; i < feeds.length && !body; i++) {
      try {
        var r = UrlFetchApp.fetch(feeds[i], { muteHttpExceptions: true, headers: { 'User-Agent': 'AHGPC Club App (cloudbase.org.nz)' } });
        if (r.getResponseCode() === 200) {
          var d = JSON.parse(r.getContentText());
          var ac = d.ac || d.aircraft || [];
          body = JSON.stringify({ ac: ac, now: Date.now(), src: i === 0 ? 'adsb.fi' : 'adsb.lol' });
        }
      } catch (err) {}
    }
    if (body) cache.put('traffic', body, 15);
  }
  return ContentService.createTextOutput(body || JSON.stringify({ ac: [], now: Date.now(), error: 'feeds unavailable' }))
    .setMimeType(ContentService.MimeType.JSON);
}
