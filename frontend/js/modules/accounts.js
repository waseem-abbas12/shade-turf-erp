import { apiRequest, escapeHtml, formatCurrency, formatVertical } from '../config.js';
import { state, openModal, closeModal, confirmAction, notifySaveBackup, showToast } from '../state.js';
import { renderCustomFieldInputs, extractCustomFieldValues, renderCustomDataSummary } from '../dynamic-renderer.js';

let accFilters = {
  entry_type: 'all',
  status: 'all',
  search: '',
};

export async function renderAccounts(container) {
  const qs = new URLSearchParams({
    vertical: state.vertical,
    entry_type: accFilters.entry_type,
    status: accFilters.status,
    search: accFilters.search,
  });

  const rows = await apiRequest(`/accounts?${qs.toString()}`);

  const receivables = rows.filter((r) => r.entry_type === 'receivable');
  const payables = rows.filter((r) => r.entry_type === 'payable');

  const recDue = receivables.reduce((acc, r) => acc + Number(r.balance_amount || 0), 0);
  const payDue = payables.reduce((acc, r) => acc + Number(r.balance_amount || 0), 0);
  const netBalance = recDue - payDue;

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">To Receive from Clients (کس سے پیسے لینے ہیں)</div>
        <div class="kpi-value">${formatCurrency(recDue)}</div>
        <div class="kpi-meta">${receivables.filter((r) => r.status !== 'settled').length} open / partial entries</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">To Pay Vendors/Suppliers (کس کو پیسے دینے ہیں)</div>
        <div class="kpi-value">${formatCurrency(payDue)}</div>
        <div class="kpi-meta">${payables.filter((r) => r.status !== 'settled').length} open / partial entries</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Net Receivable vs Payable</div>
        <div class="kpi-value">${formatCurrency(Math.abs(netBalance))}</div>
        <div class="kpi-meta">${netBalance >= 0 ? 'Net incoming balance' : 'Net outgoing payable'}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="filter-group">
          <input class="input" style="width:220px;" id="acc-search" placeholder="Search party, phone, title..." value="${escapeHtml(accFilters.search)}" />
          <select class="select" style="width:170px;" id="acc-type-filter">
            <option value="all" ${accFilters.entry_type === 'all' ? 'selected' : ''}>All (Receive &amp; Pay)</option>
            <option value="receivable" ${accFilters.entry_type === 'receivable' ? 'selected' : ''}>Receivables (لینے ہیں)</option>
            <option value="payable" ${accFilters.entry_type === 'payable' ? 'selected' : ''}>Payables (دینے ہیں)</option>
          </select>
          <select class="select" style="width:140px;" id="acc-status-filter">
            <option value="all" ${accFilters.status === 'all' ? 'selected' : ''}>All Statuses</option>
            <option value="open" ${accFilters.status === 'open' ? 'selected' : ''}>Open</option>
            <option value="partial" ${accFilters.status === 'partial' ? 'selected' : ''}>Partial</option>
            <option value="settled" ${accFilters.status === 'settled' ? 'selected' : ''}>Settled</option>
          </select>
        </div>
        <div class="filter-group">
          <button class="btn btn-primary" id="btn-add-rec">+ Add Receivable</button>
          <button class="btn btn-outline" id="btn-add-pay">+ Add Payable</button>
        </div>
      </div>

      ${
        rows.length === 0
          ? `<div class="empty-state">No receivables or payables found for the current filters.</div>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Party &amp; Reference</th>
                    <th>Vertical</th>
                    <th>Total</th>
                    <th>Settled</th>
                    <th>Balance Due</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows
                    .map(
                      (r) => `
                      <tr>
                        <td>
                          <span class="badge ${r.entry_type === 'receivable' ? 'badge-solid' : 'badge-outline'}">
                            ${r.entry_type === 'receivable' ? 'Receive (لینے)' : 'Pay (دینے)'}
                          </span>
                        </td>
                        <td>
                          <div class="cell-main">${escapeHtml(r.party_name)}</div>
                          <div class="cell-sub">${escapeHtml(r.reference_title || '—')} ${r.party_phone ? `• ${escapeHtml(r.party_phone)}` : ''}</div>
                          ${r.due_date ? `<div class="cell-sub">Due: ${escapeHtml(r.due_date)}</div>` : ''}
                          ${renderCustomDataSummary('account_entries', r.custom_data)}
                        </td>
                        <td><span class="badge badge-outline">${formatVertical(r.vertical_code)}</span></td>
                        <td>${formatCurrency(r.total_amount)}</td>
                        <td>${formatCurrency(r.settled_amount)}</td>
                        <td class="cell-main">${formatCurrency(r.balance_amount)}</td>
                        <td>
                          <span class="badge ${r.status === 'settled' ? 'badge-solid' : r.status === 'partial' ? 'badge-soft' : 'badge-alert'}">
                            ${escapeHtml(r.status)}
                          </span>
                        </td>
                        <td>
                          <div class="actions-cell">
                            ${
                              r.balance_amount > 0
                                ? `<button class="btn btn-soft btn-sm" data-pay-entry="${r.id}">${r.entry_type === 'receivable' ? 'Receive Payment' : 'Pay Bill'}</button>`
                                : ''
                            }
                            <button class="btn btn-outline btn-sm" data-tx-history="${r.id}">Ledger (${(r.transactions || []).length})</button>
                            <button class="btn btn-outline btn-sm" data-edit-acc="${r.id}">Edit</button>
                            <button class="btn btn-danger-outline btn-sm" data-del-acc="${r.id}">Delete</button>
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

  const searchInput = container.querySelector('#acc-search');
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      accFilters.search = searchInput.value;
      renderAccounts(container);
    }
  });
  searchInput.addEventListener('blur', () => {
    if (accFilters.search !== searchInput.value) {
      accFilters.search = searchInput.value;
      renderAccounts(container);
    }
  });

  container.querySelector('#acc-type-filter').addEventListener('change', (e) => {
    accFilters.entry_type = e.target.value;
    renderAccounts(container);
  });
  container.querySelector('#acc-status-filter').addEventListener('change', (e) => {
    accFilters.status = e.target.value;
    renderAccounts(container);
  });

  container.querySelector('#btn-add-rec').addEventListener('click', () => openAccountModal(null, 'receivable', container));
  container.querySelector('#btn-add-pay').addEventListener('click', () => openAccountModal(null, 'payable', container));

  container.querySelectorAll('[data-edit-acc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-edit-acc'));
      const entry = rows.find((r) => r.id === id);
      if (entry) openAccountModal(entry, entry.entry_type, container);
    });
  });

  container.querySelectorAll('[data-pay-entry]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-pay-entry'));
      const entry = rows.find((r) => r.id === id);
      if (entry) openPaymentModal(entry, container);
    });
  });

  container.querySelectorAll('[data-tx-history]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-tx-history'));
      const entry = rows.find((r) => r.id === id);
      if (entry) openTransactionsModal(entry);
    });
  });

  container.querySelectorAll('[data-del-acc]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-acc'));
      const ok = await confirmAction('Delete Account Entry', 'Delete this receivable/payable entry and its payment history?', 'Delete');
      if (!ok) return;
      try {
        const res = await apiRequest(`/accounts/${id}`, { method: 'DELETE' });
        notifySaveBackup('Account entry deleted', res);
        await renderAccounts(container);
      } catch (err) {
        showToast('Delete Failed', err.message, true);
      }
    });
  });
}

