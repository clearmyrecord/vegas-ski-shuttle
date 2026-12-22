# Ski.Vegas Mountain Dispatch — pilot

A separate, functional web app for scheduled shuttle operations. This directory is intentionally isolated from the public booking site: there are no changes to the existing website, URLs, payments, or DNS.

## Run/test locally

Requires Node.js 24+ (uses native SQLite, no external npm dependencies).
From this directory:

```sh
npm test
export ADMIN_EMAIL="your-admin-email@example.com"
read -rs ADMIN_PASSWORD
export ADMIN_PASSWORD
npm start
```

Use a strong unique password (minimum 12 characters). Hosted staging requires a separate 24+ character PILOT_ACCESS_CODE for **new account registration only**. The login page is public but authenticated APIs remain protected; only invited testers should have the invitation code. Existing users and the admin sign in once with their own email and password. No browser HTTP Basic prompt. /api/health is intentionally unauthenticated and returns no account or location data. The bootstrap account is created only on first database initialization; do not commit credentials. Open http://localhost:3000. In hosted environments use HTTPS and COOKIE_SECURE=true. Set DB_PATH to an absolute path on durable storage. Use PORT supplied by the host.

## Walkthrough

1. Admin signs in, creates a future trip specifying pickup, destination, driver seat capacity, price quote and departure/return times.
2. Drivers register with contact details, vehicle and passenger seat capacity. Only the admin can approve. Verify actual driver license, screening, vehicle, commercial insurance and operating authority **outside the app** first; approval is not a compliance check.
3. Admin sends an assignment to an approved driver with sufficient capacity. The app rejects overlapping pending or accepted assignments. The driver's portal automatically refreshes every five seconds and the driver accepts or declines. Dispatch also auto-refreshes and can reoffer a declined trip or assign another driver.
4. Passengers register and request one or more seats; pending requests reserve those seats. Admin confirms requests after the driver accepts, or cancels requests. The app never charges a payment and never sends external mail.
5. An assigned driver starts the ride after accepting and having a confirmed passenger. Unconfirmed requests are cancelled on start. Driver explicitly opts into sharing, grants device permission, and sends fresh GPS readings when available. The driver can mark arrival at the resort and the start of the return leg while safely parked. Dispatch and confirmed passengers can see this phase. Only dispatch, that driver and confirmed passengers on that specific ride can view the latest location. Drivers may stop sharing, and completion or cancellation deletes location data. Live means a fix within 30 seconds; delayed means the last reported fix is 30–120 seconds old; older coordinates are hidden. Signing out or ending sharing clears location server-side. The driver browser retries the newest recent fix after a connection interruption, temporarily in memory only; readings older than 30 seconds are not retried or accepted. Stationary drivers receive periodic fresh-fix requests and eligible browsers may request a screen wake lock. Neither feature guarantees tracking when coverage is lost or the screen is locked. Unassigned drivers and other passengers cannot retrieve the location.
6. Optional street mapping uses OpenStreetMap tiles only after clicking Load street map; without it the position plot is first-party. Tile requests use the visible viewport only, valid referrer and browser caching; plain image requests avoid CORS-dependent fetches; failed tiles shut down the street map without retrying automatically (a manual retry is available), leaving GPS position and an external map link available. See https://operations.osmfoundation.org/policies/tiles/. This is a position display, not turn-by-turn navigation or a road-based ETA. Production maps must use a suitable commercial or hosted tile provider, subject to its terms and privacy review.

All accounts, sessions (hashed tokens), trips and bookings are server-side in SQLite, not browser storage. Only the latest location is saved; there is no route history. Device GPS can be unavailable, inaccurate, spoofed, interrupted, or stale. The open browser must receive permission and remain active. This pilot does not implement reliable native background tracking, phone-screen-lock operation, geofencing, or automatic emergency response. Do not ask drivers to interact with the phone while driving. Passenger access is web-based.

## Tests

