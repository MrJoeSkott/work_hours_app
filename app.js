'use strict';

const DB_NAME = 'work-hours-tracker-db';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';

const state = {
  sessions: [],
  activeSessionId: null,
  viewedSessionId: null,
  editingEntryId: null,
  statusTimer: null,
};

const elements = {
  statusChip: document.getElementById('statusChip'),
  sessionSummary: document.getElementById('sessionSummary'),
  startSessionButton: document.getElementById('startSessionButton'),
  closeSessionButton: document.getElementById('closeSessionButton'),
  reopenLastButton: document.getElementById('reopenLastButton'),
  viewCurrentSessionButton: document.getElementById('viewCurrentSessionButton'),
  entryForm: document.getElementById('entryForm'),
  entryId: document.getElementById('entryId'),
  entryStart: document.getElementById('entryStart'),
  entryEnd: document.getElementById('entryEnd'),
  entryNote: document.getElementById('entryNote'),
  entryDurationPreview: document.getElementById('entryDurationPreview'),
  entryFormMessage: document.getElementById('entryFormMessage'),
  entryModePill: document.getElementById('entryModePill'),
  cancelEditButton: document.getElementById('cancelEditButton'),
  viewedSessionPill: document.getElementById('viewedSessionPill'),
  viewedSessionMeta: document.getElementById('viewedSessionMeta'),
  entriesList: document.getElementById('entriesList'),
  historyList: document.getElementById('historyList'),
  exportText: document.getElementById('exportText'),
  copyExportButton: document.getElementById('copyExportButton'),
  statusMessage: document.getElementById('statusMessage'),
  entryCardTemplate: document.getElementById('entryCardTemplate'),
};

document.addEventListener('DOMContentLoaded', init);

async function init() {
  try {
    bindEvents();
    initializeEntryForm();
    await loadSessions();
    render();
    registerServiceWorker();
  } catch (error) {
    console.error('App initialization failed:', error);
    showStatus('The app could not load its saved data in this browser.');
  }
}

function bindEvents() {
  elements.startSessionButton.addEventListener('click', handleStartSession);
  elements.closeSessionButton.addEventListener('click', handleCloseSession);
  elements.reopenLastButton.addEventListener('click', handleReopenLastSession);
  elements.viewCurrentSessionButton.addEventListener('click', handleViewCurrentSession);
  elements.entryForm.addEventListener('submit', handleEntrySubmit);
  elements.cancelEditButton.addEventListener('click', resetEntryForm);
  elements.entryStart.addEventListener('input', updateDurationPreview);
  elements.entryEnd.addEventListener('input', updateDurationPreview);
  elements.copyExportButton.addEventListener('click', handleCopyExport);
}

function initializeEntryForm() {
  const now = new Date();
  const roundedNow = new Date(now.getTime() - now.getSeconds() * 1000 - now.getMilliseconds());
  elements.entryStart.value = toDateTimeLocalValue(roundedNow);
  elements.entryEnd.value = toDateTimeLocalValue(roundedNow);
  updateDurationPreview();
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    // A single object store keeps the data model beginner-friendly.
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getAllSessions() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();

    request.onsuccess = () => {
      db.close();
      resolve(request.result);
    };

    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function saveSession(session) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put(session);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => reject(transaction.error);
  });
}

async function loadSessions() {
  const sessions = await getAllSessions();

  state.sessions = sessions
    .map(normalizeSession)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const openSession = state.sessions.find((session) => session.status === 'open');
  state.activeSessionId = openSession ? openSession.id : null;

  if (state.viewedSessionId && getSessionById(state.viewedSessionId)) {
    return;
  }

  state.viewedSessionId = state.activeSessionId || state.sessions[0]?.id || null;
}

function normalizeSession(session) {
  return {
    ...session,
    status: session.closedAt ? 'closed' : 'open',
    entries: Array.isArray(session.entries)
      ? session.entries
          .map((entry) => ({
            ...entry,
            note: entry.note || '',
          }))
          .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
      : [],
  };
}

function getSessionById(sessionId) {
  return state.sessions.find((session) => session.id === sessionId) || null;
}

function getActiveSession() {
  return state.activeSessionId ? getSessionById(state.activeSessionId) : null;
}

function getViewedSession() {
  return state.viewedSessionId ? getSessionById(state.viewedSessionId) : null;
}

function getLastClosedSession() {
  return state.sessions
    .filter((session) => session.status === 'closed')
    .sort((a, b) => new Date(b.closedAt).getTime() - new Date(a.closedAt).getTime())[0] || null;
}

function render() {
  const activeSession = getActiveSession();
  const viewedSession = getViewedSession();

  renderSessionSummary(activeSession);
  renderViewedSession(viewedSession);
  renderHistory();
  renderControls(activeSession);
  updateStatusChip(activeSession);
  updateExport(viewedSession);
}

