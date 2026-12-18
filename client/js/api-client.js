/**
 * api-client.js — Tally shared fetch helper
 *
 * Every feature that talks to the backend imports `apiRequest` from here.
 * This ensures all authenticated, timezone-aware requests use the same
 * header pattern — one change here fixes every feature at once.
 *
 * HOW TO USE FROM A FEATURE FILE:
 *   const data = await apiRequest('/scorecard/today');
 *   const created = await apiRequest('/scorecard', { method: 'POST', body: JSON.stringify({ note, label }) });
 */

'use strict';

const API_ORIGIN = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? location.protocol + '//' + location.hostname + ':4000' : '';
let accessToken = null;
let refreshInFlight;
localStorage.removeItem('accessToken');

function getAuthToken() { return accessToken; }
function setAuthToken(token) { accessToken = token; }
function removeAuthToken() { accessToken = null; }

function tryRefreshToken() {
  if (refreshInFlight) return refreshInFlight;
  const refresh = async () => {
    const response = await fetch(API_ORIGIN + '/api/auth/refresh', {
      method: 'POST', credentials: 'include', signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return false;
    setAuthToken((await response.json()).accessToken);
    return Boolean(accessToken);
  };
  const task = navigator.locks ? navigator.locks.request('tally-refresh', refresh) : refresh();
  refreshInFlight = task.catch(() => false).finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

/**
 * Normalizes MongoDB _id and id properties.
 */
function getItemId(obj) {
  if (!obj) return null;
  return obj._id || obj.id || null;
}

/**
 * Call this at the very top of any page that requires login.
 * If there's no token, sends the user to sign in.
 */
async function requireAuth() {
  if (!accessToken && !await tryRefreshToken()) {
    window.location.href = 'login.html';
    return false;
  }
  return true;
}

/**
 * Returns the browser's local IANA timezone string (e.g. 'Asia/Kolkata').
 */
function getUserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (_) {
    return 'UTC';
  }
}

/**
 * Core fetch wrapper.
 */
async function apiRequest(path, options = {}) {
  let result;
  let cursor;
  do {
    const url = cursor ? path + (path.includes('?') ? '&' : '?') + 'after=' + cursor : path;
    const page = await requestPage(url, options);
    if (!page) return;
    if (!result) result = page.data;
    else if (Array.isArray(result)) result.push(...page.data);
    else {
      for (const [name, value] of Object.entries(page.data)) {
        if (Array.isArray(value)) result[name].push(...value);
        if (name === 'stats') Object.assign(result.stats, value);
      }
    }
    if (cursor && cursor === page.cursor) throw Error('Pagination failed');
    cursor = page.cursor;
  } while (cursor);
  return result;
}

async function requestPage(path, options = {}, retried = false) {
  const token = getAuthToken();
  const normalizedPath = path.startsWith('/api/') ? path : `/api${path.startsWith('/') ? '' : '/'}${path}`;
  const fullUrl = `${API_ORIGIN}${normalizedPath}`;

  let response;
  try {
    response = await fetch(fullUrl, {
      signal: AbortSignal.timeout(25000),
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? {Authorization: `Bearer ${token}`} : {}),
        'X-Timezone': getUserTimezone(),
        ...(options.headers || {}),
      },
    });
  } catch (networkError) {
    throw new Error('Network error — check your connection and try again.');
  }

  const isAuthRoute = normalizedPath.includes('/auth/login') ||
                      normalizedPath.includes('/auth/register') ||
                      normalizedPath.includes('/auth/verify-token') ||
                      normalizedPath.includes('/auth/set-password') ||
                      normalizedPath.includes('/auth/forgot-password') ||
                      normalizedPath.includes('/auth/reset-password');

  if (response.status === 401 && !isAuthRoute) {
    const refreshed = !retried && (token !== accessToken || await tryRefreshToken());
    if (refreshed) {
      return requestPage(path, options, true);
    }
    removeAuthToken();
    if (typeof window !== 'undefined' && !window.location.pathname.endsWith('login.html')) {
      window.location.href = 'login.html';
    }
    return;
  }

  let data = {};
  try {
    data = await response.json();
  } catch (err) {
    console.error('Failed to parse API response JSON:', err);
  }

  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }

  return {data, cursor: response.headers.get("X-Next-Cursor")};
}
