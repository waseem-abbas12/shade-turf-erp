import { apiRequest, escapeHtml, formatVertical } from '../config.js';
import { t } from '../i18n.js';
import { state, loadSchemaAndHealth, confirmAction, notifySaveBackup, showToast, triggerRefresh } from '../state.js';

const ENTITY_KEYS = ['leads_visits', 'work_sites', 'inventory_items', 'account_entries', 'employees'];

export async function renderCustomizer(container, onModulesChanged) {
  await loadSchemaAndHealth();
  const { fields, statuses, modules } = state.schema;

  const entityOptionsHtml = ENTITY_KEYS
    .map((key) => `<option value="${key}">${escapeHtml(t(`cust.entity.${key}`))}</option>`)
    .join('');

  container.innerHTML = `
    <div class="two-col-grid">
      <!-- 1. Custom Fields Builder -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${t('cust.field.title')}</h2>
            <p class="card-subtitle">${t('cust.field.subtitle')}</p>
          </div>
        </div>
        <form id="custom-field-form" class="form-grid">
          <div class="form-field">
            <label class="form-label">${t('cust.field.targetModuleReq')}</label>
            <select class="select" name="target_entity" required>
              ${entityOptionsHtml}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">${t('cust.field.verticalScope')}</label>
            <select class="select" name="vertical_code">
              <option value="all">${t('common.bothVerticals')}</option>
              <option value="tensile_shades">${t('cust.field.tensileOnly')}</option>
              <option value="landscaping">${t('cust.field.landscapingOnly')}</option>
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">${t('cust.field.labelReq')}</label>
            <input class="input" name="field_label" required placeholder="${escapeHtml(t('cust.field.labelPh'))}" />
          </div>
          <div class="form-field">
            <label class="form-label">${t('cust.field.typeReq')}</label>
            <select class="select" name="field_type" id="cf-type-select" required>
              <option value="text">${t('cust.field.typeText')}</option>
              <option value="number">${t('cust.field.typeNumber')}</option>
              <option value="currency">${t('cust.field.typeCurrency')}</option>
              <option value="date">${t('cust.field.typeDate')}</option>
              <option value="select">${t('cust.field.typeSelect')}</option>
              <option value="checkbox">${t('cust.field.typeCheckbox')}</option>
              <option value="textarea">${t('cust.field.typeTextarea')}</option>
            </select>
          </div>
          <div class="form-field full-width" id="cf-options-wrap" style="display:none;">
            <label class="form-label">${t('cust.field.optionsLabel')}</label>
            <input class="input" name="options" placeholder="${escapeHtml(t('cust.field.optionsPh'))}" />
          </div>
          <div class="form-field full-width">
            <label class="checkbox-row">
              <input type="checkbox" name="is_required" />
              <span>${t('cust.field.requiredCheck')}</span>
            </label>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">${t('cust.field.submit')}</button>
          </div>
        </form>
      </section>

      <!-- 2. Custom Statuses Builder -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${t('cust.status.title')}</h2>
            <p class="card-subtitle">${t('cust.status.subtitle')}</p>
          </div>
        </div>
        <form id="custom-status-form" class="form-grid">
          <div class="form-field">
            <label class="form-label">${t('cust.field.targetModuleReq')}</label>
            <select class="select" name="target_entity" required>
              ${entityOptionsHtml}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">${t('cust.status.badgeStyle')}</label>
            <select class="select" name="color_token">
              <option value="primary">${t('cust.status.stylePrimary')}</option>
              <option value="secondary">${t('cust.status.styleSecondary')}</option>
            </select>
          </div>
          <div class="form-field full-width">
            <label class="form-label">${t('cust.status.labelReq')}</label>
            <input class="input" name="status_label" required placeholder="${escapeHtml(t('cust.status.labelPh'))}" />
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">${t('cust.status.submit')}</button>
          </div>
        </form>
      </section>
    </div>

    <!-- 3. Custom Modules & Checklists Builder -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${t('cust.mod.title')}</h2>
          <p class="card-subtitle">${t('cust.mod.subtitle')}</p>
        </div>
      </div>
      <form id="custom-module-form" class="form-grid">
        <div class="form-field">
          <label class="form-label">${t('cust.mod.nameReq')}</label>
          <input class="input" name="module_name" required placeholder="${escapeHtml(t('cust.mod.namePh'))}" />
        </div>
        <div class="form-field">
          <label class="form-label">${t('cust.field.verticalScope')}</label>
          <select class="select" name="vertical_code">
            <option value="all">${t('common.bothVerticals')}</option>
            <option value="tensile_shades">${t('vertical.tensile_shades')}</option>
            <option value="landscaping">${t('vertical.landscaping')}</option>
          </select>
        </div>
        <div class="form-field full-width">
          <label class="form-label">${t('cust.mod.description')}</label>
          <input class="input" name="description" placeholder="${escapeHtml(t('cust.mod.descriptionPh'))}" />
        </div>
        <div class="form-field full-width">
          <label class="form-label">${t('cust.mod.checklistLabel')}</label>
          <textarea class="textarea" name="checklist_template" placeholder="${escapeHtml(t('cust.mod.checklistPh'))}"></textarea>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">${t('cust.mod.submit')}</button>
        </div>
      </form>
    </section>

    <!-- Active Customizations Directory -->
    <div class="three-col-grid">
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">${t('cust.dir.fields', { count: fields.length })}</h3>
        </div>
        ${
          fields.length === 0
            ? `<div class="empty-state">${t('cust.dir.fieldsEmpty')}</div>`
            : `
              <div class="stack-list">
                ${fields
                  .map(
                    (f) => `
                    <div class="list-item">
                      <div>
                        <div class="cell-main">${escapeHtml(f.field_label)}</div>
                        <div class="cell-sub">${escapeHtml(t(`cust.entity.${f.target_entity}`))} • ${escapeHtml(f.field_type)} • ${formatVertical(f.vertical_code)}</div>
                      </div>
                      <button class="btn btn-danger-outline btn-sm" data-del-field="${f.id}">${t('common.remove')}</button>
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
          <h3 class="card-title">${t('cust.dir.statuses', { count: statuses.length })}</h3>
        </div>
        ${
          statuses.length === 0
            ? `<div class="empty-state">${t('cust.dir.statusesEmpty')}</div>`
            : `
              <div class="stack-list">
                ${statuses
                  .map(
                    (s) => `
                    <div class="list-item">
                      <div>
                        <div class="cell-main">${escapeHtml(s.status_label)}</div>
                        <div class="cell-sub">${escapeHtml(t(`cust.entity.${s.target_entity}`))}</div>
                      </div>
                      <button class="btn btn-danger-outline btn-sm" data-del-status="${s.id}">${t('common.remove')}</button>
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
          <h3 class="card-title">${t('cust.dir.modules', { count: modules.length })}</h3>
        </div>
        ${
          modules.length === 0
            ? `<div class="empty-state">${t('cust.dir.modulesEmpty')}</div>`
            : `
              <div class="stack-list">
                ${modules
                  .map(
                    (m) => `
                    <div class="list-item">
                      <div>
                        <div class="cell-main">${escapeHtml(m.module_name)}</div>
                        <div class="cell-sub">${t('cust.dir.stepsMeta', { count: (m.checklist_template || []).length, vis: m.is_active ? t('cust.dir.visible') : t('cust.dir.hidden') })}</div>
                      </div>
                      <div class="actions-cell">
                        <button class="btn btn-outline btn-sm" data-toggle-mod="${escapeHtml(m.module_slug)}" data-active="${m.is_active ? '1' : '0'}">${m.is_active ? t('cust.dir.hide') : t('cust.dir.show')}</button>
                        <button class="btn btn-danger-outline btn-sm" data-del-mod="${escapeHtml(m.module_slug)}">${t('common.delete')}</button>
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

  const typeSelect = container.querySelector('#cf-type-select');
  const optionsWrap = container.querySelector('#cf-options-wrap');
  typeSelect.addEventListener('change', () => {
    optionsWrap.style.display = typeSelect.value === 'select' ? 'flex' : 'none';
  });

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
      notifySaveBackup(t('cust.toast.fieldAdded'), res);
      await renderCustomizer(container, onModulesChanged);
    } catch (err) {
      showToast(t('cust.toast.fieldFailed'), err.message, true);
    }
  });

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
      notifySaveBackup(t('cust.toast.statusAdded'), res);
      await renderCustomizer(container, onModulesChanged);
    } catch (err) {
      showToast(t('cust.toast.statusFailed'), err.message, true);
    }
  });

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
      notifySaveBackup(t('cust.toast.modCreated'), res);
      await loadSchemaAndHealth();
      if (typeof onModulesChanged === 'function') onModulesChanged();
      await renderCustomizer(container, onModulesChanged);
    } catch (err) {
      showToast(t('cust.toast.modFailed'), err.message, true);
    }
  });

  container.querySelectorAll('[data-del-field]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-field'));
      const ok = await confirmAction(t('cust.confirm.removeFieldTitle'), t('cust.confirm.removeFieldMsg'), t('common.remove'));
      if (!ok) return;
      try {
        const res = await apiRequest(`/customizer/fields/${id}`, { method: 'DELETE' });
        notifySaveBackup(t('cust.toast.fieldRemoved'), res);
        await renderCustomizer(container, onModulesChanged);
      } catch (err) {
        showToast(t('cust.toast.removeFailed'), err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-del-status]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-status'));
      try {
        const res = await apiRequest(`/customizer/statuses/${id}`, { method: 'DELETE' });
        notifySaveBackup(t('cust.toast.statusRemoved'), res);
        await renderCustomizer(container, onModulesChanged);
      } catch (err) {
        showToast(t('cust.toast.removeFailed'), err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-toggle-mod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slug = btn.getAttribute('data-toggle-mod');
      const currentlyActive = btn.getAttribute('data-active') === '1';
      try {
        const res = await apiRequest(`/customizer/modules/${encodeURIComponent(slug)}`, {
          method: 'PATCH',
          body: { is_active: !currentlyActive },
        });
        notifySaveBackup(t('cust.toast.modVisUpdated'), res);
        await loadSchemaAndHealth();
        if (typeof onModulesChanged === 'function') onModulesChanged();
        await renderCustomizer(container, onModulesChanged);
      } catch (err) {
        showToast(t('common.updateFailed'), err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-del-mod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slug = btn.getAttribute('data-del-mod');
      const ok = await confirmAction(t('cust.confirm.delModTitle'), t('cust.confirm.delModMsg', { slug }), t('common.delete'));
      if (!ok) return;
      try {
        const res = await apiRequest(`/customizer/modules/${encodeURIComponent(slug)}`, { method: 'DELETE' });
        notifySaveBackup(t('cust.toast.modDeleted'), res);
        await loadSchemaAndHealth();
        if (typeof onModulesChanged === 'function') onModulesChanged();
        await triggerRefresh();
      } catch (err) {
        showToast(t('common.deleteFailed'), err.message, true);
      }
    });
  });
}
