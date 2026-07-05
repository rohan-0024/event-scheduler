// ============================================
// ChronoQ — API Client
// ============================================

const API_BASE = '/api/v1';

/** Get stored auth token */
function getToken() {
  return localStorage.getItem('chronoq_token');
}

/** Set auth token */
export function setToken(token) {
  localStorage.setItem('chronoq_token', token);
}

/** Set refresh token */
export function setRefreshToken(token) {
  localStorage.setItem('chronoq_refresh_token', token);
}

/** Clear auth */
export function clearAuth() {
  localStorage.removeItem('chronoq_token');
  localStorage.removeItem('chronoq_refresh_token');
}

/** Check if authenticated */
export function isAuthenticated() {
  return !!getToken();
}

/**
 * Make an authenticated API request.
 */
async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const token = getToken();

  const config = {
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...options.headers,
    },
    ...options,
  };

  if (config.body && typeof config.body === 'object' && !(config.body instanceof FormData)) {
    config.body = JSON.stringify(config.body);
  }

  const response = await fetch(url, config);

  // Handle token expiry
  if (response.status === 401) {
    const refreshToken = localStorage.getItem('chronoq_refresh_token');
    if (refreshToken) {
      try {
        const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (refreshRes.ok) {
          const { data } = await refreshRes.json();
          setToken(data.accessToken);
          setRefreshToken(data.refreshToken);
          // Retry original request
          config.headers.Authorization = `Bearer ${data.accessToken}`;
          const retryRes = await fetch(url, config);
          if (!retryRes.ok) {
            const err = await retryRes.json().catch(() => ({}));
            throw new Error(err.error?.message || `HTTP ${retryRes.status}`);
          }
          return retryRes.json();
        }
      } catch {
        // Refresh failed
      }
    }
    clearAuth();
    window.location.href = '/login';
    throw new Error('Session expired');
  }

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error?.message || `HTTP ${response.status}`);
  }

  return response.json();
}

// ── Auth ─────────────────────────────────────
export const auth = {
  login: (body) => request('/auth/login', { method: 'POST', body }),
  register: (body) => request('/auth/register', { method: 'POST', body }),
  me: () => request('/auth/me'),
  logout: () => request('/auth/logout', { method: 'POST' }),
};

// ── Organizations & Projects ─────────────────
export const orgs = {
  list: () => request('/orgs'),
  create: (body) => request('/orgs', { method: 'POST', body }),
  projects: (orgId, query = '') => request(`/orgs/${orgId}/projects?${query}`),
  createProject: (orgId, body) => request(`/orgs/${orgId}/projects`, { method: 'POST', body }),
};

export const projects = {
  get: (id) => request(`/projects/${id}`),
};

// ── Queues ───────────────────────────────────
export const queues = {
  list: (projectId, query = '') => request(`/projects/${projectId}/queues?${query}`),
  get: (id) => request(`/queues/${id}`),
  create: (projectId, body) => request(`/projects/${projectId}/queues`, { method: 'POST', body }),
  update: (id, body) => request(`/queues/${id}`, { method: 'PATCH', body }),
  pause: (id) => request(`/queues/${id}/pause`, { method: 'POST' }),
  resume: (id) => request(`/queues/${id}/resume`, { method: 'POST' }),
  stats: (id, hours = 24) => request(`/queues/${id}/stats?hours=${hours}`),
  dlq: (id, query = '') => request(`/queues/${id}/dlq?${query}`),
};

// ── Jobs ─────────────────────────────────────
export const jobs = {
  list: (queueId, query = '') => request(`/queues/${queueId}/jobs?${query}`),
  get: (id) => request(`/jobs/${id}`),
  create: (queueId, body) => request(`/queues/${queueId}/jobs`, { method: 'POST', body }),
  createBatch: (queueId, body) => request(`/queues/${queueId}/jobs/batch`, { method: 'POST', body }),
  createCron: (queueId, body) => request(`/queues/${queueId}/jobs/cron`, { method: 'POST', body }),
  retry: (id) => request(`/jobs/${id}/retry`, { method: 'POST' }),
  cancel: (id) => request(`/jobs/${id}/cancel`, { method: 'POST' }),
  logs: (id, query = '') => request(`/jobs/${id}/logs?${query}`),
  executions: (id) => request(`/jobs/${id}/executions`),
};

// ── Workers ──────────────────────────────────
export const workers = {
  list: (query = '') => request(`/workers?${query}`),
  get: (id) => request(`/workers/${id}`),
  overview: () => request('/workers/overview'),
};

// ── Metrics ──────────────────────────────────
export const metrics = {
  overview: () => request('/metrics/overview'),
  throughput: (hours = 24, interval = 'hour') =>
    request(`/metrics/throughput?hours=${hours}&interval=${interval}`),
  queues: () => request('/metrics/queues'),
};

// ── DLQ ──────────────────────────────────────
export const dlq = {
  retry: (id) => request(`/dlq/${id}/retry`, { method: 'POST' }),
  discard: (id) => request(`/dlq/${id}/discard`, { method: 'POST' }),
};

// ── Retry Policies ───────────────────────────
export const retryPolicies = {
  list: () => request('/retry-policies'),
  create: (body) => request('/retry-policies', { method: 'POST', body }),
};
