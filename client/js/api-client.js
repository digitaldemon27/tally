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
try { localStorage.removeItem('accessToken'); } catch { /* Storage disabled */ }

function getAuthToken() { return accessToken; }
function setAuthToken(token) { accessToken = token; }
function removeAuthToken() { accessToken = null; }

function tryRefreshToken() {
  if (refreshInFlight) return refreshInFlight;
  const refresh = async () => {
    const response = await fetch(API_ORIGIN + '/api/auth/refresh', {
      method: 'POST', credentials: 'include', signal: AbortSignal.timeout(10000)
    });
    if (response.status === 401) return false;
    if (!response.ok) throw new Error('Session service unavailable');
    setAuthToken((await response.json()).accessToken);
    return Boolean(accessToken);
  };
  const task = navigator.locks ? navigator.locks.request('tally-refresh', refresh) : refresh();
  refreshInFlight = task.finally(() => { refreshInFlight = null; });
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
  try {
    if (accessToken || await tryRefreshToken()) return true;
    window.location.replace('login.html');
  } catch {
    const main = document.querySelector('main') || document.body;
    const error = document.createElement('p');
    error.className = 'container';
    error.role = 'alert';
    error.textContent = 'Unable to connect to Tally. Your session may still be active. ';
    const retry = document.createElement('button');
    retry.className = 'btn btn-primary';
    retry.textContent = 'Retry';
    retry.onclick = () => location.reload();
    error.append(retry);
    main.replaceChildren(error);
  }
  return false;
}

// Every protected page uses the same session controls.
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    const buttons = document.querySelectorAll('#nav-logout-btn, #nav-logout-all-btn');
    // Send only the logout event. Credentials stay in memory and HTTP-only cookies.
    const channel = buttons.length && typeof BroadcastChannel === 'function'
      ? new BroadcastChannel('tally-session') : null;
    function signedOut() {
      removeAuthToken();
      location.replace('login.html');
    }
    if (channel) {
      channel.onmessage = event => {
        if (event.data === 'signed-out') signedOut();
      };
    }
    for (const button of buttons) {
      button.addEventListener('click', async () => {
        buttons.forEach(b => { b.disabled = true; });
        try {
          if (refreshInFlight) await refreshInFlight;
          await apiRequest(button.id === 'nav-logout-all-btn' ? '/auth/logout-all' : '/auth/logout', {method: 'POST'});
          channel?.postMessage('signed-out');
          signedOut();
        } catch (err) {
          if (err.status !== 401) alert('Sign out could not be confirmed. Please retry.');
          buttons.forEach(b => { b.disabled = false; });
        }
      });
    }
    if (buttons.length) {
      window.addEventListener('pageshow', event => {
        if (event.persisted) location.reload();
      });
    }
  });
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
    if (!page) throw new Error('Missing API response');
    if (!result) result = page.data;
    else if (Array.isArray(result)) result.push(...page.data);
    else {
      for (const [name, value] of Object.entries(page.data)) {
        if (Array.isArray(value) && name !== 'dates') result[name].push(...value);
        if (name === 'stats') Object.assign(result.stats, value);
      }
    }
    if (cursor && cursor === page.cursor) throw Error('Pagination failed');
    cursor = page.cursor;
  } while (cursor);
  return result;
}

async function requestPage(path, options = {}, retried = false) {
  // Measure a complete logical request, including a possible token refresh.
  if (typeof window === 'undefined' || retried) return sendRequest(path, options, retried);
  const start = performance.now();
  let failed = true;
  try {
    const result = await sendRequest(path, options, false);
    failed = false;
    return result;
  } finally {
    window.dispatchEvent(new CustomEvent('tally:request', {
      detail: {ms: performance.now() - start, failed}
    }));
  }
}

async function sendRequest(path, options, retried) {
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
    throw Object.assign(new Error('Please sign in again.'), {status: 401});
  }

  let data = {};
  try {
    data = await response.json();
  } catch (err) {
    throw new Error('Unexpected server response. Reload to check the saved state.');
  }

  if (!response.ok || data?.success === false) {
    const reason = Object.values(data?.errors || {})[0] || data?.message || `Request failed (${response.status})`;
    throw Object.assign(new Error(reason), {status: response.status});
  }

  return {data, cursor: response.headers.get("X-Next-Cursor")};
}
