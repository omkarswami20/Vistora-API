# Admin module

`src/modules/admin`. ADMIN accounts are seeded, never self-registered.

| Endpoint | Purpose |
|---|---|
| `PATCH /api/admin/users/:id/suspend` | `{ "is_suspended": true or false }` |

## Rules
- Hooks run in order: `authenticate`, then `requireRole(['ADMIN'])`, then validation.
- An admin cannot suspend themselves or another admin.
- Suspending deletes the user's refresh tokens; their access token is refused on the next request.

## Known gaps (for `feat/admin-audit`)
- No listing of users, properties or bookings, no audit log, no stats.
