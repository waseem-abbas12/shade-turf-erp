import { apiRequest, escapeHtml, formatVertical } from './config.js';
import { state, openModal, closeModal, confirmAction, notifySaveBackup, showToast, loadSchemaAndHealth } from './state.js';

export function getCustomFieldsFor(entity, verticalCode = 'all') {
  return (state.schema.fields || []).filter((f) => {
    if (f.target_entity !== entity) return false;
    if (f.vertical_code === 'all' || verticalCode === 'all') return true;
    return f.vertical_code === verticalCode;
  });
}

export function getCustomStatusesFor(entity) {
  return (state.schema.statuses || []).filter((s) => s.target_entity === entity);
}

export function renderCustomFieldInputs(entity, existingData = {}, verticalCode = 'all') {
  const fields = getCustomFieldsFor(entity, verticalCode);
  if (fields.length === 0) return '';

  const controls = fields
    .map((field) => {
      const val = existingData && existingData[field.field_key] !== undefined ? existingData[field.field_key] : '';
      const requiredAttr = field.is_required ? 'required' : '';
      const reqStar = field.is_required ? ' *' : '';
      const inputName = `custom__${field.field_key}`;

      if (field.field_type === 'textarea') {
        return `
          <div class="form-field full-width">
            <label class="form-label">${escapeHtml(field.field_label)}${reqStar}</label>
            <textarea class="textarea" name="${escapeHtml(inputName)}" ${requiredAttr}>${escapeHtml(val)}</textarea>
          </div>
        `;
      }

      if (field.field_type === 'select') {
        const opts = (field.options || [])
          .map((opt) => `<option value="${escapeHtml(opt)}" ${String(val) === String(opt) ? 'selected' : ''}>${escapeHtml(opt)}</option>`)
          .join('');
        return `
          <div class="form-field">
            <label class="form-label">${escapeHtml(field.field_label)}${reqStar}</label>
            <select class="select" name="${escapeHtml(inputName)}" ${requiredAttr}>
              <option value="">-- Select --</option>
              ${opts}
            </select>
          </div>
        `;
      }

      if (field.field_type === 'checkbox') {
        const checked = val === true || val === 'true' || val === 1 || val === '1' ? 'checked' : '';
        return `
          <div class="form-field">
            <label class="form-label">${escapeHtml(field.field_label)}</label>
            <label class="checkbox-row">
              <input type="checkbox" name="${escapeHtml(inputName)}" ${checked} />
              <span>Yes / Enabled</span>
            </label>
          </div>
        `;
      }

      const typeMap = {
        number: 'number',
        currency: 'number',
        date: 'date',
        text: 'text',
      };
      const htmlType = typeMap[field.field_type] || 'text';
      const stepAttr = field.field_type === 'number' || field.field_type === 'currency' ? 'step="any"' : '';

      return `
        <div class="form-field">
          <label class="form-label">${escapeHtml(field.field_label)}${reqStar}</label>
          <input class="input" type="${htmlType}" ${stepAttr} name="${escapeHtml(inputName)}" value="${escapeHtml(val)}" ${requiredAttr} />
        </div>
      `;
    })
    .join('');

  return `<div class="form-section-title">Custom Fields (${fields.length})</div>${controls}`;
}

export function extractCustomFieldValues(formEl, entity) {
  const fields = getCustomFieldsFor(entity, 'all');
  const result = {};

  for (const field of fields) {
    const input = formEl.elements[`custom__${field.field_key}`];
    if (!input) continue;

    if (field.field_type === 'checkbox') {
      result[field.field_key] = Boolean(input.checked);
    } else if (field.field_type === 'number' || field.field_type === 'currency') {
      result[field.field_key] = input.value === '' ? '' : Number(input.value);
    } else {
      result[field.field_key] = input.value;
    }
  }
  return result;
}

