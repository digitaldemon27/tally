/**
 * Buddy Claim Landing Page (`buddy-claim.html`) Integration
 * Wires invite link claiming to POST /api/buddy/claim/:token
 */

document.addEventListener('DOMContentLoaded', () => {
  initBuddyClaimPage();
});

async function initBuddyClaimPage() {
  const loadingState = document.getElementById('claim-state-loading');
  const successState = document.getElementById('claim-state-success');
  const errorState = document.getElementById('claim-state-error');
  const errorText = document.getElementById('claim-error-text');

  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || sessionStorage.getItem('pendingBuddy');

  if (!token) {
    showClaimError('No claim token found in URL. Please use the link provided by your friend.');
    return;
  }

  // Auth Guard — redirects to login.html if not authenticated
  if (!/^[a-f0-9]{64}$/.test(token)) return showClaimError('Invalid invitation.');
  sessionStorage.setItem('pendingBuddy', token);
  history.replaceState(null, '', location.pathname);
  if (!await requireAuth()) return;

  try {
    const data = await apiRequest(`/buddy/claim/${encodeURIComponent(token)}`, {
      method: 'POST'
    });

    if (data && (data.success || data.pairing)) {
      sessionStorage.removeItem('pendingBuddy');
      const pairing = data.pairing || data;
      const identityId = pairing.identityId || data.identityId;

      if (loadingState) loadingState.style.display = 'none';
      if (successState) successState.style.display = 'block';

      setTimeout(() => {
        window.location.href = `buddy-view.html?identityId=${encodeURIComponent(identityId)}`;
      }, 1200);
    } else {
      throw new Error(data.message || 'Failed to claim buddy link.');
    }
  } catch (err) {
    if (err.status >= 400 && err.status < 500 && err.status !== 429) sessionStorage.removeItem('pendingBuddy');
    showClaimError(err.message || 'This invite link is invalid, expired, or already claimed.');
  }

  function showClaimError(msg) {
    if (loadingState) loadingState.style.display = 'none';
    if (errorState) errorState.style.display = 'block';
    if (errorText) errorText.textContent = msg;
  }
}
