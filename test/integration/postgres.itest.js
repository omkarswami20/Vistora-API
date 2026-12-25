// Runs the real app, the real migrations and the real SQL against a real Postgres.
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/db npm run test:integration
// Each run works inside its own new schema and drops it at the end, so no existing table is touched.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Pool } = require('pg');
const { loadConfig } = require('../../src/config/env');
const buildApp = require('../../src/app');
const { runMigrations } = require('../../src/db/migrate');

const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) {
  throw new Error('Set TEST_DATABASE_URL to a throwaway Postgres database');
}

const schema = `itest_${crypto.randomBytes(6).toString('hex')}`;
const silent = () => {};

let pool;
let app;
let caller = 0;

// Every call uses its own IP so the per-IP rate limit does not interfere with these tests.
function request(method, url, { payload, token, refreshToken } = {}) {
  caller += 1;
  return app.inject({
    method,
    url,
    payload,
    remoteAddress: `10.0.${Math.floor(caller / 250)}.${(caller % 250) + 1}`,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    cookies: refreshToken ? { vistora_refresh: refreshToken } : {},
  });
}

const refreshTokenOf = (response) =>
  response.cookies.find((cookie) => cookie.name === 'vistora_refresh')?.value;

async function register(label, mobile) {
  const response = await request('POST', '/api/auth/register', {
    payload: { name: `${label} user`, email: `${mobile}@example.com`, mobile },
  });
  assert.equal(response.statusCode, 201, response.body);
  return response.json().user;
}

async function otpTicket(mobile, otp) {
  await request('POST', '/api/auth/otp/request', { payload: { mobile } });
  const response = await request('POST', '/api/auth/otp/verify', { payload: { mobile, otp } });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().otpTicket;
}

