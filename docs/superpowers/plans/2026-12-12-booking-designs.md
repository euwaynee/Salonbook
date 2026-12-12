# Booking Page Designs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each salon picks a Studio, Express or Classic booking page, with an optional cover photo and gallery.

**Architecture:** One `book.html` and one booking engine (`public/book.js`); each design is a stylesheet plus a small object that says which sections show at each step. Decisions that can be tested without a browser live in `public/booking-logic.js`. Photos are stored in SQLite and served by their own route.

**Tech Stack:** Node 22, Express 4, better-sqlite3, plain HTML/CSS/JS, `node:test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-12-booking-designs-design.md`
**Visual reference:** `~/salonbook-mockups/salonbook-designs.html` (layout and shapes; not its made-up data or Express category pills).

## Global Constraints

- Work only in the worktree `~/salonbook-designs`, branch `feature/booking-designs`. `~/salonbook` is live and serves `public/` from disk.
- Never run tests against `~/salonbook/salonbook.db`. Tests use a fresh temporary database.
- No new outside scripts, fonts or image hosts; the CSP in `server.js` stays as it is.
- Designs are `classic` (default), `studio`, `express`. Existing and new salons start on `classic`.
- One cover and at most four gallery photos per salon. Each upload is under the 300 KB request limit.
- Works from 320px to desktop; transitions off under `prefers-reduced-motion`.
- Data a salon does not have (phone, address, policy, photos) is hidden, never invented.
- No merge and no `pm2 restart salonbook` without the owner's go-ahead. Back up first (`./backup.sh`).

## Review Focus

- A preview link (`?design=`) shared with a client: it must not take a real booking. (Task 3)
- Returning from MMG, PayPal or an email link (`?code=`) on Studio or Express: status screen, never the landing screen. (Task 3)
- No services, or closed all 14 days: a clear message, no dead button or script error. (Tasks 2, 4)
- A renamed non-image, or an oversized file, uploaded as a photo: a clear refusal. (Task 1)
- Phone Back button halfway through Studio or Express: goes to the previous screen, not off the page. (Task 4)

## File Structure

| File | Responsibility |
|---|---|
| `photos.js` (new) | Photo validation, storage and routes |
| `db.js`, `server.js` (modify) | `design` column, `salon_photos` table, public and admin fields |
| `public/booking-logic.js` (new) | Pure functions, usable in browser and Node |
| `public/book.js` (new) | The inline script from `book.html`, moved, plus design hooks |
| `public/designs/{classic,studio,express}.{css,js}` (new) | One look each |
| `public/book.html`, `public/admin.html` (modify) | Shell markup; Settings controls |
| `test/` (new) | `helpers.js`, `photos.test.js`, `logic.test.js`, `pages.test.js` |

---

### Task 1: Design setting and photos (server)

**Files:** Create `photos.js`, `test/helpers.js`, `test/photos.test.js`. Modify `db.js`, `server.js` (`publicSalon`, `/me`, admin router), `package.json`.

**Interfaces — Produces:**
- `salons.design TEXT NOT NULL DEFAULT 'classic'`; `salon_photos(id, salon_id, kind 'cover'|'gallery', mime, data BLOB, created_at)`, cascade on salon delete.
- `PUT /api/admin/design {design}`; `POST /api/admin/photos {kind, data: dataURL}` returns `{id, url}`; `DELETE /api/admin/photos/:id`.
- `GET /api/public/:slug/photos/:id`: image bytes, `Cache-Control: public, max-age=86400`.
- Public `salon` and `/api/admin/me` `salon` both gain `design` and `photos: {cover: {id,url}|null, gallery: [{id,url}]}`.
- `test/helpers.js`: `startApp() -> {base, stop(), newSalon() -> {slug, api(method, path, body)}}` (cookie kept).

- [ ] **Step 1: Set up the worktree**

```bash
cd ~/salonbook && git worktree add ../salonbook-designs -b feature/booking-designs
cp -r docs ../salonbook-designs/ && ln -s ~/salonbook/node_modules ../salonbook-designs/node_modules
cd ../salonbook-designs && git add docs && git commit -m "docs: booking page designs spec and plan"
```

- [ ] **Step 2: Write `test/helpers.js`**

