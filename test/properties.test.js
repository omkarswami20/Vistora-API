const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestApp } = require('./helpers/build-test-app');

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
