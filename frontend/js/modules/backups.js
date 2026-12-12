import { API_BASE, apiRequest, escapeHtml, formatBytes, formatDateTime } from '../config.js';
import { state, loadSchemaAndHealth, confirmAction, showToast, updateBackupIndicators } from '../state.js';

export async function renderBackups(container, onRestored) {
  const data = await apiRequest('/backups');
  const { daily, instant, pre_restore, health } = data;
  state.backupHealth = health;
  updateBackupIndicators();

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">Auto-Backup Engine Status</div>
        <div class="kpi-value">${health.schedulerActive ? 'ACTIVE' : 'READY'}</div>
        <div class="kpi-meta">Save-triggered instant + 24h daily scheduler</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Last Daily Backup</div>
        <div class="kpi-value">${daily.length} Files</div>
        <div class="kpi-meta">${health.lastDailyBackup ? formatDateTime(health.lastDailyBackup.createdAt) : 'Not run yet'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Instant Save Snapshots</div>
        <div class="kpi-value">${instant.length} Files</div>
        <div class="kpi-meta">Retention: last ${health.retention?.instant || 100} saves</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Backup Storage</div>
        <div class="kpi-value">${formatBytes(health.totalSizeBytes)}</div>
        <div class="kpi-meta">${pre_restore.length} pre-restore safety snapshots</div>
      </div>
    </div>

    <!-- Action Bar & File Restore -->
    <div class="two-col-grid">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Manual Backup &amp; Export Controls</h2>
            <p class="card-subtitle">Every save creates an instant backup automatically; you can also run or export anytime</p>
          </div>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-run-backup-now">Run Daily + Instant Backup Now</button>
          <a class="btn btn-outline" href="${API_BASE}/backups/export-json" download>Download Full JSON Export</a>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Restore From Uploaded File (.json or .db)</h2>
            <p class="card-subtitle">A Pre-Restore Safety Snapshot is always taken automatically before restoring</p>
          </div>
        </div>
        <form id="upload-restore-form" class="filter-group">
          <input class="input" style="max-width:300px;" type="file" id="restore-file-input" accept=".json,.db" required />
          <button type="submit" class="btn btn-primary">Upload &amp; Restore</button>
        </form>
      </section>
    </div>

    <!-- Daily Backups -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Daily Automated Backups (backups/daily)</h2>
          <p class="card-subtitle">Retained for ${health.retention?.daily || 60} days — includes SQLite .db and full JSON bundle</p>
        </div>
      </div>
      ${renderBackupTable(daily, 'daily')}
    </section>

    <!-- Instant Save Backups -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Instant Save-Triggered Backups (backups/instant)</h2>
          <p class="card-subtitle">Auto-captured on every create, update, payment, stock movement, ledger post, and customizer change</p>
        </div>
      </div>
      ${renderBackupTable(instant.slice(0, 30), 'instant')}
    </section>

    <!-- Pre-Restore Safety Snapshots -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Pre-Restore Safety Snapshots (backups/pre_restore)</h2>
          <p class="card-subtitle">Automatically created right before any restore so nothing can ever be lost</p>
        </div>
      </div>
      ${renderBackupTable(pre_restore, 'pre_restore')}
    </section>
  `;

  container.querySelector('#btn-run-backup-now').addEventListener('click', async () => {
    try {
      await apiRequest('/backups/run', { method: 'POST', body: { mode: 'both' } });
      showToast('Backup Completed', 'Fresh daily and instant snapshots created.');
      await renderBackups(container, onRestored);
    } catch (err) {
      showToast('Backup Failed', err.message, true);
    }
  });

  container.querySelector('#upload-restore-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileInput = container.querySelector('#restore-file-input');
    const file = fileInput.files?.[0];
    if (!file) return;

    const ok = await confirmAction(
      'Confirm Full Restore from File',
      `Restore database and customizer state from "${escapeHtml(file.name)}"? A Pre-Restore Safety Snapshot will be created automatically first.`,
      'Restore Now'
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
        throw new Error('Please choose a .json or .db backup file.');
      }

      await loadSchemaAndHealth();
      if (typeof onRestored === 'function') onRestored();
      showToast('Restore Completed', `All data restored cleanly from ${file.name}.`);
      await renderBackups(container, onRestored);
    } catch (err) {
      showToast('Restore Failed', err.message, true);
    }
  });

  container.querySelectorAll('[data-restore-file]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const type = btn.getAttribute('data-restore-type');
      const filename = btn.getAttribute('data-restore-file');
      const ok = await confirmAction(
        'Confirm One-Click Full Restore',
        `Restore full ERP/CRM state from <strong>${escapeHtml(type)}/${escapeHtml(filename)}</strong>? A Pre-Restore Safety Snapshot will be saved first.`,
        'Restore Backup'
      );
      if (!ok) return;

      try {
        await apiRequest('/backups/restore', {
          method: 'POST',
          body: { type, filename },
        });
        await loadSchemaAndHealth();
        if (typeof onRestored === 'function') onRestored();
        showToast('Full Restore Complete', `Restored from ${type}/${filename}`);
        await renderBackups(container, onRestored);
      } catch (err) {
        showToast('Restore Failed', err.message, true);
      }
    });
  });
}

function renderBackupTable(files, type) {
  if (!files || files.length === 0) {
    return `<div class="empty-state">No backups in ${escapeHtml(type)} yet.</div>`;
  }

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Backup Filename</th>
            <th>Format</th>
            <th>Size</th>
            <th>Created At</th>
            <th>Actions</th>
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
                    <button class="btn btn-primary btn-sm" data-restore-type="${escapeHtml(type)}" data-restore-file="${escapeHtml(f.filename)}">Restore</button>
                    <a class="btn btn-outline btn-sm" href="${API_BASE}/backups/download/${encodeURIComponent(type)}/${encodeURIComponent(f.filename)}" download>Download</a>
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
