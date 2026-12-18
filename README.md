# Revival Material Loadout

Field app for Revival Concrete Coatings crews: load the trailer, record who is on the job, return materials, and sign off.
Copy of the PFC material tracker, set up for Revival's systems (polyurea base, MVB 3-coat, 1150FC, full polyaspartic,
High-Wear Urethane, grind & clear) and Revival's flake colors.

- `src/App.jsx` — the app (Netlify, Vite + React). Coverage rates come from the Revival pricing model (Job Cost tab, columns Y–AA).
- `netlify/functions/material-api.js` — passes requests to the Apps Script web app (env vars `APPS_SCRIPT_URL`, `APPS_SCRIPT_TOKEN`).
- `apps-script/Code.gs` — backend in the "Revival Material Tracker" Google Sheet: Crew Entries, **Crew Days** (one row per person per job per day, used for job labor), Crew Roster (names as in Gusto), Waste Report. No inventory here: counts and ordering live in the 2026 Flake & Chemical Sheet DSM.
- Jobs come from the Revival Crew Schedule (Schedule Log); the Job ID is the DripJobs project ID.

## Liquids in pounds (from Monday, Jan 4, 2027)

- `src/pounds.js` — densities (lb/gal at 68F from the Simiron SDS files), the items weighed in pounds (each kit part and each
  base color is its own item; 1100SL Clear, Light Gray and Haze Gray are separate), sealed container sizes, and the switch date.
- Before Jan 4 the live app stays in gallons. Deploy previews and branch deploys (any URL with `--`), or `?test=1`, run the
  **test version**: pounds, with loadouts and returns kept on the phone only. Nothing is written to the sheet.
- Load-out and return: count sealed containers (label size x density, never weighed) and weigh an opened container
  (tare with an empty pail of the same size). A container opened before launch is ticked "first weigh" the first time it goes
  out, and that weight goes into inventory.
- Backend (`apps-script/Code.gs`): after pasting, run `setupPounds()` once. It adds the **Densities** tab (the app reads
  column C; Luke's weighed gallons go in column D), the **Liquid Inventory (lb)** tab (type sealed gallons on hand at launch
  in column E), the new Crew Entries columns, a Unit column on the Waste Report, and a 6 AM inventory refresh.
- Waste report: pounds and gallons are kept apart; waste within 2 lb is ON TARGET.