describe('against a real Postgres', () => {
  const host = { mobile: '9100000001', otp: '123456' };
  const guest = { mobile: '9100000002', otp: '123456' };

  before(async () => {
    pool = new Pool({ connectionString, options: `-c search_path=${schema}` });
    await pool.query(`CREATE SCHEMA ${schema}`);

    const config = loadConfig(
      {
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        DB_HOST: 'unused',
        DB_NAME: 'unused',
        DB_USER: 'unused',
        DB_PASSWORD: 'unused',
        JWT_SECRET: 'integration-secret-long-enough',
        CLIENT_URL: 'https://app.example.com',
      },
      { loadDotenv: false },
    );
    app = await buildApp({ config, pg: pool });
    await app.ready();
  });

  after(async () => {
    await app?.close();
    await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await pool.end();
  });

  it('applies every migration to an empty schema, then nothing on the second run', async () => {
    const first = await runMigrations(pool, { log: silent });
    assert.ok(first.length >= 3, `applied: ${first}`);
    assert.deepEqual(await runMigrations(pool, { log: silent }), []);
  });

  it('registers, sets the MPIN and uses an OTP ticket only once', async () => {
    host.id = (await register('HOST', host.mobile)).id;
    await register('GUEST', guest.mobile);

    for (const user of [host, guest]) {
      const ticket = await otpTicket(user.mobile, user.otp);
      const payload = { mobile: user.mobile, otpTicket: ticket, mpin: '1234' };

      const set = await request('POST', '/api/auth/mpin/set', { payload });
      assert.equal(set.statusCode, 200, set.body);
      user.session = { ...set.json(), refreshToken: refreshTokenOf(set) };
      assert.ok(user.session.refreshToken);

      const replay = await request('POST', '/api/auth/mpin/set', { payload });
      assert.equal(replay.statusCode, 401, replay.body);
    }
  });

  it('rejects a duplicate registration', async () => {
    const response = await request('POST', '/api/auth/register', {
      payload: { name: 'Again', email: 'other@example.com', mobile: host.mobile },
    });
    assert.equal(response.statusCode, 409, response.body);
  });

  it('lets exactly one of two parallel refreshes use the same token', async () => {
    const { refreshToken } = guest.session;
    const results = await Promise.all([
      request('POST', '/api/auth/refresh', { refreshToken }),
      request('POST', '/api/auth/refresh', { refreshToken }),
    ]);
    assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 401]);
  });

  it('unlocks with the MPIN and logs out', async () => {
    const token = host.session.accessToken;
    const unlock = await request('POST', '/api/auth/mpin/unlock', {
      token,
      payload: { mpin: '1234' },
    });
    assert.equal(unlock.statusCode, 200, unlock.body);

    const logout = await request('POST', '/api/auth/logout', {
      refreshToken: host.session.refreshToken,
    });
    assert.equal(logout.statusCode, 200, logout.body);

    const logoutAll = await request('POST', '/api/auth/logout-all', { token });
    assert.equal(logoutAll.statusCode, 200, logoutAll.body);
  });

  it('counts parallel wrong MPINs without losing any, and locks the account', async () => {
    await register('GUEST', '9100000003');
    const ticket = await otpTicket('9100000003', '123456');
    await request('POST', '/api/auth/mpin/set', {
      payload: { mobile: '9100000003', otpTicket: ticket, mpin: '1234' },
    });

    const second = await otpTicket('9100000003', '123456');
    const payload = { mobile: '9100000003', otpTicket: second, mpin: '0000' };
    await Promise.all(
      Array.from({ length: 5 }, () => request('POST', '/api/auth/mpin/verify', { payload })),
    );

    const { rows } = await pool.query('SELECT locked_until FROM users WHERE mobile = $1', [
      '9100000003',
    ]);
    assert.ok(new Date(rows[0].locked_until) > new Date());
  });

  it('creates a property with images and amenities and reads it back', async () => {
    const amenities = (await request('GET', '/api/properties/amenities')).json().amenities;
    assert.ok(amenities.length >= 2);
    const amenityIds = [amenities[0].id, amenities[1].id];
    const images = ['https://img.example.com/1.jpg', 'https://img.example.com/2.jpg'];

    const created = await request('POST', '/api/properties', {
      token: host.session.accessToken,
      payload: {
        title: 'Lake house',
        location: 'Pune',
        price_per_night: 2500.5,
        max_guests: 4,
        images,
        amenity_ids: [...amenityIds, amenityIds[0]],
      },
    });
    assert.equal(created.statusCode, 201, created.body);
    const { id } = created.json().property;

    const details = (await request('GET', `/api/properties/${id}`)).json().property;
    assert.equal(details.price_per_night, '2500.50');
    assert.equal(details.images.length, 2, 'the two joins must not multiply images');
    assert.equal(details.amenities.length, 2);

    const list = (await request('GET', '/api/properties?limit=5')).json();
    assert.equal(list.count, 1);

    const mine = await request('GET', '/api/properties/my-properties', {
      token: host.session.accessToken,
    });
    assert.equal(mine.json().count, 1, mine.body);
  });

  it('saves nothing when one part of a listing fails', async () => {
    const response = await request('POST', '/api/properties', {
      token: host.session.accessToken,
      payload: {
        title: 'Half listing',
        location: 'Pune',
        price_per_night: 500,
        max_guests: 1,
        amenity_ids: [999999],
      },
    });
    assert.equal(response.statusCode, 400, response.body);

    const { rows } = await pool.query("SELECT id FROM properties WHERE title = 'Half listing'");
    assert.equal(rows.length, 0);
  });

  it('edits a listing, replacing lists only when sent, then deletes it', async () => {
    const token = host.session.accessToken;
    const mine = await request('GET', '/api/properties/my-properties', { token });
    const { id } = mine.json().properties[0];

    const renamed = await request('PATCH', `/api/properties/${id}`, {
      token,
      payload: { title: 'Lake house two', description: '' },
    });
    assert.equal(renamed.statusCode, 200, renamed.body);
    assert.equal(renamed.json().property.description, null);
    assert.equal(renamed.json().property.images.length, 2, 'images were not sent, so they stay');
    assert.equal(renamed.json().property.amenities.length, 2);

    const bad = await request('PATCH', `/api/properties/${id}`, {
      token,
      payload: { title: 'Not saved', amenity_ids: [999999] },
    });
    assert.equal(bad.statusCode, 400, bad.body);

    const replaced = await request('PATCH', `/api/properties/${id}`, {
      token,
      payload: { images: ['https://img.example.com/3.jpg'], amenity_ids: [] },
    });
    assert.equal(replaced.json().property.title, 'Lake house two', 'the failed edit rolled back');
    assert.equal(replaced.json().property.images.length, 1);
    assert.equal(replaced.json().property.amenities.length, 0);

    const deleted = await request('DELETE', `/api/properties/${id}`, { token });
    assert.equal(deleted.statusCode, 200, deleted.body);
    const { rows } = await pool.query('SELECT 1 FROM property_images WHERE property_id = $1', [id]);
    assert.equal(rows.length, 1, 'soft delete keeps the history');
    assert.equal((await request('GET', `/api/properties/${id}`)).statusCode, 404);
  });

  it('searches by text, price and amenities', async () => {
    const token = host.session.accessToken;
    const [wifi] = (await request('GET', '/api/properties/amenities')).json().amenities;
    for (const [title, price, ids] of [
      ['Cheap hut', 500, []],
      ['Grand 100% villa', 9000, [wifi.id]],
    ]) {
      const created = await request('POST', '/api/properties', {
        token,
        payload: {
          title,
          location: 'Goa',
          price_per_night: price,
          max_guests: 2,
          amenity_ids: ids,
        },
      });
      assert.equal(created.statusCode, 201, created.body);
    }
    const titles = async (query) => {
      const response = await request('GET', `/api/properties?${query}`);
      assert.equal(response.statusCode, 200, response.body);
      return response.json().properties.map((p) => p.title);
    };

    assert.deepEqual(await titles('q=goa&sort=price_asc'), ['Cheap hut', 'Grand 100% villa']);
    assert.deepEqual(await titles('q=100%25'), ['Grand 100% villa']);
    assert.deepEqual(await titles('q=goa&max_price=1000'), ['Cheap hut']);
    assert.deepEqual(await titles(`q=goa&amenities=${wifi.id}`), ['Grand 100% villa']);
  });

  it('stores an uploaded photo and refuses a fake one', async () => {
    const upload = (payload) =>
      app.inject({
        method: 'POST',
        url: '/api/properties/photos',
        headers: {
          authorization: `Bearer ${host.session.accessToken}`,
          'content-type': 'image/png',
        },
        payload,
      });
    assert.equal((await upload(Buffer.from('<script>'))).statusCode, 400);

    const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
    const saved = await upload(png);
    assert.equal(saved.statusCode, 201, saved.body);
    const fetched = await request('GET', saved.json().url);
    assert.deepEqual(fetched.rawPayload, png);
  });

  it('books a stay without ever double booking, and shares phones only when confirmed', async () => {
    const hostToken = host.session.accessToken;
    const ask = async (mobile, checkIn, checkOut) => {
      const user = await register('GUEST', mobile);
      const ticket = await otpTicket(mobile, '123456');
      const session = await request('POST', '/api/auth/mpin/set', {
        payload: { mobile, otpTicket: ticket, mpin: '1234' },
      });
      const token = session.json().accessToken;
      const properties = (await request('GET', '/api/properties?q=Cheap')).json().properties;
      const response = await request('POST', '/api/bookings', {
        token,
        payload: {
          property_id: properties[0].id,
          check_in: checkIn,
          check_out: checkOut,
          guests: 1,
        },
      });
      assert.equal(response.statusCode, 201, `${user.id} ${response.body}`);
      return { token, booking: response.json().booking, propertyId: properties[0].id };
    };

    const first = await ask('9100000011', '2099-01-10', '2099-01-13');
    const second = await ask('9100000012', '2099-01-12', '2099-01-14');
    assert.equal(first.booking.total_price, '1500.00');
    assert.equal(first.booking.host_mobile, null);

    // Both requests are accepted at the same moment: the constraint lets exactly one through.
    const accept = ({ booking }) =>
      request('PATCH', `/api/bookings/${booking.id}`, {
        token: hostToken,
        payload: { action: 'confirm' },
      });
    const results = await Promise.all([accept(first), accept(second)]);
    assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 409]);
    const winner = results.find((r) => r.statusCode === 200).json().booking;
    assert.equal(winner.host_mobile, host.mobile);

    const details = (await request('GET', `/api/properties/${first.propertyId}`)).json();
    assert.equal(details.property.booked.length, 1);
    const search = await request('GET', '/api/properties?check_in=2099-01-12&check_out=2099-01-13');
    assert.ok(!search.json().properties.some((p) => p.id === first.propertyId));
    const blocked = await request('DELETE', `/api/properties/${first.propertyId}`, {
      token: hostToken,
    });
    assert.equal(blocked.statusCode, 409, blocked.body);

    // The same account can host, but not book its own place.
    const own = await request('POST', '/api/bookings', {
      token: hostToken,
      payload: {
        property_id: first.propertyId,
        check_in: '2099-03-01',
        check_out: '2099-03-02',
        guests: 1,
      },
    });
    assert.equal(own.statusCode, 400, own.body);
    const hosting = await request('GET', '/api/bookings?as=host', { token: hostToken });
    assert.ok(hosting.json().bookings.every((b) => b.side === 'HOST'));

    // The trip page: the guide and chat open up only for the confirmed stay.
    const loser = winner.id === first.booking.id ? second : first;
    const guest1 = winner.id === first.booking.id ? first : second;
    const guideUrl = `/api/bookings/guides/${first.propertyId}`;
    const guide = {
      address: '12 Lake Road, Pawna',
      check_in_time: '14:00',
      check_out_time: '11:00',
    };
    const saved = await request('PUT', guideUrl, { token: hostToken, payload: guide });
    assert.equal(saved.statusCode, 200, saved.body);
    const notOwner = await request('GET', guideUrl, { token: guest1.token });
    assert.equal(notOwner.statusCode, 404, notOwner.body);

    const trip = async (who) =>
      (await request('GET', `/api/bookings/${who.booking.id}`, { token: who.token })).json();
    assert.equal((await trip(guest1)).guide.address, guide.address);
    assert.equal((await trip(loser)).guide, null, 'no address before confirmation');

    const chat = (who, token, body) =>
      request('POST', `/api/bookings/${who.booking.id}/messages`, { token, payload: { body } });
    assert.equal((await chat(loser, loser.token, 'hi')).statusCode, 409);
    assert.equal((await chat(guest1, guest1.token, 'What time can we arrive?')).statusCode, 201);
    assert.equal((await chat(guest1, hostToken, 'Any time after two.')).statusCode, 201);
    assert.equal((await chat(guest1, loser.token, 'let me in')).statusCode, 404);
    const thread = await request('GET', `/api/bookings/${winner.id}/messages`, {
      token: hostToken,
    });
    assert.deepEqual(
      thread.json().messages.map((m) => m.mine),
      [false, true],
    );

    // Pretend payment: only the guest, only once.
    const pay = (token) => request('POST', `/api/bookings/${winner.id}/pay`, { token });
    assert.equal((await pay(hostToken)).statusCode, 403);
    const paid = await pay(guest1.token);
    assert.equal(paid.statusCode, 201, paid.body);
    assert.equal(paid.json().payment.amount, winner.total_price);
    assert.equal((await pay(guest1.token)).statusCode, 409);
    assert.equal((await trip(guest1)).booking.paid, true);

    // Reviews: not before check-out, once, and then visible on the public listing.
    const review = { rating: 5, comment: 'Quiet and clean.' };
    const write = (token) =>
      request('POST', `/api/bookings/${winner.id}/review`, { token, payload: review });
    assert.equal((await write(guest1.token)).statusCode, 409, 'the stay has not happened yet');
    await pool.query(
      `UPDATE bookings SET check_in = '2020-01-01', check_out = '2020-01-03' WHERE id = $1`,
      [winner.id],
    );
    assert.equal((await write(hostToken)).statusCode, 403);
    assert.equal((await write(guest1.token)).statusCode, 201);
    assert.equal((await write(guest1.token)).statusCode, 409);
    const answer = () =>
      request('POST', `/api/bookings/${winner.id}/review/reply`, {
        token: hostToken,
        payload: { reply: 'Come again!' },
      });
    assert.equal((await answer()).statusCode, 200);
    assert.equal((await answer()).statusCode, 409);
    const rated = (await request('GET', `/api/properties/${first.propertyId}`)).json().property;
    assert.equal(rated.rating, 5);
    assert.equal(rated.review_count, 1);
    assert.equal(rated.reviews[0].reply, 'Come again!');
    // Put the dates back for the checks below.
    await pool.query(`UPDATE bookings SET check_in = $2, check_out = $3 WHERE id = $1`, [
      winner.id,
      winner.check_in,
      winner.check_out,
    ]);

    // A third account cannot touch someone else's booking.
    const third = await ask('9100000013', '2099-02-01', '2099-02-02');
    const stranger = await request('PATCH', `/api/bookings/${winner.id}`, {
      token: third.token,
      payload: { action: 'cancel' },
    });
    assert.equal(stranger.statusCode, 404, stranger.body);
  });

  it('suspends a user and blocks them straight away', async () => {
    await pool.query(
      `INSERT INTO users (name, email, mobile, role, is_verified)
       VALUES ('Admin', 'admin@example.com', '9100000000', 'ADMIN', TRUE)`,
    );
    await request('POST', '/api/auth/otp/request', { payload: { mobile: '9100000000' } });
    const admin = await request('POST', '/api/auth/otp/verify', {
      payload: { mobile: '9100000000', otp: '123456' },
    });
    assert.equal(admin.statusCode, 200, admin.body);

    const suspended = await request('PATCH', `/api/admin/users/${host.id}/suspend`, {
      token: admin.json().accessToken,
      payload: { is_suspended: true },
    });
    assert.equal(suspended.statusCode, 200, suspended.body);

    const blocked = await request('GET', '/api/properties/my-properties', {
      token: host.session.accessToken,
    });
    assert.equal(blocked.statusCode, 403, blocked.body);

    const publicList = (await request('GET', '/api/properties')).json();
    assert.equal(publicList.total, 0, 'a suspended host has no public listings');

    const adminToken = admin.json().accessToken;
    const asAdmin = (method, url, payload) => request(method, url, { token: adminToken, payload });
    await asAdmin('PATCH', `/api/admin/users/${host.id}/suspend`, { is_suspended: false });

    const [listing] = (await asAdmin('GET', '/api/admin/properties?q=Cheap')).json().properties;
    const hide = await asAdmin('PATCH', `/api/admin/properties/${listing.id}/visibility`, {
      hidden: true,
    });
    assert.equal(hide.statusCode, 200, hide.body);
    assert.equal((await request('GET', `/api/properties/${listing.id}`)).statusCode, 404);

    const stats = await asAdmin('GET', '/api/admin/stats');
    assert.equal(stats.json().stats.hidden, 1, stats.body);
    const users = await asAdmin('GET', '/api/admin/users?role=MEMBER');
    assert.ok(users.json().users.length > 1, users.body);
    const audit = (await asAdmin('GET', '/api/admin/audit')).json().entries;
    assert.deepEqual(
      audit.map((entry) => entry.action),
      ['LISTING_HIDDEN', 'USER_UNSUSPENDED', 'USER_SUSPENDED'],
    );
    const reset = await asAdmin('POST', `/api/admin/users/${host.id}/reset-mpin`);
    assert.equal(reset.statusCode, 200, reset.body);
  });
});
