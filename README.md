# Campus Maintenance Platform

Turborepo monorepo with the **backend API**, the **web dashboard** and the **native mobile app**.

```
apps/
  api/          NestJS + Prisma + BullMQ + Socket.IO
  web/          Next.js 14 dashboard (App Router, Tailwind, shadcn/ui, TanStack, Recharts, next-intl)
  mobile/       React Native + Expo SDK 52 (Expo Router) for reporters and technicians
packages/
  types/        Shared enums + DTO interfaces (TicketStatus, Severity, Role…)
  i18n/         ar.json / fr.json / en.json, translate(), normalizeArabic(), formatDate()
  api-client/   Typed fetch client generated from OpenAPI (web + mobile)
```

## Requirements

- Node.js **20.12+** and npm 10
- Docker (Postgres 16, Redis 7, SeaweedFS S3 storage, Mailpit)

## Setup

```bash
# 1. Infrastructure
docker compose up -d postgres redis storage mailpit

# 2. Dependencies (also runs `prisma generate`)
npm install

# 3. Environment
cp apps/api/.env.example apps/api/.env

# 4. Build shared packages (the API imports @campus/i18n and @campus/types from dist/)
npx turbo run build --filter=@campus/i18n --filter=@campus/types

# 5. Database: create the first migration and apply it, then seed demo data
npm run db:migrate -- --name init
npm run db:seed

# 6. Web dashboard environment
cp apps/web/.env.example apps/web/.env.local

# 7. Start the API and the dashboard in watch mode (or: npm run dev:api / npm run dev:web)
npm run dev
```

- Dashboard: http://localhost:3001 (sign in as `supervisor@campus.local` or `admin@campus.local`)
- API: http://localhost:3000/api/v1
- Swagger UI: http://localhost:3000/docs  (raw spec: `/docs-json`)
- Mailpit (emails): http://localhost:8025
- File storage browser (SeaweedFS filer): http://localhost:8888

To run the API itself in Docker as well: `docker compose --profile full up --build`, then
`docker compose exec api npx prisma db seed`.

## Demo accounts (from the seed)

Every account uses the password `Passw0rd!`. Tenant slug: `demo-university`.

| Role | Email | Language |
|---|---|---|
| SUPER_ADMIN | superadmin@campus.local | en |
| ADMIN | admin@campus.local | fr |
| SUPERVISOR | supervisor@campus.local | ar (Arabic-Indic digits) |
| TECHNICIAN | tech.electric@campus.local | ar |
| TECHNICIAN | tech.plumbing@campus.local | fr |
| TECHNICIAN | tech.hvac@campus.local | fr |
| REPORTER | reporter@campus.local | ar |
| REPORTER | reporter.fr@campus.local | fr |

The seed also creates 1 campus, 3 buildings, 2 floors each and 20 rooms, each with a QR code. It prints a few QR codes when it finishes. It also creates 8 categories, SLA policies per severity (plus a stricter one for electrical), the default notification rules, and technician shifts from 07:00 to 19:00 UTC for the next 30 days.

## Tests

```bash
npm test                      # all workspaces
npm test -w @campus/api       # status machine, auto-assignment, SLA timing, tenant isolation
npm test -w @campus/i18n      # Arabic normalization, Accept-Language parsing, locale key parity
```

## Typed API client

```bash
npm run openapi -w @campus/api          # writes apps/api/openapi.json (needs Postgres + Redis up)
npm run api-client:generate             # writes packages/api-client/src/schema.ts
# or against a running server:
npm run generate:live -w @campus/api-client
```

```ts
import { createApiClient } from '@campus/api-client';
const api = createApiClient({
  baseUrl: 'http://localhost:3000',
  tokenStore,                       // localStorage / expo-secure-store adapter
  getLanguage: () => i18n.language, // sent as Accept-Language
});
const { data } = await api.GET('/api/v1/tickets/mine');
```

## How it works

### Tenant isolation
Every table has `tenantId`. The JWT carries the tenant. `JwtAuthGuard` puts the tenant into an AsyncLocalStorage request context. A Prisma client extension (`src/common/prisma/tenant-extension.ts`) then adds `tenantId` to **every** read, update and delete, and sets it on every create. A query with no tenant in context throws an error.

Three cases have to set the tenant by hand:
- **Raw SQL** (analytics) always filters `t."tenantId"`.
- **Nested writes** set `tenantId` explicitly.
- **Background jobs** run inside `RequestCtx.asTenant(...)`.