function openAccountModal(existing, defaultType, container) {
  const isEdit = Boolean(existing);
  const verticalCode = existing?.vertical_code || (state.vertical !== 'all' ? state.vertical : 'tensile_shades');
  const entryType = existing?.entry_type || defaultType || 'receivable';

  openModal(
    isEdit ? 'Edit Account Entry' : `New ${entryType === 'receivable' ? 'Receivable (لینے ہیں)' : 'Payable (دینے ہیں)'}`,
    `
    <form id="acc-form" class="form-grid">
      <div class="form-field">
        <label class="form-label">Vertical *</label>
        <select class="select" name="vertical_code" required>
          <option value="tensile_shades" ${verticalCode === 'tensile_shades' ? 'selected' : ''}>Tensile Shades</option>
          <option value="landscaping" ${verticalCode === 'landscaping' ? 'selected' : ''}>Landscaping</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Entry Type *</label>
        <select class="select" name="entry_type" required>
          <option value="receivable" ${entryType === 'receivable' ? 'selected' : ''}>Receivable (Client owes us)</option>
          <option value="payable" ${entryType === 'payable' ? 'selected' : ''}>Payable (We owe Supplier)</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Party Name *</label>
        <input class="input" name="party_name" required value="${escapeHtml(existing?.party_name || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Party Phone</label>
        <input class="input" name="party_phone" value="${escapeHtml(existing?.party_phone || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Reference / Project Title</label>
        <input class="input" name="reference_title" value="${escapeHtml(existing?.reference_title || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Due Date</label>
        <input class="input" type="date" name="due_date" value="${escapeHtml(existing?.due_date || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Total Amount (PKR) *</label>
        <input class="input" type="number" step="any" min="1" required name="total_amount" value="${existing?.total_amount ?? ''}" />
      </div>
      ${
        !isEdit
          ? `
            <div class="form-field">
              <label class="form-label">Initial Paid / Advance (PKR)</label>
              <input class="input" type="number" step="any" min="0" name="settled_amount" value="0" />
            </div>
          `
          : `
            <div class="form-field">
              <label class="form-label">Already Settled</label>
              <input class="input" disabled value="${formatCurrency(existing.settled_amount)}" />
            </div>
          `
      }
      <div class="form-field full-width">
        <label class="form-label">Notes</label>
        <textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea>
      </div>
      ${renderCustomFieldInputs('account_entries', existing?.custom_data || {}, verticalCode)}
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="acc-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Create Entry'}</button>
      </div>
    </form>
    `,
    (bodyEl) => {
      bodyEl.querySelector('#acc-cancel-btn').addEventListener('click', closeModal);
      bodyEl.querySelector('#acc-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.target;
        const fd = new FormData(form);
        const payload = {
          vertical_code: fd.get('vertical_code'),
          entry_type: fd.get('entry_type'),
          party_name: fd.get('party_name'),
          party_phone: fd.get('party_phone'),
          reference_title: fd.get('reference_title'),
          due_date: fd.get('due_date') || null,
          total_amount: Number(fd.get('total_amount')),
          notes: fd.get('notes'),
          custom_data: {
            ...(existing?.custom_data || {}),
            ...extractCustomFieldValues(form, 'account_entries'),
          },
        };
        if (!isEdit) {
          payload.settled_amount = Number(fd.get('settled_amount') || 0);
        }

        try {
          const res = isEdit
            ? await apiRequest(`/accounts/${existing.id}`, { method: 'PATCH', body: payload })
            : await apiRequest('/accounts', { method: 'POST', body: payload });
          closeModal();
          notifySaveBackup(isEdit ? 'Account entry updated' : 'Account entry created', res);
          await renderAccounts(container);
        } catch (err) {
          showToast('Save Failed', err.message, true);
        }
      });
    }
  );
}

