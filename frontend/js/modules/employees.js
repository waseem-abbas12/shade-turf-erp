import { apiRequest, escapeHtml, formatCurrency, formatVertical } from '../config.js';
import { state, openModal, closeModal, confirmAction, notifySaveBackup, showToast } from '../state.js';
import { renderCustomFieldInputs, extractCustomFieldValues, renderCustomDataSummary } from '../dynamic-renderer.js';

let empFilter = {
  active_status: 'all',
  search: '',
};

const LEDGER_LABELS = {
  salary_accrual: 'Salary Accrued (+)',
  adjustment: 'Bonus / Adjustment (+)',
  money_taken: 'Taken / Advance (لیا / ایڈوانس)',
  money_given: 'Given / Paid (دیا / ادائیگی)',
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
        <div class="kpi-label">Monthly Agreed Payroll</div>
        <div class="kpi-value">${formatCurrency(totalPayroll)}</div>
        <div class="kpi-meta">${employees.length} employees shown</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Taken / Advance (لیا)</div>
        <div class="kpi-value">${formatCurrency(totalTaken)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Given / Paid (دیا)</div>
        <div class="kpi-value">${formatCurrency(totalGiven)}</div>
      </div>
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">Net Balance (Accrued - Taken - Given)</div>
        <div class="kpi-value">${formatCurrency(netBalance)}</div>
        <div class="kpi-meta">${netBalance >= 0 ? 'Payable to staff' : 'Advance recoverable'}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="filter-group">
          <input class="input" style="width:230px;" id="emp-search" placeholder="Search name, role, phone..." value="${escapeHtml(empFilter.search)}" />
          <select class="select" style="width:150px;" id="emp-status-filter">
            <option value="all" ${empFilter.active_status === 'all' ? 'selected' : ''}>All Staff</option>
            <option value="active" ${empFilter.active_status === 'active' ? 'selected' : ''}>Active</option>
            <option value="inactive" ${empFilter.active_status === 'inactive' ? 'selected' : ''}>Inactive</option>
          </select>
        </div>
        <button class="btn btn-primary" id="btn-add-emp">+ Add Employee</button>
      </div>

      ${
        employees.length === 0
          ? `<div class="empty-state">No employees found for the current filters.</div>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Employee &amp; Role</th>
                    <th>Vertical</th>
                    <th>Monthly Salary</th>
                    <th>Taken (لیا)</th>
                    <th>Given (دیا)</th>
                    <th>Net Balance</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${employees
                    .map(
                      (emp) => `
                      <tr>
                        <td>
                          <div class="cell-main">${escapeHtml(emp.full_name)}</div>
                          <div class="cell-sub">${escapeHtml(emp.role_title || 'Staff')} • ${escapeHtml(emp.phone_number || 'No phone')}</div>
                          <div class="cell-sub">Assigned Leads/Visits: ${emp.assigned_leads_count} • Status: ${escapeHtml(emp.active_status)}</div>
                          ${renderCustomDataSummary('employees', emp.custom_data)}
                        </td>
                        <td><span class="badge badge-outline">${formatVertical(emp.vertical_code)}</span></td>
                        <td>
                          <div class="cell-main">${formatCurrency(emp.monthly_salary)}</div>
                          <div class="cell-sub">Accrued: ${formatCurrency(emp.total_accrued)}</div>
                        </td>
                        <td>${formatCurrency(emp.total_taken)}</td>
                        <td>${formatCurrency(emp.total_given)}</td>
                        <td>
                          <span class="badge ${emp.current_balance >= 0 ? 'badge-solid' : 'badge-alert'}">
                            ${formatCurrency(emp.current_balance)}
                          </span>
                          <div class="cell-sub">${emp.current_balance >= 0 ? 'Payable' : 'Advance Overdrawn'}</div>
                        </td>
                        <td>
                          <div class="actions-cell">
                            <button class="btn btn-soft btn-sm" data-ledger-emp="${emp.id}">+ Ledger Entry</button>
                            <button class="btn btn-outline btn-sm" data-history-emp="${emp.id}">History (${(emp.ledger || []).length})</button>
                            <button class="btn btn-outline btn-sm" data-edit-emp="${emp.id}">Edit</button>
                            <button class="btn btn-danger-outline btn-sm" data-del-emp="${emp.id}">Delete</button>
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
      const ok = await confirmAction('Delete Employee', 'Delete this employee and all their salary/advance ledger entries?', 'Delete');
      if (!ok) return;
      try {
        const res = await apiRequest(`/employees/${id}`, { method: 'DELETE' });
        notifySaveBackup('Employee deleted', res);
        await renderEmployees(container);
      } catch (err) {
        showToast('Delete Failed', err.message, true);
      }
    });
  });
}

