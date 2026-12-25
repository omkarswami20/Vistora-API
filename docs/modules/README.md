# Module docs

One page per module: what it does, its endpoints, data, rules and known gaps. Request and response
fields are in Swagger UI (`/docs`), generated from the code, so they are not repeated here.

| Module | Reference |
|---|---|
| Platform and health | [health.md](health.md) |
| Auth | [auth.md](auth.md) |
| Properties | [properties.md](properties.md) |
| Admin | [admin.md](admin.md) |
| Bookings | [bookings.md](bookings.md) |

A new module is not done until it has its page.

## Words used

One account can be both. In code and the database the older names remain.

| On screen | In code |
|---|---|
| Property owner | `host` (`host_id`, `host_name`, `?as=host`) |
| Tourist | `guest` (`guest_id`, `guest_name`, `?as=guest`) |
| User | role `MEMBER` |
