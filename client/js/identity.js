/**
 * Identity Detail & Habit List Page (`identity.html`) Integration
 * Wires Habit CRUD and Votes to live backend endpoints:
 * - GET /api/identity/:id
 * - GET /api/identity/:identityId/habits
 * - POST /api/identity/:identityId/habits
 * - PATCH /api/habits/:id
 * - DELETE /api/habits ({ ids: [...] })
 * - POST /api/votes ({ habitId, identityId, note })
 * - GET /api/votes/summary?habitId=...
 * - PATCH /api/votes/:id
 * - DELETE /api/votes/:id
 *
 * Buddy access and message history load alongside active habits.
 */

let STATE_IDENTITY_DETAIL = null;
let STATE_HABITS = [];
let STATE_VOTE_SUMMARIES = {}; // habitId -> summary
let SHOW_ARCHIVED = false;

document.addEventListener('DOMContentLoaded', () => {
  initIdentityPage();
});

async function initIdentityPage() {
  const habitList = document.getElementById('habit-list');
  if (!habitList) return;
  if (!await requireAuth()) return;

  const params = new URLSearchParams(window.location.search);
  const identityId = params.get('id');

  if (!identityId) {
    document.getElementById('identity-detail-heading').textContent = 'Identity not found';
    return;
  }

  // Show loading indicator in habit list while loading
  habitList.innerHTML = `
    <div style="display: flex; justify-content: center; padding: var(--space-12) 0;">
      <div class="spinner" aria-label="Loading habits…"></div>
    </div>`;

  try {
    const res = await apiRequest(`/api/identity/${identityId}`, { method: 'GET' });
    STATE_IDENTITY_DETAIL = res?.data || res;
  } catch (err) {
    console.error('Failed to fetch identity detail:', err);
    document.getElementById('identity-detail-heading').textContent = err.status === 404 ? 'Identity not found' : 'Unable to load identity';
    habitList.textContent = err.message;
    return;
  }

  document.title = `${STATE_IDENTITY_DETAIL.name} — Tally`;
  renderIdentityHeaderLive();
  if(location.hash==='#settings') document.getElementById('settings').open=true;

  const editBtn = document.getElementById('edit-identity-btn');
  const deleteBtn = document.getElementById('delete-identity-btn');
  const aiBtn = document.getElementById('ai-insights-btn');

  if (editBtn) {
    editBtn.style.display = '';
    editBtn.addEventListener('click', () => openIdentityEditFromDetailLive(STATE_IDENTITY_DETAIL, editBtn));
  }
  if (deleteBtn) {
    deleteBtn.style.display = '';
    deleteBtn.addEventListener('click', () => {
      openConfirmDelete({
        title: `Delete "${STATE_IDENTITY_DETAIL.name}"?`,
        body: `This will permanently delete the "${STATE_IDENTITY_DETAIL.name}" identity and all its habits. This cannot be undone.`,
        triggerEl: deleteBtn,
        onConfirm: async () => {
          try {
            await apiRequest('/api/identity', {
              method: 'DELETE',
              body: JSON.stringify({ identityIds: [identityId] })
            });
            window.location.href = 'dashboard.html';
          } catch (err) {
            alert(err.message || 'Failed to delete identity.');
          }
        },
      });
    });
  }

  // Wire AI Insights Button
  if (aiBtn) {
    aiBtn.style.display = 'inline-flex';
    aiBtn.addEventListener('click', () => generateAIInsights(identityId, aiBtn));
  }

  const closeAiBtn = document.getElementById('close-ai-insights-btn');
  if (closeAiBtn) {
    closeAiBtn.addEventListener('click', () => {
      const container = document.getElementById('ai-insights-container');
      ++insightsVersion;
      if (container) container.style.display = 'none';
    });
  }

  const toggleArchived = document.getElementById('toggle-show-archived');
  if (toggleArchived) {
    toggleArchived.checked = false;
    toggleArchived.disabled = true;
    toggleArchived.addEventListener('change', async () => {
      if (toggleArchived.checked) {
        toggleArchived.disabled = true;
        try {
          const archived = await apiRequest(`/identity/${identityId}/habits?stats=true&archived=true`);
          STATE_HABITS = STATE_HABITS.filter(h => !h.isArchived).concat(archived.data);
          Object.assign(STATE_VOTE_SUMMARIES, archived.stats);
        } catch (err) {
          toggleArchived.checked = false;
          alert('Could not load archived habits. ' + err.message);
        } finally {
          toggleArchived.disabled = false;
        }
      }
      SHOW_ARCHIVED = toggleArchived.checked;
      renderHabits();
    });
  }

  // Close overflow menus on outside click
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.overflow-menu')) closeAllOverflowMenus();
  });

  const loading = loadHabits(identityId);
  loadRecentAISuggestions(identityId);
  initBuddySectionLive(identityId);
  await loading;
  if (toggleArchived) toggleArchived.disabled = false;

  // Multi-select bulk delete initialization for habits
  // Multi-select bulk delete and bulk archive initialization for habits
  initMultiSelect({
    containerEl: habitList,
    checkboxSelector: '.js-habit-select',
    actionBarId: 'habit-action-bar',
    countId: 'habit-select-count',
    cancelBtnId: 'habit-cancel-select-btn',
    deleteBtnId: 'habit-delete-selected-btn',
    archiveBtnId: 'habit-archive-selected-btn',
    itemNoun: 'habit',
    onDelete: async (ids) => {
      try {
        await apiRequest('/api/habits', {
          method: 'DELETE',
          body: JSON.stringify({ habitIds: ids })
        });
        STATE_HABITS = STATE_HABITS.filter(h => !ids.includes(getItemId(h)));
        renderHabits();
      } catch (err) {
        alert(err.message || 'Failed to delete selected habits.');
        throw err;
      }
    },
    onArchive: async (ids) => {
      try {
        await apiRequest('/api/habits/archive', {
          method: 'PATCH',
          body: JSON.stringify({ habitIds: ids, isArchived: true })
        });
        STATE_HABITS.forEach(h => {
          if (ids.includes(getItemId(h))) {
            h.isArchived = true;
          }
        });
        renderHabits();
      } catch (err) {
        alert(err.message || 'Failed to archive selected habits.');
        throw err;
      }
    }
  });

  const openBtn = document.getElementById('open-habit-modal-btn');
  const openBtnEmpty = document.getElementById('open-habit-modal-empty-btn');

  wireHabitModalLive(openBtn, identityId, () => renderHabits());
  if (openBtnEmpty) {
    openBtnEmpty.addEventListener('click', () => openHabitModalForLive('create', null, identityId, openBtnEmpty, () => renderHabits()));
  }


}

