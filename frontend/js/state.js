import { apiRequest, formatDateTime } from './config.js';

export const state = {
  activeView: 'dashboard',
  activeCustomModuleSlug: null,
  vertical: 'all',
  schema: {
    fields: [],
    statuses: [],
    modules: [],
  },
  backupHealth: null,
  employeesCache: [],
};

let refreshCallback = null;

export function registerRefreshHandler(fn) {
  refreshCallback = fn;
}

export async function triggerRefresh() {
  if (typeof refreshCallback === 'function') {
    await refreshCallback();
  }
}

export async function loadSchemaAndHealth() {
  const [schema, healthData] = await Promise.all([
    apiRequest('/customizer/schema'),
    apiRequest('/health'),
  ]);
  state.schema = schema;
  state.backupHealth = healthData.backups || null;
  updateBackupIndicators();
  return schema;
}

export function updateBackupIndicators(latestBackup = null) {
  const pillText = document.getElementById('header-backup-text');
  const sidebarMeta = document.getElementById('sidebar-backup-meta');
  const health = state.backupHealth;

  if (latestBackup && pillText) {
    pillText.textContent = `Saved • ${latestBackup.dbFilename || 'Snapshot OK'}`;
  } else if (health && pillText) {
    const count = health.totalSnapshots ?? 0;
    pillText.textContent = `Auto-Backup Active (${count})`;
  }

  if (sidebarMeta && health) {
    const lastInstant = health.lastInstantBackup
      ? formatDateTime(health.lastInstantBackup.createdAt)
      : 'Ready on save';
    const lastDaily = health.lastDailyBackup
      ? formatDateTime(health.lastDailyBackup.createdAt)
      : 'Scheduled';
    sidebarMeta.innerHTML = `Instant: ${lastInstant}<br>Daily: ${lastDaily}`;
  }
}

export function showToast(title, subtitle = '', isError = false) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;

  const toast = document.createElement('div');
  toast.className = `toast${isError ? ' toast-error' : ''}`;
  toast.innerHTML = `
    <div class="toast-title">${title}</div>
    ${subtitle ? `<div class="toast-sub">${subtitle}</div>` : ''}
  `;
  stack.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4200);
}

export function notifySaveBackup(actionLabel, response) {
  if (response && response.backup) {
    updateBackupIndicators(response.backup);
    showToast(actionLabel, `Instant backup saved: ${response.backup.dbFilename}`);
  } else {
    showToast(actionLabel);
  }
}

export function openModal(title, bodyHtml, onMount = null) {
  const backdrop = document.getElementById('app-modal-backdrop');
  const titleEl = document.getElementById('app-modal-title');
  const bodyEl = document.getElementById('app-modal-body');

  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHtml;
  backdrop.classList.remove('hidden');

  if (typeof onMount === 'function') {
    onMount(bodyEl, closeModal);
  }
}

export function closeModal() {
  const backdrop = document.getElementById('app-modal-backdrop');
  const bodyEl = document.getElementById('app-modal-body');
  backdrop.classList.add('hidden');
  bodyEl.innerHTML = '';
}

export function confirmAction(title, message, confirmLabel = 'Confirm') {
  return new Promise((resolve) => {
    openModal(
      title,
      `
      <p style="margin:0 0 18px; color: var(--ink-body);">${message}</p>
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="confirm-cancel-btn">Cancel</button>
        <button type="button" class="btn btn-primary" id="confirm-ok-btn">${confirmLabel}</button>
      </div>
      `,
      (bodyEl) => {
        bodyEl.querySelector('#confirm-cancel-btn').addEventListener('click', () => {
          closeModal();
          resolve(false);
        });
        bodyEl.querySelector('#confirm-ok-btn').addEventListener('click', () => {
          closeModal();
          resolve(true);
        });
      }
    );
  });
}
