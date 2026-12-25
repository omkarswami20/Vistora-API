# Module docs

One page per module: what it does, its endpoints, data, rules and known gaps. Request and response
fields are in Swagger UI (`/docs`), generated from the code, so they are not repeated here.

| Module | Reference | Interview notes |
|---|---|---|
| Platform and health | [health.md](health.md) | [05](../interview/05-platform.md) |
| Auth | [auth.md](auth.md) | [02](../interview/02-auth.md) |
| Properties | [properties.md](properties.md) | [03](../interview/03-properties.md) |
| Admin | [admin.md](admin.md) | [04](../interview/04-admin.md) |
| Bookings | [bookings.md](bookings.md) | [06](../interview/06-bookings.md) |

A new module is not done until it has both pages.

## Words used

One account can be both. In code and the database the older names remain.

| On screen | In code |
|---|---|
| Property owner | `host` (`host_id`, `host_name`, `?as=host`) |
| Tourist | `guest` (`guest_id`, `guest_name`, `?as=guest`) |
| User | role `MEMBER` |
