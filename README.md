# InBit

**Open it:** https://kushalb420.github.io/InBit/ (Android APK and iPhone instructions are on the first screen).

Make every bit count. A planner that fits a student's tasks into the free time between classes.

## Run it

```
npm install
npm run dev      # http://localhost:5173
npm test         # scheduling and reward rules
npm run build    # type-check and production build into dist/
```

In development, `?at=10:15` and `?on=2026-12-02` preview another time or date.

## How planning works (`src/lib/scheduler.ts`)

1. Each day starts as your waking window, which may run past midnight up to when the next day starts; until it ends, the small hours still count as that day. Classes and blocked time (plus a buffer), logged sessions, breakfast, lunch and dinner are cut out.
2. The remaining gaps are walked in time order. Each position goes to the highest-scoring task that fits: deadline closeness, priority, preferred time of day, routines.
3. Long tasks are split into sessions and spread across days. A repeating activity marked as splittable can fill several gaps on its day. Every session is followed by a short break (15 minutes), and after about two hours of work by a long one (30 minutes); both are adjustable in Settings. Nothing is placed after its deadline; work that cannot fit is flagged.
4. The plan rebuilds after every change, or when you press "Replan from now".

**Buffers** (`src/lib/buffers.ts`). With "Adjust buffers for me" on, the time kept after a class grows after long runs of classes and shrinks when it would swallow a gap that could hold a session. After five timed sessions started within 45 minutes of a class, the median delay (5 to 30 minutes) replaces your setting for the time after class. Time before a class is not learned.

It is a rule-based greedy planner, not an AI model, and it does not search for a mathematically optimal schedule.

## Rewards (`src/lib/rewards.ts`)

Points, levels, streaks, quests and stickers are derived from the session log, so undo takes them back too. Treats are prizes you define and buy with points.

## Timetable import (`src/lib/readFile.ts`, `src/lib/timetable.ts`)

On the Week screen, import screenshots or PDFs, several at once if you like (for example one per day from a college app; the highlighted day tab is read, and you can change it). Days you do not provide stay empty, you can add or remove days before saving, and only a day and a time are needed: name and room are optional. Text is read in the browser (pdf.js for PDFs, Tesseract for pictures and scans), so the file is not uploaded. It understands days across the top, days down the side, and plain lists. You review every class before it is added.

Pasted text (`src/lib/pasted.ts`) may be a registration page, the portal’s timetable cells, a copied table, or lines such as “Monday 9-10 Maths”. Missing names, rooms or days are left for you to fill in on the review screen; it only refuses when no class can be made out.

For VIT-style slot timetables, give it the registered course list (screenshot, PDF or pasted page text). `src/lib/ffcs.ts` holds the Monday to Friday slot grid and turns slots such as `C2+TC2` or `L9+L10` into class times with venues. If your college changes the grid, update it there.

A picture can still drop a venue; the review screen shows the gap so you can type it. Pasted text is the more exact route.

Merged cells, handwriting, rotated photos and non-English text are likely to be read wrongly. Only the first 4 PDF pages are read.

## Moving a session

Drag the handle on any planned session (or tap it) and a tray lists the gaps on that day that can hold it. Drop it on a time. A session you place is pinned (as are that task's other sessions that day, where they already were) and the rest of the plan flows around it, until you log it, push it back, or choose "Let InBit pick the time". Moving applies to that day only, so a repeating activity keeps its usual planning on other days.

## Accounts, friends and sharing (Firebase)

The first screen offers Google sign-in, sign up and sign in by email, or carrying on without an account. Accounts and friends live in a free Firebase project (Authentication and Firestore); the planner itself stays on the device.

Friends add each other by username and accept requests. For each friend separately you choose whether they see your timetable (on by default) and your gap plans (off by default). `firestore.rules` enforces this, and your app uploads nothing that no friend is allowed to see. A friend sees your plan as of the last time your app was open.

- Code: `src/lib/firebase.ts` (sign-in), `src/lib/cloud.ts` (friends), `firestore.rules` (privacy).
- The web keys in `firebase.ts` identify the project and are not secrets.
- The rules are not deployed automatically. After changing `firestore.rules`, paste it into the Firebase console under Firestore → Rules and publish.
- `rules/friends.test.ts` checks the code and rules together on Firebase's emulators in the publishing workflow. To run it yourself you need Java: `npx firebase-tools emulators:exec --only auth,firestore --project demo-inbit "npx vitest run rules"`.
- Google sign-in uses a pop-up in browsers. The iPhone and iPad Home Screen app goes to Google and back in the same window instead (`src/lib/googleRedirect.ts`), which needs the site address listed as a redirect URI on the web client in Google Cloud. The Android app opens the phone's browser for Google; Google returns to the website, which hands the token back through an `inbit://` link addressed to InBit only.

## Free hosting and installing

Pushing to `main` publishes the app to GitHub Pages (`.github/workflows/pages.yml`). Turn it on once under the repository's **Settings → Pages → Source: GitHub Actions**.

Open the published address on a phone and choose "Install app" (Android) or "Add to Home Screen" (iPhone). It gets its own icon, opens full screen and works offline. The text-reading files for timetable import are saved the first time you use them.

### Android APK

The same workflow builds an Android app (Capacitor, `android/`) and publishes it at `InBit.apk` beside the site. Android 8 or newer. To keep it small it leaves out the picture reader, which it fetches from the site, so importing a timetable from a picture needs the internet in the app. It is signed with a debug key held in the workflow cache, which `keep-signing-key.yml` reads every few days so that it is not dropped. If the key is ever lost, the old app must be uninstalled before a newer one installs, which erases its data.

**Updates.** Each push to `main` also publishes `app/bundle.zip` and `app/update.json`. An installed app checks when opened or brought back, downloads a newer build, and switches to it at the next start or when you tap "Restart". The planner is kept, and a build that fails to start is rolled back. Changes to plugins or `android/` cannot arrive this way: raise `versionName` in `android/app/build.gradle` and installed apps ask for the new APK. The workflow checks on an emulator that an older app updates itself.

There is no iOS app. Building one needs a Mac and a paid Apple Developer account, so on iPhone use "Add to Home Screen".

## Authors

- [kushalb420](https://github.com/kushalb420)
- [Vathsin09](https://github.com/Vathsin09)

## Limits

- Your own data lives in this browser's `localStorage`. Accounts are only for friends; there is no sync or backup.
- Accounts cannot yet be deleted from inside the app; the project owner can do it in the Firebase console.
- No notifications.
- Sessions are on the honour system.
