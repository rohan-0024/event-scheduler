// ============================================
// ChronoQ — HTTP Webhook Job Handler
// ============================================
// Executes HTTP requests to external endpoints.

/**
 * HTTP webhook handler — makes an actual HTTP request.
 * @param {object} payload
 * @param {string} payload.url - Target URL
 * @param {string} [payload.method] - HTTP method (default: POST)
 * @param {object} [payload.headers] - Custom headers
 * @param {object} [payload.body] - Request body
 * @param {number} [payload.timeout_ms] - Request timeout
 * @param {object} job - Full job row
 * @returns {Promise<object>} Response summary
 */
export async function httpHandler(payload, job) {
  const {
    url,
    method = 'POST',
    headers = {},
    body = null,
    timeout_ms = 30000,
  } = payload;

  if (!url) {
    throw new Error('HTTP webhook requires a "url" in payload');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeout_ms);

  try {
    const fetchOptions = {
      method: method.toUpperCase(),
      headers: {
        'Content-Type': 'application/json',
        'X-ChronoQ-Job-Id': job.id,
        'X-ChronoQ-Attempt': String(job.attempt_number),
        ...headers,
      },
      signal: controller.signal,
    };

    if (body && ['POST', 'PUT', 'PATCH'].includes(method.toUpperCase())) {
      fetchOptions.body = JSON.stringify(body);
    }

    const response = await fetch(url, fetchOptions);
    const responseText = await response.text();

    let responseBody;
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      responseBody = responseText.substring(0, 1000); // Truncate long responses
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${responseText.substring(0, 500)}`);
    }

    return {
      status_code: response.status,
      response: responseBody,
      url,
      method,
    };
  } finally {
    clearTimeout(timeout);
  }
}
