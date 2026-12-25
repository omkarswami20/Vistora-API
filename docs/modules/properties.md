# Properties module

`src/modules/properties`: routes, controller, service, repository, plus `description.service.js`
and `llm.client.js` for AI drafts.

## Endpoints (under `/api/properties`)

| Endpoint | Access |
|---|---|
| `GET /` (`limit`, `offset`) | public |
| `GET /amenities` | public |
| `GET /:id` | public |
| `POST /` | HOST |
| `GET /my-properties` (alias `/host/my-properties`) | HOST |
| `PATCH /:id`, `DELETE /:id` | HOST who owns it |
| `POST /generate-description` | HOST, 5/min per host |

## Data
`properties`, `property_images`, `amenities`, `property_amenities` (many to many). The
`availability` table exists but nothing uses it yet.

## Rules
- `host_id` comes from the access token, never from the body.
- Only the owner can edit or delete; anyone else gets 404.
- An edit changes only the fields sent; `images` and `amenity_ids` replace the whole list.
- Delete is permanent. Once bookings exist it has to become a soft delete.
- Property, images and amenities are saved in one transaction.
- Public responses show the host's name only, and only active listings.
- `price_per_night` is `NUMERIC`, returned as a string to keep exact decimals.

## AI description
Off unless `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL` are set. The host's text is sent as JSON
data, apart from the instructions; the reply is validated; nothing is saved.

## Known gaps (for `feat/properties`)
- No search, filters or blocked dates.
- No content check on titles, descriptions or highlights.
