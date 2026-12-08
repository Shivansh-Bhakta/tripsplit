# TripSplit

A collaborative group trip planner for multi-stop routes, shared expenses, and end-of-trip settlement. **Try the live demo** creates a separate Rajasthan trip for each visitor and signs them in as Aman. The private recovery screen appears immediately.

**Public deployment:** [Open TripSplit](https://tripsplit-three-woad.vercel.app/). **Local preview:** `http://127.0.0.1:3318` after running the preview command. [GitHub repository](https://github.com/Shivansh-Bhakta/tripsplit)

## Demo video

[Watch the TripSplit demo video on Google Drive](https://drive.google.com/file/d/1w45sp8O4gxvg_5pZIxLPSGLO1qLf6jgA/view?usp=sharing)

![TripSplit landing page](docs/screenshots/landing.png)

## Core features

- Create a trip, invite travellers by code or QR, promote backup admins, backdate membership, and mark a traveller as left or rejoined.
- Insert and reorder intermediate stops. Set each departing leg's mode, timetable, coordinates, stay and notes. Optimistic versions protect simultaneous edits.
- Record equal or exact shares in the trip's currency, including fixed future bookings, explicit admin exceptions and expenses where the payer is outside the split.
- Review live balances and a closed-trip analysis with category and daily charts, per-person consumption, averages and a minimized settlement plan.
- Recover a membership on several devices using a private link. A shared invite always creates a new member.

## Extras

Each demo uses dates relative to today and creates a fresh group, route and ledger in one transaction. Optional map tiles, place search and Gemini tips degrade independently. Other extras include partial settlement payments, UPI deep links for INR, WhatsApp sharing, CSV, print, a read-only closed-trip report, overall and category budgets, receipt URLs, an activity feed, ten-second expense deletion undo, a web manifest and offline viewing of the last synchronized itinerary and expenses.

## Run locally

Use Node.js 22 or newer and npm.

```sh
git clone https://github.com/Shivansh-Bhakta/tripsplit.git
cd tripsplit
npm ci
npm run build
npm run preview
```

Open `http://127.0.0.1:3318`. Preview runs a loopback-only PostgreSQL WASM database with the real schema. Its data persists in the ignored `.local-pg/` directory. Stop both processes with Ctrl+C.

For development against Supabase, copy `.env.example` to `.env.local`, fill in the two required settings, run [schema.sql](supabase/schema.sql) in the project's SQL Editor, then run `npm run dev`. The database schema can be applied repeatedly. Demo data is generated on demand. [Seed notes](supabase/seed.md)

| Environment variable | Use |
| --- | --- |
| SUPABASE_URL | Required in hosted environments. The Supabase project URL. |
| SUPABASE_SERVICE_ROLE_KEY | Required on the server. Service-role JWT or secret API key. |
| NOMINATIM_CONTACT | Optional. An identifying contact enables explicit place lookup. |
| NOMINATIM_URL | Optional. Nominatim-compatible base URL ending in a slash. |
| GEMINI_API_KEY | Optional. Enables stop-specific travel tips. |
| GEMINI_MODEL | Optional. Available generateContent model with JSON response support. Default is gemini-2.5-flash. |
| CHROME_PATH | Optional for browser tests. Path to an installed Chrome executable. |

### Deploy on Vercel

1. Create or select a Supabase project. In **SQL Editor → New query**, paste the entire contents of [supabase/schema.sql](supabase/schema.sql) and run it. Retain the project URL and the server-only key.
2. In **Vercel → Add New → Project**, import `Shivansh-Bhakta/tripsplit`. Use the Next.js preset, repository root, `npm ci` and `npm run build`.
3. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for Production. Use a separate database for Vercel Preview deployments if enabling them. Add optional providers only when desired. Deploy.
4. Open the production URL, click **Try the live demo**, save the private recovery link, and continue. In a private browser, confirm the shared invite creates a fresh identity and that the recovery link opens the original membership. Close the demo and verify the settlement report.

## Identity and recovery

Creation, joining, and the demo return two independent 32-byte random base64url credentials. The private link uses `/recover#<secret>`. The browser removes the fragment from its address bar, sends the secret in a POST body to `/api/recover`, stores the returned session token in localStorage, and opens the trip. Each successful recovery creates a separate session. Request bodies and credential values are never deliberately logged. Recovery has a database-backed rate limit of 12 attempts per minute per trusted client bucket and returns the same error for all failures.

The database stores SHA-256 hashes only. The originating or recovering device retains its own private link locally for the explicit **Settings → View recovery link** action. A member can regenerate it. An active admin can choose **People → Manage membership → Reissue recovery link** for a member. Rotation atomically replaces the hash, revokes every prior session for that member, and logs who performed the operation. Self-rotation establishes a fresh session on the initiating device. Reissue displays the replacement link once to the admin, without creating a session as the target. Only share private links with their intended owner.

The invite endpoint accepts a code and name only. Duplicate display names create distinct member IDs. The creator can promote another member, and the last active admin cannot leave before appointing a backup. Without a saved link, a working session or a second admin, there is no identity recovery through the shared invite.

## Money rules

Money travels through the API as decimal strings and is computed with TypeScript bigint. Currency precision comes from Intl. The database uses bigint minor units. Chart coordinates use display-only numbers.

- **Late joiners and leavers.** Compare the expense date with local calendar dates in the trip timezone, inclusive at both ends. Neha joins on Day 4. She shares the Day 4 scooter and skips the Day 2 dinner. Only an admin can explicitly include her on an earlier expense. Stored expense shares are snapshots.
- **Rounding.** Sort participants by SHA-256 of expense ID plus member ID. Divide total minor units by participant count, then give one unit to each of the first remainder participants. ₹1,000.00 divided by three yields 33,334, 33,333 and 33,333 paise. Exact splits must sum to the total.
- **Balances.** Credit the payer the entire amount and debit each participant their share. Include non-deleted expenses dated through today and all fixed costs, including future bookings. The analysis freezes the reference day when the trip closes. The payment ledger adjusts the remaining settlement.
- **Settlement.** Remove zero balances. For up to 16 nonzero members, a bitmask dynamic program maximizes independent zero-sum groups in O(n × 2ⁿ) time. A connected transfer group of k members requires at least k−1 payments. Greedy debtor/creditor matching inside a maximum-group partition attains that bound. Above 16 the deterministic greedy fallback conserves money without a minimum-count guarantee.
- **Sample.** The three shared costs produce Aman +₹4,900, Riya −₹1,700, Karan −₹2,900 and Neha −₹300. Each debtor pays Aman. Two individually consumed demo purchases add ₹300 in spend and preserve those nets.

## Architecture and API

```mermaid
flowchart LR
  A[Browser and local credentials] -->|Bearer session| B[Next.js route handlers]
  B --> C[TypeScript validation and money engine]
  B -->|Server-only RPC| D[(Supabase Postgres)]
  B -->|Optional| E[Nominatim and Gemini]
  A -->|Map tiles| F[OpenStreetMap]
```

All hosted database access runs on the server. Every application table has RLS enabled. Anonymous and authenticated Supabase clients have no application policies or executable application RPCs. Transactions lock a trip before authorizing writes, update individual rows, bump the revision and append activity. Stop/expense versions reject stale updates with HTTP 409 and current row details. Stop patches preserve fields the editor did not change. Midpoint ordering supports concurrent insertions and automatically rebalances small gaps. Visible tabs poll a small revision endpoint every four seconds and on focus. A changed revision triggers a snapshot refresh.

| Endpoint | Purpose |
| --- | --- |
| POST /api/trips, /api/join, /api/demo | Create membership and return its two credentials once |
| POST /api/recover | Exchange a recovery secret for an independent session |
| POST /api/trips/:id/recovery | Rotate the actor's secret or reissue for a member as admin |
| GET /api/trips/:id, /api/trips/:id/revision | Authorized snapshot or revision |
| POST /api/trips/:id/expenses, /expenses/delete, /expenses/undo | Versioned expense mutations |
| POST /api/trips/:id/stops, /stops/move, /stops/delete | Versioned route mutations |
| POST /api/trips/:id/manage/:operation | Settings, members, promotions, close and reopen |
| POST /api/trips/:id/payments | Record a whole or partial suggested settlement |
| POST /api/trips/:id/places, /suggest | Optional place search and stop suggestions |
| GET /api/report/:key | Read-only aggregate settlement while the trip is closed |

## Stack and boilerplate

Next.js 15 App Router, React, strict TypeScript, Tailwind CSS, a shadcn-style Button based on Radix Slot and CVA, Lucide, TanStack Query, dnd-kit, Recharts, date-fns-tz, Zod, Leaflet and Supabase Postgres. The Next.js scaffold and shadcn-style component were assembled in this repository. No create-next-app template or shadcn registry download was used. Vitest and Playwright cover logic, server behavior and the browser. Inter is bundled locally through Fontsource. The Rajasthan photograph is served locally from [Unsplash](https://images.unsplash.com/photo-1599661046827-dacff0c0f09a).

## Tests and screenshots

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run screenshots
```

GitHub Actions runs typecheck, lint, unit and integration tests, the production build, and Chromium browser tests on changes to main and on pull requests. The browser suite starts its own local PostgreSQL adapter and production Next.js server. The screenshots command captures evaluator images from a disposable demo. Ordinary test runs leave the checked-in images untouched. Credentials and private recovery screens are excluded from screenshots. On Windows the suite also detects a standard Chrome installation.

| Edge case | Verification |
| --- | --- |
| Mid-trip join, early leave, inclusive local day, explicit override | tests/money.test.ts and tests/collaboration.test.ts |
| Partial group, payer inside/outside split, uneven rounding, JPY, exact-sum rejection | tests/money.test.ts |
| Circular debt, independent zero groups, partial payment, large groups | tests/money.test.ts and tests/collaboration.test.ts |
| 1,000 generated ledgers conserve shares, balances and payments | tests/money.test.ts |
| Concurrent middle insertion, inherited leg mode, stale edit | tests/collaboration.test.ts |
| Two open editors, keyboard conflict review, independent fields survive retry | tests/e2e/conflict.spec.ts |
| Exact-split draft normalization, duplicate participants, member eligibility | tests/expense-draft.test.ts |
| Minimum transfer count against an independent search on 192 ledgers | tests/settlement-optimality.test.ts |
| Repeatable schema setup, row-level security and RPC execution permissions | tests/schema.test.ts |
| Live route mode and expense visible to a second browser | tests/e2e/trip.spec.ts |
| Non-admin restrictions, closing, backup admin and read-only report | tests/collaboration.test.ts |
| Deletion, undo and excluded deleted costs | tests/collaboration.test.ts and tests/money.test.ts |
| Wrong secret, multiple devices, rotation, admin reissue, throttling, invite cannot claim | tests/identity.test.ts and browser smoke test |

![Rajasthan trip overview](docs/screenshots/overview.png)
![Trip analysis](docs/screenshots/analysis.png)
<img src="docs/screenshots/mobile.png" alt="Trip overview at 360 pixels" width="270">

## Operational limits

Online authorization takes effect immediately after rotation. Previously downloaded offline data may remain on the device. Recovery limits use the Vercel-provided client IP header, with one shared bucket on a local server. Rejoining starts a new current membership interval and preserves all historical expense snapshots. Place lookup is explicit, application-wide limited, cached and optional. The public Nominatim service prohibits autocomplete and allows at most one request per second. [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/)

Distance uses the haversine formula between consecutive geocoded stops. Travel-time estimates assume car 60, bus 45, train 75, flight 650, bike 40 and walking 5 km/h. They omit traffic, connections and road geometry. Gemini suggestions are optional, schema-validated, cached per stop version and sent only a place name. Live provider quotas and available models depend on the deployment owner's accounts.

## Two-minute demo

| Time | Action and narration |
| --- | --- |
| 0:00–0:20 | Open Try the live demo. Show the recovery screen without broadcasting its credential. Explain that the shared invite creates a new traveller and the private link restores Aman. |
| 0:20–0:45 | Open Route. Follow Delhi → Jaipur → Ajmer → Pushkar → Udaipur. Change a leg's mode and show the update in another browser. |
| 0:45–1:10 | Open People and Expenses. Compare Neha's Day 4 join with the Day 2 dinner and Day 4 scooter. Show the participants and the fixed hotel booking. |
| 1:10–1:35 | Open Balances. Aman is owed ₹4,900. Show the three transfers and the paid-versus-consumed table. |
| 1:35–2:00 | In Settings close the trip. Show final charts, record Neha's ₹300 payment and open the shareable read-only settlement. |
