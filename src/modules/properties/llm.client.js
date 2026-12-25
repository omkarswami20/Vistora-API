const AppError = require('../../utils/appError');

// A 5xx whose message is safe to show the user (the error handler hides all others).
function llmError(message, statusCode, cause) {
  return Object.assign(new AppError(message, statusCode), { expose: true, cause });
}

// Talks to any OpenAI-compatible "chat completions" API (Groq, OpenRouter, OpenAI, ...), so the
// provider is chosen with environment variables, not code. Returns null when it is not configured.
function createLlmClient({ config, logger }) {
  const { LLM_API_KEY: apiKey, LLM_BASE_URL: baseUrl, LLM_MODEL: model } = config;
  if (!apiKey || !baseUrl || !model) return null;

  async function send(system, user) {
    let response;
    try {
      response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.7,
          max_tokens: 1000,
        }),
        signal: AbortSignal.timeout(config.LLM_TIMEOUT_MS),
      });
    } catch (error) {
      if (error.name === 'TimeoutError') {
        throw llmError('The AI service took too long. Please try again.', 504, error);
      }
      throw llmError('Could not reach the AI service. Please try again.', 502, error);
    }

    if (response.ok) return { response };
    const body = await response.json().catch(() => null);
    return { response, errorCode: body?.error?.code };
  }

  return {
    // Sends a system + user message and returns the model's reply as text.
    async complete({ system, user }) {
      // In JSON mode a model sometimes produces nothing usable and the provider answers 400
      // `json_validate_failed`. The same request usually works, so it is sent once more.
      let { response, errorCode } = await send(system, user);
      if (errorCode === 'json_validate_failed') {
        ({ response, errorCode } = await send(system, user));
      }

      if (!response.ok) {
        // Status and code only: the provider's error body can echo request data.
        logger.warn(`LLM request failed with status ${response.status} ${errorCode ?? ''}`);
        if (response.status === 429) {
          throw llmError('The AI service is busy. Please try again in a minute.', 503);
        }
        throw llmError('The AI service returned an error. Please try again.', 502);
      }

      const body = await response.json().catch(() => null);
      const content = body?.choices?.[0]?.message?.content;
      if (typeof content !== 'string') {
        throw llmError('The AI service sent an unexpected reply. Please try again.', 502);
      }
      return content;
    },
  };
}

module.exports = { createLlmClient, llmError };
