import { apiRequest, escapeHtml, formatVertical } from '../config.js';
import { state, loadSchemaAndHealth, confirmAction, notifySaveBackup, showToast, triggerRefresh } from '../state.js';

const ENTITY_OPTIONS = [
  { value: 'leads_visits', label: 'Leads & Visits' },
  { value: 'work_sites', label: 'Active Work Sites' },
  { value: 'inventory_items', label: 'Inventory Items' },
  { value: 'account_entries', label: 'Receivables & Payables' },
  { value: 'employees', label: 'Employees' },
];

export async function renderCustomizer(container, onModulesChanged) {
  await loadSchemaAndHealth();
  const { fields, statuses, modules } = state.schema;

  container.innerHTML = `
    <div class="two-col-grid">
      <!-- 1. Custom Fields Builder -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Add Custom Field</h2>
            <p class="card-subtitle">Dynamically add new inputs to any module without editing code</p>
          </div>
        </div>
        <form id="custom-field-form" class="form-grid">
          <div class="form-field">
            <label class="form-label">Target Module *</label>
            <select class="select" name="target_entity" required>
              ${ENTITY_OPTIONS.map((o) => `<option value="${o.value}">${o.label}</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Vertical Scope</label>
            <select class="select" name="vertical_code">
              <option value="all">Both Verticals</option>
              <option value="tensile_shades">Tensile Shades Only</option>
              <option value="landscaping">Landscaping Only</option>
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Field Label *</label>
            <input class="input" name="field_label" required placeholder="e.g., Fabric Color, Soil Type" />
          </div>
          <div class="form-field">
            <label class="form-label">Field Type *</label>
            <select class="select" name="field_type" id="cf-type-select" required>
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="currency">Currency (PKR)</option>
              <option value="date">Date</option>
              <option value="select">Dropdown Select</option>
              <option value="checkbox">Checkbox (Yes/No)</option>
              <option value="textarea">Long Text / Notes</option>
            </select>
          </div>
          <div class="form-field full-width" id="cf-options-wrap" style="display:none;">
            <label class="form-label">Dropdown Options (comma separated)</label>
            <input class="input" name="options" placeholder="e.g., White, Cream, Grey, Blue" />
          </div>
          <div class="form-field full-width">
            <label class="checkbox-row">
              <input type="checkbox" name="is_required" />
              <span>Required field in forms</span>
            </label>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">+ Add Field</button>
          </div>
        </form>
      </section>

      <!-- 2. Custom Statuses Builder -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Add Custom Status Tag</h2>
            <p class="card-subtitle">Define custom status labels for your workflow</p>
          </div>
        </div>
        <form id="custom-status-form" class="form-grid">
          <div class="form-field">
            <label class="form-label">Target Module *</label>
            <select class="select" name="target_entity" required>
              ${ENTITY_OPTIONS.map((o) => `<option value="${o.value}">${o.label}</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Badge Style</label>
            <select class="select" name="color_token">
              <option value="primary">Primary Cobalt</option>
              <option value="secondary">Secondary Outline</option>
            </select>
          </div>
          <div class="form-field full-width">
            <label class="form-label">Status Label *</label>
            <input class="input" name="status_label" required placeholder="e.g., Waiting Client Approval, Fabrication Ready" />
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">+ Add Status</button>
          </div>
        </form>
      </section>
    </div>

    <!-- 3. Custom Modules & Checklists Builder -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Create Custom Functional Module / Block</h2>
          <p class="card-subtitle">Appears instantly in the left sidebar with its own records and interactive checklist</p>
        </div>
      </div>
      <form id="custom-module-form" class="form-grid">
        <div class="form-field">
          <label class="form-label">Module Name *</label>
          <input class="input" name="module_name" required placeholder="e.g., Site Safety Checklists, Warranty Claims" />
        </div>
        <div class="form-field">
          <label class="form-label">Vertical Scope</label>
          <select class="select" name="vertical_code">
            <option value="all">Both Verticals</option>
            <option value="tensile_shades">Tensile Shades</option>
            <option value="landscaping">Landscaping</option>
          </select>
        </div>
        <div class="form-field full-width">
          <label class="form-label">Description</label>
          <input class="input" name="description" placeholder="Short description of what this module tracks" />
        </div>
        <div class="form-field full-width">
          <label class="form-label">Default Checklist Items (one per line)</label>
          <textarea class="textarea" name="checklist_template" placeholder="Site Measurements Verified&#10;Safety Gear Checked&#10;Client Sign-Off Captured"></textarea>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">+ Create Custom Module</button>
        </div>
      </form>
    </section>

    <!-- Active Customizations Directory -->
    <div class="three-col-grid">
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">Active Custom Fields (${fields.length})</h3>
        </div>
        ${
          fields.length === 0
            ? `<div class="empty-state">No custom fields yet.</div>`
            : `
              <div class="stack-list">
                ${fields
                  .map(
                    (f) => `
                    <div class="list-item">
                      <div>
                        <div class="cell-main">${escapeHtml(f.field_label)}</div>
                        <div class="cell-sub">${escapeHtml(f.target_entity)} • ${escapeHtml(f.field_type)} • ${formatVertical(f.vertical_code)}</div>
                      </div>
                      <button class="btn btn-danger-outline btn-sm" data-del-field="${f.id}">Remove</button>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            `
        }
      </section>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">Custom Statuses (${statuses.length})</h3>
        </div>
        ${
          statuses.length === 0
            ? `<div class="empty-state">No custom statuses yet.</div>`
            : `
              <div class="stack-list">
                ${statuses
                  .map(
                    (s) => `
                    <div class="list-item">
                      <div>
                        <div class="cell-main">${escapeHtml(s.status_label)}</div>
                        <div class="cell-sub">${escapeHtml(s.target_entity)}</div>
                      </div>
                      <button class="btn btn-danger-outline btn-sm" data-del-status="${s.id}">Remove</button>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            `
        }
      </section>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">Custom Modules (${modules.length})</h3>
        </div>
        ${
          modules.length === 0
            ? `<div class="empty-state">No custom modules created yet.</div>`
            : `
              <div class="stack-list">
                ${modules
                  .map(
                    (m) => `
                    <div class="list-item">
                      <div>
                        <div class="cell-main">${escapeHtml(m.module_name)}</div>
                        <div class="cell-sub">${(m.checklist_template || []).length} checklist steps • ${m.is_active ? 'Visible' : 'Hidden'}</div>
                      </div>
                      <div class="actions-cell">
                        <button class="btn btn-outline btn-sm" data-toggle-mod="${escapeHtml(m.module_slug)}" data-active="${m.is_active ? '1' : '0'}">${m.is_active ? 'Hide' : 'Show'}</button>
                        <button class="btn btn-danger-outline btn-sm" data-del-mod="${escapeHtml(m.module_slug)}">Delete</button>
                      </div>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            `
        }
      </section>
    </div>
  `;

  // Toggle options field when type === select
  const typeSelect = container.querySelector('#cf-type-select');
  const optionsWrap = container.querySelector('#cf-options-wrap');
  typeSelect.addEventListener('change', () => {
    optionsWrap.style.display = typeSelect.value === 'select' ? 'flex' : 'none';
  });

  // Create Field
  container.querySelector('#custom-field-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const fd = new FormData(form);
    try {
      const res = await apiRequest('/customizer/fields', {
        method: 'POST',
        body: {
          target_entity: fd.get('target_entity'),
          vertical_code: fd.get('vertical_code'),
          field_label: fd.get('field_label'),
          field_type: fd.get('field_type'),
          options: fd.get('options') || '',
          is_required: Boolean(form.elements.is_required?.checked),
        },
      });
      notifySaveBackup('Custom field added', res);
      await renderCustomizer(container, onModulesChanged);
    } catch (err) {
      showToast('Failed to Add Field', err.message, true);
    }
  });

  // Create Status
  container.querySelector('#custom-status-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiRequest('/customizer/statuses', {
        method: 'POST',
        body: {
          target_entity: fd.get('target_entity'),
          status_label: fd.get('status_label'),
          color_token: fd.get('color_token'),
        },
      });
      notifySaveBackup('Custom status added', res);
      await renderCustomizer(container, onModulesChanged);
    } catch (err) {
      showToast('Failed to Add Status', err.message, true);
    }
  });

  // Create Module
  container.querySelector('#custom-module-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await apiRequest('/customizer/modules', {
        method: 'POST',
        body: {
          module_name: fd.get('module_name'),
          vertical_code: fd.get('vertical_code'),
          description: fd.get('description'),
          checklist_template: fd.get('checklist_template'),
        },
      });
      notifySaveBackup('Custom module created', res);
      await loadSchemaAndHealth();
      if (typeof onModulesChanged === 'function') onModulesChanged();
      await renderCustomizer(container, onModulesChanged);
    } catch (err) {
      showToast('Failed to Create Module', err.message, true);
    }
  });

  // Delete Field
  container.querySelectorAll('[data-del-field]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-field'));
      const ok = await confirmAction('Remove Custom Field', 'Remove this custom field definition? Existing JSON values in records remain untouched.', 'Remove');
      if (!ok) return;
      try {
        const res = await apiRequest(`/customizer/fields/${id}`, { method: 'DELETE' });
        notifySaveBackup('Custom field removed', res);
        await renderCustomizer(container, onModulesChanged);
      } catch (err) {
        showToast('Remove Failed', err.message, true);
      }
    });
  });

  // Delete Status
  container.querySelectorAll('[data-del-status]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-status'));
      try {
        const res = await apiRequest(`/customizer/statuses/${id}`, { method: 'DELETE' });
        notifySaveBackup('Custom status removed', res);
        await renderCustomizer(container, onModulesChanged);
      } catch (err) {
        showToast('Remove Failed', err.message, true);
      }
    });
  });

  // Toggle Module Visibility
  container.querySelectorAll('[data-toggle-mod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slug = btn.getAttribute('data-toggle-mod');
      const currentlyActive = btn.getAttribute('data-active') === '1';
      try {
        const res = await apiRequest(`/customizer/modules/${encodeURIComponent(slug)}`, {
          method: 'PATCH',
          body: { is_active: !currentlyActive },
        });
        notifySaveBackup('Module visibility updated', res);
        await loadSchemaAndHealth();
        if (typeof onModulesChanged === 'function') onModulesChanged();
        await renderCustomizer(container, onModulesChanged);
      } catch (err) {
        showToast('Update Failed', err.message, true);
      }
    });
  });

  // Delete Module
  container.querySelectorAll('[data-del-mod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slug = btn.getAttribute('data-del-mod');
      const ok = await confirmAction('Delete Custom Module', `Delete "${slug}" and all its records?`, 'Delete');
      if (!ok) return;
      try {
        const res = await apiRequest(`/customizer/modules/${encodeURIComponent(slug)}`, { method: 'DELETE' });
        notifySaveBackup('Custom module deleted', res);
        await loadSchemaAndHealth();
        if (typeof onModulesChanged === 'function') onModulesChanged();
        await triggerRefresh();
      } catch (err) {
        showToast('Delete Failed', err.message, true);
      }
    });
  });
}
