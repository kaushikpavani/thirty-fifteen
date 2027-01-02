# Let Your Chat App Handle Your Ride Accounts — UX & Engineering Spec

## 1. Purpose & Big Picture

Riders want their AI assistant to handle the tedious parts of cycling automatically: pulling finished rides from Strava or Garmin Connect, pushing weekend routes straight to their Garmin head unit via Ride with GPS, and signing up for local club or Cascade rides. What they do **not** want is to paste passwords into chat, hand third-party tokens to another backend, or get nagged on a schedule to re-authenticate.

Pedal Crew solves this by keeping a strict boundary: **your chat app holds your browser sessions and secure vault logins; Pedal Crew stores only lightweight status flags** (`ready`, `needs_signin`, `not_used`, `not_set_up`, plus which services are linked together, such as `ride_with_gps` linked to `garmin_connect`).

---

## 2. Where It Appears & What Services It Lists

### Entry Points
1. **On the “All set” card** (`ui://pedalcrew/onboarding-done`): a clear, warm action button — **“Let my chat app handle my ride accounts”** — right alongside the existing setup actions.
2. **Just-in-time on any automation step** (ride pull, Send route to Garmin, or event registration) when a required service is `not_set_up` or `needs_signin`.
3. **On demand in chat**: e.g. *“Set up my ride accounts so you can handle Strava, Garmin, Ride with GPS, and Cascade for me.”*

### Services Shown on the Card (`ui://pedalcrew/account-setup`)
Each service row displays its **name**, **what it automates** (ride pulls, routes to Garmin, event sign-ups), and a **status pill** (`Ready`, `Not set up`, `Needs sign-in again`, or `Not used`):
- **Strava** — *Ride pulls* (default selected if the rider has Strava activities or no specific device preference yet)
- **Garmin Connect** — *Ride pulls · Routes to Garmin* (default selected when the rider’s gear/history indicates a Garmin device or power/bike computer)
- **Ride with GPS** — *Routes to Garmin* (default selected for road/gravel/organized riders so one-click Send to Garmin works)
- **Rider’s Club Sites (just-in-time, never hardcoded):** Up front, the card lists **only** the three universal accounts (Strava, Garmin Connect, Ride with GPS). Club sites appear dynamically **only** when the rider has a membership (`add_club` / *"I ride with…"*) or has picked one of that club’s rides, sourced from the shared per-area `local_clubs` directory (multiple clubs supported; e.g. Cascade is simply a Seattle-area directory entry). Club sign-in is **just-in-time**: never asked up front — only when registering for a ride actually requires an account, because many club rides need no login.

The rider checks/unchecks which services they want automated and taps **“Set up selected accounts”** (or **“Skip for now”**).

---

## 3. One-Time Sign-In, Linking & Verification Flow (Host Instructions)

When the rider chooses services, the host assistant follows explicit instructions from `get_account_setup`:
1. **Sign in once in your own browser** using your own secure login form or credential vault. **Never ask for passwords in chat text. Pedal Crew never receives credentials, usernames, emails, or tokens from these sites.**
2. **Complete one-time linking that unlocks one-click automation:**
   - **Ride with GPS → Settings → Connected Services → link Garmin Connect** (enables one-click *Send to Garmin* from any RWGPS route page).
   - **Optional:** **Garmin Connect → Connected Apps → Strava** auto-upload if the rider uses both and it isn’t already enabled.
3. **Verify each service with a harmless read-only check:**
   - **Strava:** dashboard loads with the athlete’s name visible.
   - **Garmin Connect:** activities list page loads.
   - **Ride with GPS:** a route page shows **“Send to Garmin”** available.
   - **Club site (e.g. Cascade):** account/profile page loads signed in.
4. **Report status back to Pedal Crew** via `report_account_status({ service, status: 'ready' | 'needs_signin' | 'not_used', linked_to?: [...], checked_at })`.

---

## 4. Re-Auth Only on Failure (Zero Scheduled Nagging)

- Every routine prompt (**Evening ride check & pre-ride brief**, **Morning brief**, **Send route to Garmin**, **Event registration**) follows one rule:
  - **If an automation step fails because a session expired:** call `report_account_status({ service, status: 'needs_signin' })`, ask the rider **once** to sign in again right then via the secure login flow, retry the step, and then call `report_account_status({ service, status: 'ready' })`.
  - **Never nag on a schedule** when sessions are working.
- **Daily brief (`get_today_brief`):** shows **at most one quiet single-line note** only when a service the rider actively uses for automation is in `needs_signin` (e.g. *“Garmin Connect needs a quick sign-in again before your next route push.”*). Silent otherwise.

---

## 5. Automatic Path Selection

Pedal Crew uses saved account statuses to pick the cleanest automation path automatically:
- **Send route to Garmin (`get_ride_brief` / `update_ride_details`):**
  1. If `ride_with_gps` is `ready` AND `linked_to` includes `garmin_connect` (and a `route_url` exists) → open `route_url` on `ridewithgps.com` and click **Send to Garmin**.
  2. Else if `garmin_connect` is `ready` → download GPX (RWGPS export or Pedal Crew’s signed GPX) and import into **Garmin Connect → Courses**.
  3. Else → offer `get_account_setup` so the rider can enable RWGPS or Garmin Connect once.
- **Ride pulls (`get_sync_status` / evening & morning routines):**
  1. If `strava` is `ready` → pull from **Strava** first (Garmin Connect fallback).
  2. Else if `garmin_connect` is `ready` → pull from **Garmin Connect**.
  3. Else → default to Strava (Garmin Connect fallback) and suggest `get_account_setup` if neither is ready.

---

## 6. Technical Reference

### Database Table (`supabase/migrations/20270101220000_ride_account_statuses.sql`)
- `public.ride_account_statuses`: `id`, `user_id`, `service`, `service_label`, `service_url`, `capabilities text[]`, `status ('ready' | 'needs_signin' | 'not_used' | 'not_set_up')`, `linked_to text[]`, `checked_at`, `updated_at`. Unique on `(user_id, service)`.
- **Zero credentials stored.** Covered by `ENABLE + FORCE ROW LEVEL SECURITY`, `USER_OWNED_TABLES`, `export_my_data`, `delete_user_cloud_data`, and `tests/dataRightsCoverage.test.ts`.

### MCP Tools & View
- **`get_account_setup({ services?: string[], context?: string })`** → returns `ui://pedalcrew/account-setup` card + model-readable summary + per-service host instructions (sign-in URL, linking step, harmless verification check, and exact `report_account_status` call).
- **`report_account_status({ service, status, linked_to?, service_label?, service_url?, capabilities?, checked_at? })`** → persists status flag only (rejects any credential-like fields) and returns the refreshed `ui://pedalcrew/account-setup` card.
