# Properties module

`src/modules/properties`: routes, controller, service, repository, plus `description.service.js`
and `llm.client.js` for AI drafts.

| Endpoint (under `/api/properties`) | Access |
|---|---|
| `GET /` with `q`, `min_price`, `max_price`, `guests`, `amenities`, `check_in`, `check_out`, `sort` | public |
| `GET /:id`, `/amenities`, `/photos/:id` | public |
| `POST /`, `PATCH /:id`, `DELETE /:id` | user (owner) |
| `GET /my-properties` | user |
| `POST /photos` (raw image, 3 MB) | user |
| `POST /generate-description` | user, 5/min |

## Rules
- Public means: active, not deleted, not hidden by an admin, property owner not suspended.
- Delete is a soft delete, refused while confirmed stays are upcoming.
- Price 100 to 10,00,000; 1 to 50 tourists; 20 photos; no two listings with the same title and place.
- A word list refuses sexual-service adverts. It is easy to evade, so admins can also hide listings.
- Photos are stored in Postgres after checking their file signature.

## Known gaps
- Photos in the database do not scale; move to object storage with real traffic.
- A photo that no listing uses is never cleaned up.
- No map, reviews or blocked dates.