function renderSessionSummary(activeSession) {
  if (!activeSession) {
    elements.sessionSummary.innerHTML = `
      <p class="empty-state">No open session right now. Start one whenever you're ready.</p>
    `;
    return;
  }

  const totalMinutes = calculateSessionMinutes(activeSession);
  const entryCount = activeSession.entries.length;

  elements.sessionSummary.innerHTML = `
    <div class="session-highlight">
      <div class="session-row">
        <span class="status-badge status-open">Open Session</span>
        <span class="session-subtle">Started ${formatLongDateTime(activeSession.createdAt)}</span>
      </div>
      <div class="metric-grid">
        <div class="metric-card">
          <p class="metric-label">Running total</p>
          <p class="metric-value">${formatMinutes(totalMinutes)}</p>
        </div>
        <div class="metric-card">
          <p class="metric-label">Entries</p>
          <p class="metric-value">${entryCount}</p>
        </div>
      </div>
    </div>
  `;
}

function renderViewedSession(session) {
  if (!session) {
    elements.viewedSessionPill.textContent = 'No session selected';
    elements.viewedSessionMeta.innerHTML = `
      <p class="empty-state">Start a session to begin tracking your work.</p>
    `;
    elements.entriesList.innerHTML = '';
    return;
  }

  const totalMinutes = calculateSessionMinutes(session);
  const closedMarkup = session.closedAt
    ? `<div class="metric-card">
         <p class="metric-label">Closed</p>
         <p class="metric-value">${formatLongDateTime(session.closedAt)}</p>
       </div>`
    : `<div class="metric-card">
         <p class="metric-label">Status</p>
         <p class="metric-value">Still open</p>
       </div>`;

  elements.viewedSessionPill.textContent =
    session.status === 'open' ? 'Viewing Open Session' : 'Viewing Closed Session';
  elements.viewedSessionMeta.innerHTML = `
    <div class="session-row">
      <span class="status-badge ${session.status === 'open' ? 'status-open' : 'status-closed'}">
        ${session.status === 'open' ? 'Open Session' : 'Closed Session'}
      </span>
      <span class="session-subtle">Session ID ${session.id.slice(0, 8)}</span>
    </div>
    <div class="metric-grid">
      <div class="metric-card">
        <p class="metric-label">Started</p>
        <p class="metric-value">${formatLongDateTime(session.createdAt)}</p>
      </div>
      ${closedMarkup}
      <div class="metric-card">
        <p class="metric-label">Total time</p>
        <p class="metric-value">${formatMinutes(totalMinutes)}</p>
      </div>
      <div class="metric-card">
        <p class="metric-label">Entries</p>
        <p class="metric-value">${session.entries.length}</p>
      </div>
    </div>
  `;

  renderEntries(session);
}

function renderEntries(session) {
  if (!session.entries.length) {
    elements.entriesList.innerHTML = `
      <p class="empty-state">No entries yet for this session.</p>
    `;
    return;
  }

  elements.entriesList.innerHTML = '';

  session.entries.forEach((entry, index) => {
    const fragment = elements.entryCardTemplate.content.cloneNode(true);
    const root = fragment.querySelector('.entry-card');
    const title = fragment.querySelector('.entry-title');
    const timeRange = fragment.querySelector('.entry-time-range');
    const duration = fragment.querySelector('.entry-duration');
    const note = fragment.querySelector('.entry-note');
    const editButton = fragment.querySelector('.entry-edit-button');
    const deleteButton = fragment.querySelector('.entry-delete-button');

    title.textContent = `Entry ${index + 1}`;
    timeRange.textContent = `${formatLongDateTime(entry.start)} to ${formatLongDateTime(entry.end)}`;
    duration.textContent = formatMinutes(calculateEntryMinutes(entry.start, entry.end));
    note.textContent = entry.note.trim() || 'No note added.';

    const isEditable = state.activeSessionId === session.id;
    editButton.disabled = !isEditable;
    deleteButton.disabled = !isEditable;

    editButton.addEventListener('click', () => populateEntryForm(entry));
    deleteButton.addEventListener('click', () => handleDeleteEntry(entry.id));

    elements.entriesList.appendChild(fragment);
  });
}

