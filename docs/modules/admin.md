# Admin module

`src/modules/admin`. Every route is ADMIN only. Accounts are seeded, never self-registered.

| Endpoint (under `/api/admin`) | Purpose |
|---|---|
| `GET /stats` | Overview numbers |
| `GET /users` (`q`, `role`) | Find users |
| `PATCH /users/:id/suspend` | Suspend: revokes sessions and hides their listings |
| `POST /users/:id/reset-mpin` | Forgotten MPIN |
| `GET /properties` (`q`) | Every listing |
| `PATCH /properties/:id/visibility` | Hide or restore |
| `GET /audit` | Who did what |

## Known gaps
Lists show the newest 100 without paging. No admin view of single bookings.