Spawn `node server.js` with a random `PORT`, `DB_PATH` in a `mkdtemp` folder, fixed `SESSION_SECRET`, `DATA_KEY` of 64 hex characters, `BASE_URL=http://127.0.0.1:<port>`, and empty `SMTP_HOST`, `REGISTRATION_CODE`. `newSalon()` uses `POST /api/auth/register {salonName, name, email, password}`. Add `"test": "node --test test/*.test.js"` to `package.json`.

- [ ] **Step 3: Write the failing tests in `test/photos.test.js`**

```js
// PNG = data URL of a 1x1 PNG; pad(n) = a valid PNG header padded to a data URL of n characters
test('new salon is classic with no photos', /* salon.design === 'classic'; photos {cover:null, gallery:[]} */);
test('design can be changed', /* PUT studio -> 200, public salon.design === 'studio'; PUT 'neon' -> 400 */);
test('photo round trip', /* POST cover -> url serves 200 image/png with max-age=86400; DELETE -> 404 */);
test('a second cover replaces the first', /* old url 404, photos.cover.id is the new one */);
test('fifth gallery photo refused', /* 400, 'You can have up to four gallery photos. Remove one first.' */);
test('bad uploads refused', /* text labelled image/png, svg, and pad(250001): each 400 with an error message */);
test('one salon cannot delete or serve another salon’s photo', /* 404 both ways, photo still there */);
test('suspended salon photos are not served', /* set suspended_at in the temp db -> 404 */);
```

- [ ] **Step 4:** Run `npm test`. Expected: FAIL (`design` undefined, routes 404).
- [ ] **Step 5: Implement**

`photos.js` exports `photosFor(salon) -> {cover, gallery}`, `adminRoutes(router)`, `publicRoute(app)`. Accept PNG, JPEG, WebP up to 250000 characters, and check the file's first bytes match the declared type. The image route must override the `no-store` header set for `/api/`. Follow the migration pattern at the end of `db.js`.

- [ ] **Step 6:** Run `npm test`. Expected: PASS.
- [ ] **Step 7:** Commit `feat: booking design setting and salon photos`.

### Task 2: Booking logic (dates, design choice)

**Files:** Create `public/booking-logic.js`, `test/logic.test.js`.

**Interfaces — Produces** (global `BookingLogic` in the browser, `module.exports` in Node):
- `stripDays(today, hours, closures, count = 14) -> [{date, dow, day, month, closed}]`; `hours` keys `"0"`–`"6"` (0 = Sunday), `null` = closed; closure `start`/`end` inclusive.
- `todayLine(today, hours, closures) -> string`
- `pickDesign(saved, search) -> {design, preview}`
- `startView(search) -> 'status' | 'flow'`

- [ ] **Step 1: Write the failing tests**

```js
const H = { 0: null, 1: ['09:00','17:00'], 2: ['09:00','17:00'], 3: ['09:00','17:00'], 4: ['09:00','17:00'], 5: ['09:00','17:00'], 6: ['09:00','14:00'] };
const d = stripDays('2026-12-28', H, [{ start: '2026-12-31', end: '2027-01-01' }]);
assert.equal(d.length, 14);
assert.equal(d[13].date, '2027-01-10');                         // crosses the year
assert.deepEqual(d.slice(2, 7).map((x) => x.closed), [false, true, true, false, true]); // holiday, Sunday
assert.ok(stripDays('2026-12-28', {}, []).every((x) => x.closed));
assert.equal(todayLine('2026-12-28', H, []), 'Open today 9:00 AM to 5:00 PM');
assert.equal(todayLine('2026-12-27', H, []), 'Closed today');
assert.deepEqual(pickDesign('studio', ''), { design: 'studio', preview: false });
assert.deepEqual(pickDesign('studio', '?design=express'), { design: 'express', preview: true });
assert.deepEqual(pickDesign('neon', '?design=<x>'), { design: 'classic', preview: false });
assert.equal(startView('?code=AB12CD&mmg=failed'), 'status');
assert.equal(startView('?design=studio'), 'flow');
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Do date arithmetic in UTC so the server's or phone's timezone cannot shift a day.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: booking date strip and design choice logic`.

### Task 3: Shared engine, date strip, Classic

**Files:** Create `public/book.js`, `public/designs/classic.{css,js}`, `test/pages.test.js`. Modify `public/book.html`, `public/style.css`.

**Interfaces:**
- Consumes: Task 1 public `salon`; Task 2 functions.
- Produces: `window.Designs[name] = { visible(step) -> sectionIds[], advanceOnSelect: boolean, setup(ctx) }` with `ctx = { salon, services, closures, today, sel, goTo(step), esc, money, fmtTime }`. `book.js` sets `document.body.dataset.design` and loads `/designs/<name>.css` and `.js`; `?v=` on every asset.

