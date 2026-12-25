# Interview notes: bookings

**How do you prevent double booking?** A Postgres exclusion constraint: no two CONFIRMED rows with
the same property may have overlapping date ranges. Checking first and inserting afterwards races;
the constraint cannot. The service turns error `23P01` into 409.

**Why is `[check_in, check_out)` half open?** One guest can check in the day another checks out.

**Why may pending requests overlap?** The host chooses. Only confirming takes the dates.

**Two people change one booking at once?** `UPDATE ... WHERE status = $old`; the second updates no
row and gets 409.

**Why compute the price on the server?** A client can send any number.

**What is missing for production?** Payments, expiry of unanswered requests, notifications.