async function loadHabits(identityId) {
  try {
    const result = await apiRequest(`/identity/${identityId}/habits?stats=true`);
    STATE_HABITS = result.data;
    STATE_VOTE_SUMMARIES = result.stats;
    renderHabits();
  } catch (err) {
    const list = document.getElementById('habit-list');
    list.textContent = 'Could not load habits. ';
    const retry = document.createElement('button');
    retry.className = 'btn btn-ghost';
    retry.textContent = 'Retry';
    retry.onclick = () => location.reload();
    list.append(retry);
    document.getElementById('identity-stat-consistency').textContent = '—';
  }
}

function renderIdentityHeaderLive() {
  const headingEl = document.getElementById('identity-detail-heading');
  const descEl = document.getElementById('identity-detail-description');
  const eyebrowEl = document.getElementById('identity-detail-eyebrow');
  const consisEl = document.getElementById('identity-stat-consistency');

  if (headingEl) headingEl.textContent = STATE_IDENTITY_DETAIL.name;
  if (descEl) descEl.textContent = STATE_IDENTITY_DETAIL.description || '';
  if (eyebrowEl) eyebrowEl.textContent = 'Identity';

  let consistencySum = 0;
  const active = STATE_HABITS.filter(h => !h.isArchived);
  active.forEach(h => {
    const hId = getItemId(h);
    const s = STATE_VOTE_SUMMARIES[hId];
    if (s) {
      consistencySum += s.rollingConsistency || 0;
    }
  });
  const avgConsistency = active.length ? Math.round(consistencySum / active.length) : 0;

  if (consisEl) consisEl.textContent = active.some(h => STATE_VOTE_SUMMARIES[getItemId(h)]?.stale) ? '—' : avgConsistency + '%';
}

let journeyVersion=0;
async function refreshJourney(){
  const version=++journeyVersion;
  const summary=document.getElementById('journey-summary');
  const share=document.getElementById('share-milestone');
  const list=document.getElementById('milestones');
  try{
    const data=await apiRequest('/identity/'+getItemId(STATE_IDENTITY_DETAIL)+'/journey');
    if(version!==journeyVersion || !data.milestones) return;
    summary.textContent=data.total+' lifetime '+(data.total===1?'vote':'votes')+' · Milestones';
    list.replaceChildren();
    for(const item of data.milestones){
      const li=document.createElement('li');
      li.textContent=(item.votes===1?'First vote':item.votes+' votes')+' · '+new Date(item.date).toLocaleDateString();
      list.append(li);
    }
    if(!data.total) list.textContent='Your first vote starts your timeline.';
    share.hidden=!data.total;
    const download=document.getElementById('download-milestone');
    download.hidden=!data.total;
    download.onclick=()=>downloadMilestone(STATE_IDENTITY_DETAIL.name,data.total);
    share.textContent='Copy milestone';
    share.onclick=async()=>{
      try{
        await navigator.clipboard.writeText(STATE_IDENTITY_DETAIL.name+' · '+data.total+' lifetime votes on Tally');
        share.textContent='Copied';
      }catch{share.textContent='Clipboard unavailable';}
    };
  }catch{
    if(version===journeyVersion){summary.textContent='Milestones unavailable';list.replaceChildren();share.hidden=true;document.getElementById('download-milestone').hidden=true;}
  }
}

function renderHabits() {
  refreshJourney();
  const preview=document.getElementById('shared-preview');
  if(preview) preview.textContent=sharedHabitPreview();
  renderIdentityHeaderLive();
  const habitList = document.getElementById('habit-list');
  const emptyState = document.getElementById('habit-empty-state');
  if (!habitList) return;

  document.getElementById('habit-cancel-select-btn')?.click();
  habitList.innerHTML = '';

  const visibleHabits = SHOW_ARCHIVED ? STATE_HABITS : STATE_HABITS.filter(h => !h.isArchived);

  if (visibleHabits.length === 0) {
    if (emptyState) emptyState.style.display = 'block';
    return;
  }
  if (emptyState) emptyState.style.display = 'none';

  const identityId = getItemId(STATE_IDENTITY_DETAIL);
  visibleHabits.forEach(habit => {
    const row = buildHabitRowLive(habit, identityId, renderHabits);
    habitList.appendChild(row);
  });
  initOverflowMenus(habitList);
}