function openEmployeeModal(existing, container) {
  const isEdit = Boolean(existing);
  const verticalCode = existing?.vertical_code || (state.vertical !== 'all' ? state.vertical : 'tensile_shades');

  openModal(
    isEdit ? 'Edit Employee' : 'Add Employee',
    `
    <form id="emp-form" class="form-grid">
      <div class="form-field">
        <label class="form-label">Vertical *</label>
        <select class="select" name="vertical_code" required>
          <option value="tensile_shades" ${verticalCode === 'tensile_shades' ? 'selected' : ''}>Tensile Shades</option>
          <option value="landscaping" ${verticalCode === 'landscaping' ? 'selected' : ''}>Landscaping</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Status</label>
        <select class="select" name="active_status">
          <option value="active" ${!existing || existing.active_status === 'active' ? 'selected' : ''}>Active</option>
          <option value="inactive" ${existing?.active_status === 'inactive' ? 'selected' : ''}>Inactive</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Full Name *</label>
        <input class="input" name="full_name" required value="${escapeHtml(existing?.full_name || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Phone Number</label>
        <input class="input" name="phone_number" value="${escapeHtml(existing?.phone_number || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Role / Trade</label>
        <input class="input" name="role_title" value="${escapeHtml(existing?.role_title || '')}" placeholder="e.g., Welder, Surveyor, Horticulturist" />
      </div>
      <div class="form-field">
        <label class="form-label">Agreed Monthly Salary (PKR)</label>
        <input class="input" type="number" step="any" min="0" name="monthly_salary" value="${existing?.monthly_salary ?? 0}" />
      </div>
      ${
        !isEdit
          ? `
            <div class="form-field full-width">
              <label class="checkbox-row">
                <input type="checkbox" name="accrue_initial_salary" checked />
                <span>Accrue initial monthly salary to ledger immediately</span>
              </label>
            </div>
          `
          : ''
      }
      <div class="form-field full-width">
        <label class="form-label">Notes</label>
        <textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea>
      </div>
      ${renderCustomFieldInputs('employees', existing?.custom_data || {}, verticalCode)}
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="emp-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Add Employee'}</button>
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
          notifySaveBackup(isEdit ? 'Employee updated' : 'Employee added', res);
          await renderEmployees(container);
        } catch (err) {
          showToast('Save Failed', err.message, true);
        }
      });
    }
  );
}

function openLedgerEntryModal(emp, container) {
  openModal(
    `Employee Ledger Entry: ${emp.full_name}`,
    `
    <form id="emp-ledger-form" class="form-grid">
      <div class="form-field full-width">
        <div class="backup-shield-card">
          <div class="shield-title">Current Net Balance: ${formatCurrency(emp.current_balance)}</div>
          <div class="shield-meta">Agreed Salary: ${formatCurrency(emp.monthly_salary)} • Taken: ${formatCurrency(emp.total_taken)} • Given: ${formatCurrency(emp.total_given)}</div>
        </div>
      </div>
      <div class="form-field">
        <label class="form-label">Transaction Kind *</label>
        <select class="select" name="entry_kind" required>
          <option value="money_taken">Money Taken / Advance (لیا / ایڈوانس)</option>
          <option value="money_given">Money Given / Salary Paid (دیا / ادائیگی)</option>
          <option value="salary_accrual">Monthly Salary Accrual (+)</option>
          <option value="adjustment">Bonus / Overtime Adjustment (+)</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Amount (PKR) *</label>
        <input class="input" type="number" step="any" min="1" required name="amount" placeholder="Enter amount" />
      </div>
      <div class="form-field">
        <label class="form-label">Date</label>
        <input class="input" type="date" name="entry_date" value="${new Date().toISOString().slice(0, 10)}" />
      </div>
      <div class="form-field">
        <label class="form-label">Notes</label>
        <input class="input" name="notes" placeholder="e.g., Site expense advance, salary transfer" />
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="ledger-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">Post Ledger Entry</button>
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
          notifySaveBackup('Employee ledger updated', res);
          await renderEmployees(container);
        } catch (err) {
          showToast('Ledger Error', err.message, true);
        }
      });
    }
  );
}

function openLedgerHistoryModal(emp) {
  const rows = emp.ledger || [];
  openModal(
    `Ledger History: ${emp.full_name}`,
    rows.length === 0
      ? `<div class="empty-state">No ledger entries recorded yet for ${escapeHtml(emp.full_name)}.</div>`
      : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Kind</th>
                <th>Amount</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (l) => `
                  <tr>
                    <td>${escapeHtml(l.entry_date)}</td>
                    <td><span class="badge ${l.entry_kind === 'salary_accrual' || l.entry_kind === 'adjustment' ? 'badge-solid' : 'badge-outline'}">${LEDGER_LABELS[l.entry_kind] || escapeHtml(l.entry_kind)}</span></td>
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
