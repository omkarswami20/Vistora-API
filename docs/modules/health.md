# Health module

`src/modules/health/index.js`. Small enough to need no layers.

| Endpoint | Purpose |
|---|---|
| `GET /health` | The process is up. Does not touch the database |
| `GET /health/database` | Runs `SELECT NOW()`; 500 with a generic message if it fails |

## Known gaps
- No single readiness endpoint wired to a platform yet (planned for `chore/release`).
