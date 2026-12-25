# Deploying Vistora

The repository holds the configuration. Nothing is deployed yet: every step below needs your own
accounts.

| Part | Host | Config |
|---|---|---|
| Database | Neon (free Postgres) | none |
| API | Render (free web service, Docker) | `Dockerfile`, `render.yaml` |
| Frontend | Vercel | `vercel.json` in `vistora-frontend` |

**The browser must see one site.** Vercel serves the app and forwards `/api/*` to Render. The session
cookie is `SameSite=Strict`, so pointing the frontend straight at the Render URL would sign users out
on every reload, and listing photos would be blocked. Do **not** set `VITE_API_URL` on Vercel.

## Steps

1. **Merge and push.** Review `fix/hardening` in both repositories, merge into `dev`, push.
2. **Database.** Create a **new, empty** Neon project (region Singapore). Do not reuse your current
   database: it may hold demo accounts with known credentials. Note host, database, user, password.
3. **API.** In Render: *New > Blueprint*, choose the API repository. When asked, enter the four
   `DB_*` values. For `CLIENT_URL` put a placeholder; you fix it in step 5. Migrations run on start.
   Check `https://<your-api>.onrender.com/health/database`.
4. **Point the frontend at it.** In `vistora-frontend/vercel.json` replace `YOUR-API` with your Render
   service name (the exact host Render shows), commit and push.
5. **Frontend.** In Vercel: *Add New > Project*, choose the frontend repository (Vite is detected).
   Deploy, then set `CLIENT_URL` in Render to the exact Vercel URL, no trailing slash. Every login
   request from any other address is refused with 403, including Vercel preview URLs.
6. **Choose who can sign in** (next section).
7. **Test on the live URL:** register, set an MPIN, reload (you stay signed in), book, log out.

## Public demo login

There is no SMS provider, so with the settings as shipped nobody can sign in. For a portfolio demo set
`ALLOW_FIXED_OTP=true` and `DEMO_MODE=true` in Render. The login screen then shows the code.

Understand what that means before you do it:

- The OTP is public, so **a mobile number is the only thing protecting a new account**.
- An **ADMIN account needs no MPIN**: anyone who guesses its mobile number controls the site. Create
  no admin on the public demo.
- Do **not** run `npm run seed` against it. It creates an admin and accounts with MPIN `1234` on
  well-known numbers, and it does not refuse while fixed OTPs are on.
- Create sample listings by registering an account in the app. Use invented names and numbers.

## Free plan limits

- The API sleeps after 15 minutes without traffic; the next request takes about a minute. Open the
  site shortly before showing it to someone.
- One instance: the rate limiter counts in memory.
- `TRUST_PROXY=true` takes the client IP from `X-Forwarded-For`. Someone calling the Render URL
  directly can forge it and dodge the per-IP limit; the per-account lockout still applies.
- Optional AI descriptions: add `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` in Render.