A SUPER_ADMIN can act on another tenant by sending `X-Tenant-Id`.

### Auth
- `POST /auth/login` returns a 15-minute JWT access token and a 30-day opaque refresh token.
- Refresh tokens are stored as SHA-256 hashes and rotated on every refresh.
- If a revoked refresh token is reused, every session for that user is revoked.
- Roles are enforced by the global `RolesGuard` and the `@Roles()` decorator.
- Mobile apps register push tokens with `POST /devices` (Expo or FCM).

### Ticket lifecycle
`src/modules/tickets/status-machine.ts`:

```
NEW → ASSIGNED → ACCEPTED → IN_PROGRESS ⇄ ON_HOLD → RESOLVED → CLOSED | REOPENED
REOPENED → ASSIGNED | IN_PROGRESS        open states → CANCELLED | DUPLICATE
```

- Every status change goes through `TicketsService.transition()`. In one transaction it:
  - validates the change against the state machine;
  - uses optimistic concurrency, so the status must still be the expected one;
  - writes `TicketStatusHistory` and `AuditLog`.

  Domain events are emitted after the commit.
- **RESOLVED requires AFTER media.** This is checked twice: by the state machine before the write, and again inside the transaction.
- **Creating a ticket requires at least one BEFORE media item.** The client first calls `POST /media/upload-url` and uploads the file straight to S3/MinIO with the pre-signed PUT. It then sends the returned `key` in `media[]`.
- **Auto-assignment.** A technician is eligible if they have the category skill, work on the ticket's campus, and are on shift. Among eligible technicians, the order is:
  1. lowest open workload
  2. same building as the ticket
  3. higher skill level

  If a technician declines, the next one is tried. If nobody is available, the ticket goes back to NEW and supervisors get an `ASSIGNMENT_NEEDED` notification.
- **SLA timers** are BullMQ delayed jobs:
  - a warning at 75% of the resolution window;
  - at 100%, a breach: the ticket's escalation level goes up and supervisors and admins are notified;
  - ON_HOLD pauses the clock and moves the deadline later by the time spent on hold.
- **Auto-close.** A RESOLVED ticket that nobody verifies is closed after 48 h. Change this per tenant with `PATCH /settings { autoCloseHours }`.

### Notifications
Ticket events go to `NotificationsService`. For each event it:
1. looks up the rule (`/notification-rules`, or the defaults);
2. resolves the recipients (reporter, assignee, supervisors, admins);
3. renders the message in **each recipient's `preferredLanguage`**, using the tenant's template (`/notification-rules/templates`) or the default from `packages/i18n`;
4. sends it on each channel:
   - **IN_APP:** stored, then pushed over the WebSocket;
   - **PUSH** (Expo, or FCM via firebase-admin), **EMAIL** (SMTP, with `dir="rtl"` for Arabic) and **SMS** (log driver by default): queued in BullMQ with retries.

Inbox endpoints: `GET /notifications`, `/notifications/unread-count`, `POST /notifications/:id/read`, `/notifications/read-all`.

### Real-time
Socket.IO namespace `/realtime`. Connect with `io(url + '/realtime', { auth: { token } })`.

- The server emits `ticket.created`, `ticket.updated`, `ticket.commented` and `notification.new`.
- Clients can send `ticket.subscribe` with `{ ticketId }` to follow one ticket.

Rooms are scoped by tenant, user and role.

