import { apiRequest, escapeHtml, formatVertical } from '../config.js';
import { state, openModal, closeModal, confirmAction, notifySaveBackup, showToast } from '../state.js';
import {
  renderCustomFieldInputs,
  extractCustomFieldValues,
  renderCustomDataSummary,
  getCustomStatusesFor,
} from '../dynamic-renderer.js';

let filters = {
  contact_status: 'all',
  visit_status: 'all',
  outcome: 'all',
  search: '',
};

const OUTCOME_LABELS = {
  ok: 'OK / Approved',
  not_ok: 'Not OK / Rejected',
  follow_up: 'Follow-up',
};

export async function renderLeadsVisits(container) {
  const qs = new URLSearchParams({
    vertical: state.vertical,
    contact_status: filters.contact_status,
    visit_status: filters.visit_status,
    outcome: filters.outcome,
    search: filters.search,
  });

  const [rows, employees] = await Promise.all([
    apiRequest(`/leads-visits?${qs.toString()}`),
    apiRequest('/employees'),
  ]);
  state.employeesCache = employees;

  const totalCount = rows.length;
  const contactedCount = rows.filter((r) => r.contact_status === 'contacted').length;
  const pendingVisitCount = rows.filter((r) => r.visit_status === 'pending_visit').length;
  const okCount = rows.filter((r) => r.outcome === 'ok').length;

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Filtered Leads</div>
        <div class="kpi-value">${totalCount}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Contacted Numbers</div>
        <div class="kpi-value">${contactedCount}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pending Site Visits</div>
        <div class="kpi-value">${pendingVisitCount}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Deals OK / Approved</div>
        <div class="kpi-value">${okCount}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="filter-group">
          <input class="input" style="width:220px;" id="lv-search" placeholder="Search name, phone, area..." value="${escapeHtml(filters.search)}" />
          <select class="select" style="width:155px;" id="lv-contact-filter">
            <option value="all" ${filters.contact_status === 'all' ? 'selected' : ''}>All Contacts</option>
            <option value="contacted" ${filters.contact_status === 'contacted' ? 'selected' : ''}>Contacted</option>
            <option value="not_contacted" ${filters.contact_status === 'not_contacted' ? 'selected' : ''}>Not Contacted</option>
          </select>
          <select class="select" style="width:155px;" id="lv-visit-filter">
            <option value="all" ${filters.visit_status === 'all' ? 'selected' : ''}>All Visits</option>
            <option value="pending_visit" ${filters.visit_status === 'pending_visit' ? 'selected' : ''}>Pending Visit</option>
            <option value="visited" ${filters.visit_status === 'visited' ? 'selected' : ''}>Visited</option>
          </select>
          <select class="select" style="width:165px;" id="lv-outcome-filter">
            <option value="all" ${filters.outcome === 'all' ? 'selected' : ''}>All Outcomes</option>
            <option value="ok" ${filters.outcome === 'ok' ? 'selected' : ''}>OK / Approved</option>
            <option value="not_ok" ${filters.outcome === 'not_ok' ? 'selected' : ''}>Not OK / Rejected</option>
            <option value="follow_up" ${filters.outcome === 'follow_up' ? 'selected' : ''}>Follow-up</option>
          </select>
        </div>
        <button class="btn btn-primary" id="btn-add-lead">+ Add Lead / Call</button>
      </div>

      ${
        rows.length === 0
          ? `<div class="empty-state">No leads or visit records match the selected filters.</div>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Contact &amp; Phone</th>
                    <th>Vertical &amp; Area</th>
                    <th>Contact Status</th>
                    <th>Visit Status</th>
                    <th>Deal Outcome</th>
                    <th>Assigned To</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows
                    .map(
                      (r) => `
                      <tr>
                        <td>
                          <div class="cell-main">${escapeHtml(r.contact_name)}</div>
                          <div class="cell-sub mono">${escapeHtml(r.phone_number)}</div>
                          ${r.notes ? `<div class="cell-sub">${escapeHtml(r.notes)}</div>` : ''}
                          ${renderCustomDataSummary('leads_visits', r.custom_data)}
                        </td>
                        <td>
                          <span class="badge badge-outline">${formatVertical(r.vertical_code)}</span>
                          <div class="cell-sub">${escapeHtml(r.location_area || '—')}</div>
                        </td>
                        <td>
                          <span class="badge ${r.contact_status === 'contacted' ? 'badge-solid' : 'badge-alert'}">
                            ${r.contact_status === 'contacted' ? 'Contacted' : 'Not Contacted'}
                          </span>
                        </td>
                        <td>
                          <span class="badge ${r.visit_status === 'visited' ? 'badge-solid' : 'badge-soft'}">
                            ${r.visit_status === 'visited' ? 'Visited' : 'Pending Visit'}
                          </span>
                          <div class="cell-sub">${escapeHtml(r.visit_scheduled_date || 'No date')}</div>
                        </td>
                        <td>
                          <span class="badge ${r.outcome === 'ok' ? 'badge-solid' : r.outcome === 'not_ok' ? 'badge-alert' : 'badge-outline'}">
                            ${OUTCOME_LABELS[r.outcome] || escapeHtml(r.outcome)}
                          </span>
                        </td>
                        <td>${escapeHtml(r.assigned_employee_name || 'Unassigned')}</td>
                        <td>
                          <div class="actions-cell">
                            ${
                              r.contact_status === 'not_contacted'
                                ? `<button class="btn btn-soft btn-sm" data-quick-contact="${r.id}">Mark Contacted</button>`
                                : ''
                            }
                            ${
                              r.visit_status === 'pending_visit'
                                ? `<button class="btn btn-soft btn-sm" data-quick-visit="${r.id}">Mark Visited</button>`
                                : ''
                            }
                            ${
                              r.outcome === 'ok'
                                ? `<button class="btn btn-outline btn-sm" data-to-site="${r.id}">+ Site</button>`
                                : ''
                            }
                            <button class="btn btn-outline btn-sm" data-edit-lead="${r.id}">Edit</button>
                            <button class="btn btn-danger-outline btn-sm" data-del-lead="${r.id}">Delete</button>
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

  // Filter bindings
  const searchInput = container.querySelector('#lv-search');
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      filters.search = searchInput.value;
      renderLeadsVisits(container);
    }
  });
  searchInput.addEventListener('blur', () => {
    if (filters.search !== searchInput.value) {
      filters.search = searchInput.value;
      renderLeadsVisits(container);
    }
  });

  container.querySelector('#lv-contact-filter').addEventListener('change', (e) => {
    filters.contact_status = e.target.value;
    renderLeadsVisits(container);
  });
  container.querySelector('#lv-visit-filter').addEventListener('change', (e) => {
    filters.visit_status = e.target.value;
    renderLeadsVisits(container);
  });
  container.querySelector('#lv-outcome-filter').addEventListener('change', (e) => {
    filters.outcome = e.target.value;
    renderLeadsVisits(container);
  });

  container.querySelector('#btn-add-lead').addEventListener('click', () => openLeadModal(null, container));

  container.querySelectorAll('[data-edit-lead]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-edit-lead'));
      const item = rows.find((r) => r.id === id);
      if (item) openLeadModal(item, container);
    });
  });

  container.querySelectorAll('[data-quick-contact]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-quick-contact'));
      try {
        const res = await apiRequest(`/leads-visits/${id}`, {
          method: 'PATCH',
          body: { contact_status: 'contacted', last_contacted_at: new Date().toISOString() },
        });
        notifySaveBackup('Marked as Contacted', res);
        await renderLeadsVisits(container);
      } catch (err) {
        showToast('Update Failed', err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-quick-visit]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-quick-visit'));
      try {
        const res = await apiRequest(`/leads-visits/${id}`, {
          method: 'PATCH',
          body: { visit_status: 'visited', visited_at: new Date().toISOString() },
        });
        notifySaveBackup('Marked as Visited', res);
        await renderLeadsVisits(container);
      } catch (err) {
        showToast('Update Failed', err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-to-site]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-to-site'));
      const lead = rows.find((r) => r.id === id);
      if (!lead) return;
      try {
        const res = await apiRequest('/sites', {
          method: 'POST',
          body: {
            vertical_code: lead.vertical_code,
            site_name: `${lead.contact_name} Project`,
            location_address: lead.location_area || 'Site Address',
            client_name: lead.contact_name,
            work_status: 'planned',
            progress_percent: 10,
            lead_visit_id: lead.id,
            notes: `Created from approved lead (${lead.phone_number})`,
          },
        });
        notifySaveBackup('Active Site Created from Lead', res);
      } catch (err) {
        showToast('Site Creation Failed', err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-del-lead]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-lead'));
      const ok = await confirmAction('Delete Lead', 'Delete this lead & visit record permanently?', 'Delete');
      if (!ok) return;
      try {
        const res = await apiRequest(`/leads-visits/${id}`, { method: 'DELETE' });
        notifySaveBackup('Lead deleted', res);
        await renderLeadsVisits(container);
      } catch (err) {
        showToast('Delete Failed', err.message, true);
      }
    });
  });
}

