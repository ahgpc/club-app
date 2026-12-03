# AHGPC Club App — administrator's guide

**App:** https://ahgpc.github.io/club-app/ · **Committee hub:** https://ahgpc.github.io/club-app/committee.html
**Owned by the club:** GitHub organisation `ahgpc`; Firebase project `ahgpc-club-app` (Spark, free).

## Roles
| Role | Can |
|---|---|
| Not signed in | Use the map, site plans and site pack templates (no contact details). |
| Site Monitor | Change the plans and packs for their own sites; see contact details and the people list. |
| Committee | Change every site; update **their own** actions in the committee hub; read the meeting record. |
| Administrator (President, Secretary) | Everything, including adding and editing actions, people, meeting settings, AI summaries, import/export. |

Committee members are matched to actions by **initials** (TR, CC, …). An action owned by "All" or "Committee" belongs to everyone.

## Adding a committee member (Committee hub › Admin › Committee members)
1. Tap the person (or **＋ Add a person**).
2. Enter initials, name, position and **the email address they sign in with** (Google account or any email — they can use an emailed sign-in link).
3. Choose **Committee** (or **Administrator**) and Save. They can sign in straight away.

Site Monitors are added on the app's home page (Access & roles), with the sites they look after.

## Each meeting cycle
1. **After the minutes:** Admin › **Bring in a meeting file** › choose that month's `AHGPC_Meeting_YYYY-MM.json` from the laptop Meeting Hub. The app shows what will change before anything is saved. New actions, wording, decisions, further-discussion items, incidents and the next meeting date come in; updates made in the app since are kept.
2. **Between meetings:** committee members update their actions on their phones (My actions). Reminder emails go out 7 and 2 days before the meeting; the "not yet updated" list goes to the President and Secretary on the last day. Meetings › *Updates for …* shows who has updated.
3. **Before the meeting:** Admin › **Put app updates into a meeting file** › choose the new month's meeting file. A copy with every update written in downloads; put it in the month folder (replacing the old one) and open it in the Meeting Hub.
4. **AI summaries:** Admin › **Add an AI summary** to share the summary of the meeting recording with the committee. AI makes mistakes — it shows as *Not checked yet* until an administrator has checked it against the recording and taps **I've checked it**. The approved minutes remain the official record.

Back up regularly: Admin › **Full backup** (keep the file in the club Drive). **Restore from a backup** puts everything in a backup back.

## Reminder emails (once)
Follow the steps at the top of `apps-script/Reminders.gs`, signed in as a club account that is an Owner of the Firebase project.

## Firebase console
* Authentication › Sign-in method: Google, Email link — enabled. Settings › Authorised domains: `ahgpc.github.io`.
* Firestore (australia-southeast1) › Rules: paste `firestore.rules` and Publish after any change.
* Project settings › Users and permissions: keep at least two club accounts as Owners (president@, secretary@, ahgpc@).

## Changing the app
Edit the files on GitHub (or a clone), then **change `VERSION` in `sw.js`** so phones pick up the new copy. Run `python3 test/run_tests.py` before publishing big changes.
