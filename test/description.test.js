const { describe, it, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestApp, login, adminToken } = require('./helpers/build-test-app');

const llmEnv = {
  LLM_API_KEY: 'test-key',
  LLM_BASE_URL: 'https://llm.example.com/v1',
  LLM_MODEL: 'test-model',
};
const payload = { title: 'Sea View Villa', location: 'Goa', amenities: ['WiFi'] };

// What an OpenAI-compatible API answers with.
const llmReply = (content) => async () => Response.json({ choices: [{ message: { content } }] });

describe('properties: AI description', () => {
  let app;
  let fetchMock;

  async function start(env = llmEnv) {
    ({ app } = await buildTestApp(env));
  }

  async function generate({ token, body = payload } = {}) {
    const accessToken = token ?? (await login(app, '9000000001', '123456')).accessToken;
    return app.inject({
      method: 'POST',
      url: '/api/properties/generate-description',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: body,
    });
  }

  beforeEach(() => {
    fetchMock = mock.method(globalThis, 'fetch', llmReply('{"description":"A villa in Goa."}'));
  });
  afterEach(async () => {
    mock.restoreAll();
    await app.close();
  });

  it('returns the draft and sends the host text only as user data', async () => {
    await start();
    const res = await generate();

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { description: 'A villa in Goa.' });
    const [url, options] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://llm.example.com/v1/chat/completions');
    const [system, user] = JSON.parse(options.body).messages;
    assert.doesNotMatch(system.content, /Sea View Villa/);
    assert.equal(JSON.parse(user.content).title, 'Sea View Villa');
  });

  it('accepts a reply wrapped in a code fence', async () => {
    await start();
    fetchMock.mock.mockImplementation(llmReply('```json\n{"description":"Fenced."}\n```'));
    assert.deepEqual((await generate()).json(), { description: 'Fenced.' });
  });

  it('is forbidden for an admin and never calls the LLM', async () => {
    await start();
    const res = await generate({ token: await adminToken(app) });
    assert.equal(res.statusCode, 403);
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  it('rejects oversized input', async () => {
    await start();
    const res = await generate({ body: { ...payload, highlights: 'a'.repeat(501) } });
    assert.equal(res.statusCode, 400);
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  it('answers 503 when no provider is configured', async () => {
    await start({ LLM_API_KEY: '', LLM_BASE_URL: '', LLM_MODEL: '' });
    const res = await generate();
    assert.equal(res.statusCode, 503);
    assert.match(res.json().message, /not set up/);
  });

  it('answers 502 when the reply is not the expected JSON', async () => {
    await start();
    fetchMock.mock.mockImplementation(llmReply('Sure! Here is your description.'));
    assert.equal((await generate()).statusCode, 502);
  });

  const invalidJson = () =>
    Response.json({ error: { code: 'json_validate_failed' } }, { status: 400 });

  it('retries once when the model fails to produce JSON', async () => {
    await start();
    fetchMock.mock.mockImplementationOnce(async () => invalidJson());
    const res = await generate();

    assert.equal(res.statusCode, 200);
    assert.equal(fetchMock.mock.callCount(), 2);
  });

  it('gives up after the second failure', async () => {
    await start();
    fetchMock.mock.mockImplementation(async () => invalidJson());

    assert.equal((await generate()).statusCode, 502);
    assert.equal(fetchMock.mock.callCount(), 2);
  });

  it('answers 504 on a timeout', async () => {
    await start();
    fetchMock.mock.mockImplementation(async () => {
      throw new DOMException('timed out', 'TimeoutError');
    });
    assert.equal((await generate()).statusCode, 504);
  });

  it('answers 503 when the provider rate limits us', async () => {
    await start();
    fetchMock.mock.mockImplementation(async () => new Response('', { status: 429 }));
    assert.equal((await generate()).statusCode, 503);
  });

  it('allows 5 requests a minute per host', async () => {
    await start();
    const { accessToken } = await login(app, '9000000001', '123456');
    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/properties/generate-description',
        headers: { authorization: `Bearer ${accessToken}` },
        payload,
      });
      statuses.push(res.statusCode);
    }
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
  });

  it('does not spend the AI limit on other host routes', async () => {
    await start();
    const { accessToken } = await login(app, '9000000001', '123456');
    const headers = { authorization: `Bearer ${accessToken}` };

    for (let i = 0; i < 8; i += 1) {
      const res = await app.inject({ method: 'DELETE', url: '/api/properties/999', headers });
      assert.equal(res.statusCode, 404);
    }
    const draft = await app.inject({
      method: 'POST',
      url: '/api/properties/generate-description',
      headers,
      payload,
    });
    assert.equal(draft.statusCode, 200);
  });

  it('lists amenities without logging in', async () => {
    await start();
    const res = await app.inject({ method: 'GET', url: '/api/properties/amenities' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().amenities.length, 2);
  });
});