function buildHabitRowLive(habit, identityId, onUpdate) {
  const hId = getItemId(habit);
  const summary = STATE_VOTE_SUMMARIES[hId] || { totalVotes: 0, rollingConsistency: 0, weeklyConsistency: 0, missedYesterday: false };

  const totalVotes = summary.totalVotes || 0;
  const consistency = summary.rollingConsistency || 0;
  const weeklyConsistency = summary.weeklyConsistency || 0;
  const row = document.createElement('div');
  row.className = 'habit-row' + (habit.isArchived ? ' habit-row--archived' : '');
  row.setAttribute('role', 'listitem');
  row.dataset.habitId = hId;

  // Derive if voted today from summary or local state
  const votedToday = summary.votedToday || false;

  row.innerHTML = `
    <div class="card-select-wrap" style="position:relative; top:0; left:0; display:flex; align-items:center; margin-right:var(--space-3);">
      <input type="checkbox" class="card-select-checkbox js-habit-select" data-id="${hId}" aria-label="Select ${escapeHtml(habit.name)}" />
    </div>

    <div class="habit-row__content">
      <p class="habit-row__name">${escapeHtml(habit.name)}</p>
      ${habit.cue?'<small>After '+escapeHtml(habit.cue)+'</small>':''}
      ${habit.privateHabit?'<small> · Hidden from buddies</small>':''}
    </div>

    <div class="habit-stats" aria-label="Stats for ${escapeHtml(habit.name)}">
      <div class="habit-stat">
        <span class="habit-stat__value">${totalVotes}</span>
        <span class="habit-stat__label">votes</span>
      </div>
      <div class="habit-stats__divider"></div>
      <div class="habit-stat">
        <span class="habit-stat__value habit-stat__value--consistency">${summary.stale ? '—' : weeklyConsistency + '%'}</span>
        <span class="habit-stat__label">7-day</span>
      </div>
      <div class="habit-stats__divider"></div>
      <div class="habit-stat">
        <span class="habit-stat__value habit-stat__value--consistency">${summary.stale ? '—' : consistency + '%'}</span>
        <span class="habit-stat__label">30-day</span>
      </div>
    </div>

    <button
      class="vote-btn ${votedToday ? 'voted' : 'not-voted'}"
      type="button"
      id="vote-btn-${escapeHtml(hId)}"
      aria-label="${votedToday ? 'Undo today’s vote for ' + escapeHtml(habit.name) : 'Cast vote for ' + escapeHtml(habit.name)}"
      ${habit.isArchived ? 'disabled title="Unarchive to vote"' : ''}
    >
      <span class="vote-btn__icon" aria-hidden="true">${votedToday ? '✓' : '🗳'}</span>
      <span class="vote-btn__label">${votedToday ? 'Voted' : 'Cast vote'}</span>
    </button>

    <div class="overflow-menu" role="none">
      <button class="overflow-menu__trigger"
              aria-label="Options for ${escapeHtml(habit.name)}"
              aria-haspopup="menu"
              aria-expanded="false"
              type="button">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>
        </svg>
      </button>
      <ul class="overflow-menu__dropdown" role="menu" aria-label="${escapeHtml(habit.name)} options">
        <li><button class="overflow-menu__item" role="menuitem" data-action="history">View History</button></li>
        <li><button class="overflow-menu__item" role="menuitem" data-action="edit">Edit</button></li>
        <li><button class="overflow-menu__item" role="menuitem" data-action="archive">${habit.isArchived ? 'Unarchive' : 'Archive'}</button></li>
        <li><button class="overflow-menu__item" role="menuitem" data-action="select">Select</button></li>
        <li><button class="overflow-menu__item overflow-menu__item--danger" role="menuitem" data-action="delete">Delete</button></li>
      </ul>
    </div>
  `;

  // Wire vote button for reversible voting
  const voteBtn = row.querySelector('.vote-btn');
  if (voteBtn) {
    if (pendingVotes.has(hId)) voteBtn.disabled = true;
    voteBtn.addEventListener('click', () => {
      const isVoted = voteBtn.classList.contains('voted');
      if (isVoted) {
        unvoteLive(hId, voteBtn, onUpdate);
      } else {
        castVoteLive(hId, identityId, voteBtn, onUpdate);
      }
    });
  }

  // Overflow menu actions
  const trigger = row.querySelector('.overflow-menu__trigger');
  row.querySelector('[data-action="edit"]').addEventListener('click', () => {
    closeAllOverflowMenus();
    openHabitModalForLive('edit', habit, identityId, trigger, onUpdate);
  });

  const enterSelectionMode = () => {
    closeAllOverflowMenus();
    const container = document.getElementById('habit-list');
    if (container) {
      container.classList.add('selection-mode');
      const cb = row.querySelector('.js-habit-select');
      if (cb) {
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  };

  row.querySelector('[data-action="history"]')?.addEventListener('click', () => {
    closeAllOverflowMenus();
    openHabitHistory(hId, habit.name);
  });

  row.querySelector('[data-action="archive"]')?.addEventListener('click', async () => {
    closeAllOverflowMenus();
    try {
      const targetState = !habit.isArchived;
      await apiRequest('/api/habits/archive', {
        method: 'PATCH',
        body: JSON.stringify({ habitIds: [hId], isArchived: targetState })
      });
      habit.isArchived = targetState;
      if (onUpdate) onUpdate();
    } catch (err) {
      alert(err.message || 'Failed to update habit archive status.');
    }
  });
  row.querySelector('[data-action="select"]')?.addEventListener('click', enterSelectionMode);
  row.querySelector('[data-action="delete"]')?.addEventListener('click', enterSelectionMode);

  return row;
}

const pendingVotes = new Set();

async function changeVote(habitId, identityId, voteBtn, onUpdate, voted) {
  if (pendingVotes.has(habitId)) return false;
  pendingVotes.add(habitId);
  if (voteBtn) voteBtn.disabled = true;
  const previous = STATE_VOTE_SUMMARIES[habitId] || {};
  try {
    let saved = false;
    try {
      if (voted) {
        await apiRequest('/votes', {method: 'POST', body: JSON.stringify({identityId, habitId})});
      } else {
        await apiRequest('/votes/today?habitId=' + habitId, {method: 'DELETE'});
      }
      saved = true;
    } catch (err) {
      // Another tab may already have made this change.
      if (err.status !== (voted ? 409 : 404)) throw err;
    }

    try {
      const summary = await apiRequest('/votes/summary?habitId=' + habitId);
      STATE_VOTE_SUMMARIES[habitId] = summary;
      if (summary.votedToday !== voted) {
        alert('The vote changed elsewhere. Showing the latest saved state.');
        return false;
      }
    } catch {
      if (saved) {
        const delta = Boolean(previous.votedToday) === voted ? 0 : voted ? 1 : -1;
        STATE_VOTE_SUMMARIES[habitId] = {...previous, votedToday: voted,
          totalVotes: Math.max(0, (previous.totalVotes || 0) + delta), stale: true};
      }
      alert(saved ? 'Vote updated. Reload to refresh consistency.' : 'Reload to check the current vote.');
      return saved;
    }
    return true;
  } catch (err) {
    alert(err.message || 'Could not update vote. Reload to check the saved state.');
    return false;
  } finally {
    pendingVotes.delete(habitId);
    if (voteBtn) voteBtn.disabled = false;
    onUpdate?.();
  }
}

function castVoteLive(habitId, identityId, voteBtn, onUpdate) {
  return changeVote(habitId, identityId, voteBtn, onUpdate, true);
}

function unvoteLive(habitId, voteBtn, onUpdate) {
  return changeVote(habitId, null, voteBtn, onUpdate, false);
}

function wireHabitModalLive(triggerBtn, identityId, onSuccess) {
  if (!document.getElementById('habit-modal-overlay')) return;
  if (triggerBtn) {
    triggerBtn.addEventListener('click', () => openHabitModalForLive('create', null, identityId, triggerBtn, onSuccess));
  }
}

function openHabitModalForLive(mode, habit, identityId, triggerEl, onSuccess) {
  const overlay = document.getElementById('habit-modal-overlay');
  if (!overlay) return;

  const form = document.getElementById('habit-form');
  if (!form) return;

  // Clone form to strip old event listeners
  const freshForm = form.cloneNode(true);
  form.parentNode.replaceChild(freshForm, form);

  const titleEl = document.getElementById('habit-modal-title');
  const submitBtn = freshForm.querySelector('#habit-submit-btn');
  const nameInput = freshForm.querySelector('#input-habit-name');
  const editIdInput = freshForm.querySelector('#habit-edit-id');

  if (!nameInput || !submitBtn || !editIdInput) return;

  // Reset form and validation errors
  freshForm.querySelector('#habit-cue').value=habit?.cue||'';
  freshForm.querySelector('#habit-private').checked=!!habit?.privateHabit;
  nameInput.value = '';
  clearFieldState(nameInput, 'error-habit-name', 'error-habit-name-text', 'icon-habit-name');

  const editId = mode === 'edit' && habit ? getItemId(habit) : '';
  const undoVoteBtn = freshForm.querySelector('#habit-undo-vote-btn');
  const isVoted = editId && STATE_VOTE_SUMMARIES[editId]?.votedToday;

  if (undoVoteBtn) {
    undoVoteBtn.disabled = false;
    if (mode === 'edit' && isVoted) {
      undoVoteBtn.style.display = 'flex';
      undoVoteBtn.onclick = async () => {
        undoVoteBtn.disabled = true;
        if (await unvoteLive(editId, null, onSuccess)) closeModal('habit-modal-overlay');
        undoVoteBtn.disabled = false;
      };
    } else {
      undoVoteBtn.style.display = 'none';
      undoVoteBtn.onclick = null;
    }
  }

  if (mode === 'edit' && habit) {
    if (titleEl) titleEl.textContent = 'Edit Habit';
    if (submitBtn) submitBtn.textContent = 'Save Changes';
    if (nameInput) nameInput.value = habit.name || '';
    if (editIdInput) editIdInput.value = editId;
  } else {
    if (titleEl) titleEl.textContent = 'New Habit';
    if (submitBtn) submitBtn.textContent = 'Create Habit';
    if (editIdInput) editIdInput.value = '';
  }

  const checkValidation = (showError = true) => {
    const nameVal = nameInput.value.trim();

    if (nameVal.length === 0) {
      if (showError) {
        setFieldState(nameInput, 'error-habit-name', 'error-habit-name-text', 'icon-habit-name', 'Habit name is required.');
      } else {
        clearFieldState(nameInput, 'error-habit-name', 'error-habit-name-text', 'icon-habit-name');
      }
      return false;
    }
    if (nameVal.length < 2) {
      if (showError) {
        setFieldState(nameInput, 'error-habit-name', 'error-habit-name-text', 'icon-habit-name', 'Habit name must be at least 2 characters long.');
      }
      return false;
    }
    if (nameVal.length > 50) {
      if (showError) {
        setFieldState(nameInput, 'error-habit-name', 'error-habit-name-text', 'icon-habit-name', 'Habit name must be at most 50 characters long.');
      }
      return false;
    }
    if (nameVal.startsWith('_') || nameVal.startsWith('.')) {
      if (showError) {
        setFieldState(nameInput, 'error-habit-name', 'error-habit-name-text', 'icon-habit-name', 'Habit name cannot start with an underscore (_) or a period (.).');
      }
      return false;
    }
    if (!/[a-zA-Z0-9]/.test(nameVal)) {
      if (showError) {
        setFieldState(nameInput, 'error-habit-name', 'error-habit-name-text', 'icon-habit-name', 'Habit name must contain at least one letter or number.');
      }
      return false;
    }

    setFieldState(nameInput, 'error-habit-name', 'error-habit-name-text', 'icon-habit-name', null);
    return true;
  };

  const updateHabitSubmitState = () => {
    if (submitBtn) {
      submitBtn.disabled = !checkValidation(false);
    }
  };

  updateHabitSubmitState();

  nameInput.oninput = () => {
    const hasError = nameInput.classList.contains('is-error');
    checkValidation(hasError);
    updateHabitSubmitState();
  };
  nameInput.onblur = () => {
    checkValidation(true);
    updateHabitSubmitState();
  };

  const closeBtn = document.getElementById('habit-modal-close-btn');
  if (closeBtn) closeBtn.onclick = () => closeModal('habit-modal-overlay');

  freshForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitBtn.disabled) return;
    if (!checkValidation(true)) {
      updateHabitSubmitState();
      return;
    }

    const name = nameInput.value.trim();
    const editId = editIdInput.value;

    submitBtn.disabled = true;

    try {
      if (editId) {
        const updated = await apiRequest(`/api/habits/${editId}`, {
          method: 'PATCH',
          body: JSON.stringify({name,cue:freshForm.querySelector("#habit-cue").value.trim(),privateHabit:freshForm.querySelector("#habit-private").checked})
        });
        const updatedObj = updated.habit || updated.data || updated;
        const idx = STATE_HABITS.findIndex(h => getItemId(h) === editId);
        if (idx !== -1) STATE_HABITS[idx] = updatedObj;
      } else {
        const created = await apiRequest(`/api/identity/${identityId}/habits`, {
          method: 'POST',
          body: JSON.stringify({name,cue:freshForm.querySelector("#habit-cue").value.trim(),privateHabit:freshForm.querySelector("#habit-private").checked})
        });
        const newHabitObj = created.data || created;
        STATE_HABITS.push(newHabitObj);
      }

      closeModal('habit-modal-overlay');
      if (onSuccess) onSuccess();
    } catch (err) {
      setFieldState(nameInput, 'error-habit-name', 'error-habit-name-text', 'icon-habit-name', err.message || 'Failed to save habit.');
    } finally {
      submitBtn.disabled = false;
      updateHabitSubmitState();
    }
  });

  openModal('habit-modal-overlay', triggerEl);
}

