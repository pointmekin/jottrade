# Reviews

A trader looks back on a day or a week, and goes through the waiting trades one at a time in Catch up.

## Sub-features

- `reviews-day`: the review of a day next to the list of days.
- `reviews-catch-up`: one trade without a review.

## How to get to it (user POV)

- Press "Reviews" in the sidebar, or in the tab bar on a phone.
- Press "Catch up" in the sidebar, or the Catch up card on Home or Reviews.

## Driving it with npm run proof

Preconditions: none.

- **All states.** Run `npm run proof -- shoot .claude/skills/verify-jottrade/features/reviews.json`. It exits 0.

## Gotchas

- A new user must save a time zone before the first review shows. Alice has one.
- An answer in Catch up removes the trade from the list. Reset before the next proof.
