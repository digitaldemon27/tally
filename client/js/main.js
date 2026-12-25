/**
 * main.js — Tally
 * Handles: Nav scroll shadow, Scroll reveal, Smooth scroll,
 *          Interactive vote demo, Form validation (name, email,
 *          password strength, confirm password), Password toggles.
 *          Also drives: verify-email, set-password, dashboard, identity detail pages.
 */

'use strict';

document.addEventListener('DOMContentLoaded', () => {
  initNav();
  initScrollReveal();
  initSmoothScroll();
  initVoteDemo();
});

/* ============================================================
   NAV — Add shadow / border on scroll
   ============================================================ */
function initNav() {
  const nav = document.querySelector('.site-nav');
  if (!nav) return;

  const onScroll = () => {
    nav.classList.toggle('scrolled', window.scrollY > 10);
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const links = nav.querySelector('.nav-links');
  if (!links) return;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'btn btn-ghost nav-toggle';
  links.id ||= 'navigation-links';
  toggle.setAttribute('aria-controls', links.id);
  function expand(open) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close menu' : 'Menu';
    links.classList.toggle('expanded', open);
  }
  expand(false);
  links.before(toggle);
  toggle.addEventListener('click', () => expand(!links.classList.contains('expanded')));
  document.addEventListener('click', e => {
    if (links.classList.contains('expanded') && (!nav.contains(e.target) || e.target.closest('.nav-links a'))) expand(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && links.classList.contains('expanded')) {
      expand(false);
      toggle.focus();
    }
  });
}

/* ============================================================
   SCROLL REVEAL — IntersectionObserver fallback for Firefox
   (Chrome/Edge 115+ use CSS scroll-driven animations natively)
   ============================================================ */
function initScrollReveal() {
  const nativeSupport = window.CSS?.supports?.(
    '(animation-timeline: view()) and (animation-range: entry)'
  );

  if (nativeSupport) return; // CSS handles it

  const prefersReducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;

  const reveals = document.querySelectorAll('.reveal');
  if (!reveals.length) return;

  if (prefersReducedMotion || !window.IntersectionObserver) {
    reveals.forEach(el => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );

  reveals.forEach(el => observer.observe(el));
}

/* ============================================================
   SMOOTH SCROLL — for anchor links
   ============================================================ */
function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', (e) => {
      const targetId = link.getAttribute('href');
      if (targetId === '#') return;
      const target = document.querySelector(targetId);
      if (!target) return;

      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      history.pushState(null, '', targetId);

      // Move focus to the target for keyboard/SR users
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    });
  });
}

/* ============================================================
   INTERACTIVE VOTE DEMO — Hero card
   ============================================================ */
function initVoteDemo() {
  const btn = document.getElementById('cast-vote-btn');
  const countEl = document.getElementById('hero-vote-count');
  if (!btn || !countEl) return;

  // Current demo vote state
  let votes = 13;

  // All individual tally SVG groups in the hero card
  const tallyGroups = document.querySelectorAll('.card-tally .tally-group');

  // Track which strokes have been "drawn" (we'll add new ones dynamically)
  let currentGroupIdx = 2; // 0-indexed; group 0 and 1 are full (5 strokes each)
  let currentStrokeIdx = 3; // group 2 already has 3 strokes (votes 11-13)

  // How many strokes to show in each group before creating a new group
  const STROKES_PER_GROUP = 5;

  // Stroke coords within a group SVG (4 verticals + 1 diagonal)
  const STROKE_DEFS = [
    { x1: 6, y1: 4, x2: 6, y2: 28 }, // vertical 1
    { x1: 16, y1: 4, x2: 16, y2: 28 }, // vertical 2
    { x1: 26, y1: 4, x2: 26, y2: 28 }, // vertical 3
    { x1: 36, y1: 4, x2: 36, y2: 28 }, // vertical 4
    { x1: 2, y1: 26, x2: 46, y2: 6 }, // diagonal cross
  ];

  // SVG viewBox widths per stroke count
  const GROUP_WIDTHS = [0, 16, 26, 36, 46, 52];

  function createNewGroup() {
    const container = document.querySelector('.card-tally .tally-marks');
    if (!container) return null;

    const wrap = document.createElement('div');
    wrap.className = 'tally-group';

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'tally-svg');
    svg.setAttribute('height', '32');
    svg.setAttribute('viewBox', '0 0 16 32');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.style.width = '16px';

    wrap.appendChild(svg);
    container.appendChild(wrap);

    return wrap;
  }

  function addStrokeToGroup(groupEl, strokeIdx) {
    const svg = groupEl.querySelector('svg');
    if (!svg) return;

    const def = STROKE_DEFS[strokeIdx];
    const isCross = strokeIdx === 4;
    const newWidth = isCross ? 52 : GROUP_WIDTHS[strokeIdx + 1];

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'tally-stroke');
    line.setAttribute('x1', def.x1);
    line.setAttribute('y1', def.y1);
    line.setAttribute('x2', def.x2);
    line.setAttribute('y2', def.y2);
    line.setAttribute('stroke', '#3D6B4F');
    line.setAttribute('stroke-width', '2.5');
    line.setAttribute('stroke-linecap', 'round');

    svg.setAttribute('viewBox', `0 0 ${newWidth} 32`);
    svg.style.width = `${newWidth}px`;

    svg.appendChild(line);

    // Trigger the CSS draw animation by forcing reflow
    line.getBoundingClientRect();
  }

  btn.addEventListener('click', () => {
    votes++;

    // Determine current group element
    let groupEls = document.querySelectorAll('.card-tally .tally-group');
    let currentGroup = groupEls[currentGroupIdx];

    // If this group is full (5 strokes done), start a new one
    if (currentStrokeIdx >= STROKES_PER_GROUP) {
      currentGroup = createNewGroup();
      currentGroupIdx++;
      currentStrokeIdx = 0;
      groupEls = document.querySelectorAll('.card-tally .tally-group');
      currentGroup = groupEls[currentGroupIdx];
    }

    addStrokeToGroup(currentGroup, currentStrokeIdx);
    currentStrokeIdx++;

    // Update vote count
    countEl.textContent = `${votes} votes`;

    // Button micro-feedback
    btn.textContent = 'Vote cast! ✓';
    btn.setAttribute('aria-label', `Voted! Total: ${votes} votes`);
    setTimeout(() => {
      btn.textContent = 'Cast another vote ✓';
      btn.setAttribute('aria-label', 'Cast a demo vote');
    }, 900);
  });
}