function openIdentityEditFromDetailLive(identity, triggerEl) {
  const id = getItemId(identity);
  let overlay = document.getElementById('identity-edit-inline-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.id = 'identity-edit-inline-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'identity-edit-inline-title');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
      <div class="modal-panel">
        <button class="modal-close-btn" id="iei-close" type="button" aria-label="Close dialog">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
        <h2 class="form-title" id="identity-edit-inline-title">Edit Identity</h2>
        <p class="form-subtitle">Update the name, description, or color.</p>
        <form id="iei-form" novalidate autocomplete="off">
          <div class="field-group" id="iei-name-group">
            <label class="field-label" for="iei-name">Name <span class="field-required" aria-hidden="true">*</span></label>
            <div class="field-input-wrap">
              <input class="field-input" type="text" id="iei-name" maxlength="50" aria-required="true" />
              <span class="field-status-icon" id="iei-icon-name" aria-hidden="true"></span>
            </div>
            <div class="field-error" id="error-iei-name" role="alert" aria-live="polite">
              <span class="field-error__icon" aria-hidden="true">⚠️</span>
              <span class="field-error__text" id="error-iei-name-text"></span>
            </div>
          </div>
          <div class="field-group">
            <label class="field-label" for="iei-desc">Description <span class="field-optional">(optional)</span></label>
            <div style="position:relative;">
              <textarea class="field-input field-textarea" id="iei-desc" maxlength="120" rows="2"></textarea>
              <span class="char-count" id="iei-char-count">0 / 120</span>
            </div>
          </div>
          <div class="field-group">
            <p class="field-label" id="iei-color-label">Card color</p>
            <div class="color-picker" role="group" aria-labelledby="iei-color-label">
              ${[['moss', 'var(--moss)', 'Forest green'], ['blue', 'var(--accent-blue)', 'Slate blue'], ['terra', 'var(--accent-terra)', 'Terracotta'], ['plum', 'var(--accent-plum)', 'Plum'], ['teal', 'var(--accent-teal)', 'Teal'], ['amber', 'var(--accent-amber)', 'Amber']].map(([val, bg, label]) => `
              <label class="color-swatch" title="${label}">
                <input type="radio" name="iei-color" value="${val}" />
                <span class="color-swatch__dot" style="background:${bg};" aria-hidden="true"></span>
                <span class="sr-only">${label}</span>
              </label>`).join('')}
            </div>
          </div>
          <div class="form-submit-row">
            <button type="submit" class="btn btn-primary btn-lg btn-submit" id="iei-submit">Save Changes</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(overlay);
  }

  const form = overlay.querySelector('#iei-form');
  const freshForm = form.cloneNode(true);
  form.parentNode.replaceChild(freshForm, form);

  const nameInput = freshForm.querySelector('#iei-name');
  const descInput = freshForm.querySelector('#iei-desc');
  const charCount = freshForm.querySelector('#iei-char-count');
  const submitBtn = freshForm.querySelector('#iei-submit');

  if (!nameInput || !descInput || !submitBtn) return;

  nameInput.value = identity.name;
  descInput.value = identity.description || '';
  if (charCount) charCount.textContent = `${descInput.value.length} / 120`;
  const colors = [...overlay.querySelectorAll('input[name="iei-color"]')];
  const colorRadio = colors.find(input => input.value === identity.color) || colors[0];
  if (colorRadio) colorRadio.checked = true;

  // Clear previous validation state
  clearFieldState(nameInput, 'error-iei-name', 'error-iei-name-text', 'iei-icon-name');

  overlay.querySelector('#iei-close').onclick = () => closeModal('identity-edit-inline-overlay');

  const checkValidation = (showError = false) => {
    const nameVal = nameInput.value.trim();

    if (nameVal.length === 0) {
      if (showError) {
        setFieldState(nameInput, 'error-iei-name', 'error-iei-name-text', 'iei-icon-name', 'Enter an identity name.');
      } else {
        clearFieldState(nameInput, 'error-iei-name', 'error-iei-name-text', 'iei-icon-name');
      }
      return false;
    }
    if (nameVal.length < 2) {
      if (showError) {
        setFieldState(nameInput, 'error-iei-name', 'error-iei-name-text', 'iei-icon-name', 'Name must be at least 2 characters.');
      }
      return false;
    }
    if (nameVal.length > 50) {
      if (showError) {
        setFieldState(nameInput, 'error-iei-name', 'error-iei-name-text', 'iei-icon-name', 'Name must be 50 characters or fewer.');
      }
      return false;
    }
    if (nameVal.startsWith('_') || nameVal.startsWith('.')) {
      if (showError) {
        setFieldState(nameInput, 'error-iei-name', 'error-iei-name-text', 'iei-icon-name', "Name can't start with _ or .");
      }
      return false;
    }
    if (!/[a-zA-Z0-9]/.test(nameVal)) {
      if (showError) {
        setFieldState(nameInput, 'error-iei-name', 'error-iei-name-text', 'iei-icon-name', 'Name must contain at least one letter or number.');
      }
      return false;
    }

    setFieldState(nameInput, 'error-iei-name', 'error-iei-name-text', 'iei-icon-name', null);
    return true;
  };

  const updateState = () => {
    if (submitBtn) {
      submitBtn.disabled = !checkValidation(false);
    }
  };

  updateState();

  nameInput.oninput = () => {
    const hasErrorDisplayed = nameInput.classList.contains('error');
    checkValidation(hasErrorDisplayed);
    updateState();
  };
  nameInput.onblur = () => {
    checkValidation(true);
    updateState();
  };

  descInput.oninput = () => {
    if (charCount) charCount.textContent = `${descInput.value.length} / 120`;
  };

  freshForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitBtn.disabled) return;
    if (!checkValidation(true)) {
      updateState();
      return;
    }

    const name = nameInput.value.trim();
    const description = descInput.value.trim();
    const color = freshForm.querySelector('input[name="iei-color"]:checked')?.value || identity.color;

    submitBtn.disabled = true;

    try {
      const res = await apiRequest(`/api/identity/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, description, color })
      });
      STATE_IDENTITY_DETAIL = res.identity || res.data || res;
      document.title = STATE_IDENTITY_DETAIL.name + ' — Tally';
      renderIdentityHeaderLive();
      closeModal('identity-edit-inline-overlay');
    } catch (err) {
      if (err.message.includes('exists') || err.message.includes('409') || err.message.includes('duplicate')) {
        setFieldState(nameInput, 'error-iei-name', 'error-iei-name-text', 'iei-icon-name', 'An identity with this name already exists.');
      } else {
        alert(err.message || 'Failed to update identity.');
      }
    } finally {
      submitBtn.disabled = false;
      updateState();
    }
  });

  openModal('identity-edit-inline-overlay', triggerEl);
}

/* ============================================================
   AI INSIGHTS INTEGRATION
   ============================================================ */

let insightsVersion = 0;
async function generateAIInsights(identityId, aiBtn) {
  ++insightsVersion;
  const container = document.getElementById('ai-insights-container');
  const content = document.getElementById('ai-insights-content');
  if (!container || !content) return;

  const saved = content.querySelector('.insight-message');
  container.style.display = 'block';
  if (saved && Number(content.dataset.nextGeneration) > Date.now()) {
    content.querySelector('[role="status"]').textContent =
      'Showing your latest insights. You can generate more at ' +
      new Date(Number(content.dataset.nextGeneration)).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'}) + '.';
    return;
  }

  aiBtn.disabled = true;
  aiBtn.textContent = 'Generating insights…';
  content.querySelector('[role="status"]')?.remove();
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.textContent = 'Analyzing habit patterns and consistency…';
  content.prepend(status);
  try {
    const res = await apiRequest(`/ai-suggestions/${identityId}/generate`, { method: 'POST' });
    renderAISuggestionContent(res?.suggestion || res?.data || res, content);
  } catch (err) {
    status.textContent = err.message || 'Could not generate insights. Please try again.';
  } finally {
    aiBtn.disabled = false;
    aiBtn.textContent = '✨ Get AI Insights';
  }
}

async function loadRecentAISuggestions(identityId) {
  const version = insightsVersion;
  const container = document.getElementById('ai-insights-container');
  const content = document.getElementById('ai-insights-content');
  if (!container || !content) return;

  try {
    const res = await apiRequest(`/ai-suggestions/${identityId}?limit=1`, { method: 'GET' });
    if (version !== insightsVersion) return;
    const suggestions = Array.isArray(res?.suggestions) ? res.suggestions : (Array.isArray(res) ? res : []);
    if (suggestions.length > 0) {
      container.style.display = 'block';
      renderAISuggestionContent(suggestions[0], content);
    }
  } catch (_) {}
}

function renderAISuggestionContent(suggestion, contentEl) {
  if (!suggestion) return;

  contentEl.replaceChildren();
  const created = Date.parse(suggestion.createdAt);
  if (Number.isFinite(created)) {
    contentEl.dataset.nextGeneration = String(created + 3600000);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'Generated ' + new Date(created).toLocaleString();
    contentEl.append(status);
  } else {
    delete contentEl.dataset.nextGeneration;
  }
  function add(title, message) {
    if (!title && !message) return;
    const card = document.createElement('section');
    card.className = 'insight-message';
    if (title) {
      const heading = document.createElement('h4');
      heading.textContent = title;
      card.append(heading);
    }
    if (message) {
      const body = document.createElement('p');
      body.textContent = message;
      card.append(body);
    }
    contentEl.append(card);
    return card;
  }
  const insight = suggestion.identityDeepening;
  if (typeof insight === 'string') add('', insight);
  else if (insight) {
    add(insight.title, insight.message);
    const card=add(insight.suggestedHabit?.name, insight.suggestedHabit?.rationale);
    if(card && insight.suggestedHabit?.name) offer(card,'Review new habit',null,insight.suggestedHabit.name);
  }
  for (const item of suggestion.habitSuggestions || []) {
    const card=add([item.habitName, item.title].filter(Boolean).join(' · '),
        item.message || [item.observation, item.recommendation].filter(Boolean).join(' '));
    if(card && item.habitId) offer(card,'Try a routine cue',item.habitId,item.cue);
  }
  function offer(card,label,id,value){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.className='btn btn-secondary';
    button.onclick=()=>{
      const habit=STATE_HABITS.find(h=>getItemId(h)===id && !h.isArchived);
      if(id && !habit){button.textContent='Habit unavailable';return;}
      openHabitModalForLive(habit?'edit':'create',habit,getItemId(STATE_IDENTITY_DETAIL),button,renderHabits);
      const input=document.getElementById(habit?'habit-cue':'input-habit-name');
      if(value) input.value=value.slice(0,input.maxLength);
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.focus();
    };
    card.append(button);
  }
}

/* ============================================================
   HABIT HISTORY PANEL — Vote Graph & Consistency Visualization
   ============================================================ */

let _historyPanelOpen = false;
let historyRequest = 0;
let historyTrigger;
const _tooltip = () => document.getElementById('vg-tooltip');

function openHabitHistory(habitId, habitName) {
  const overlay = document.getElementById('history-overlay');
  const body    = document.getElementById('history-body');
  const request = ++historyRequest;
  if (!_historyPanelOpen) historyTrigger = document.activeElement;
  const titleEl = document.getElementById('history-panel-title');
  const pill    = document.getElementById('history-trend-pill');
  if (!overlay || !body) return;

  // Reset to loading state
  if (titleEl) titleEl.textContent = habitName;
  if (pill)    { pill.textContent = ''; pill.className = 'trend-pill'; }
  body.innerHTML = '';
  body.appendChild(createSkeleton());

  overlay.classList.add('is-open');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  _historyPanelOpen = true;

  const closeBtn = document.getElementById('history-close-btn');
  closeBtn.onclick = closeHistoryPanel;
  closeBtn.focus();
  document.getElementById('history-backdrop').onclick = closeHistoryPanel;
  document.addEventListener('keydown', historyKeys);

  // Fetch and render
  apiRequest(`/api/habits/${habitId}/history`, { method: 'GET' })
    .then(res => {
      if (request !== historyRequest) return;
      body.replaceChildren();
      renderHistoryPanel(body, res?.data || res);
    })
    .catch(err => {
      if (request !== historyRequest) return;
      body.textContent = 'Could not load history. ' + err.message;
      const retry = document.createElement('button');
      retry.className = 'btn btn-ghost';
      retry.textContent = 'Retry';
      retry.onclick = () => openHabitHistory(habitId, habitName);
      body.append(retry);
    });
}

function historyKeys(event) {
  if (event.key === 'Escape') closeHistoryPanel();
  if (event.key === 'Tab') trapFocus(event, document.getElementById('history-overlay'));
}

function closeHistoryPanel() {
  ++historyRequest;
  document.removeEventListener('keydown', historyKeys);
  historyTrigger?.focus();
  const overlay = document.getElementById('history-overlay');
  if (!overlay) return;
  overlay.classList.remove('is-open');
  overlay.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  _historyPanelOpen = false;
  // Hide tooltip
  const tip = _tooltip();
  if (tip) tip.classList.remove('is-visible');
}

function createSkeleton() {
  const sk = document.createElement('div');
  sk.className = 'history-skeleton';
  sk.innerHTML = '<div class="skel skel--row"></div><div class="skel skel--grid"></div><div class="skel skel--bars"></div>';
  return sk;
}

function renderHistoryPanel(container, d) {
  // Update header pill
  const pill = document.getElementById('history-trend-pill');
  if (pill) {
    pill.textContent = 'Recent activity';
    pill.className = 'trend-pill';
  }

  // ── Summary cards ────────────────────────────────────────────
  const summaryRow = document.createElement('div');
  summaryRow.className = 'history-summary-row';

  const todayLabel = d.completedToday ? '✓ Voted' : 'Not yet';
  const todayColor = d.completedToday ? 'var(--moss)' : 'var(--slate)';

  const cards = [
    {
      modifier: 'today',
      value: todayLabel,
      label: 'Today',
      sub: d.completedToday ? 'Vote cast ✓' : 'Vote pending',
      valueStyle: `color:${todayColor};`
    },
    {
      modifier: 'votes',
      value: d.totalVotes,
      label: 'Total Votes',
      sub: `${d.monthlyVotes} in 30 days`
    },
    {
      modifier: 'consist',
      value: `${d.currentConsistency}%`,
      label: '30-Day',
      sub: 'Rolling consistency'
    },
    {
      modifier: 'window',
      value: d.calendar.filter(c=>c.status==='completed').length,
      label: 'Active days',
      sub: 'Last 28 days'
    }
  ];

  cards.forEach(({ modifier, value, label, sub, valueStyle }) => {
    const card = document.createElement('div');
    card.className = `history-stat-card history-stat-card--${modifier}`;
    card.innerHTML = `
      <span class="hsc__value" ${valueStyle ? `style="${valueStyle}"` : ''}>${escapeHtml(String(value))}</span>
      <span class="hsc__label">${escapeHtml(label)}</span>
      ${sub ? `<span class="hsc__sub">${escapeHtml(sub)}</span>` : ''}`;
    summaryRow.appendChild(card);
    // Animate bar-top accent with a tiny delay
    requestAnimationFrame(() => setTimeout(() => card.classList.add('is-loaded'), 60));
  });
  container.appendChild(summaryRow);

  // ── Vote Graph ───────────────────────────────────────────────
  const graphSection = document.createElement('div');
  const firstDow = d.firstCellDayOfWeek ?? 0; // 0=Sun

  // Build month label row (one per week column based on 1st day of each week)
  const numWeeks = Math.ceil((d.calendar?.length || 28) / 7);
  const monthLabels = [];
  for (let w = 0; w < numWeeks; w++) {
    const firstCellOfWeek = d.calendar[w * 7];
    monthLabels.push(firstCellOfWeek?.month ?? '');
  }
  // Only show month label when it changes
  const monthLabelsCleaned = monthLabels.map((m, i) => i === 0 || m !== monthLabels[i - 1] ? m : '');

  graphSection.innerHTML = `
    <p class="history-section-title">Monthly Vote Graph</p>
    <div class="vg-wrapper">
      <div class="vg-month-row" aria-hidden="true">
        ${monthLabelsCleaned.map(m => `<span class="vg-month-label">${m}</span>`).join('')}
      </div>
      <div class="vg-day-headers" aria-hidden="true">
        <span class="vg-day-header">S</span>
        <span class="vg-day-header">M</span>
        <span class="vg-day-header">T</span>
        <span class="vg-day-header">W</span>
        <span class="vg-day-header">T</span>
        <span class="vg-day-header">F</span>
        <span class="vg-day-header">S</span>
      </div>
      <div class="vg-grid" role="grid" aria-label="Vote history calendar">
        ${buildCalendarCells(d.calendar, d.firstCellDayOfWeek)}
      </div>
    </div>`;

  container.appendChild(graphSection);

  // Wire tooltip
  initVoteGraphTooltip(graphSection.querySelector('.vg-grid'));

  // ── Weekday pattern ──────────────────────────────────────────
  const patternSection = document.createElement('div');
  patternSection.innerHTML = `<p class="history-section-title">Weekly Pattern</p>`;

  const patternGrid = document.createElement('div');
  patternGrid.className = 'vg-pattern-grid';

  d.weekdayStats.forEach(ws => {
    const fillClass = ws.rate >= 70 ? 'vg-pattern-bar-fill--high'
                    : ws.rate >= 40 ? 'vg-pattern-bar-fill--mid'
                    : 'vg-pattern-bar-fill--low';
    const isStrongest = ws.day === d.strongestDay;
    const badge = isStrongest ? ' ⭐' : '';
    const row = document.createElement('div');
    row.className = 'vg-pattern-row';
    row.innerHTML = `
      <span class="vg-pattern-day">${escapeHtml(ws.day)}${badge}</span>
      <div class="vg-pattern-bar-track" role="progressbar" aria-valuenow="${ws.rate}" aria-valuemin="0" aria-valuemax="100" aria-label="${ws.day} completion rate">
        <div class="vg-pattern-bar-fill ${fillClass}" data-rate="${ws.rate}" style="width:0%"></div>
      </div>
      <span class="vg-pattern-pct">${ws.totalCount > 0 ? ws.rate + '%' : '—'}</span>`;
    patternGrid.appendChild(row);
  });

  patternSection.appendChild(patternGrid);
  container.appendChild(patternSection);

  // Animate bars after paint
  requestAnimationFrame(() => {
    patternGrid.querySelectorAll('.vg-pattern-bar-fill').forEach(fill => {
      fill.style.width = fill.dataset.rate + '%';
    });
  });

  // ── Insight card ─────────────────────────────────────────────
  const insightText = buildInsightText(d);
  if (insightText) {
    const insight = document.createElement('div');
    insight.className = 'history-insight';
    insight.innerHTML = insightText;
    container.appendChild(insight);
  }
}

function buildCalendarCells(calendar, firstDayOfWeek) {
  let html = '';
  let isFirst = true;
  calendar.forEach((cell, i) => {
    let cssClass = 'vg-cell ';
    if      (cell.status === 'completed' && cell.isToday) cssClass += 'vg-cell--today-voted';
    else if (cell.status === 'completed')                 cssClass += 'vg-cell--completed';
    else if (cell.status === 'missed')                    cssClass += 'vg-cell--missed';
    else if (cell.status === 'today')                     cssClass += 'vg-cell--today-open';
    else if (cell.status === 'future')                    cssClass += 'vg-cell--future';
    else                                                  cssClass += 'vg-cell--pre-creation';

    // Stagger animation delay per-cell
    const delay = Math.min(i * 4, 400);
    let styleStr = `animation-delay:${delay}ms`;

    const statusLabel = cell.status === 'completed' ? 'Voted' : cell.status === 'missed' ? 'No vote' : cell.status === 'today' ? 'Today' : cell.status === 'future' ? 'Future' : '';

    // First cell: offset to correct weekday column in the 7-col grid
    if (isFirst && firstDayOfWeek > 0) {
      styleStr += `; grid-column-start:${firstDayOfWeek + 1}`;
      isFirst = false;
    } else {
      isFirst = false;
    }

    const attrs = [
      `class="${cssClass.trim()}"`,
      `data-date="${cell.date}"`,
      `data-status="${statusLabel}"`,
      `style="${styleStr}"`,
      `role="gridcell"`,
      `aria-label="${cell.date}: ${statusLabel}"`
    ];
    if (cell.note) attrs.push(`data-note="${escapeHtml(cell.note)}"`);

    html += `<div ${attrs.join(' ')}></div>`;
  });
  return html;
}

function buildInsightText(d) {
  const parts = [];
  if (d.weakestDay && d.strongestDay && d.weakestDay !== d.strongestDay) {
    parts.push(`<strong>${d.strongestDay}s</strong> are your strongest day. <strong>${d.weakestDay}s</strong> could be a good time to try a smaller step. What would feel manageable on ${d.weakestDay}s.`);
  }
  if (!d.completedToday) {
    parts.push(`Cast today's vote to keep building your identity as someone who does this.`);
  }
  if (parts.length === 0) return null;
  return parts.join(' ');
}