`npm test` exercises the HTTP API, access controls, driver approval, assignment acceptance/decline and permissions, overlapping assignments, seat availability, confirmed bookings, GPS consent, authorization, stopping and completing sharing, trip phases, captured-time validation, delayed and stale fixes, logout cleanup, and on-disk persistence across restart. Test coordinates and accounts are synthetic. No real passenger data, financial transactions or dispatch messages are used.

## Staging deployment checklist

- Run this directory as a separate Node web service, not the existing static website. On Render: use repository branch with root directory ski-platform, Node 24+, start command npm start. Set ADMIN_EMAIL, ADMIN_PASSWORD, PILOT_ACCESS_CODE, and COOKIE_SECURE=true. On a free Render service the SQLite database uses ephemeral storage; use only synthetic pilot data because restart/redeploy or idle spin-down may reset it. A paid service with DB_PATH on a persistent disk is needed for durable SQLite storage. Use the registration invitation code and individual sign-ins to restrict access, and never use this pilot for real bookings.
- SQLite is a deliberate single-instance pilot database, not a multi-instance production architecture. Before scale, migrate to a dedicated PostgreSQL/Supabase database with tested migrations, backups, RLS/API authorization, and realtime location updates.
- Complete independent review of authorization and security, rate limiting at the edge, session invalidation, email verification/account recovery, privacy and retention policy, operational audit logs, monitoring, alerting, backups, cross-device accessibility and mobile testing.
- Implement Stripe Connect and payment confirmation, refunds, payout reconciliation, actual rates and fee policy only after operational and financial approval. Integrate approved messaging and native driver app (iOS/Android background location, explicit permissions and offline handling) in later phases.
- Confirm transportation regulatory authority (including interstate routes if applicable), independent driver/employee/legal model, commercial insurance, credential screening and resort pickup agreements before accepting commercial trips. Do not launch commercial service on this pilot.

This branch is intended only for the isolated staging deployment. It does not activate production bookings, process payments, or change the public website.


## Driver console v0.3

The mobile driver view prioritizes live trips, offers, upcoming rides and collapsed history. Once an assignment is accepted, the driver can call a confirmed passenger, open navigation to the pickup or resort, and check in each full booking party separately on both outbound and return legs. Dispatch sees the corresponding seat totals as the dashboard refreshes. Check-ins are server-side and idempotent; only the approved assigned driver can manage them, within the appropriate trip phase. A canceled/rebooked reservation or changed assignment clears the affected check-ins. Incomplete boarding prompts the driver to resolve the discrepancy with dispatch before proceeding. Booking-party totals are not individual passenger attendance or payment confirmation.

Trip changes require connectivity and are never falsely queued as saved offline. GPS retains its existing freshness and explicit consent safeguards; no native background tracking or navigation is provided. Buttons, trip progress, GPS status, and connection warnings are sized for the mobile driver view. Navigation links open Google Maps and transmit the selected destination only when tapped.

New SQLite columns migrate automatically without altering existing trips or reservations on a durable database. Free Render instances remain ephemeral.


## Driver and dispatch v0.4

The pilot now supports the three winter routes and all 15 outdoor destinations listed by Vegas Adventure Shuttle. Dispatch can enter the precise destination meeting point (required for kayaking, where an outfitter must confirm the launch/meeting location). The default scheduled vehicle capacity is five passengers, configurable for other approved drivers. Drivers receive on-demand navigation links, with the explicitly entered meeting point taking priority; the return link uses the agreed pickup. Generic destinations are not a substitute for confirmed route access. The map still shows the driver's actual fresh GPS fix, not guessed trailhead coordinates.

The dispatch attention panel highlights departures within one hour or overdue, missing acceptances, incomplete boarding, active trips with missing/stale GPS and overdue return departures. It is a visual operations reminder only, not automatic emergency monitoring or notification. Assignment responses and actual departure, arrival, return and completion/cancellation times are recorded server-side and visible to dispatch and the assigned driver. Existing historic timestamps remain unknown rather than being fabricated. All new columns migrate additively. Pilot only; no payments, notifications, background GPS or commercial bookings.
