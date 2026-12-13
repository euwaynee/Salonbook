# Security fixes: design

Approved in conversation on 2026-12-13 ("fix all five").

## Intent
Protect salons and their clients on the internet-facing install (salon.e3techpro.com) before more people use it.

## Goals
1. Changing or resetting a password signs out every other device (including the reset-password.js script).
   Everyone signs in once more after the update.
2. Settings has "Change password" (asks for the current one). The salon's first owner can remove co-owners.
3. The email confirmation link signs you in only the first time it is used.
4. Booking accepts exactly one email address; the same rule applies to owner emails. The email library is
   upgraded to a version with no known advisories.
5. One phone number can hold at most 3 unconfirmed bookings per salon.
6. Connecting Google Calendar only completes for the signed-in owner who started it.
7. Old .bak copies of pages are no longer publicly reachable.

## Non-goals
Two-step sign-in, owner roles beyond "first owner", changing the sign-up policy, setting up off-site backups.

## Approaches
- Ending sessions: (a) put a mark derived from the password hash in the session token, as reset links already do;
  (b) a server-side sessions table. Picked (a): no schema or new state, and it covers the script too.
  Its limit: signing out one device still only clears that browser's cookie.
- Unconfirmed bookings: (a) cap per phone number; (b) expire cash bookings. Picked (a): expiring would cancel
  real clients' bookings when an owner is slow. Its limit: someone inventing phone numbers is slowed only by
  the per-address rate limit.

## Constraints
No new dependencies. Existing tests stay green. The app runs under PM2 (pm2 restart salonbook).
Take a database backup (backup.sh) before restarting.

## Left to the builder
Wording of messages, layout of the new Settings controls, test structure.
