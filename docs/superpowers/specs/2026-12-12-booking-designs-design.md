# Booking page designs: Studio, Express, Classic

## Intent
Salons and barbershops share a booking link with clients. Each salon should be able to pick a
booking-page design that looks modern and fluid, like the owner's reference images.
Approved preview: `~/salonbook-mockups/salonbook-designs.html`.

## Goals
- Three complete designs, chosen per salon in Settings. The salon's own colour and logo apply to all.
- A cover photo and a small gallery per salon, with a clean fallback when there are none.
- Everything the booking page does today works in every design: booking, MMG, PayPal, cash,
  status updates, cancel and move, closed days, email links.

## Not doing (this round)
Specialists, ratings, offers, search, client accounts, bottom menu, service categories (so no
category pills in Express). No dashboard or sign-in redesign.

## Failure looks like
A design that loses a payment or booking feature; empty or made-up sections; a salon's page
changing before its owner picks a design (apart from Classic's softer look).

## Approaches
1. **One booking page, three looks (chosen).** Shared booking and payment code; each design has its
   own top section and styling. A fix is made once. The designs share the same steps underneath.
2. Three separate pages. Full freedom, but every fix is made three times.
3. Styling only. Least work, but cannot give Studio its cover, gallery and opening screen.

## The designs
All: rounded cards, pill buttons, smooth transitions (off when the device asks for reduced motion),
320px phones up to desktop. A date strip replaces the date box: the next 14 days, closed days
greyed, plus "More dates" opening the normal date picker. The same strip is used when moving a booking.

- **Studio:** cover, gallery, name, address, whether open today, Call / Directions / Share,
  tabs for Services, Hours and Policy, and a fixed **Book Appointment** button. Then date and time,
  then details.
- **Express:** compact coloured header, services first, bottom bar with the chosen service and
  **Next**. Time and details share one screen. No gallery or cover.
- **Classic:** today's layout and steps with softer cards and the date strip.

Payment and status screens have the same content in all three, styled to match.
Anything without data is hidden (phone, address, policy, photos). With no cover, Studio shows a
plain block in the salon's colour with the logo.

## Settings
A "Booking page design" choice with a small picture of each, and a Preview link that shows a design
without saving it. Photo upload: one cover and up to four gallery photos, shrunk in the browser,
removable. Existing and new salons start on Classic.

## Data
- `salons.design`: `classic` (default), `studio`, `express`.
- New `salon_photos` table, images in the database so existing backups cover them.
- Photos are uploaded one at a time (each under the current 300 KB request limit), checked for type
  and size like logos, and served by their own address so the booking data stays small.
  Suspended salons' photos are not served.

## Constraints
- The live app runs from `~/salonbook` and serves pages straight from disk. Build in a separate
  git worktree, on a branch, and test against a copy of the database on another port.
- Keep the current security policy: no new outside scripts, fonts or image hosts.
- Going live (merge, then `pm2 restart salonbook`) needs the owner's go-ahead. Back up first.

## Testing
Book, pay (manual, cash, and sandbox or stubbed checkout), move and cancel in each design. Check
phone widths. This server's browser is missing system libraries, so visual checks need those
installed or the owner's own review over Tailscale.

## Left to the builder
File layout, exact spacing and animation, picture thumbnails in Settings.