/* ============================================================
   SIGN-UP FORM — Full client-side validation
   ============================================================ */
/* ---- Password show/hide toggle ---------------------------- */
function initPasswordToggle(btnId, inputId, iconId) {
  const btn = document.getElementById(btnId);
  const input = document.getElementById(inputId);
  const icon = document.getElementById(iconId);
  if (!btn || !input) return;

  if (btn.dataset.toggleInitialized) return;
  btn.dataset.toggleInitialized = 'true';

  const EYE_OPEN = `
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
    <circle cx="12" cy="12" r="3"/>
  `;
  const EYE_SLASH = `
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
    <line x1="1" y1="1" x2="23" y2="23"/>
  `;

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    btn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    if (icon) icon.innerHTML = isHidden ? EYE_SLASH : EYE_OPEN;
  });
}

/* ---- Validation helpers ----------------------------------- */

/**
 * Show or clear an error message on a field.
 * @param {HTMLElement} input      - The input element.
 * @param {string}      errorBoxId - ID of the .field-error div.
 * @param {string}      errorTextId- ID of the span inside the error div.
 * @param {string}      iconId     - ID of the status icon span.
 * @param {string|null} message    - Error message or null for valid state.
 */
function setFieldState(input, errorBoxId, errorTextId, iconId, message) {
  const errorBox = document.getElementById(errorBoxId);
  const errorText = document.getElementById(errorTextId);
  const icon = document.getElementById(iconId);

  if (message) {
    // Error state
    input.classList.remove('is-valid');
    input.classList.add('is-error');
    input.setAttribute('aria-invalid', 'true');
    if (errorBox) errorBox.classList.add('visible');
    if (errorText) errorText.textContent = message;
    if (icon) { icon.textContent = ''; }
  } else {
    // Valid state
    input.classList.remove('is-error');
    input.classList.add('is-valid');
    input.setAttribute('aria-invalid', 'false');
    if (errorBox) errorBox.classList.remove('visible');
    if (errorText) errorText.textContent = '';
    if (icon) { icon.textContent = '✓'; icon.style.color = 'var(--moss)'; }
  }
}

function clearFieldState(input, errorBoxId, errorTextId, iconId) {
  const errorBox = document.getElementById(errorBoxId);
  const errorText = document.getElementById(errorTextId);
  const icon = document.getElementById(iconId);

  input.classList.remove('is-valid', 'is-error');
  input.removeAttribute('aria-invalid');
  if (errorBox) errorBox.classList.remove('visible');
  if (errorText) errorText.textContent = '';
  if (icon) icon.textContent = '';
}