### Arabic and i18n
- `Accept-Language` (or the user's profile) chooses the language. Error messages come back translated: `{ statusCode, code, message, details }`.
- Responses add translated companion fields next to the raw values. For example, `name: {ar,fr,en}` gets a `nameLocalized`, and `status` gets a `statusLabel`.
- **Arabic search normalization** (`normalizeArabic` in `packages/i18n`):
  - أ إ آ ٱ → ا, ة → ه, ى → ي;
  - tashkeel and tatweel are removed;
  - Arabic-Indic digits become 0–9.

  It is applied to both the stored `Ticket.searchText` (pg_trgm GIN index) and the search query.
- Admins can override any translation key per tenant (`PUT /translations`). Clients can load the merged bundle from `GET /translations/bundle/:lang`.
- PDFs (QR labels and the KPI report) are built as HTML and printed by Playwright's Chromium. They embed **IBM Plex Sans Arabic** and use RTL layout. XLSX exports use right-to-left sheets when `language=ar`.

## API overview (`/api/v1`)

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`, `POST/GET/DELETE /devices` |
| Locations | CRUD `/campuses`, `/buildings`, `/floors`, `/rooms`, `/assets` · `GET /rooms/by-qr/:code` · `GET /rooms/:id/qr-label.pdf` · `GET /buildings/:id/qr-labels.pdf` · `POST /rooms/:id/regenerate-qr` |
| Media | `POST /media/upload-url` |
| Tickets | `POST /tickets` · `GET /tickets` · `/tickets/mine` · `/tickets/assigned` · `/tickets/:id` · `POST /tickets/:id/{assign,accept,decline,start,hold,resolve,verify,cancel,mark-duplicate,comments,rating}` |
| Users | CRUD `/users` (+ `PATCH /users/me`), `/teams`, `/shifts` (+ `POST /shifts/bulk`), `/skills` |
| Config | CRUD `/categories`, `/sla-policies`, `/notification-rules` (+ `/templates`), `/translations` (+ `/bundle/:lang`), `GET/PATCH /settings` |
| Analytics | `GET /analytics/overview`, `/sla`, `/heatmap?groupBy=building\|floor\|room\|category\|weekday_hour`, `/technicians`, `/recurring-issues` |
| Exports | `GET /exports/tickets.xlsx?language=ar`, `GET /exports/report.pdf?language=ar` |
| Health | `GET /health` |

## Web dashboard (`apps/web`)

A desktop-first dashboard for supervisors, admins and super admins. It is designed for screens 1280 px and wider and still works on tablets. Phones (under 640 px) and reporter/technician accounts get a "use the mobile app" notice with a quick report form instead.

| Screen | What it does |
|---|---|
| Login | Email and password login. The UI switches to the user's preferred language after sign-in. |
| Overview | KPI cards (open, overdue, resolved today, average resolution time, SLA %), created-vs-resolved trend, tickets by category, building heatmap, live feed over Socket.IO. |
| Tickets | Kanban board with drag-and-drop. Each drop calls the matching lifecycle endpoint, so the API's state machine decides what is allowed; a rejected move shows the localized error and the card snaps back. Table view with filters kept in the URL, sorting, pagination, multi-select bulk assign, saved filters (personal or shared), Excel export, and an SLA countdown badge that turns red when breached. |
| Ticket detail | Opens as a side panel (`?ticket=id`) or as a full page (`/tickets/:id`). Before/after media side by side, video player, status timeline, comments (with internal notes), assign/reassign, change priority, approve closure, reopen, hold, cancel, mark duplicate, audit log tab. |
| Technicians & teams | Skills with levels, workload bars, 30-day performance, weekly shift calendar (single or recurring shifts), teams. |
| Locations & assets | Tree campus → building → floor → room → asset, editing names in ar/fr/en, creating child items. Bilingual QR labels can be printed for one room, for the selected rooms, or for a whole building. |
| Configuration | Categories with ar/fr/en names, SLA policies, notification rules (channels × recipients per event), translations editor for the tenant overrides of API-side strings. |
| Reports | Date range, SLA compliance, technician performance, recurring issues, weekday × hour heatmap, PDF/Excel export in a chosen language, weekly email reports. |
| Users, settings, tenants | User management (role, language, digit style, calendar). Institution settings (auto-close, SLA warning %, time zone). Super admin: tenant list with plan, seats, usage and subscription status, plus "act as tenant". |

### Arabic / RTL
- `<html lang dir>` comes from the active locale. The locale is read from the `NEXT_LOCALE` cookie, then `Accept-Language`, and falls back to French. `dir="rtl"` for Arabic. Radix components get the same direction through `DirectionProvider`.
- Layout uses **only logical utilities** (`ms-/me-/ps-/pe-/start-/end-/text-start/border-s/border-e`). `npm run lint:rtl -w @campus/web` fails the build if `ml-`, `mr-`, `left-`, `right-`, `text-left`, `text-right` or `space-x-` appear. The sidebar moves to the right in Arabic and the detail panel opens from the left.
- Directional icons (chevrons, send, log out) use the `flip-rtl` class. Logos, media and QR codes are never mirrored.
- Fonts are IBM Plex Sans Arabic for Arabic and Inter for Latin, loaded with `next/font`. Mixed text such as `القاعة B204` is wrapped in `<bdi>`, and free text written by users uses `dir="auto"`.
- Numbers and dates go through `useFormat()`. It uses `Intl` with the user's `digitStyle` (0123 / ٠١٢٣) and `calendarPreference` (Gregorian / Hijri `islamic-umalqura`).
- In Arabic, Recharts axes are reversed and the Y axis moves to the right. Tables use `text-start`.
- All UI strings are in `packages/i18n/src/locales/web/{ar,fr,en}.json`. A test checks that the three files have the same keys.

### API additions made for the dashboard
`PATCH /tickets/:id/severity`, `GET /tickets/:id/audit`, `GET /analytics/trend`, `overdue` and `resolvedToday` in `/analytics/overview`, `GET /rooms/qr-labels.pdf?ids=…`, CRUD `/saved-filters`, CRUD `/report-schedules` (+ `POST /:id/run`; emails go out through a BullMQ job scheduler in the tenant's time zone), and `GET/POST/PATCH /tenants` (SUPER_ADMIN). New Prisma models: `SavedFilter` and `ReportSchedule`, plus billing fields on `Tenant`. Run `npm run db:migrate -- --name dashboard` after pulling.

## Mobile app (`apps/mobile`)

A native app built with React Native and Expo SDK 52 (Expo Router, New Architecture). It is not a WebView. It is meant for **reporters** and **technicians**: each role gets its own home screen and tab bar. Supervisors and admins see a short message pointing them to the web dashboard.

| Reporter tabs | Technician tabs |
|---|---|
| Home · My Reports · Notifications · Profile | My Tasks · Map/Locations · Notifications · Profile |

**Reporter flow.** A report starts in three taps or fewer:
1. Tap "Report a problem" on Home. This opens the QR scanner.
2. A valid room label fills in the room and opens the camera automatically. Without a QR code, the user can pick the room from a list.
3. Capture up to 5 photos, one video of up to 60 s, and an optional voice note.
4. Pick a category from an icon grid and a severity from 4 coloured chips.
5. Add a description (direction follows the text, like `dir="auto"`) and submit.

The report goes into the offline queue and uploads in the background. The tickets list has a live status timeline. When a fix is done, the reporter verifies it with a Before/After swipe comparison, then confirms ✅ or rejects ❌ with a reason, then gives a star rating.

**Technician flow.**
- Tasks are sorted by severity, then by SLA deadline. The list has filters and pull-to-refresh.
- Task detail shows the problem media, room and building, the reporter's note, and an "Open location" button that hands off to the phone's maps app.
- Actions: accept/decline, start (with a work timer), hold (with a reason), comment, request parts.
- Resolve requires at least one AFTER photo or video; the button stays disabled until one is added. It also takes a resolution note and the parts used.

**Offline.** Every write goes through a SQLite outbox (`src/lib/outbox`):
- Media is compressed before upload. Photos are resized to 1600 px JPEG; videos are re-encoded to H.264 with `react-native-compressor`.
- Each item is stamped with the capture time and GPS position and kept in the app's documents folder.
- Uploads go straight to S3 using pre-signed URLs, with exponential backoff. An upload that finishes is never repeated.
- Sync runs on reconnect, when the app returns to the foreground, every 30 s, and from a background-fetch task.
- 4xx errors are not retried; the item is shown with the API's message, and the user can retry or discard it.
- The header shows a sync pill (offline · N waiting · sending · N failed).
- Reference data (rooms, buildings, categories) and tickets are kept in a persisted cache, so reading and scanning QR codes work without a connection.

**Push notifications.** The Expo push token is registered with `POST /devices` after login and removed on logout. Tapping a notification opens the ticket for a reporter or the task for a technician, including from a cold start. There is also an in-app inbox with read/unread state. Scanning a QR label with the phone's own camera (`https://<web>/r/<code>`) opens the app's report flow.

### Arabic / RTL
- Switching to or from Arabic calls `I18nManager.forceRTL(...)` and reloads the app automatically (`expo-updates`, or `DevSettings` in development). A guard stops this from looping.
- All styles use start/end properties. `npm run lint:rtl -w @campus/mobile` fails on `marginLeft`, `paddingRight`, `left:`, `borderLeft…`, `textAlign:'left'` and similar.
- Bottom tabs and rows reverse automatically in RTL. Back arrows and chevrons are mirrored (`DirIcon`); media and QR codes are not.
- The Before/After comparison puts "Before" on the right in Arabic.
- Fonts: IBM Plex Sans Arabic in Arabic. Mixed text such as `القاعة B204` uses Unicode isolates (`isolate()`).
- Digits and dates follow the user's settings. Numbers are formatted with Latin digits and then converted to Eastern Arabic digits when needed, because Hermes' `Intl` support differs between platforms. The Hijri calendar falls back to Gregorian if the device's ICU doesn't support it.
- All strings live in `packages/i18n/src/locales/mobile/{ar,fr,en}.json` (key parity is tested). iOS permission prompts are localized too (`apps/mobile/locales`).

### Run and build
```bash
cp apps/mobile/.env.example apps/mobile/.env   # set EXPO_PUBLIC_API_URL to your PC's LAN IP
npm install
npx turbo run build --filter=@campus/api-client --filter=@campus/i18n --filter=@campus/types
cd apps/mobile
npx eas init                                   # once: creates the EAS project id (push tokens need it)
npx eas build --profile development --platform android   # dev client (camera, compressor, maps are native)
npm run dev                                    # Metro for the dev client
npx eas build --profile preview --platform android       # installable APK for testers
npx eas build --profile production --platform all        # AAB for Google Play + iOS build for the App Store
```
- Expo Go cannot run this app. It uses native modules (video compressor, maps, background fetch), so you need a **development build**.
- The server address can be changed on the login screen under "Advanced".
- `eas.json` defines `development` (dev client, APK), `development-simulator`, `preview` (internal APK) and `production` (AAB, auto-incrementing version). The three variants have different bundle ids, so they can be installed side by side.
- The icons and splash screen in `apps/mobile/assets` are generated placeholders. Replace them with the institution's artwork before release.

### Device test checklist (run on Android **and** iOS, in Arabic **and** French/English)
1. Log in as `reporter@campus.local`. The UI is in Arabic and RTL: tabs run right-to-left and back arrows point right. Switch to Français in Profile: the app restarts in LTR. Switch back to Arabic.
2. Home → Report: scan a QR label printed from the dashboard. The room fills in and the camera opens. Take 2 photos, a 10 s video and a voice note → category → severity → description in Arabic (it aligns right) → submit.
3. Turn on airplane mode and file a second report. It shows "waiting to send" in the header pill and in My Reports. Turn the network back on: it uploads by itself and the pill disappears.
4. Log in as `tech.electric@campus.local`. The tasks are sorted by severity. Open a task → Accept → Start (the timer runs) → Hold (with a reason; the timer pauses) → Resume.
5. Try to resolve without an "after" photo: the button is disabled. Add one, then resolve. A push notification reaches the reporter. Tapping it opens the ticket.
6. As the reporter, open Verify. The Before/After slider shows "Before" on the right in Arabic and on the left in French. Reject with a reason, then after the next fix confirm and give 5 stars.
7. Profile: switch digits to ٠١٢٣ and the calendar to Hijri. Ticket numbers, timers and dates update.
8. Repeat in dark mode. Check that every button can be tapped with the thumb of the hand holding the phone (at least 48 dp).

## Known limitations / next steps
- Mobile: "Request parts" is stored as an internal comment with a `[Parts request]` prefix, and the parts used are appended to the resolution note. There is no separate parts or inventory model in the API yet.
- Mobile: the time and GPS stamp is stored as media metadata and shown in the viewer. It is not drawn onto the image pixels.
- Mobile: if the network drops after the server created a ticket but before the app received the response, a retry could create the ticket twice. The API has no idempotency keys yet.
- Mobile: offline room selection uses the first 200 rooms (the API's page limit). Larger campuses need a paged cache.
- The web app keeps tokens in `localStorage`. For stricter XSS protection, put a Next.js route-handler BFF with httpOnly cookies in front of the API.
- Billing on the Tenants screen only records data. No payment provider is connected.
- Translation overrides edited in Configuration apply to API-side strings (notifications, PDFs, exports, errors). The dashboard's own UI strings come from `packages/i18n` at build time.
- Video thumbnails are not generated on the server. Mobile clients should upload a thumbnail and pass it as `thumbnailKey`. Image thumbnails are created by a BullMQ worker using `sharp`.
- Shifts are stored as concrete time ranges. `POST /shifts/bulk` generates repeating shifts.
- The SMS channel only logs messages until a provider is plugged into `sms.channel.ts`.
- Postgres row-level security (RLS) is not enabled. Isolation is enforced in the application layer. Add RLS later as a second layer of protection.