function renderHistory() {
  if (!state.sessions.length) {
    elements.historyList.innerHTML = '<p class="empty-state">No saved sessions yet.</p>';
    return;
  }

  elements.historyList.innerHTML = '';

  state.sessions.forEach((session) => {
    const item = document.createElement('article');
    item.className = 'history-item';

    const totalMinutes = calculateSessionMinutes(session);
    const closedText = session.closedAt ? formatLongDateTime(session.closedAt) : 'Still open';

    item.innerHTML = `
      <div class="history-item-top">
        <div>
          <h3>${session.status === 'open' ? 'Open session' : 'Closed session'}</h3>
          <p>Started ${formatLongDateTime(session.createdAt)}</p>
          <p>${session.closedAt ? `Closed ${closedText}` : 'Open right now'}</p>
        </div>
        <span class="status-badge ${session.status === 'open' ? 'status-open' : 'status-closed'}">
          ${formatMinutes(totalMinutes)}
        </span>
      </div>
    `;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost-button';
    button.textContent = 'View Session';
    button.addEventListener('click', () => {
      state.viewedSessionId = session.id;
      render();
      showStatus('Viewing selected session.');
    });

    item.appendChild(button);
    elements.historyList.appendChild(item);
  });
}

function renderControls(activeSession) {
  const lastClosed = getLastClosedSession();

  elements.startSessionButton.disabled = Boolean(activeSession);
  elements.closeSessionButton.disabled = !activeSession;
  elements.viewCurrentSessionButton.disabled = !activeSession;
  elements.reopenLastButton.disabled = Boolean(activeSession) || !lastClosed;

  const canEditEntries = Boolean(activeSession);
  elements.entryForm.querySelectorAll('input, textarea, button').forEach((control) => {
    if (control.id === 'cancelEditButton') {
      control.disabled = !state.editingEntryId;
      return;
    }

    if (control.id === 'saveEntryButton') {
      control.disabled = !canEditEntries;
      return;
    }

    if (control.id === 'entryId') {
      return;
    }

    control.disabled = !canEditEntries;
  });

  if (!canEditEntries && !state.editingEntryId) {
    elements.entryFormMessage.textContent = 'Start or reopen a session to add entries.';
  } else if (!state.editingEntryId) {
    elements.entryFormMessage.textContent = '';
  }
}

function updateStatusChip(activeSession) {
  if (activeSession) {
    elements.statusChip.textContent = `Open session - ${formatMinutes(calculateSessionMinutes(activeSession))}`;
    return;
  }

  elements.statusChip.textContent = getLastClosedSession() ? 'No open session' : 'Ready';
}

function updateExport(session) {
  elements.exportText.value = session ? generateExportText(session) : '';
  elements.copyExportButton.disabled = !session;
}

async function handleStartSession() {
  if (getActiveSession()) {
    showStatus('A session is already open.');
    return;
  }

  const session = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    closedAt: null,
    status: 'open',
    entries: [],
  };

  await saveSession(session);
  await loadSessions();
  state.viewedSessionId = session.id;
  resetEntryForm();
  render();
  showStatus('New session started.');
}

async function handleCloseSession() {
  const activeSession = getActiveSession();

  if (!activeSession) {
    showStatus('There is no open session to close.');
    return;
  }

  const confirmed = window.confirm('Close the current session? You can still reopen the most recently closed session.');
  if (!confirmed) {
    return;
  }

  activeSession.closedAt = new Date().toISOString();
  activeSession.status = 'closed';
  await saveSession(activeSession);
  await loadSessions();
  state.viewedSessionId = activeSession.id;
  resetEntryForm();
  render();
  showStatus('Session closed.');
}

async function handleReopenLastSession() {
  if (getActiveSession()) {
    showStatus('Close the open session before reopening another one.');
    return;
  }

  const lastClosed = getLastClosedSession();
  if (!lastClosed) {
    showStatus('No closed session is available to reopen.');
    return;
  }

  lastClosed.closedAt = null;
  lastClosed.status = 'open';
  await saveSession(lastClosed);
  await loadSessions();
  state.viewedSessionId = lastClosed.id;
  render();
  showStatus('Last closed session reopened.');
}

function handleViewCurrentSession() {
  const activeSession = getActiveSession();
  if (!activeSession) {
    showStatus('There is no open session to view.');
    return;
  }

  state.viewedSessionId = activeSession.id;
  render();
  showStatus('Viewing the current session.');
}

async function handleEntrySubmit(event) {
  event.preventDefault();

  const activeSession = getActiveSession();
  if (!activeSession) {
    elements.entryFormMessage.textContent = 'Start or reopen a session before saving entries.';
    return;
  }

  const startValue = elements.entryStart.value;
  const endValue = elements.entryEnd.value;
  const noteValue = elements.entryNote.value.trim();

  if (!startValue || !endValue) {
    elements.entryFormMessage.textContent = 'Start and end times are required.';
    return;
  }

  const startDate = new Date(startValue);
  const endDate = new Date(endValue);

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    elements.entryFormMessage.textContent = 'Please enter valid timestamps.';
    return;
  }

  if (endDate < startDate) {
    elements.entryFormMessage.textContent = 'End time cannot be before start time.';
    return;
  }

  const entry = {
    id: state.editingEntryId || crypto.randomUUID(),
    start: startDate.toISOString(),
    end: endDate.toISOString(),
    note: noteValue,
  };

  const existingIndex = activeSession.entries.findIndex((item) => item.id === entry.id);

  if (existingIndex >= 0) {
    activeSession.entries[existingIndex] = entry;
  } else {
    activeSession.entries.push(entry);
  }

  activeSession.entries.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

  await saveSession(activeSession);
  await loadSessions();
  state.viewedSessionId = activeSession.id;
  render();
  resetEntryForm();
  showStatus(existingIndex >= 0 ? 'Entry updated.' : 'Entry saved.');
}

