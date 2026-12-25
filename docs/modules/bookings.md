# Bookings module

`src/modules/bookings`: routes, controller, service, repository, `booking.rules.js`.

| Endpoint (under `/api/bookings`) | Access |
|---|---|
| `POST /` | user (not for your own place) |
| `GET /` | user: `?as=guest` own trips, `?as=host` stays at own listings |
| `PATCH /:id` `{ action }` | the tourist or property owner of that booking |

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

## Trip page

| Endpoint | Who | What |
|---|---|---|
| `GET /:id` | tourist or property owner of that booking | Booking plus arrival guide (guide only when CONFIRMED) |
| `GET`, `PUT /guides/:propertyId` | listing owner | Address, check-in and check-out times, Wi-Fi, house rules |
| `GET`, `POST /:id/messages` | tourist or property owner of that booking | Chat; sending needs a CONFIRMED stay |

The browser polls the chat every few seconds. No WebSocket: less to run, and a few seconds of delay is
fine here.

## Payment (pretend)

`POST /:id/pay` records a payment for a CONFIRMED stay. No money moves and no card data is collected.
The amount is the booking total, and the primary key on `booking_id` allows only one payment.
A real gateway would add an order step and a signed webhook.

## Reviews

| Endpoint | Who | Rule |
|---|---|---|
| `POST /:id/review` | tourist | CONFIRMED stay, on or after check-out day, once |
| `POST /:id/review/reply` | property owner | once |

Listings carry `rating` and `review_count`; the detail page also gets the reviews with first names only.
