# Interview notes: bookings

**How do you prevent double booking?** A Postgres exclusion constraint: no two CONFIRMED rows with
the same property may have overlapping date ranges. Checking first and inserting afterwards races;
the constraint cannot. The service turns error `23P01` into 409.

**Why is `[check_in, check_out)` half open?** One tourist can check in the day another checks out.

**Why may pending requests overlap?** The property owner chooses. Only confirming takes the dates.

**Two people change one booking at once?** `UPDATE ... WHERE status = $old`; the second updates no
row and gets 409.

**Why compute the price on the server?** A client can send any number.

**What is missing for production?** Payments, expiry of unanswered requests, notifications.

## The trip page

**Why does chat open only after confirmation?** Phone numbers are hidden until then. An open chat
would let people swap numbers and skip the booking.

**Why polling and not WebSockets?** One small request every few seconds is simple and enough for this
size. With many open chats I would move to Socket.IO with a Redis adapter.

**How do you stop someone reading another tourist's chat?** Every trip route first loads the booking and
checks the caller is its tourist or property owner. Anyone else gets the same 404 as a missing booking.

## Payment

**Is this real payment?** No, and say so. It records that the tourist paid, with a test reference.

**What changes for Razorpay or Stripe?** Create an order on the server, let the gateway's own page take
the card, and mark it paid only from a webhook whose signature is verified. Make the webhook safe to
receive twice.

**Two clicks on Pay?** `booking_id` is the primary key and the insert uses `ON CONFLICT DO NOTHING`, so
the second click gets 409.

## Reviews

**How do you stop fake reviews?** A review hangs off a booking, not a property: it needs a confirmed
stay that has ended, and `booking_id` is the primary key, so one stay gives one review.

**Why compute the average on read?** It is always correct and cheap at this size. With many reviews I
would keep `rating_sum` and `review_count` on the property and update them in the same transaction.