/* ---- Username Validation ---------------------------------- */
function validateUsername(input) {
  const raw = input.value;
  const trimmed = raw.trim();

  // Empty
  if (raw.length === 0 || raw === '') {
    setFieldState(input, 'error-username', 'error-username-text', 'icon-username', 'Enter a username.');
    return false;
  }

  const usernameRegex = /^(?=.{3,30}$)[a-zA-Z0-9]+(?:[._-][a-zA-Z0-9]+)*$/;
  if (!usernameRegex.test(trimmed)) {
    setFieldState(
      input,
      'error-username',
      'error-username-text',
      'icon-username',
      'Username must be 3–30 characters long and may contain letters, numbers, dots (.), underscores (_) and hyphens (-). It cannot start or end with a special character or contain consecutive special characters.'
    );
    return false;
  }

  setFieldState(input, 'error-username', 'error-username-text', 'icon-username', null);
  return true;
}

/* ---- Email Validation ------------------------------------- */
function validateEmail(input) {
  const raw = input.value;
  const trimmed = raw.trim();

  if (raw.length === 0) {
    setFieldState(input, 'error-email', 'error-email-text', 'icon-email', 'Enter your email address.');
    return false;
  }

  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(trimmed)) {
    setFieldState(input, 'error-email', 'error-email-text', 'icon-email', 'Please enter a valid email address.');
    return false;
  }

  setFieldState(input, 'error-email', 'error-email-text', 'icon-email', null);
  return true;
}

/* ---- Utility: debounce ------------------------------------ */
function debounce(fn, wait) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

/* ---- Password Validation ------------------------------------------ */
function validatePassword(input) {
  const raw = input.value;

  // Empty
  if (raw.length === 0) {
    setFieldState(input, 'error-password', 'error-password-text', null, 'Enter a password.');
    return false;
  }
  // Too short
  if (raw.length < 8) {
    setFieldState(input, 'error-password', 'error-password-text', null, 'Password must be at least 8 characters.');
    return false;
  }
  // Must have at least one letter
  if (!/[a-zA-Z]/.test(raw)) {
    setFieldState(input, 'error-password', 'error-password-text', null, 'Add at least one letter.');
    return false;
  }
  // Must have at least one number
  if (!/[0-9]/.test(raw)) {
    setFieldState(input, 'error-password', 'error-password-text', null, 'Add at least one number.');
    return false;
  }

  setFieldState(input, 'error-password', 'error-password-text', null, null);
  return true;
}

/* ---- Confirm-password match check --------------------------------- */
function validatePasswordConfirm(confirmInput, passwordInput) {
  const cfm = confirmInput.value;
  const pw = passwordInput.value;

  if (cfm.length === 0) {
    setFieldState(confirmInput, 'error-password-confirm', 'error-password-confirm-text', null, 'Please confirm your password.');
    return false;
  }
  if (cfm !== pw) {
    setFieldState(confirmInput, 'error-password-confirm', 'error-password-confirm-text', null, "Passwords don't match.");
    return false;
  }

  setFieldState(confirmInput, 'error-password-confirm', 'error-password-confirm-text', null, null);
  return true;
}

/* ---- Strength meter ----------------------------------------------- */
function updateStrengthMeter(password) {
  const meter = document.getElementById('strength-meter-password');
  const bar1 = document.getElementById('strength-bar-1');
  const bar2 = document.getElementById('strength-bar-2');
  const bar3 = document.getElementById('strength-bar-3');
  const label = document.getElementById('strength-label');
  if (!meter || !bar1 || !bar2 || !bar3 || !label) return;

  // Show meter as soon as user starts typing
  if (password.length === 0) {
    meter.classList.remove('visible');
    return;
  }
  meter.classList.add('visible');

  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const meetsMin = password.length >= 8;
  const isLong = password.length >= 12;

  // Determine tier
  let tier = 'weak';
  if (meetsMin && hasLetter && hasNumber) {
    tier = isLong ? 'strong' : 'medium';
  }

  // Reset all bars
  [bar1, bar2, bar3].forEach(b => b.className = 'strength-bar');
  label.className = 'strength-label';

  if (tier === 'weak') {
    bar1.classList.add('weak');
    label.classList.add('weak');
    label.textContent = 'Weak';
  } else if (tier === 'medium') {
    bar1.classList.add('medium');
    bar2.classList.add('medium');
    label.classList.add('medium');
    label.textContent = 'Medium';
  } else {
    bar1.classList.add('strong');
    bar2.classList.add('strong');
    bar3.classList.add('strong');
    label.classList.add('strong');
    label.textContent = 'Strong';
  }
}

