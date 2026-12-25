const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestApp } = require('./helpers/build-test-app');

describe('swagger docs', () => {
  let app, spec;
  before(async () => {
    ({ app } = await buildTestApp());
    spec = (await app.inject({ method: 'GET', url: '/docs/json' })).json();
  });
  after(() => app.close());

  it('serves the Swagger UI', async () => {
    const res = await app.inject({ method: 'GET', url: '/docs/' });
    assert.equal(res.statusCode, 200);
  });

  it('documents every public endpoint', () => {
    const paths = Object.keys(spec.paths);
    for (const expected of [
      '/health',
      '/api/auth/register',
      '/api/auth/otp/verify',
      '/api/auth/refresh',
      '/api/properties/{id}',
      '/api/admin/users/{id}/suspend',
    ]) {
      assert.ok(paths.includes(expected), `missing ${expected}`);
    }
  });

  it('gives every endpoint a tag, a summary and a description', () => {
    for (const [path, operations] of Object.entries(spec.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        const { tags, summary, description } = operation;
        assert.ok(tags?.length && summary && description, `undocumented: ${method} ${path}`);
      }
    }
  });

  it('generates request bodies from the Zod schemas', () => {
    const body =
      spec.paths['/api/auth/register'].post.requestBody.content['application/json'].schema;
    assert.deepEqual(body.required.sort(), ['email', 'mobile', 'name']);
    assert.equal(body.additionalProperties, false);
  });

  it('declares bearer auth on protected routes only', () => {
    assert.ok(spec.components.securitySchemes.bearerAuth);
    assert.ok(spec.paths['/api/auth/logout-all'].post.security);
    assert.equal(spec.paths['/health'].get.security, undefined);
  });
});

describe('public routes and validation', () => {
  let app;
  before(async () => ({ app } = await buildTestApp()));
  after(() => app.close());

  it('GET /health', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { message: 'API is running' });
  });

  it('GET /health/database', async () => {
    const res = await app.inject({ method: 'GET', url: '/health/database' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().message, 'Database connected');
  });

  it('property list is public and paginated', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/properties?limit=5' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { count: 0, total: 0, properties: [] });
  });

  it('rejects limit above 100', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/properties?limit=500' });
    assert.equal(res.statusCode, 400);
  });

  it('rejects a non-numeric property id', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/properties/abc' });
    assert.equal(res.statusCode, 400);
  });

  it('rejects malformed JSON', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { 'content-type': 'application/json' },
      payload: '{bad json',
    });
    assert.equal(res.statusCode, 400);
  });
});
