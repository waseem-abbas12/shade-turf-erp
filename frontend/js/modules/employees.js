import { apiRequest, escapeHtml, formatCurrency, formatVertical } from '../config.js';
import { t } from '../i18n.js';
import { state, openModal, closeModal, confirmAction, notifySaveBackup, showToast } from '../state.js';
import { renderCustomFieldInputs, extractCustomFieldValues, renderCustomDataSummary } from '../dynamic-renderer.js';

let empFilter = {
  active_status: 'all',
  search: '',
};

export async function renderEmployees(container) {
  const qs = new URLSearchParams({
    vertical: state.vertical,
    active_status: empFilter.active_status,
    search: empFilter.search,
  });

  const employees = await apiRequest(`/employees?${qs.toString()}`);

  const totalPayroll = employees.reduce((acc, e) => acc + Number(e.monthly_salary || 0), 0);
  const totalTaken = employees.reduce((acc, e) => acc + Number(e.total_taken || 0), 0);
  const totalGiven = employees.reduce((acc, e) => acc + Number(e.total_given || 0), 0);
  const netBalance = employees.reduce((acc, e) => acc + Number(e.current_balance || 0), 0);

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${t('emp.kpi.payroll')}</div>
        <div class="kpi-value">${formatCurrency(totalPayroll)}</div>
        <div class="kpi-meta">${t('emp.kpi.shownMeta', { count: employees.length })}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${t('emp.kpi.taken')}</div>
        <div class="kpi-value">${formatCurrency(totalTaken)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${t('emp.kpi.given')}</div>
        <div class="kpi-value">${formatCurrency(totalGiven)}</div>
      </div>
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">${t('emp.kpi.netBalance')}</div>
        <div class="kpi-value">${formatCurrency(netBalance)}</div>
        <div class="kpi-meta">${netBalance >= 0 ? t('emp.kpi.payableStaff') : t('emp.kpi.advanceRecoverable')}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="filter-group">
          <input class="input" style="width:230px;" id="emp-search" placeholder="${escapeHtml(t('emp.searchPlaceholder'))}" value="${escapeHtml(empFilter.search)}" />
          <select class="select" style="width:150px;" id="emp-status-filter">
            <option value="all" ${empFilter.active_status === 'all' ? 'selected' : ''}>${t('emp.filter.all')}</option>
            <option value="active" ${empFilter.active_status === 'active' ? 'selected' : ''}>${t('common.active')}</option>
            <option value="inactive" ${empFilter.active_status === 'inactive' ? 'selected' : ''}>${t('common.inactive')}</option>
          </select>
        </div>
        <button class="btn btn-primary" id="btn-add-emp">${t('emp.addBtn')}</button>
      </div>

      ${
        employees.length === 0
          ? `<div class="empty-state">${t('emp.empty')}</div>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>${t('emp.th.empRole')}</th>
                    <th>${t('dash.th.vertical')}</th>
                    <th>${t('emp.th.salary')}</th>
                    <th>${t('emp.th.taken')}</th>
                    <th>${t('emp.th.given')}</th>
                    <th>${t('emp.th.netBalance')}</th>
                    <th>${t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  ${employees
                    .map(
                      (emp) => `
                      <tr>
                        <td>
                          <div class="cell-main">${escapeHtml(emp.full_name)}</div>
                          <div class="cell-sub">${escapeHtml(emp.role_title || t('common.staff'))} • ${escapeHtml(emp.phone_number || t('common.noPhone'))}</div>
                          <div class="cell-sub">${t('emp.assignedLeadsMeta', { count: emp.assigned_leads_count, status: escapeHtml(t(`common.${emp.active_status}`)) })}</div>
                          ${renderCustomDataSummary('employees', emp.custom_data)}
                        </td>
                        <td><span class="badge badge-outline">${formatVertical(emp.vertical_code)}</span></td>
                        <td>
                          <div class="cell-main">${formatCurrency(emp.monthly_salary)}</div>
                          <div class="cell-sub">${t('emp.accruedMeta', { amount: formatCurrency(emp.total_accrued) })}</div>
                        </td>
                        <td>${formatCurrency(emp.total_taken)}</td>
                        <td>${formatCurrency(emp.total_given)}</td>
                        <td>
                          <span class="badge ${emp.current_balance >= 0 ? 'badge-solid' : 'badge-alert'}">
                            ${formatCurrency(emp.current_balance)}
                          </span>
                          <div class="cell-sub">${emp.current_balance >= 0 ? t('emp.balancePayable') : t('emp.balanceOverdrawn')}</div>
                        </td>
                        <td>
                          <div class="actions-cell">
                            <button class="btn btn-soft btn-sm" data-ledger-emp="${emp.id}">${t('emp.btn.ledgerEntry')}</button>
                            <button class="btn btn-outline btn-sm" data-history-emp="${emp.id}">${t('emp.btn.history', { count: (emp.ledger || []).length })}</button>
                            <button class="btn btn-outline btn-sm" data-edit-emp="${emp.id}">${t('common.edit')}</button>
                            <button class="btn btn-danger-outline btn-sm" data-del-emp="${emp.id}">${t('common.delete')}</button>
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

  const searchInput = container.querySelector('#emp-search');
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      empFilter.search = searchInput.value;
      renderEmployees(container);
    }
  });
  searchInput.addEventListener('blur', () => {
    if (empFilter.search !== searchInput.value) {
      empFilter.search = searchInput.value;
      renderEmployees(container);
    }
  });

  container.querySelector('#emp-status-filter').addEventListener('change', (e) => {
    empFilter.active_status = e.target.value;
    renderEmployees(container);
  });

  container.querySelector('#btn-add-emp').addEventListener('click', () => openEmployeeModal(null, container));

  container.querySelectorAll('[data-edit-emp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-edit-emp'));
      const emp = employees.find((e) => e.id === id);
      if (emp) openEmployeeModal(emp, container);
    });
  });

  container.querySelectorAll('[data-ledger-emp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-ledger-emp'));
      const emp = employees.find((e) => e.id === id);
      if (emp) openLedgerEntryModal(emp, container);
    });
  });

  container.querySelectorAll('[data-history-emp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-history-emp'));
      const emp = employees.find((e) => e.id === id);
      if (emp) openLedgerHistoryModal(emp);
    });
  });

  container.querySelectorAll('[data-del-emp]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-emp'));
      const ok = await confirmAction(t('emp.confirm.deleteTitle'), t('emp.confirm.deleteMsg'), t('common.delete'));
      if (!ok) return;
      try {
        const res = await apiRequest(`/employees/${id}`, { method: 'DELETE' });
        notifySaveBackup(t('emp.toast.deleted'), res);
        await renderEmployees(container);
      } catch (err) {
        showToast(t('common.deleteFailed'), err.message, true);
      }
    });
  });
}