function relativeTime(isoStr) {
  const diffSec = Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const d = Math.floor(diffSec / 86400);
  return d === 1 ? 'yesterday' : `${d}d ago`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ============================================================
   SHARED MODAL HELPERS
   One generic open/close + focus-trap used by every modal.
   ============================================================ */

function openModal(overlayId, triggerEl, onClose) {
  const overlay = document.getElementById(overlayId);
  if (!overlay) return;
  overlay.classList.add('is-open');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';

  const focusable = getFocusableElements(overlay);
  if (focusable.length) focusable[0].focus();

  function onOverlayClick(e) { if (e.target === overlay) close(); }
  function onKeyDown(e) {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') trapFocus(e, overlay);
  }
  overlay.addEventListener('click', onOverlayClick);
  document.addEventListener('keydown', onKeyDown);

  function close() {
    if (overlay._close !== close) return;
    overlay._close = null;
    if (overlay.contains(document.activeElement)) document.activeElement.blur();
    overlay.classList.remove('is-open');
    overlay.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    overlay.removeEventListener('click', onOverlayClick);
    document.removeEventListener('keydown', onKeyDown);
    if (triggerEl) triggerEl.focus();
    if (onClose) onClose();
  }
  overlay._close = close;
}

function closeModal(overlayId) {
  const overlay = document.getElementById(overlayId);
  if (overlay && overlay._close) overlay._close();
}

function getFocusableElements(container) {
  return Array.from(container.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
  )).filter(el => !el.matches(':disabled, [type="hidden"], [tabindex="-1"]')
      && !el.closest('[hidden], [inert], [aria-hidden="true"]')
      && el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
}

function trapFocus(e, container) {
  const focusable = getFocusableElements(container);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/* ============================================================
   OVERFLOW MENUS — used on identity cards and habit rows
   ============================================================ */

function initOverflowMenus(root) {
  (root || document).querySelectorAll('.overflow-menu').forEach(menu => {
    const trigger = menu.querySelector('.overflow-menu__trigger');
    const dropdown = menu.querySelector('.overflow-menu__dropdown');
    if (!trigger || !dropdown) return;

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = menu.classList.contains('is-open');
      closeAllOverflowMenus();
      if (!isOpen) {
        menu.classList.add('is-open');
        const parentRow = menu.closest('.habit-row');
        if (parentRow) parentRow.classList.add('is-menu-open');
        trigger.setAttribute('aria-expanded', 'true');
        const first = dropdown.querySelector('[role="menuitem"]');
        if (first) first.focus();
      }
    });

    dropdown.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeAllOverflowMenus(); trigger.focus(); }
    });
  });

  // Close on outside click
  if (!root) {
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.overflow-menu')) closeAllOverflowMenus();
    });
  }
}

function closeAllOverflowMenus() {
  document.querySelectorAll('.overflow-menu.is-open').forEach(m => {
    m.classList.remove('is-open');
    const parentRow = m.closest('.habit-row');
    if (parentRow) parentRow.classList.remove('is-menu-open');
    const t = m.querySelector('.overflow-menu__trigger');
    if (t) t.setAttribute('aria-expanded', 'false');
  });
}
/* ============================================================
   MULTI-SELECT & BULK DELETE HELPERS (Part A)
   ============================================================ */