function openLeadModal(existing, container) {
  const isEdit = Boolean(existing);
  const verticalCode = existing?.vertical_code || (state.vertical !== 'all' ? state.vertical : 'tensile_shades');
  const empOptions = (state.employeesCache || [])
    .map(
      (e) =>
        `<option value="${e.id}" ${Number(existing?.assigned_employee_id) === Number(e.id) ? 'selected' : ''}>${escapeHtml(e.full_name)} (${formatVertical(e.vertical_code)})</option>`
    )
    .join('');

  const customStatuses = getCustomStatusesFor('leads_visits');
  const customTagHint =
    customStatuses.length > 0
      ? `<div class="form-field full-width"><div class="cell-sub">Custom Tags Configured: ${customStatuses.map((s) => `<span class="badge badge-outline">${escapeHtml(s.status_label)}</span>`).join(' ')}</div></div>`
      : '';

  openModal(
    isEdit ? 'Edit Lead / Visit' : 'Add Lead / Call / Visit',
    `
    <form id="lead-form" class="form-grid">
      <div class="form-field">
        <label class="form-label">Vertical *</label>
        <select class="select" name="vertical_code" required>
          <option value="tensile_shades" ${verticalCode === 'tensile_shades' ? 'selected' : ''}>Tensile Shades</option>
          <option value="landscaping" ${verticalCode === 'landscaping' ? 'selected' : ''}>Landscaping</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Assigned Employee</label>
        <select class="select" name="assigned_employee_id">
          <option value="">-- Unassigned --</option>
          ${empOptions}
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Contact / Client Name *</label>
        <input class="input" name="contact_name" required value="${escapeHtml(existing?.contact_name || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Phone Number *</label>
        <input class="input" name="phone_number" required value="${escapeHtml(existing?.phone_number || '')}" placeholder="0300-1234567" />
      </div>
      <div class="form-field">
        <label class="form-label">Location / Area</label>
        <input class="input" name="location_area" value="${escapeHtml(existing?.location_area || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Visit Scheduled Date</label>
        <input class="input" type="date" name="visit_scheduled_date" value="${escapeHtml(existing?.visit_scheduled_date || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Contact Status</label>
        <select class="select" name="contact_status">
          <option value="not_contacted" ${existing?.contact_status === 'not_contacted' ? 'selected' : ''}>Not Contacted</option>
          <option value="contacted" ${existing?.contact_status === 'contacted' ? 'selected' : ''}>Contacted</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Visit Status</label>
        <select class="select" name="visit_status">
          <option value="pending_visit" ${existing?.visit_status === 'pending_visit' ? 'selected' : ''}>Pending Visit</option>
          <option value="visited" ${existing?.visit_status === 'visited' ? 'selected' : ''}>Visited</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Deal Outcome</label>
        <select class="select" name="outcome">
          <option value="follow_up" ${existing?.outcome === 'follow_up' ? 'selected' : ''}>Follow-up</option>
          <option value="ok" ${existing?.outcome === 'ok' ? 'selected' : ''}>OK / Approved</option>
          <option value="not_ok" ${existing?.outcome === 'not_ok' ? 'selected' : ''}>Not OK / Rejected</option>
        </select>
      </div>
      <div class="form-field full-width">
        <label class="form-label">Notes</label>
        <textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea>
      </div>
      ${customTagHint}
      ${renderCustomFieldInputs('leads_visits', existing?.custom_data || {}, verticalCode)}
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="lead-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Create Lead'}</button>
      </div>
    </form>
    `,
    (bodyEl) => {
      bodyEl.querySelector('#lead-cancel-btn').addEventListener('click', closeModal);
      bodyEl.querySelector('#lead-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.target;
        const fd = new FormData(form);
        const payload = {
          vertical_code: fd.get('vertical_code'),
          assigned_employee_id: fd.get('assigned_employee_id') || null,
          contact_name: fd.get('contact_name'),
          phone_number: fd.get('phone_number'),
          location_area: fd.get('location_area'),
          visit_scheduled_date: fd.get('visit_scheduled_date') || null,
          contact_status: fd.get('contact_status'),
          visit_status: fd.get('visit_status'),
          outcome: fd.get('outcome'),
          notes: fd.get('notes'),
          custom_data: {
            ...(existing?.custom_data || {}),
            ...extractCustomFieldValues(form, 'leads_visits'),
          },
        };

        try {
          const res = isEdit
            ? await apiRequest(`/leads-visits/${existing.id}`, { method: 'PATCH', body: payload })
            : await apiRequest('/leads-visits', { method: 'POST', body: payload });
          closeModal();
          notifySaveBackup(isEdit ? 'Lead updated' : 'Lead created', res);
          await renderLeadsVisits(container);
        } catch (err) {
          showToast('Save Failed', err.message, true);
        }
      });
    }
  );
}