function openPaymentModal(entry, container) {
  const isRec = entry.entry_type === 'receivable';
  openModal(
    `${isRec ? 'Receive Payment' : 'Record Vendor Payment'}: ${entry.party_name}`,
    `
    <form id="acc-pay-form" class="form-grid">
      <div class="form-field full-width">
        <div class="backup-shield-card">
          <div class="shield-title">Remaining Balance: ${formatCurrency(entry.balance_amount)}</div>
          <div class="shield-meta">Total: ${formatCurrency(entry.total_amount)} • Settled: ${formatCurrency(entry.settled_amount)}</div>
        </div>
      </div>
      <div class="form-field">
        <label class="form-label">Payment Amount (PKR) *</label>
        <input class="input" type="number" step="any" min="0.01" max="${entry.balance_amount}" required name="amount" value="${entry.balance_amount}" />
      </div>
      <div class="form-field">
        <label class="form-label">Method</label>
        <select class="select" name="payment_method">
          <option value="Cash">Cash</option>
          <option value="Bank Transfer">Bank Transfer</option>
          <option value="Cheque">Cheque</option>
          <option value="JazzCash / Easypaisa">JazzCash / Easypaisa</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Date</label>
        <input class="input" type="date" name="transaction_date" value="${new Date().toISOString().slice(0, 10)}" />
      </div>
      <div class="form-field">
        <label class="form-label">Notes</label>
        <input class="input" name="notes" placeholder="Receipt / transfer ref" />
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="pay-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">${isRec ? 'Record Receipt' : 'Record Payment'}</button>
      </div>
    </form>
    `,
    (bodyEl) => {
      bodyEl.querySelector('#pay-cancel-btn').addEventListener('click', closeModal);
      bodyEl.querySelector('#acc-pay-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await apiRequest(`/accounts/${entry.id}/payments`, {
            method: 'POST',
            body: {
              amount: Number(fd.get('amount')),
              payment_method: fd.get('payment_method'),
              transaction_date: fd.get('transaction_date'),
              notes: fd.get('notes'),
            },
          });
          closeModal();
          notifySaveBackup('Payment recorded & balance updated', res);
          await renderAccounts(container);
        } catch (err) {
          showToast('Payment Failed', err.message, true);
        }
      });
    }
  );
}

function openTransactionsModal(entry) {
  const txs = entry.transactions || [];
  openModal(
    `Payment History: ${entry.party_name}`,
    txs.length === 0
      ? `<div class="empty-state">No payments recorded yet. Balance due: ${formatCurrency(entry.balance_amount)}.</div>`
      : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Amount</th>
                <th>Method</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              ${txs
                .map(
                  (t) => `
                  <tr>
                    <td>${escapeHtml(t.transaction_date)}</td>
                    <td class="cell-main">${formatCurrency(t.amount)}</td>
                    <td><span class="badge badge-outline">${escapeHtml(t.payment_method || 'Cash')}</span></td>
                    <td>${escapeHtml(t.notes || '—')}</td>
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