function initMultiSelect({
  containerEl,
  checkboxSelector,
  actionBarId,
  countId,
  cancelBtnId,
  deleteBtnId,
  archiveBtnId,
  itemNoun,
  onDelete,
  onArchive
}) {
  const bar = document.getElementById(actionBarId);
  const countEl = document.getElementById(countId);
  const cancelBtn = document.getElementById(cancelBtnId);
  const deleteBtn = document.getElementById(deleteBtnId);
  const archiveBtn = archiveBtnId ? document.getElementById(archiveBtnId) : null;
  if (!bar || !countEl || !cancelBtn || !deleteBtn) return;

  let freshArchive = null;

  const freshDelete = deleteBtn.cloneNode(true);
  deleteBtn.parentNode.replaceChild(freshDelete, deleteBtn);

  if (archiveBtn) {
    freshArchive = archiveBtn.cloneNode(true);
    archiveBtn.parentNode.replaceChild(freshArchive, archiveBtn);

    freshArchive.addEventListener('click', async () => {
      const selectedIds = Array.from(containerEl.querySelectorAll(checkboxSelector + ':checked')).map(cb => cb.dataset.id);
      if (selectedIds.length === 0) return;

      freshArchive.disabled = true;
      freshArchive.textContent = 'Archiving…';
      try {
        if (onArchive) await onArchive(selectedIds);
        bar.classList.remove('is-visible');
        containerEl.classList.remove('selection-mode');
        containerEl.querySelectorAll(checkboxSelector + ':checked').forEach(cb => { cb.checked = false; });
      } catch (err) {
        console.error('Bulk archive failed:', err);
      } finally {
        updateBar();
        freshArchive.textContent = 'Archive Selected';
      }
    });
  }

  const manage=document.createElement('button');
  manage.type='button';
  manage.className='btn btn-ghost manage-selection';
  manage.textContent='Manage '+({identity:'identities',entry:'reflections',habit:'habits'}[itemNoun]);
  manage.onclick=()=>{
    if(containerEl.classList.contains('selection-mode')) cancelBtn.click();
    else {containerEl.classList.add('selection-mode');updateBar();}
  };
  if(itemNoun==='identity'){
    const settings=document.createElement('details');
    settings.innerHTML='<summary>Identity settings</summary>';
    settings.append(manage);
    containerEl.after(settings);
    settings.className='identity-management';
  }else containerEl.before(manage);
  const plural = {identity: 'identities', entry: 'entries', habit: 'habits'}[itemNoun];
  function updateBar() {
    const checkboxes = Array.from(containerEl.querySelectorAll(checkboxSelector + ':checked'));
    const count = checkboxes.length;

    // Toggle highlight class on the card
    containerEl.querySelectorAll(checkboxSelector).forEach(cb => {
      const card = cb.closest('.identity-card') || cb.closest('.habit-row') || cb.closest('.card-select-wrap')?.parentNode;
      if (card) {
        card.classList.toggle('is-selected', cb.checked);
      }
    });

    countEl.textContent = `${count} ${count === 1 ? itemNoun : plural} selected`;
    freshDelete.disabled = (count === 0);
    if (freshArchive) freshArchive.disabled = (count === 0);

    if (count > 0 || containerEl.classList.contains('selection-mode')) {
      bar.classList.add('is-visible');
    } else {
      bar.classList.remove('is-visible');
    }
  }

  containerEl.addEventListener('change', (e) => {
    if (e.target.matches(checkboxSelector)) {
      if (e.target.checked && containerEl.querySelectorAll(checkboxSelector + ':checked').length > 100) {
        e.target.checked = false;
        alert('Select up to 100 items at a time.');
      }
      updateBar();
    }
  });

  cancelBtn.addEventListener('click', () => {
    containerEl.querySelectorAll(checkboxSelector + ':checked').forEach(cb => { cb.checked = false; });
    containerEl.classList.remove('selection-mode');
    // Clear all is-selected highlights
    containerEl.querySelectorAll('.is-selected').forEach(el => el.classList.remove('is-selected'));
    updateBar();
  });

  // Touch long press detection for mobile
  let pressTimer = null;
  let startX = 0;
  let startY = 0;
  let longPressed = false;

  const cardSelector = { identity: '.identity-card', entry: '.entry-row', habit: '.habit-row' }[itemNoun];

  containerEl.addEventListener('touchstart', (e) => {
    const card = e.target.closest(cardSelector);
    if (!card) return;

    if (containerEl.classList.contains('selection-mode')) return;

    const touch = e.touches[0];
    startX = touch.clientX;
    startY = touch.clientY;
    longPressed = false;

    pressTimer = setTimeout(() => {
      longPressed = true;
      containerEl.classList.add('selection-mode');
      const cb = card.querySelector(checkboxSelector);
      if (cb) {
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, 600);
  }, { passive: true });

  containerEl.addEventListener('touchmove', (e) => {
    if (pressTimer) {
      const touch = e.touches[0];
      if (Math.abs(touch.clientX - startX) > 10 || Math.abs(touch.clientY - startY) > 10) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    }
  }, { passive: true });

  containerEl.addEventListener('touchend', (e) => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
    if (longPressed) {
      e.preventDefault();
    }
  });

  containerEl.addEventListener('touchcancel', () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  });

  freshDelete.addEventListener('click', () => {
    const selectedIds = Array.from(containerEl.querySelectorAll(checkboxSelector + ':checked')).map(cb => cb.dataset.id);
    if (selectedIds.length === 0) return;

    openConfirmDelete({
      title: `Delete ${selectedIds.length} ${selectedIds.length === 1 ? itemNoun : plural}?`,
      body: `This will permanently delete ${selectedIds.length} ${selectedIds.length === 1 ? itemNoun : plural} and associated data. This cannot be undone.`,
      triggerEl: freshDelete,
      onConfirm: async () => {
        await onDelete(selectedIds);
        bar.classList.remove('is-visible');
        containerEl.classList.remove('selection-mode');
      }
    });
  });
}

