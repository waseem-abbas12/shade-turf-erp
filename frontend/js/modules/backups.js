import { API_BASE, apiRequest, escapeHtml, formatBytes, formatDateTime } from '../config.js';
import { t } from '../i18n.js';
import { state, loadSchemaAndHealth, confirmAction, showToast, updateBackupIndicators } from '../state.js';

export async function renderBackups(container, onRestored) {
  const data = await apiRequest('/backups');
  const { daily, instant, pre_restore, health } = data;
  state.backupHealth = health;
  updateBackupIndicators();

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">${t('bak.kpi.status')}</div>
        <div class="kpi-value">${health.cloudEnabled ? t('bak.kpi.cloudActive') : (health.schedulerActive ? t('bak.kpi.active') : t('bak.kpi.ready'))}</div>
        <div class="kpi-meta">${health.cloudEnabled ? t('bak.kpi.cloudMeta') : t('bak.kpi.statusMeta')}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${t('bak.kpi.lastDaily')}</div>
        <div class="kpi-value">${t('bak.kpi.filesCount', { count: daily.length })}</div>
        <div class="kpi-meta">${health.lastDailyBackup ? formatDateTime(health.lastDailyBackup.createdAt) : t('bak.kpi.notRunYet')}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${t('bak.kpi.instant')}</div>
        <div class="kpi-value">${t('bak.kpi.filesCount', { count: instant.length })}</div>
        <div class="kpi-meta">${t('bak.kpi.instantMeta', { limit: health.retention?.instant || 100 })}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${t('bak.kpi.storage')}</div>
        <div class="kpi-value">${formatBytes(health.totalSizeBytes)}</div>
        <div class="kpi-meta">${t('bak.kpi.preRestoreMeta', { count: pre_restore.length })}</div>
      </div>
    </div>

    <!-- Action Bar & File Restore -->
    <div class="two-col-grid">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${t('bak.ctrl.title')}</h2>
            <p class="card-subtitle">${t('bak.ctrl.subtitle')}</p>
          </div>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-run-backup-now">${t('bak.ctrl.runNow')}</button>
          <a class="btn btn-outline" href="${API_BASE}/backups/export-json" download>${t('bak.ctrl.downloadJson')}</a>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${t('bak.upload.title')}</h2>
            <p class="card-subtitle">${t('bak.upload.subtitle')}</p>
          </div>
        </div>
        <form id="upload-restore-form" class="filter-group">
          <input class="input" style="max-width:300px;" type="file" id="restore-file-input" accept=".json,.db" required />
          <button type="submit" class="btn btn-primary">${t('bak.upload.submit')}</button>
        </form>
      </section>
    </div>

    <!-- Daily Backups -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${t('bak.daily.title')}</h2>
          <p class="card-subtitle">${t('bak.daily.subtitle', { days: health.retention?.daily || 60 })}</p>
        </div>
      </div>
      ${renderBackupTable(daily, 'daily')}
    </section>

    <!-- Instant Save Backups -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${t('bak.instant.title')}</h2>
          <p class="card-subtitle">${t('bak.instant.subtitle')}</p>
        </div>
      </div>
      ${renderBackupTable(instant.slice(0, 30), 'instant')}
    </section>

    <!-- Pre-Restore Safety Snapshots -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${t('bak.pre.title')}</h2>
          <p class="card-subtitle">${t('bak.pre.subtitle')}</p>
        </div>
      </div>
      ${renderBackupTable(pre_restore, 'pre_restore')}
    </section>
  `;

  container.querySelector('#btn-run-backup-now').addEventListener('click', async () => {
    try {
      await apiRequest('/backups/run', { method: 'POST', body: { mode: 'both' } });
      showToast(t('bak.toast.completed'), t('bak.toast.completedSub'));
      await renderBackups(container, onRestored);
    } catch (err) {
      showToast(t('bak.toast.failed'), err.message, true);
    }
  });

  container.querySelector('#upload-restore-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileInput = container.querySelector('#restore-file-input');
    const file = fileInput.files?.[0];
    if (!file) return;

    const ok = await confirmAction(
      t('bak.confirm.uploadTitle'),
      t('bak.confirm.uploadMsg', { name: escapeHtml(file.name) }),
      t('bak.confirm.restoreNow')
    );
    if (!ok) return;

    try {
      if (file.name.endsWith('.json')) {
        const text = await file.text();
        const jsonData = JSON.parse(text);
        await apiRequest('/backups/restore', { method: 'POST', body: { jsonData } });
      } else if (file.name.endsWith('.db')) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i += 1) {
          binary += String.fromCharCode(bytes[i]);
        }
        const dbBase64 = btoa(binary);
        await apiRequest('/backups/restore', { method: 'POST', body: { dbBase64 } });
      } else {
        throw new Error(t('bak.err.badFile'));
      }

      await loadSchemaAndHealth();
      if (typeof onRestored === 'function') onRestored();
      showToast(t('bak.toast.restoreCompleted'), t('bak.toast.restoreUploadSub', { name: file.name }));
      await renderBackups(container, onRestored);
    } catch (err) {
      showToast(t('bak.toast.restoreFailed'), err.message, true);
    }
  });

  container.querySelectorAll('[data-restore-file]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const type = btn.getAttribute('data-restore-type');
      const filename = btn.getAttribute('data-restore-file');
      const ok = await confirmAction(
        t('bak.confirm.oneClickTitle'),
        t('bak.confirm.oneClickMsg', { type: escapeHtml(type), filename: escapeHtml(filename) }),
        t('bak.confirm.restoreBackup')
      );
      if (!ok) return;

      try {
        await apiRequest('/backups/restore', {
          method: 'POST',
          body: { type, filename },
        });
        await loadSchemaAndHealth();
        if (typeof onRestored === 'function') onRestored();
        showToast(t('bak.toast.fullRestoreTitle'), t('bak.toast.fullRestoreSub', { type, filename }));
        await renderBackups(container, onRestored);
      } catch (err) {
        showToast(t('bak.toast.restoreFailed'), err.message, true);
      }
    });
  });
}

function renderBackupTable(files, type) {
  if (!files || files.length === 0) {
    return `<div class="empty-state">${t('bak.empty', { type: escapeHtml(type) })}</div>`;
  }

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>${t('bak.th.filename')}</th>
            <th>${t('bak.th.format')}</th>
            <th>${t('bak.th.size')}</th>
            <th>${t('bak.th.createdAt')}</th>
            <th>${t('common.actions')}</th>
          </tr>
        </thead>
        <tbody>
          ${files
            .map(
              (f) => `
              <tr>
                <td class="mono cell-main">${escapeHtml(f.filename)}</td>
                <td><span class="badge ${f.format === 'db' ? 'badge-solid' : 'badge-outline'}">${escapeHtml(f.format.toUpperCase())}</span></td>
                <td>${formatBytes(f.sizeBytes)}</td>
                <td>${formatDateTime(f.createdAt)}</td>
                <td>
                  <div class="actions-cell">
                    <button class="btn btn-primary btn-sm" data-restore-type="${escapeHtml(type)}" data-restore-file="${escapeHtml(f.filename)}">${t('bak.btn.restore')}</button>
                    <a class="btn btn-outline btn-sm" href="${API_BASE}/backups/download/${encodeURIComponent(type)}/${encodeURIComponent(f.filename)}" download>${t('bak.btn.download')}</a>
                  </div>
                </td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}
