# Site Tracker — companion PWA (v1 prototype)

The online companion to the Injection Site Tracker fridge card. Same eight
zones, same clockwise rotation (abdomen 1–4, thighs 5–8), so the phone and the
card never disagree. It is a **memory aid only** — no dose fields, no dose
calculation, no medical advice, no treatment claims.

Plain static files: HTML/CSS/JS, no framework, no build step. Everything is
stored on the user's device; there is no server and nothing is uploaded.

## Files

| File | What it is |
|---|---|
| `index.html` | The whole app: home/map, history, settings, log sheet |
| `styles.css` | Sage palette matched to the card (#829276 family) |
| `app.js` | Rotation logic, IndexedDB store (localStorage fallback), UI |
| `sw.js` | Service worker — caches the app shell for offline use |
| `manifest.webmanifest` | Install metadata (name placeholder "Site Tracker") |
| `icons/` | Generated app icons (sage rounded square, white marker ring) |

## Run it locally for testing

From this folder:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in a browser (or on a phone on the same
network, using the computer's LAN address). `localhost` counts as a secure
context, so the service worker and install features work there. On a real
deployment, HTTPS is required — any static host with HTTPS will do
(GitHub Pages, Cloudflare Pages, etc.). Running cost is ~$0.

## How the offline install works

1. **First load (online):** the page loads and the service worker registers,
   caching every app file under a versioned cache name (`site-tracker-v1`).
2. **Install:** Android Chrome offers an install prompt (also in Settings);
   iOS uses Share → Add to Home Screen. The manifest gives it the sage theme
   colour, standalone display and home-screen icons.
3. **After that, it works fully offline** — in airplane mode the service
   worker serves the app from cache, and logging works because the data never
   leaves the device (IndexedDB; localStorage fallback if IndexedDB is
   unavailable).
4. **Updates:** bump `CACHE_VERSION` in `sw.js` when any file changes; the new
   worker swaps the cache on next open.

One honest limit: iOS can evict a web app's data if it goes unused for a long
stretch. The app says so and points users to Export (Settings → CSV/JSON) —
and the fridge card remains the permanent record.

## What v1 deliberately leaves out

- **No push reminders.** iOS only allows web push for *installed* PWAs on
  iOS 16.4+, and permission/UX handling deserves its own pass. Planned for v2
  as a user-set reminder only (their days, their time, generic text — no
  medication name on the lock screen).
- **Back zones 9–16** — only if the two-sided card ships.
- **Domain + QR code** — when the product domain is chosen, the insert card's
  QR should point at a URL on our own domain so the printed code keeps working
  if hosting ever moves. Scan-test the printed proof at final size.
- Accounts/cloud sync, PDF report export, weight log, French string table —
  all v2 candidates per the build spec in `../companion-app-study.md`.

## Wording discipline (do not weaken in edits)

Safe language only: "track your rotation," "remember your last site."
Never: dose recommendations, "prevents lipohypertrophy," "improves
absorption," or any other treatment claim. The footer disclaimer stays:
*"A memory aid to help you track your injection-site rotation. Not a medical
device."*