function openConfirmDelete({ title, body, onConfirm, triggerEl, action = 'Delete' }) {
  const titleEl = document.getElementById('confirm-delete-title');
  const bodyEl = document.getElementById('confirm-delete-body');
  const cancelBtn = document.getElementById('confirm-delete-cancel-btn');
  let confirmBtn = document.getElementById('confirm-delete-confirm-btn');

  if (titleEl) titleEl.textContent = title;
  if (bodyEl) bodyEl.textContent = body;

  // Clone to remove any previous event listener
  const freshConfirm = confirmBtn.cloneNode(true);
  freshConfirm.disabled = false;
  freshConfirm.textContent = action;
  confirmBtn.parentNode.replaceChild(freshConfirm, confirmBtn);

  freshConfirm.addEventListener('click', async () => {
    freshConfirm.disabled = true;
    freshConfirm.textContent = 'Working…';
    if (cancelBtn) cancelBtn.disabled = true;

    try {
      if (onConfirm) await onConfirm();
      closeModal('confirm-delete-overlay');
    } catch (err) {
      console.error('Delete action failed:', err);
    } finally {
      freshConfirm.disabled = false;
      freshConfirm.textContent = action;
      if (cancelBtn) cancelBtn.disabled = false;
    }
  });

  if (cancelBtn) {
    cancelBtn.onclick = () => closeModal('confirm-delete-overlay');
  }

  openModal('confirm-delete-overlay', triggerEl);
}

function updateDescCharCount(len) {
  const el = document.getElementById('desc-char-count');
  if (!el) return;
  el.textContent = `${len} / 120`;
  el.className = 'char-count';
  if (len >= 120) el.classList.add('char-count--at-limit');
  else if (len >= 90) el.classList.add('char-count--near-limit');
}

async function initBuddySectionLive(identityId) {
  const section = document.getElementById('buddy-section');
  if (!section) return;

  let content = document.getElementById('buddy-section-content') || document.getElementById('buddy-content');
  if (!content) {
    section.innerHTML = `
      <div class="buddy-section__header">
        <h2 class="buddy-section__title" id="buddy-section-title">🤝 Accountability Buddy</h2>
      </div>
      <div id="buddy-section-content"></div>`;
    content = document.getElementById('buddy-section-content');
  }
  if (!content) return;

  content.innerHTML = `
    <div style="display: flex; justify-content: center; padding: var(--space-6) 0;">
      <div class="spinner" aria-label="Loading buddy status…"></div>
    </div>`;

  try {
    const [msgRes, historyRes] = await Promise.all([
      apiRequest(`/buddy/messages/${identityId}`, { method: 'GET' }),
      apiRequest(`/buddy/history/${identityId}`, { method: 'GET' })
    ]);

    const messages = Array.isArray(msgRes?.messages) ? msgRes.messages : [];
    const history = Array.isArray(historyRes?.history) ? historyRes.history : [];
    const activePairing = history.find(h => h.status === 'active');

    renderBuddySectionCompleteLive(identityId, activePairing, messages, history, content);
  } catch (err) {
    content.textContent = 'Buddy information is unavailable. ';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn-ghost';
    retry.textContent = 'Retry';
    retry.onclick = () => initBuddySectionLive(identityId);
    content.append(retry);
  }
}