function initVoteGraphTooltip(grid) {
  if (!grid) return;
  const tip = _tooltip();
  if (!tip) return;

  const MONTH_FULL = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  grid.addEventListener('mousemove', (e) => {
    const cell = e.target.closest('.vg-cell[data-date]');
    if (!cell) { tip.classList.remove('is-visible'); return; }
    const ds    = cell.dataset.date;       // YYYY-MM-DD
    const parts = ds.split('-');
    const d     = new Date(ds + 'T00:00:00Z');
    const label = `${MONTH_FULL[d.getUTCMonth()]} ${d.getUTCDate()}, ${parts[0]} · ${cell.dataset.status || ''}`;
    tip.textContent = label;
    tip.classList.add('is-visible');
    // Position above cursor
    tip.style.left = (e.clientX - tip.offsetWidth / 2) + 'px';
    tip.style.top  = (e.clientY - 36) + 'px';
  });

  grid.addEventListener('mouseleave', () => tip.classList.remove('is-visible'));
}

// Generated on-device. Only the identity name and count go on the card.
function downloadMilestone(name,total){
  const canvas=document.createElement('canvas');
  canvas.width=1080;
  canvas.height=720;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#1E3D2B';
  ctx.fillRect(0,0,1080,720);
  ctx.textAlign='center';
  ctx.fillStyle='#F5F0E8';
  ctx.font='bold 42px Georgia';
  ctx.fillText('Tally',540,105);
  ctx.font='180px Georgia';
  ctx.fillText(total.toLocaleString(),540,330,920);
  ctx.font='36px sans-serif';
  ctx.fillText(total===1?'lifetime vote':'lifetime votes',540,400);
  ctx.fillStyle='#C8DDD0';
  ctx.font='60px Georgia';
  ctx.fillText(name,540,540,940);
  ctx.font='30px sans-serif';
  ctx.fillText('Every time I show up counts.',540,630);
  const link=document.createElement('a');
  link.download='tally-milestone.png';
  link.href=canvas.toDataURL('image/png');
  link.click();
}
