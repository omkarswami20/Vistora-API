const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestApp, login } = require('./helpers/build-test-app');

describe('properties: public detail endpoint', () => {
  let app;
  before(async () => ({ app } = await buildTestApp()));
  after(() => app.close());

  it('shows the host name but never the host email or mobile', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/properties/1' });

    assert.equal(res.statusCode, 200);
    const { property } = res.json();
    assert.equal(property.title, 'Sea View Villa');
    assert.equal(property.host_name, 'Demo Host');
    assert.equal(property.host_email, undefined);
    assert.equal(property.host_mobile, undefined);
    assert.doesNotMatch(res.body, /@test\.com|9000000001/);
  });

  it('returns 404 for a deactivated listing', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/properties/2' });
    assert.equal(res.statusCode, 404);
  });

  it('returns 404 for a property that does not exist', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/properties/999' });
    assert.equal(res.statusCode, 404);
  });

  it('rejects a non-numeric id with 400', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/properties/abc' });
    assert.equal(res.statusCode, 400);
  });
});

describe('properties: edit and delete', () => {
  let app;
  let pg;
  let owner;
  let otherHost;
  let guest;

  before(async () => {
    ({ app, pg } = await buildTestApp());
    pg.state.users.push({ ...pg.state.users[1], id: 9, mobile: '9000000009' });
    owner = (await login(app, '9000000001', '123456')).accessToken;
    otherHost = (await login(app, '9000000009', '123456')).accessToken;
    guest = (await login(app, '9000000002', '123456')).accessToken;
  });
  after(() => app.close());

  const send = (method, id, token, payload) =>
    app.inject({
      method,
      url: `/api/properties/${id}`,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      payload,
    });

  it('requires a logged-in HOST', async () => {
    assert.equal((await send('PATCH', 1, undefined, { title: 'New' })).statusCode, 401);
    assert.equal((await send('DELETE', 1, guest)).statusCode, 403);
  });

  it('hides other hosts listings behind a 404 and changes nothing', async () => {
    assert.equal((await send('PATCH', 1, otherHost, { title: 'Mine now' })).statusCode, 404);
    assert.equal((await send('DELETE', 1, otherHost)).statusCode, 404);
    assert.equal(pg.state.properties[0].title, 'Sea View Villa');
  });

  it('changes only the fields sent', async () => {
    const res = await send('PATCH', 1, owner, { price_per_night: 9000 });

    assert.equal(res.statusCode, 200, res.body);
    assert.equal(res.json().property.price_per_night, '9000');
    assert.equal(res.json().property.title, 'Sea View Villa');
  });

  it('rejects an empty body, host_id and non-http image links', async () => {
    for (const body of [{}, { host_id: 9 }, { images: ['javascript:alert(1)'] }]) {
      assert.equal((await send('PATCH', 1, owner, body)).statusCode, 400, JSON.stringify(body));
    }
  });

  it('lets the owner delete once', async () => {
    assert.equal((await send('DELETE', 2, owner)).statusCode, 200);
    assert.equal((await send('DELETE', 2, owner)).statusCode, 404);
  });
});
