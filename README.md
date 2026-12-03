# AHGPC Club App

The Auckland Hang Gliding & Paragliding Club's app: **https://ahgpc.github.io/club-app/**

| Section | Who | What |
|---|---|---|
| Flying sites map | Everyone | Every club site, wind filter, airspace (including restricted areas), thermal hotspots, live traffic. Maps can be saved for use with no signal. |
| Site maintenance | Everyone; Site Monitors and committee to save for the team | Site plans, the complete site pack (Site Annex, SM-01 to SM-05, quick reference card), who is coming and their tool competency. |
| Committee hub | Committee | *My actions* (update status and a note per action before each meeting), *All actions*, *Meetings* (next meeting, who has updated, AI summaries, decisions, further discussion, safety incidents), *Admin* (President / Secretary). |

It is a static web app (GitHub Pages) with the club's Firebase project **ahgpc-club-app** for sign-in and shared data. It installs on a phone from the browser (Add to Home Screen) and works with no signal; changes made offline are sent when there is signal again.

* `firestore.rules` — who can read and change what. Publish it in the Firebase console (Firestore › Rules) after any change.
* `js/firebase-config.js` — the Firebase web settings (public by design; access is controlled by the rules).
* `apps-script/` — the reminder emails before each meeting (see SETUP.md).
* `test/run_tests.py` — automated tests (`python3 test/run_tests.py`; needs Playwright). They use a stand-in database that applies the same rules.

Nothing personal is kept in this repository: Site Monitor phone numbers, the people list, site pack contacts and all committee data live in the club database and are only readable by signed-in Site Monitors / committee. See **SETUP.md** for the administrator's guide.
