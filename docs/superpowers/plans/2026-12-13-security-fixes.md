# Security Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Close the five security gaps in the spec.
**Architecture:** Small changes in the existing Express app; no schema change, no new dependency.
**Tech Stack:** Node 22, Express 4, better-sqlite3, node:test.
**Spec:** docs/superpowers/specs/2026-12-13-security-fixes-design.md

## Global Constraints
- No new dependencies. Existing tests stay green.
- Work in a git worktree: the live app serves public/ straight from the main folder.
- Run backup.sh before `pm2 restart salonbook`.

## Review Focus
- Same phone typed with and without +592 counts as one number (Task 4).
- Old unconfirmed bookings in the past do not count against the cap (Task 4).
- Sessions issued before the update are refused cleanly (401, sign in again) (Task 1).
- A co-owner cannot remove anyone; the first owner cannot be removed (Task 2).
- Ordinary addresses with + . - ' stay accepted (Task 3).

## Task 1: Sessions end on password change; confirm link signs in once
**Files:** server.js, reset-password.js (comment), test/security.test.js (new)
**Produces:** `setSession(res, owner)` takes the owner row; session payload `{oid, m: pwMark(owner), exp}`.
- [ ] Tests: `password reset signs out other sessions` (old cookie → 401 on /api/admin/me); `session without password mark is refused` (401); `verify link signs in only once` (first use sets cookie; second has no set-cookie).
- [ ] Run `npm test`: new tests fail. Implement: requireOwner rejects `p.m !== pwMark(owner)`; /api/auth/verify for an already verified owner redirects to `/admin.html?verified=1` without a session.
- [ ] `npm test` passes; commit.

## Task 2: Change password and remove co-owners
**Files:** server.js, public/admin.html, test/security.test.js
**Produces:** `POST /api/admin/password {current, password}`; `DELETE /api/admin/owners/:id`; `GET /api/admin/owners` rows gain `first`, `you`, `removable`.
- [ ] Tests: wrong current → 403; short new → 400; success keeps this session and ends a second one; first owner removes co-owner (co-owner then 401); co-owner removing first owner → 403; first removing self → 409; other salon's owner id → 404.
- [ ] Implement. First owner = lowest id in the salon. Password route limited 10 per hour. Settings: Change password form and a Remove button (with confirm) on removable rows. Google calendar events of a removed owner stay in their calendar.
- [ ] `npm test`; commit.

## Task 3: One email address; upgrade the email library
**Files:** email.js (new), server.js, notify.js, package.json, package-lock.json, test/security.test.js
**Produces:** `validEmail(s) -> boolean` in email.js: exactly one `local@domain.tld`, no whitespace and none of `, ; : < > ( ) [ ] " \`.
- [ ] Tests: rejects `a@b.com,c@d.com`, `a@b.com;c@d.com`, `x<a@b.com>`; accepts `o'neil+salon@mail.co.uk`; booking with two addresses → 400.
- [ ] Implement; use in register, book, forgot, add owner, and before sending in notifyClient (covers stored rows).
- [ ] `npm install nodemailer@^10.6.6`; `npm audit` reports 0; `npm test`; with the live .env, `transport.verify()` succeeds (logs in, sends nothing); commit.

## Task 4: Cap unconfirmed bookings per phone
**Files:** server.js, test/security.test.js
- [ ] Tests: 4th unconfirmed booking → 409; `+592 600 1234` and `600-1234` count as one; another number still books; confirming one frees a place.
- [ ] Implement in the book route after expireStaleHolds: count this salon's `pending_payment`/`payment_submitted` rows with future start_local whose last 7 phone digits match; limit 3.
- [ ] `npm test`; commit.

## Task 5: Calendar connect bound to sign-in; remove public .bak
**Files:** server.js, public/admin.html, public/index.html.bak-20261106 (move to repo root), test/security.test.js
- [ ] Tests: /api/google/callback with a valid state but no session, or another owner's session, redirects to `/admin.html?google=other-user`; `GET /index.html.bak-20261106` → 404.
- [ ] Implement; admin.html explains `other-user`. `npm test`; commit.

## Task 6: Ship
- [ ] Check Settings in a headless browser on a throwaway database. Update README's security notes.
- [ ] backup.sh, merge to master, `npm ci` if needed, `pm2 restart salonbook`, check the live pages and logs.