- [ ] **Step 1: Write the failing tests:** `/s/<slug>` loads `/booking-logic.js` and `/book.js` and has no inline `<script>`; `book.js`, `designs/classic.css` and `classic.js` return 200; `node --check` passes on every file in `public/**/*.js`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Move the script** from `book.html` into `book.js` unchanged, then run `npm test` and click-check nothing else differs. Commit `refactor: move booking script into book.js`.
- [ ] **Step 4: Add the design hooks and the date strip.** The strip replaces `#date` and `#move-date`: 14 days, closed days greyed and disabled, "More dates" opening the native picker (which keeps `min = today`; a date beyond the strip stays visibly selected). If all 14 are closed, show "No open days in the next two weeks. Use More dates."
- [ ] **Step 5: Preview mode:** when `pickDesign(...).preview`, show a "Preview" banner and disable the submit button.
- [ ] **Step 6:** `classic.css`: softer cards and pill buttons, keeping today's layout.
- [ ] **Step 7:** Run `npm test`. Expected: PASS. Commit `feat: design hooks, date strip, Classic look`.

### Task 4: Studio and Express

**Files:** Create `public/designs/{studio,express}.{css,js}`. Modify `public/book.js`, `test/pages.test.js`.

**Interfaces — Consumes:** Task 3 `Designs` contract.

| | `visible(1)` | `visible(2)` | `visible(3)` | `advanceOnSelect` |
|---|---|---|---|---|
| studio | `step-service` | `step-time` | `step-details` | false |
| express | `step-service` | `step-time`, `step-details` | `step-time`, `step-details` | false |

- [ ] **Step 1: Write the failing test:** load each design file in `node:vm` with `window = {Designs:{}}`; assert the table above, and that all four asset URLs return 200.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Studio.** Landing: cover (or brand-colour block with logo), gallery, name, address, `todayLine`, Call (`tel:`), Directions (`https://www.google.com/maps/search/?api=1&query=<address>`), Share (`navigator.share`, else copy link), tabs Services / Hours / Policy, fixed **Book Appointment** button. Pressed with no service chosen: "Choose a service first" and scroll to the list.
- [ ] **Step 4: Express.** Compact brand-colour header, services, bottom bar with chosen service and **Next**. On the combined screen, submit stays disabled until a time is chosen.
- [ ] **Step 5: Back button:** `goTo` pushes a history entry per screen for both designs; `popstate` returns one step. Keep the query string.
- [ ] **Step 6:** With no services, both show the existing "has not added any services yet" message and hide the fixed button or bar. Status and payment screens reuse the shared markup, styled by each CSS file.
- [ ] **Step 7:** Run `npm test`. Expected: PASS. Commit `feat: Studio and Express booking designs`.

### Task 5: Settings, docs, end-to-end check

**Files:** Modify `public/admin.html` (Branding block in Settings), `public/style.css`, `README.md` ("Branding and QR code"). Modify `test/pages.test.js`.

**Interfaces — Consumes:** Task 1 admin routes; Task 3 `?design=` preview.

- [ ] **Step 1: Write the failing tests:** `admin.html` contains `name="design"` for all three values, `id="f-cover"`, `id="f-gallery"`; a full flow per design (set design, add service, fetch slots, book, report payment, move, cancel) returns 200 at each call.
- [ ] **Step 2:** Run `npm test`. Expected: the markup test FAILS.
- [ ] **Step 3: Implement.** "Booking page design" radio cards with a small CSS thumbnail and a **Preview** link (`<bookingUrl>?design=<name>`). Saving the design and each photo happens immediately, separate from "Save settings". Shrink photos in the browser like the logo does: cover to 1200px, gallery to 800px, JPEG, lowering quality until under 250000 characters.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. Update the README. Commit `feat: choose booking design and upload photos in Settings`.
- [ ] **Step 5: Visual check.** Start the worktree app on the Tailscale address with a temporary database and sample salons, one per design. The owner reviews all three on a phone, including Back, cash booking, moving and cancelling. MMG and PayPal return screens are checked with `?code=<booking>&mmg=failed` and `&paypal=cancelled`.
- [ ] **Step 6:** Report, and wait for the go-ahead before backup, merge and restart.