function renderBuddySectionCompleteLive(identityId, activePairing, messages, history, container) {
  // Group messages by senderUsername / senderId
  const senderGroups = {};
  messages.forEach(msg => {
    const key = msg.senderId || msg.senderUsername || 'unknown';
    if (!senderGroups[key]) {
      senderGroups[key] = {
        senderUsername: msg.senderUsername || 'Buddy',
        pairingStatus: msg.pairingStatus || 'revoked',
        messages: []
      };
    }
    senderGroups[key].messages.push(msg);
  });

  const groupKeys = Object.keys(senderGroups);

  container.innerHTML = `
    <div class="buddy-active">
      <!-- Active pairing header or invite CTA -->
      ${activePairing ? `
        <div class="buddy-active__header">
          <div class="buddy-active__info">
            <div class="buddy-avatar" aria-hidden="true">${escapeHtml((activePairing.buddyUsername || 'B').charAt(0).toUpperCase())}</div>
            <div>
              <p class="buddy-active__name">${escapeHtml(activePairing.buddyUsername)}</p>
              <p class="buddy-active__since">Active Accountability Buddy</p>
            </div>
          </div>
          <button class="btn btn-ghost btn-danger-ghost" id="remove-buddy-btn" type="button" style="font-size:0.8125rem;">Remove Buddy</button>
        </div>` : `
        <div class="buddy-invite" style="margin-bottom:var(--space-6);">
          <p class="buddy-invite__eyebrow">Accountability</p>
          <p class="buddy-invite__title">No active buddy</p>
          <p class="buddy-invite__desc">Invite an accountability buddy to send encouraging nudges for this identity.</p>
          <button class="btn btn-primary" id="generate-invite-btn" type="button">Invite a Buddy</button>
          ${history.some(item => item.status === 'pending') ? '<button class="btn" id="cancel-invite-btn" type="button">Cancel invitation</button>' : ''}
        </div>`
      }

      <!-- Nudge Feed: Grouped by Buddy with status badges -->
      <div class="nudge-feed-section" style="margin-top:var(--space-6);">
        <h4 class="nudge-feed-title">Nudges Received</h4>
        ${groupKeys.length === 0
          ? `<p class="nudge-feed-empty">No nudges received yet for this identity.</p>`
          : groupKeys.map(key => {
              const grp = senderGroups[key];
              const isCurrent = grp.pairingStatus === 'active' || (activePairing && (activePairing.buddyUserId === key || activePairing.buddyUsername === grp.senderUsername));
              const badgeStyle = isCurrent
                ? 'background:rgba(61,107,79,0.12); color:var(--moss,#3D6B4F);'
                : 'background:var(--surface-secondary, rgba(0,0,0,0.06)); color:var(--text-muted,#666);';
              const badgeLabel = isCurrent ? 'Current Buddy' : 'Past Buddy';

              return `
                <div class="nudge-group" style="margin-bottom:var(--space-4); padding:var(--space-4); background:var(--surface-primary,#fff); border:1px solid var(--border-color,#e5e7eb); border-radius:var(--radius-lg,#8px);">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:var(--space-3);">
                    <span style="font-weight:600; font-size:0.9375rem; color:var(--text-main);">${escapeHtml(grp.senderUsername)}</span>
                    <span style="${badgeStyle} font-size:0.75rem; padding:2px 8px; border-radius:12px; font-weight:600;">${badgeLabel}</span>
                  </div>
                  <div class="nudge-feed-list" role="list">
                    ${grp.messages.map(n => `
                      <div class="nudge-item" role="listitem" style="padding:var(--space-2) 0; border-bottom:1px dashed var(--border-light,#f0f0f0);">
                        <div class="nudge-item__header" style="display:flex; justify-content:space-between;">
                          <span class="nudge-item__time" style="font-size:0.75rem; color:var(--text-muted);">${relativeTime(n.createdAt)}</span>
                        </div>
                        <p class="nudge-item__text" style="margin:var(--space-1) 0 0 0; font-size:0.875rem;">${escapeHtml(n.message || n.text)}</p>
                      </div>
                    `).join('')}
                  </div>
                </div>`;
            }).join('')
        }
      </div>

      <!-- Pairing History List -->
      ${history.length > 0 ? `
        <div class="buddy-history-section" style="margin-top:var(--space-6); padding-top:var(--space-4); border-top:1px solid var(--border-color,#e5e7eb);">
          <h4 class="nudge-feed-title" style="margin-bottom:var(--space-3);">Buddy Pairing History</h4>
          <div class="buddy-history-list" role="list">
            ${history.map(item => {
              const isActive = item.status === 'active';
              const isPending = item.status === 'pending';
              const badgeStyle = isActive
                ? 'background:rgba(61,107,79,0.12); color:var(--moss,#3D6B4F);'
                : (isPending ? 'background:rgba(217,119,6,0.12); color:var(--amber,#d97706);' : 'background:var(--surface-secondary, rgba(0,0,0,0.06)); color:var(--text-muted,#666);');
              const badgeText = isActive ? 'Active' : (isPending ? 'Pending Link' : item.status === 'expired' ? 'Expired' : 'Revoked');
              const pairedDate = new Date(item.pairedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
              const updatedDate = new Date(item.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

              return `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:var(--space-2) 0; border-bottom:1px solid var(--border-light,#f0f0f0); font-size:0.875rem;">
                  <div>
                    <span style="font-weight:600; color:var(--text-main);">${escapeHtml(item.buddyUsername)}</span>
                    <span style="font-size:0.75rem; color:var(--text-muted); margin-left:var(--space-2);">
                      ${isActive ? `Joined ${pairedDate}` : (isPending ? `Generated ${pairedDate}` : `${pairedDate} – ${updatedDate}`)}
                    </span>
                  </div>
                  <span style="${badgeStyle} font-size:0.75rem; padding:2px 8px; border-radius:12px; font-weight:600;">${badgeText}</span>
                </div>`;
            }).join('')}
          </div>
        </div>` : ''
      }
    </div>`;

  // Wire button handlers
  const preview=document.createElement('p');
  preview.className='t-note';
  preview.id='shared-preview';
  preview.textContent=sharedHabitPreview();
  container.prepend(preview);
  if(activePairing) mountCheckIn(container,identityId,activePairing,true);
  const removeBtn = document.getElementById('remove-buddy-btn');
  if (removeBtn) {
    removeBtn.addEventListener('click', () => {
      openConfirmDelete({
        action: 'Remove buddy',
        title: `Remove ${activePairing.buddyUsername}?`,
        body: `This will end your buddy pairing with ${activePairing.buddyUsername} for this identity. A notification will be sent to your partner. Past messages will be preserved.`,
        triggerEl: removeBtn,
        onConfirm: async () => {
          try {
            await apiRequest(`/buddy/${identityId}`, { method: 'DELETE' });
            initBuddySectionLive(identityId);
          } catch (err) {
            alert(err.message || 'Failed to revoke buddy pairing.');
          }
        },
      });
    });
  }

  container.querySelector('#cancel-invite-btn')?.addEventListener('click', async () => {
    try {
      await apiRequest(`/buddy/${identityId}?pending=true`, {method: 'DELETE'});
      initBuddySectionLive(identityId);
    } catch (err) { alert(err.message); }
  });
  const generateBtn = document.getElementById('generate-invite-btn');
  if (generateBtn) {
    generateBtn.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Generating link…';
      try {
        const result = await apiRequest(`/buddy/${identityId}/generate-link`, { method: 'POST' });
        const claimLink = result.claimLink || `${window.location.origin}/buddy-claim.html?token=${result.token}`;

        container.innerHTML = `
          <div class="buddy-invite">
            <p class="buddy-invite__title">Share your invite link</p>
            <div class="invite-link-area">
              <p class="invite-link-area__note">This link expires in 24 hours. Share it with one person you trust.</p>
              <div class="invite-link-row">
                <input class="field-input" type="text" id="invite-link-input" value="${escapeHtml(claimLink)}" readonly aria-label="Invite link" />
                <button class="btn btn-primary" id="copy-invite-btn" type="button">Copy</button>
              </div>
            </div>
          </div>`;

        document.getElementById('copy-invite-btn').addEventListener('click', async () => {
          const copyBtn = document.getElementById('copy-invite-btn');
          try {
            await navigator.clipboard.writeText(claimLink);
            copyBtn.textContent = 'Copied!';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
          } catch (_) {
            document.getElementById('invite-link-input').select();
          }
        });
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Invite a Buddy';
        alert(err.message || 'Failed to generate invite link.');
      }
    });
  }
}

