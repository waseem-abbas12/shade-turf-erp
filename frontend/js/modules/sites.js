import { apiRequest, escapeHtml, formatVertical } from '../config.js';
import { t } from '../i18n.js';
import { state, openModal, closeModal, confirmAction, notifySaveBackup, showToast } from '../state.js';
import { renderCustomFieldInputs, extractCustomFieldValues, renderCustomDataSummary } from '../dynamic-renderer.js';

let siteFilter = {
  work_status: 'all',
  search: '',
};

export async function renderSites(container) {
  const qs = new URLSearchParams({
    vertical: state.vertical,
    work_status: siteFilter.work_status,
    search: siteFilter.search,
  });

  const [sites, leads] = await Promise.all([
    apiRequest(`/sites?${qs.toString()}`),
    apiRequest('/leads-visits'),
  ]);

  const activeCount = sites.filter((s) => s.work_status === 'in_progress').length;
  const plannedCount = sites.filter((s) => s.work_status === 'planned').length;
  const completedCount = sites.filter((s) => s.work_status === 'completed').length;

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${t('sites.kpi.total')}</div>
        <div class="kpi-value">${sites.length}</div>
      </div>
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">${t('sites.kpi.running')}</div>
        <div class="kpi-value">${activeCount}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${t('sites.kpi.planned')}</div>
        <div class="kpi-value">${plannedCount}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${t('sites.kpi.completed')}</div>
        <div class="kpi-value">${completedCount}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="filter-group">
          <input class="input" style="width:240px;" id="site-search" placeholder="${escapeHtml(t('sites.searchPlaceholder'))}" value="${escapeHtml(siteFilter.search)}" />
          <select class="select" style="width:180px;" id="site-status-filter">
            <option value="all" ${siteFilter.work_status === 'all' ? 'selected' : ''}>${t('sites.filter.allStatuses')}</option>
            <option value="in_progress" ${siteFilter.work_status === 'in_progress' ? 'selected' : ''}>${t('sites.filter.inProgress')}</option>
            <option value="planned" ${siteFilter.work_status === 'planned' ? 'selected' : ''}>${t('sites.status.planned')}</option>
            <option value="on_hold" ${siteFilter.work_status === 'on_hold' ? 'selected' : ''}>${t('sites.status.on_hold')}</option>
            <option value="completed" ${siteFilter.work_status === 'completed' ? 'selected' : ''}>${t('sites.status.completed')}</option>
          </select>
        </div>
        <button class="btn btn-primary" id="btn-add-site">${t('sites.addBtn')}</button>
      </div>

      ${
        sites.length === 0
          ? `<div class="empty-state">${t('sites.empty')}</div>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>${t('sites.th.siteAddress')}</th>
                    <th>${t('sites.th.client')}</th>
                    <th>${t('sites.th.vertical')}</th>
                    <th>${t('sites.th.workStatus')}</th>
                    <th style="width:190px;">${t('sites.th.progress')}</th>
                    <th>${t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  ${sites
                    .map(
                      (s) => `
                      <tr>
                        <td>
                          <div class="cell-main">${escapeHtml(s.site_name)}</div>
                          <div class="cell-sub">${escapeHtml(s.location_address)}</div>
                          ${s.notes ? `<div class="cell-sub">${escapeHtml(s.notes)}</div>` : ''}
                          ${renderCustomDataSummary('work_sites', s.custom_data)}
                        </td>
                        <td>
                          <div>${escapeHtml(s.client_name || '—')}</div>
                          ${s.lead_contact_name ? `<div class="cell-sub">${t('sites.leadPrefix')} ${escapeHtml(s.lead_contact_name)}</div>` : ''}
                        </td>
                        <td><span class="badge badge-outline">${formatVertical(s.vertical_code)}</span></td>
                        <td>
                          <span class="badge ${s.work_status === 'completed' ? 'badge-solid' : s.work_status === 'on_hold' ? 'badge-alert' : 'badge-soft'}">
                            ${escapeHtml(t(`sites.status.${s.work_status}`))}
                          </span>
                        </td>
                        <td>
                          <div class="cell-sub" style="margin-top:0;">${s.progress_percent}%</div>
                          <div class="progress-track"><div class="progress-fill" style="width:${s.progress_percent}%"></div></div>
                        </td>
                        <td>
                          <div class="actions-cell">
                            ${
                              s.work_status !== 'completed'
                                ? `<button class="btn btn-soft btn-sm" data-complete-site="${s.id}">${t('sites.btn.complete')}</button>`
                                : ''
                            }
                            <button class="btn btn-outline btn-sm" data-edit-site="${s.id}">${t('common.edit')}</button>
                            <button class="btn btn-danger-outline btn-sm" data-del-site="${s.id}">${t('common.delete')}</button>
                          </div>
                        </td>
                      </tr>
                    `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `
      }
    </div>
  `;

  const searchInput = container.querySelector('#site-search');
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      siteFilter.search = searchInput.value;
      renderSites(container);
    }
  });
  searchInput.addEventListener('blur', () => {
    if (siteFilter.search !== searchInput.value) {
      siteFilter.search = searchInput.value;
      renderSites(container);
    }
  });

  container.querySelector('#site-status-filter').addEventListener('change', (e) => {
    siteFilter.work_status = e.target.value;
    renderSites(container);
  });

  container.querySelector('#btn-add-site').addEventListener('click', () => openSiteModal(null, leads, container));

  container.querySelectorAll('[data-edit-site]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-edit-site'));
      const item = sites.find((s) => s.id === id);
      if (item) openSiteModal(item, leads, container);
    });
  });

  container.querySelectorAll('[data-complete-site]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-complete-site'));
      try {
        const res = await apiRequest(`/sites/${id}`, {
          method: 'PATCH',
          body: { work_status: 'completed', progress_percent: 100 },
        });
        notifySaveBackup(t('sites.toast.completed'), res);
        await renderSites(container);
      } catch (err) {
        showToast(t('common.updateFailed'), err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-del-site]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-site'));
      const ok = await confirmAction(t('sites.confirm.deleteTitle'), t('sites.confirm.deleteMsg'), t('common.delete'));
      if (!ok) return;
      try {
        const res = await apiRequest(`/sites/${id}`, { method: 'DELETE' });
        notifySaveBackup(t('sites.toast.deleted'), res);
        await renderSites(container);
      } catch (err) {
        showToast(t('common.deleteFailed'), err.message, true);
      }
    });
  });
}

function openSiteModal(existing, leads, container) {
  const isEdit = Boolean(existing);
  const verticalCode = existing?.vertical_code || (state.vertical !== 'all' ? state.vertical : 'tensile_shades');
  const leadOptions = (leads || [])
    .map(
      (l) =>
        `<option value="${l.id}" ${Number(existing?.lead_visit_id) === Number(l.id) ? 'selected' : ''}>${escapeHtml(l.contact_name)} (${escapeHtml(l.phone_number)})</option>`
    )
    .join('');

  openModal(
    isEdit ? t('sites.modal.editTitle') : t('sites.modal.addTitle'),
    `
    <form id="site-form" class="form-grid">
      <div class="form-field">
        <label class="form-label">${t('common.verticalReq')}</label>
        <select class="select" name="vertical_code" required>
          <option value="tensile_shades" ${verticalCode === 'tensile_shades' ? 'selected' : ''}>${t('vertical.tensile_shades')}</option>
          <option value="landscaping" ${verticalCode === 'landscaping' ? 'selected' : ''}>${t('vertical.landscaping')}</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">${t('sites.modal.linkedLead')}</label>
        <select class="select" name="lead_visit_id">
          <option value="">${t('common.none')}</option>
          ${leadOptions}
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">${t('sites.modal.siteNameReq')}</label>
        <input class="input" name="site_name" required value="${escapeHtml(existing?.site_name || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('sites.modal.clientName')}</label>
        <input class="input" name="client_name" value="${escapeHtml(existing?.client_name || '')}" />
      </div>
      <div class="form-field full-width">
        <label class="form-label">${t('sites.modal.addressReq')}</label>
        <input class="input" name="location_address" required value="${escapeHtml(existing?.location_address || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('sites.modal.workStatus')}</label>
        <select class="select" name="work_status">
          <option value="planned" ${existing?.work_status === 'planned' ? 'selected' : ''}>${t('sites.status.planned')}</option>
          <option value="in_progress" ${!existing || existing.work_status === 'in_progress' ? 'selected' : ''}>${t('sites.filter.inProgress')}</option>
          <option value="on_hold" ${existing?.work_status === 'on_hold' ? 'selected' : ''}>${t('sites.status.on_hold')}</option>
          <option value="completed" ${existing?.work_status === 'completed' ? 'selected' : ''}>${t('sites.status.completed')}</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">${t('sites.modal.progress')}</label>
        <input class="input" type="number" min="0" max="100" name="progress_percent" value="${existing?.progress_percent ?? 0}" />
      </div>
      <div class="form-field full-width">
        <label class="form-label">${t('common.notes')}</label>
        <textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea>
      </div>
      ${renderCustomFieldInputs('work_sites', existing?.custom_data || {}, verticalCode)}
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="site-cancel-btn">${t('common.cancel')}</button>
        <button type="submit" class="btn btn-primary">${isEdit ? t('common.saveChanges') : t('sites.modal.createBtn')}</button>
      </div>
    </form>
    `,
    (bodyEl) => {
      bodyEl.querySelector('#site-cancel-btn').addEventListener('click', closeModal);
      bodyEl.querySelector('#site-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.target;
        const fd = new FormData(form);
        const payload = {
          vertical_code: fd.get('vertical_code'),
          lead_visit_id: fd.get('lead_visit_id') || null,
          site_name: fd.get('site_name'),
          client_name: fd.get('client_name'),
          location_address: fd.get('location_address'),
          work_status: fd.get('work_status'),
          progress_percent: Number(fd.get('progress_percent') || 0),
          notes: fd.get('notes'),
          custom_data: {
            ...(existing?.custom_data || {}),
            ...extractCustomFieldValues(form, 'work_sites'),
          },
        };

        try {
          const res = isEdit
            ? await apiRequest(`/sites/${existing.id}`, { method: 'PATCH', body: payload })
            : await apiRequest('/sites', { method: 'POST', body: payload });
          closeModal();
          notifySaveBackup(isEdit ? t('sites.toast.updated') : t('sites.toast.created'), res);
          await renderSites(container);
        } catch (err) {
          showToast(t('common.saveFailed'), err.message, true);
        }
      });
    }
  );
}
