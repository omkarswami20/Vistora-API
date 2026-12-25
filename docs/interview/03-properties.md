# Interview notes: properties

**30-second pitch:** Property owners list properties with images and amenities in one transaction; the public
browses active ones. An optional AI step drafts the description for the property owner to review.

## Likely questions

**Why a transaction, and why `pg.connect()`?** Three inserts must succeed together. A transaction
belongs to one connection, and `pool.query` may use a different one each time.

**How are many amenities inserted?** One statement with `UNNEST` on an array, not a loop of queries.

**Why can the detail query return duplicates?** Two one-to-many joins multiply rows, so the JSON is
aggregated with `DISTINCT`.

**How do you avoid N+1 queries?** `JSON_AGG` returns each property with its images in one query.

**How do you stop SQL injection?** Every value is a `$n` parameter.

**How do you stop a property owner editing someone else's listing?** `host_id` from the token is part of the
`WHERE` clause. Others get 404, not 403, so they cannot learn which ids exist.

**Why `PATCH` and not `PUT`?** The client sends only what changes. The trap: a schema default would
turn a missing `images` into `[]` and wipe the photos, so defaults exist only for creation.

**Hard or soft delete?** Hard for now, as nothing refers to a listing yet. Bookings will need the
history kept, so it becomes a soft delete then.

**Why is the price a string?** `NUMERIC` is exact; a JavaScript float is not.

**Limit and offset: any problem?** Deep offsets get slower and rows can shift between pages. Keyset
pagination on `(created_at, id)` would fix both.

**How do you handle prompt injection?** Instructions and property owner data go in separate messages, the reply
must match a schema, and a person reviews it. This lowers the risk; it does not remove it.

**What if the AI provider is slow or down?** A timeout returns 504, errors return 502 or 503, and
listing a property still works without it.
