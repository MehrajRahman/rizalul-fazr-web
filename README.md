# Rizalul Fajr — web app

The same app as the Android version, running in the browser, so iPhone users can use it from Safari
(and add it to the Home Screen). It uses the **same Supabase database and the same accounts**. All the
security rules live in the database, so the web app has exactly the same rights as the phone app.

Everything works the same as on Android, **except the Fajr alarm** (browsers cannot ring an alarm
reliably, especially on iPhone). The prayer-times screen tells iPhone users to set a normal alarm instead.

| Included | Notes |
|---|---|
| Sign in / sign up, English + Bangla | Language switch on the sign-in screen and in Profile |
| Home, Rizalul Fajr dashboard, leaderboard, family-code status | |
| Programs, registration, attendance marking, notices, learning, quizzes | |
| Prayer times (Karachi method, Hanafi Asr) | City list or "use my location" |
| Quran reader + reading tracker | Arabic text works offline; translations download once per page |
| Organizer tools: register participant, members, attendance sheet, challenges, prize list, units, access & roles, activity log | Same access levels as Android |
| **Face registration and live face attendance** | Runs fully in the browser; no photos are uploaded, except a tiny one for marks made by hand (deleted after 24 hours) |

## Run it on your computer

```bash
npm install
npm run dev        # http://localhost:5173
```

`.env` (not committed) holds the same Supabase URL and anon key as the Android `local.properties`:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_KEY=your-anon-key
```

`npm run build` creates `dist/` — a plain static website (about 48 MB, mostly the face and Quran files,
which are only downloaded when needed and then kept by the browser).

Text comes from the Android app's `strings.xml` files (`npm run strings`, also run by `npm run build`).
Web-only text is in `src/i18n/web.ts`.

## Put it online

Any static host works (the app uses `#/` links, so no server rules are needed). It **must be https** —
browsers only allow the camera on https.

- **Cloudflare Pages / Netlify / Vercel**: connect the folder or repository, build command `npm run build`,
  output folder `dist`, and add the two `VITE_SUPABASE_*` values as environment variables.
- Or upload the contents of `dist/` to any web host.

Then in **Supabase → Authentication → URL Configuration**:
- add the web address (e.g. `https://rizalulfajr.pages.dev`) to **Redirect URLs**, so the sign-up
  confirmation email links back to the web app.

## Using it on an iPhone

1. Open the link in **Safari**.
2. Tap **Share → Add to Home Screen**. It then opens full-screen like an app, with its own icon.
3. The first time a face screen is opened, Safari asks for the camera — tap **Allow**.
   If it was refused: **aA → Website Settings → Camera → Allow**.

The first face screen downloads the face engine (~35 MB) once; after that it starts quickly.

## Face recognition — same codes as the phone app

The web app uses the same MobileFaceNet model and the same steps as the Android app
(eye alignment → 112×112 crop → contrast stretch → normal + mirrored → normalised 192 numbers), so faces
registered on Android are recognised on the web and the other way round. The output was checked against
the reference implementation (identical numbers).

The only difference is the face/eye finder: Android uses Google ML Kit, the web uses MediaPipe. Both give
the eye centres, so the codes should agree closely — but **please test once before the campaign**:
register one person on Android, then open *Face attendance* on an iPhone (web) and check they are
recognised (and the other way round). If the match is weak, tell the developer.

## Developer tests (not part of the build)

- `tests/smoke.html` — opens every screen as a fake super admin (no sign-in; data calls fail, but every
  screen must render without crashing).
- `tests/camera.html` — the guided face capture on its own.
- `tests/leaderboard.html` — the leaderboard with made-up rows (`?lang=bn` for Bangla, `?me=0` without “you”).
- `tests/photos.html?case=good|one|pair|mixed` — the check that finds odd registration photos (results in the page title).
- `tests/face-test.html` — compares the face numbers with a reference file (`tests/fixtures`, not committed).
