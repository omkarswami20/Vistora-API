# Bookings module

`src/modules/bookings`: routes, controller, service, repository, `booking.rules.js`.

| Endpoint (under `/api/bookings`) | Access |
|---|---|
| `POST /` | member (not for your own place) |
| `GET /` | member: `?as=guest` own trips, `?as=host` stays at own listings |
| `PATCH /:id` `{ action }` | the guest or host of that booking |

```
PENDING -> CONFIRMED (host) -> CANCELLED (either side, before check-in)
PENDING -> REJECTED (host) or CANCELLED (guest)
```

## Rules
- The server computes the price. Stays are 1 to 30 nights, not in the past (Indian date).
- Pending requests may overlap; a database exclusion constraint stops two confirmed ones.
- Phone numbers are shared only while a booking is confirmed.

## Known gaps
No payment, no expiry of unanswered requests, no notifications.