export function renderCustomDataSummary(entity, customData = {}) {
  const fields = getCustomFieldsFor(entity, 'all');
  const entries = [];

  for (const f of fields) {
    const v = customData?.[f.field_key];
    if (v !== undefined && v !== '' && v !== null) {
      const displayVal = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v;
      entries.push(`${escapeHtml(f.field_label)}: <strong>${escapeHtml(displayVal)}</strong>`);
    }
  }

  if (entries.length === 0) return '';
  return `<div class="cell-sub">${entries.join(' • ')}</div>`;
}

export function renderSidebarCustomModules(onSelectModule) {
  const container = document.getElementById('custom-modules-nav');
  if (!container) return;

  const activeModules = (state.schema.modules || []).filter((m) => m.is_active);
  if (activeModules.length === 0) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = activeModules
    .map((mod) => {
      const isActive = state.activeView === 'custom-module' && state.activeCustomModuleSlug === mod.module_slug;
      return `
        <button class="nav-item ${isActive ? 'active' : ''}" data-custom-module="${escapeHtml(mod.module_slug)}">
          <span class="nav-icon">&#9733;</span>
          <span>${escapeHtml(mod.module_name)}</span>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('[data-custom-module]').forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelectModule(btn.getAttribute('data-custom-module'));
    });
  });
}

export async function renderCustomModuleWorkspace(container, slug) {
  const mod = (state.schema.modules || []).find((m) => m.module_slug === slug);
  if (!mod) {
    container.innerHTML = `<div class="empty-state">Custom module "${escapeHtml(slug)}" was not found.</div>`;
    return;
  }

  const records = await apiRequest(`/customizer/modules/${encodeURIComponent(slug)}/records?vertical=${state.vertical}`);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(mod.module_name)}</h2>
          <p class="card-subtitle">${escapeHtml(mod.description || 'Custom functional module with interactive checklists')}</p>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-add-mod-record">+ New Record</button>
        </div>
      </div>

      ${
        records.length === 0
          ? `<div class="empty-state">No records yet in <strong>${escapeHtml(mod.module_name)}</strong>. Click "+ New Record" to create one.</div>`
          : `
            <div class="stack-list">
              ${records
                .map((rec) => {
                  const checklist = rec.checklist_state || [];
                  const doneCount = checklist.filter((c) => c.done).length;
                  const extraEntries = Object.entries(rec.record_data || {})
                    .filter(([, v]) => v !== '' && v !== null && v !== undefined)
                    .map(([k, v]) => `<span class="badge badge-outline">${escapeHtml(k)}: ${escapeHtml(v)}</span>`)
                    .join(' ');

                  return `
                    <div class="card" style="padding:14px;">
                      <div class="card-header" style="margin-bottom:8px;">
                        <div>
                          <div class="cell-main">${escapeHtml(rec.title)}</div>
                          <div class="cell-sub">${formatVertical(rec.vertical_code)} • Checklist: ${doneCount}/${checklist.length} done</div>
                        </div>
                        <div class="filter-group">
                          <span class="badge badge-soft">${escapeHtml(rec.status_label)}</span>
                          <button class="btn btn-outline btn-sm" data-edit-mod-rec="${rec.id}">Edit</button>
                          <button class="btn btn-danger-outline btn-sm" data-del-mod-rec="${rec.id}">Delete</button>
                        </div>
                      </div>
                      ${extraEntries ? `<div class="filter-group" style="margin-bottom:8px;">${extraEntries}</div>` : ''}
                      ${
                        checklist.length > 0
                          ? `
                            <div class="checklist-box">
                              ${checklist
                                .map(
                                  (item, idx) => `
                                    <label class="checklist-item">
                                      <input type="checkbox" data-toggle-rec="${rec.id}" data-toggle-idx="${idx}" ${item.done ? 'checked' : ''} />
                                      <span style="${item.done ? 'text-decoration:line-through; color: var(--ink-muted);' : ''}">${escapeHtml(item.label)}</span>
                                    </label>
                                  `
                                )
                                .join('')}
                            </div>
                          `
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>
          `
      }
    </div>
  `;

  container.querySelector('#btn-add-mod-record').addEventListener('click', () => openModuleRecordModal(mod, null, container));

  container.querySelectorAll('[data-edit-mod-rec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-edit-mod-rec'));
      const rec = records.find((r) => r.id === id);
      if (rec) openModuleRecordModal(mod, rec, container);
    });
  });

  container.querySelectorAll('[data-del-mod-rec]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-mod-rec'));
      const ok = await confirmAction('Delete Record', 'Are you sure you want to delete this custom module record?', 'Delete');
      if (!ok) return;
      try {
        const res = await apiRequest(`/customizer/modules/${encodeURIComponent(slug)}/records/${id}`, { method: 'DELETE' });
        notifySaveBackup('Record deleted', res);
        await renderCustomModuleWorkspace(container, slug);
      } catch (err) {
        showToast('Delete Failed', err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-toggle-rec]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const recId = Number(chk.getAttribute('data-toggle-rec'));
      const idx = Number(chk.getAttribute('data-toggle-idx'));
      const rec = records.find((r) => r.id === recId);
      if (!rec) return;

      const updatedChecklist = (rec.checklist_state || []).map((item, i) =>
        i === idx ? { ...item, done: chk.checked } : item
      );

      try {
        const res = await apiRequest(`/customizer/modules/${encodeURIComponent(slug)}/records/${recId}`, {
          method: 'PATCH',
          body: { checklist_state: updatedChecklist },
        });
        notifySaveBackup('Checklist updated', res);
        await renderCustomModuleWorkspace(container, slug);
      } catch (err) {
        showToast('Update Failed', err.message, true);
      }
    });
  });
}

function openModuleRecordModal(mod, existing, container) {
  const isEdit = Boolean(existing);
  const defaultVertical = existing?.vertical_code || (state.vertical !== 'all' ? state.vertical : 'tensile_shades');
  const notesVal = existing?.record_data?.notes || '';

  openModal(
    isEdit ? `Edit: ${mod.module_name}` : `New Record: ${mod.module_name}`,
    `
    <form id="mod-rec-form" class="form-grid">
      <div class="form-field">
        <label class="form-label">Vertical *</label>
        <select class="select" name="vertical_code" required>
          <option value="tensile_shades" ${defaultVertical === 'tensile_shades' ? 'selected' : ''}>Tensile Shades</option>
          <option value="landscaping" ${defaultVertical === 'landscaping' ? 'selected' : ''}>Landscaping</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Status Label</label>
        <input class="input" name="status_label" value="${escapeHtml(existing?.status_label || 'Active')}" />
      </div>
      <div class="form-field full-width">
        <label class="form-label">Record Title *</label>
        <input class="input" name="title" required value="${escapeHtml(existing?.title || '')}" placeholder="e.g., Site Handover Inspection" />
      </div>
      <div class="form-field full-width">
        <label class="form-label">Notes / Reference</label>
        <textarea class="textarea" name="notes">${escapeHtml(notesVal)}</textarea>
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="mod-rec-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Create Record'}</button>
      </div>
    </form>
    `,
    (bodyEl) => {
      bodyEl.querySelector('#mod-rec-cancel').addEventListener('click', closeModal);
      bodyEl.querySelector('#mod-rec-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          vertical_code: fd.get('vertical_code'),
          title: fd.get('title'),
          status_label: fd.get('status_label') || 'Active',
          record_data: {
            ...(existing?.record_data || {}),
            notes: fd.get('notes') || '',
          },
        };
        try {
          let res;
          if (isEdit) {
            res = await apiRequest(`/customizer/modules/${encodeURIComponent(mod.module_slug)}/records/${existing.id}`, {
              method: 'PATCH',
              body: payload,
            });
          } else {
            res = await apiRequest(`/customizer/modules/${encodeURIComponent(mod.module_slug)}/records`, {
              method: 'POST',
              body: payload,
            });
          }
          closeModal();
          await loadSchemaAndHealth();
          notifySaveBackup(isEdit ? 'Record updated' : 'Record created', res);
          await renderCustomModuleWorkspace(container, mod.module_slug);
        } catch (err) {
          showToast('Save Failed', err.message, true);
        }
      });
    }
  );
}