function openEmployeeModal(existing, container) {
  const isEdit = Boolean(existing);
  const verticalCode = existing?.vertical_code || (state.vertical !== 'all' ? state.vertical : 'tensile_shades');

  openModal(
    isEdit ? t('emp.modal.editTitle') : t('emp.modal.addTitle'),
    `
    <form id="emp-form" class="form-grid">
      <div class="form-field">
        <label class="form-label">${t('common.verticalReq')}</label>
        <select class="select" name="vertical_code" required>
          <option value="tensile_shades" ${verticalCode === 'tensile_shades' ? 'selected' : ''}>${t('vertical.tensile_shades')}</option>
          <option value="landscaping" ${verticalCode === 'landscaping' ? 'selected' : ''}>${t('vertical.landscaping')}</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">${t('common.status')}</label>
        <select class="select" name="active_status">
          <option value="active" ${!existing || existing.active_status === 'active' ? 'selected' : ''}>${t('common.active')}</option>
          <option value="inactive" ${existing?.active_status === 'inactive' ? 'selected' : ''}>${t('common.inactive')}</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">${t('emp.modal.fullNameReq')}</label>
        <input class="input" name="full_name" required value="${escapeHtml(existing?.full_name || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('emp.modal.phone')}</label>
        <input class="input" name="phone_number" value="${escapeHtml(existing?.phone_number || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('emp.modal.role')}</label>
        <input class="input" name="role_title" value="${escapeHtml(existing?.role_title || '')}" placeholder="${escapeHtml(t('emp.modal.rolePh'))}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('emp.modal.salary')}</label>
        <input class="input" type="number" step="any" min="0" name="monthly_salary" value="${existing?.monthly_salary ?? 0}" />
      </div>
      ${
        !isEdit
          ? `
            <div class="form-field full-width">
              <label class="checkbox-row">
                <input type="checkbox" name="accrue_initial_salary" checked />
                <span>${t('emp.modal.accrueInit')}</span>
              </label>
            </div>
          `
          : ''
      }
      <div class="form-field full-width">
        <label class="form-label">${t('common.notes')}</label>
        <textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea>
      </div>
      ${renderCustomFieldInputs('employees', existing?.custom_data || {}, verticalCode)}
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="emp-cancel-btn">${t('common.cancel')}</button>
        <button type="submit" class="btn btn-primary">${isEdit ? t('common.saveChanges') : t('emp.modal.addTitle')}</button>
      </div>
    </form>
    `,
    (bodyEl) => {
      bodyEl.querySelector('#emp-cancel-btn').addEventListener('click', closeModal);
      bodyEl.querySelector('#emp-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.target;
        const fd = new FormData(form);
        const payload = {
          vertical_code: fd.get('vertical_code'),
          active_status: fd.get('active_status'),
          full_name: fd.get('full_name'),
          phone_number: fd.get('phone_number'),
          role_title: fd.get('role_title'),
          monthly_salary: Number(fd.get('monthly_salary') || 0),
          notes: fd.get('notes'),
          custom_data: {
            ...(existing?.custom_data || {}),
            ...extractCustomFieldValues(form, 'employees'),
          },
        };
        if (!isEdit) {
          payload.accrue_initial_salary = Boolean(form.elements.accrue_initial_salary?.checked);
        }

        try {
          const res = isEdit
            ? await apiRequest(`/employees/${existing.id}`, { method: 'PATCH', body: payload })
            : await apiRequest('/employees', { method: 'POST', body: payload });
          closeModal();
          notifySaveBackup(isEdit ? t('emp.toast.updated') : t('emp.toast.added'), res);
          await renderEmployees(container);
        } catch (err) {
          showToast(t('common.saveFailed'), err.message, true);
        }
      });
    }
  );
}