function sharedHabitPreview(){
  const names=STATE_HABITS.filter(h=>!h.isArchived&&!h.privateHabit).map(h=>h.name);
  return 'A buddy sees your username, identity, and progress for these habits and future shared habits. Your notes and cues stay private. Currently shared · '+(names.join(', ')||'None');
}

function mountCheckIn(box,id,pair,owner){
  const area=document.createElement('div');
  area.className='stack t-panel';
  box.prepend(area);
  const status=document.createElement('p');
  status.role='status';
  area.append(status);
  const base='/buddy/'+id;
  function action(label,path,method,body,after){
    const button=document.createElement('button');
    button.type='button';
    button.className='btn btn-secondary';
    button.textContent=label;
    button.onclick=async()=>{
      button.disabled=true;
      try{
        await apiRequest(base+'/'+path,{method,body:JSON.stringify(body?.())});
        if(after) after(button);
        else location.reload();
      }catch(err){status.textContent=err.message;button.disabled=false;}
    };
    area.append(button);
  }
  if(pair.requestedAt){
    status.id='request-prompt';
    status.textContent=owner?'Encouragement requested':'Your partner would like encouragement.';
  }else if(owner) action('Ask for encouragement','request','PUT',null,b=>{b.textContent='Request sent to buddy dashboard';});
  if(pair.commitment){
    const text=document.createElement('p');
    text.textContent=(pair.accepted?'Weekly check-in':'Proposed check-in')+' · '+pair.checkDay+' · '+pair.commitment;
    area.append(text);
    if(!owner&&!pair.accepted)action('Accept check-in','accept','POST',()=>({commitment:pair.commitment,checkDay:pair.checkDay}));
    action('Remove check-in','plan','DELETE');
  }
  if(owner){
    const details=document.createElement('details');
    details.innerHTML='<summary>Plan a weekly check-in</summary><p>Your buddy will see this proposal in Tally. No emails are sent.</p><label>Shared commitment<input class="field-input" maxlength="120" placeholder="Read together over lunch"></label><label>Check-in day<select class="field-input"></select></label>';
    const input=details.querySelector('input'), day=details.querySelector('select');
    for(const d of ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])day.add(new Option(d,d));
    input.value=pair.commitment||'';
    day.value=pair.checkDay||'Sun';
    area.append(details);
    action('Propose to buddy','plan','PUT',()=>({commitment:input.value,checkDay:day.value}));
    details.append(area.lastChild);
  }
}