function populateEntryForm(entry) {
  elements.entryId.value = entry.id;
  elements.entryStart.value = toDateTimeLocalValue(entry.start);
  elements.entryEnd.value = toDateTimeLocalValue(entry.end);
  elements.entryNote.value = entry.note;
  state.editingEntryId = entry.id;
  elements.entryModePill.textContent = 'Editing Entry';
  elements.entryFormMessage.textContent = '';
  elements.cancelEditButton.disabled = false;
  updateDurationPreview();
  elements.entryStart.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function resetEntryForm() {
  state.editingEntryId = null;
  elements.entryId.value = '';
  elements.entryNote.value = '';
  elements.entryModePill.textContent = 'New Entry';
  elements.entryFormMessage.textContent = '';
  initializeEntryForm();
  renderControls(getActiveSession());
}

async function handleDeleteEntry(entryId) {
  const activeSession = getActiveSession();
  if (!activeSession) {
    showStatus('Only entries in the open session can be deleted.');
    return;
  }

  const confirmed = window.confirm('Delete this entry? This cannot be undone.');
  if (!confirmed) {
    return;
  }

  activeSession.entries = activeSession.entries.filter((entry) => entry.id !== entryId);
  await saveSession(activeSession);
  await loadSessions();

  if (state.editingEntryId === entryId) {
    resetEntryForm();
  }

  state.viewedSessionId = activeSession.id;
  render();
  showStatus('Entry deleted.');
}

async function handleCopyExport() {
  const text = elements.exportText.value.trim();
  if (!text) {
    showStatus('Nothing to copy yet.');
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    showStatus('Export copied to clipboard.');
  } catch (error) {
    elements.exportText.focus();
    elements.exportText.select();
    showStatus('Copy permission was unavailable. The export text is selected for manual copy.');
  }
}

function updateDurationPreview() {
  const startValue = elements.entryStart.value;
  const endValue = elements.entryEnd.value;

  if (!startValue || !endValue) {
    elements.entryDurationPreview.textContent = '0m';
    return;
  }

  const startDate = new Date(startValue);
  const endDate = new Date(endValue);

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
    elements.entryDurationPreview.textContent = 'Invalid';
    return;
  }

  elements.entryDurationPreview.textContent = formatMinutes(calculateEntryMinutes(startDate, endDate));
}

function calculateEntryMinutes(start, end) {
  const startDate = new Date(start);
  const endDate = new Date(end);
  return Math.round((endDate.getTime() - startDate.getTime()) / 60000);
}

function calculateSessionMinutes(session) {
  return session.entries.reduce((total, entry) => total + calculateEntryMinutes(entry.start, entry.end), 0);
}

function formatMinutes(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes}m`;
  }

  if (minutes === 0) {
    return `${hours}h`;
  }

  return `${hours}h ${minutes}m`;
}

function formatLongDateTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatExportDateTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function toDateTimeLocalValue(value) {
  const date = new Date(value);
  const timezoneOffset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 16);
}

function generateExportText(session) {
  // Keep the export plain and copy-friendly for notes, emails, or messages.
  const lines = [
    'Work Session Export',
    '',
    `Status: ${session.status}`,
    `Started: ${formatExportDateTime(session.createdAt)}`,
    `Closed: ${session.closedAt ? formatExportDateTime(session.closedAt) : 'Still open'}`,
    `Total Worked Time: ${formatMinutes(calculateSessionMinutes(session))}`,
    '',
    'Entries:',
  ];

  if (!session.entries.length) {
    lines.push('No entries recorded.');
  } else {
    session.entries.forEach((entry, index) => {
      lines.push(
        `${index + 1}. ${formatExportDateTime(entry.start)} - ${formatExportDateTime(entry.end)} (${formatMinutes(
          calculateEntryMinutes(entry.start, entry.end)
        )})`
      );

      if (entry.note.trim()) {
        lines.push(`   Note: ${entry.note.trim()}`);
      }
    });
  }

  return lines.join('\n');
}

function showStatus(message) {
  elements.statusMessage.textContent = message;
  if (state.statusTimer) {
    window.clearTimeout(state.statusTimer);
  }

  state.statusTimer = window.setTimeout(() => {
    elements.statusMessage.textContent = 'Ready for the next action.';
  }, 2600);
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      showStatus('Offline support could not be registered in this browser.');
    });
  }
}