function openLedgerEntryModal(emp, container) {
  openModal(
    t('emp.ledgerModal.title', { name: emp.full_name }),
    `
    <form id="emp-ledger-form" class="form-grid">
      <div class="form-field full-width">
        <div class="backup-shield-card">
          <div class="shield-title">${t('emp.ledgerModal.currentNet', { balance: formatCurrency(emp.current_balance) })}</div>
          <div class="shield-meta">${t('emp.ledgerModal.meta', { salary: formatCurrency(emp.monthly_salary), taken: formatCurrency(emp.total_taken), given: formatCurrency(emp.total_given) })}</div>
        </div>
      </div>
      <div class="form-field">
        <label class="form-label">${t('emp.ledgerModal.kindReq')}</label>
        <select class="select" name="entry_kind" required>
          <option value="money_taken">${t('emp.ledgerModal.optTaken')}</option>
          <option value="money_given">${t('emp.ledgerModal.optGiven')}</option>
          <option value="salary_accrual">${t('emp.ledgerModal.optAccrual')}</option>
          <option value="adjustment">${t('emp.ledgerModal.optAdjustment')}</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">${t('emp.ledgerModal.amtReq')}</label>
        <input class="input" type="number" step="any" min="1" required name="amount" placeholder="${escapeHtml(t('emp.ledgerModal.amtPh'))}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('acc.payModal.date')}</label>
        <input class="input" type="date" name="entry_date" value="${new Date().toISOString().slice(0, 10)}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('common.notes')}</label>
        <input class="input" name="notes" placeholder="${escapeHtml(t('emp.ledgerModal.notesPh'))}" />
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="ledger-cancel-btn">${t('common.cancel')}</button>
        <button type="submit" class="btn btn-primary">${t('emp.ledgerModal.submit')}</button>
      </div>
    </form>
    `,
    (bodyEl) => {
      bodyEl.querySelector('#ledger-cancel-btn').addEventListener('click', closeModal);
      bodyEl.querySelector('#emp-ledger-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await apiRequest(`/employees/${emp.id}/ledger`, {
            method: 'POST',
            body: {
              entry_kind: fd.get('entry_kind'),
              amount: Number(fd.get('amount')),
              entry_date: fd.get('entry_date'),
              notes: fd.get('notes'),
            },
          });
          closeModal();
          notifySaveBackup(t('emp.toast.ledgerUpdated'), res);
          await renderEmployees(container);
        } catch (err) {
          showToast(t('emp.toast.ledgerError'), err.message, true);
        }
      });
    }
  );
}

function openLedgerHistoryModal(emp) {
  const rows = emp.ledger || [];
  openModal(
    t('emp.histModal.title', { name: emp.full_name }),
    rows.length === 0
      ? `<div class="empty-state">${t('emp.histModal.empty', { name: escapeHtml(emp.full_name) })}</div>`
      : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${t('acc.payModal.date')}</th>
                <th>${t('emp.histModal.th.kind')}</th>
                <th>${t('acc.th.total')}</th>
                <th>${t('common.notes')}</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (l) => `
                  <tr>
                    <td>${escapeHtml(l.entry_date)}</td>
                    <td><span class="badge ${l.entry_kind === 'salary_accrual' || l.entry_kind === 'adjustment' ? 'badge-solid' : 'badge-outline'}">${escapeHtml(t(`emp.ledger.${l.entry_kind}`))}</span></td>
                    <td class="cell-main">${formatCurrency(l.amount)}</td>
                    <td>${escapeHtml(l.notes || '—')}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
  );
}
