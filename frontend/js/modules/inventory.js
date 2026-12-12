import { apiRequest, escapeHtml, formatCurrency, formatNumber, formatVertical } from '../config.js';
import { t } from '../i18n.js';
import { state, openModal, closeModal, confirmAction, notifySaveBackup, showToast } from '../state.js';
import { renderCustomFieldInputs, extractCustomFieldValues, renderCustomDataSummary } from '../dynamic-renderer.js';

let invFilters = {
  low_stock: 'all',
  search: '',
};

export async function renderInventory(container) {
  const qs = new URLSearchParams({
    vertical: state.vertical,
    search: invFilters.search,
  });
  if (invFilters.low_stock === 'true') {
    qs.set('low_stock', 'true');
  }

  const [items, sites] = await Promise.all([
    apiRequest(`/inventory?${qs.toString()}`),
    apiRequest('/sites'),
  ]);

  const totalValue = items.reduce((acc, i) => acc + Number(i.stock_value || 0), 0);
  const lowCount = items.filter((i) => i.is_low_stock).length;
  const totalIn = items.reduce((acc, i) => acc + Number(i.total_stock_in || 0), 0);
  const totalOut = items.reduce((acc, i) => acc + Number(i.total_stock_out || 0), 0);

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${t('inv.kpi.skus')}</div>
        <div class="kpi-value">${items.length}</div>
        <div class="kpi-meta">${t('inv.kpi.lowAlertsMeta', { count: lowCount })}</div>
      </div>
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">${t('inv.kpi.stockValue')}</div>
        <div class="kpi-value">${formatCurrency(totalValue)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${t('inv.kpi.stockIn')}</div>
        <div class="kpi-value">${formatNumber(totalIn)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${t('inv.kpi.stockOut')}</div>
        <div class="kpi-value">${formatNumber(totalOut)}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="filter-group">
          <input class="input" style="width:230px;" id="inv-search" placeholder="${escapeHtml(t('inv.searchPlaceholder'))}" value="${escapeHtml(invFilters.search)}" />
          <select class="select" style="width:180px;" id="inv-low-filter">
            <option value="all" ${invFilters.low_stock === 'all' ? 'selected' : ''}>${t('inv.filter.all')}</option>
            <option value="true" ${invFilters.low_stock === 'true' ? 'selected' : ''}>${t('inv.filter.lowOnly')}</option>
          </select>
        </div>
        <button class="btn btn-primary" id="btn-add-item">${t('inv.addBtn')}</button>
      </div>

      ${
        items.length === 0
          ? `<div class="empty-state">${t('inv.empty')}</div>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>${t('inv.th.itemCat')}</th>
                    <th>${t('dash.th.vertical')}</th>
                    <th>${t('inv.th.stockIn')}</th>
                    <th>${t('inv.th.used')}</th>
                    <th>${t('inv.th.available')}</th>
                    <th>${t('inv.th.costVal')}</th>
                    <th>${t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  ${items
                    .map(
                      (item) => `
                      <tr>
                        <td>
                          <div class="cell-main">${escapeHtml(item.item_name)}</div>
                          <div class="cell-sub">${escapeHtml(item.sku || t('common.noSku'))} • ${escapeHtml(item.category || t('common.general'))}</div>
                          ${renderCustomDataSummary('inventory_items', item.custom_data)}
                        </td>
                        <td><span class="badge badge-outline">${formatVertical(item.vertical_code)}</span></td>
                        <td>${formatNumber(item.total_stock_in)} ${escapeHtml(item.unit)}</td>
                        <td>${formatNumber(item.total_stock_out)} ${escapeHtml(item.unit)}</td>
                        <td>
                          <span class="badge ${item.is_low_stock ? 'badge-alert' : 'badge-solid'}">
                            ${formatNumber(item.available_qty)} ${escapeHtml(item.unit)}
                          </span>
                          <div class="cell-sub">${t('inv.reorderAt', { level: formatNumber(item.reorder_level) })} ${item.is_low_stock ? `• ${t('inv.lowTag')}` : ''}</div>
                        </td>
                        <td>
                          <div class="cell-main">${formatCurrency(item.stock_value)}</div>
                          <div class="cell-sub">${formatCurrency(item.unit_cost)} / ${escapeHtml(item.unit)}</div>
                        </td>
                        <td>
                          <div class="actions-cell">
                            <button class="btn btn-soft btn-sm" data-move-in="${item.id}">${t('inv.btn.stockIn')}</button>
                            <button class="btn btn-outline btn-sm" data-move-out="${item.id}">${t('inv.btn.stockOut')}</button>
                            <button class="btn btn-outline btn-sm" data-history-item="${item.id}">${t('inv.btn.history')}</button>
                            <button class="btn btn-outline btn-sm" data-edit-item="${item.id}">${t('common.edit')}</button>
                            <button class="btn btn-danger-outline btn-sm" data-del-item="${item.id}">${t('common.delete')}</button>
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

  const searchInput = container.querySelector('#inv-search');
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      invFilters.search = searchInput.value;
      renderInventory(container);
    }
  });
  searchInput.addEventListener('blur', () => {
    if (invFilters.search !== searchInput.value) {
      invFilters.search = searchInput.value;
      renderInventory(container);
    }
  });

  container.querySelector('#inv-low-filter').addEventListener('change', (e) => {
    invFilters.low_stock = e.target.value;
    renderInventory(container);
  });

  container.querySelector('#btn-add-item').addEventListener('click', () => openItemModal(null, container));

  container.querySelectorAll('[data-edit-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-edit-item'));
      const item = items.find((i) => i.id === id);
      if (item) openItemModal(item, container);
    });
  });

  container.querySelectorAll('[data-move-in]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-move-in'));
      const item = items.find((i) => i.id === id);
      if (item) openMovementModal(item, 'stock_in', sites, container);
    });
  });

  container.querySelectorAll('[data-move-out]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-move-out'));
      const item = items.find((i) => i.id === id);
      if (item) openMovementModal(item, 'stock_out', sites, container);
    });
  });

  container.querySelectorAll('[data-history-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-history-item'));
      const item = items.find((i) => i.id === id);
      if (item) openHistoryModal(item);
    });
  });

  container.querySelectorAll('[data-del-item]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-del-item'));
      const ok = await confirmAction(t('inv.confirm.deleteTitle'), t('inv.confirm.deleteMsg'), t('common.delete'));
      if (!ok) return;
      try {
        const res = await apiRequest(`/inventory/${id}`, { method: 'DELETE' });
        notifySaveBackup(t('inv.toast.deleted'), res);
        await renderInventory(container);
      } catch (err) {
        showToast(t('common.deleteFailed'), err.message, true);
      }
    });
  });
}

function openItemModal(existing, container) {
  const isEdit = Boolean(existing);
  const verticalCode = existing?.vertical_code || (state.vertical !== 'all' ? state.vertical : 'tensile_shades');

  openModal(
    isEdit ? t('inv.modal.editTitle') : t('inv.modal.addTitle'),
    `
    <form id="inv-item-form" class="form-grid">
      <div class="form-field">
        <label class="form-label">${t('common.verticalReq')}</label>
        <select class="select" name="vertical_code" required>
          <option value="tensile_shades" ${verticalCode === 'tensile_shades' ? 'selected' : ''}>${t('vertical.tensile_shades')}</option>
          <option value="landscaping" ${verticalCode === 'landscaping' ? 'selected' : ''}>${t('vertical.landscaping')}</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.modal.category')}</label>
        <input class="input" name="category" value="${escapeHtml(existing?.category || '')}" placeholder="${escapeHtml(t('inv.modal.categoryPh'))}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.modal.itemNameReq')}</label>
        <input class="input" name="item_name" required value="${escapeHtml(existing?.item_name || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.modal.sku')}</label>
        <input class="input" name="sku" value="${escapeHtml(existing?.sku || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.modal.unitReq')}</label>
        <input class="input" name="unit" required value="${escapeHtml(existing?.unit || 'unit')}" placeholder="${escapeHtml(t('inv.modal.unitPh'))}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.modal.openingQty')}</label>
        <input class="input" type="number" step="any" min="0" name="opening_qty" value="${existing?.opening_qty ?? 0}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.modal.reorderLevel')}</label>
        <input class="input" type="number" step="any" min="0" name="reorder_level" value="${existing?.reorder_level ?? 0}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.modal.unitCost')}</label>
        <input class="input" type="number" step="any" min="0" name="unit_cost" value="${existing?.unit_cost ?? 0}" />
      </div>
      ${renderCustomFieldInputs('inventory_items', existing?.custom_data || {}, verticalCode)}
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="inv-cancel-btn">${t('common.cancel')}</button>
        <button type="submit" class="btn btn-primary">${isEdit ? t('common.saveChanges') : t('inv.modal.addBtn')}</button>
      </div>
    </form>
    `,
    (bodyEl) => {
      bodyEl.querySelector('#inv-cancel-btn').addEventListener('click', closeModal);
      bodyEl.querySelector('#inv-item-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.target;
        const fd = new FormData(form);
        const payload = {
          vertical_code: fd.get('vertical_code'),
          category: fd.get('category'),
          item_name: fd.get('item_name'),
          sku: fd.get('sku'),
          unit: fd.get('unit'),
          opening_qty: Number(fd.get('opening_qty') || 0),
          reorder_level: Number(fd.get('reorder_level') || 0),
          unit_cost: Number(fd.get('unit_cost') || 0),
          custom_data: {
            ...(existing?.custom_data || {}),
            ...extractCustomFieldValues(form, 'inventory_items'),
          },
        };

        try {
          const res = isEdit
            ? await apiRequest(`/inventory/${existing.id}`, { method: 'PATCH', body: payload })
            : await apiRequest('/inventory', { method: 'POST', body: payload });
          closeModal();
          notifySaveBackup(isEdit ? t('inv.toast.updated') : t('inv.toast.added'), res);
          await renderInventory(container);
        } catch (err) {
          showToast(t('common.saveFailed'), err.message, true);
        }
      });
    }
  );
}

function openMovementModal(item, movementType, sites, container) {
  const isIn = movementType === 'stock_in';
  const siteOptions = (sites || [])
    .map((s) => `<option value="${s.id}">${escapeHtml(s.site_name)} (${formatVertical(s.vertical_code)})</option>`)
    .join('');

  openModal(
    isIn ? t('inv.move.inTitle', { name: item.item_name }) : t('inv.move.outTitle', { name: item.item_name }),
    `
    <form id="inv-move-form" class="form-grid">
      <div class="form-field full-width">
        <div class="backup-shield-card">
          <div class="shield-title">${t('inv.move.currentAvail', { qty: formatNumber(item.available_qty), unit: escapeHtml(item.unit) })}</div>
          <div class="shield-meta">${t('inv.move.summaryMeta', { opening: formatNumber(item.opening_qty), inQty: formatNumber(item.total_stock_in), outQty: formatNumber(item.total_stock_out) })}</div>
        </div>
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.move.qtyReq', { unit: escapeHtml(item.unit) })}</label>
        <input class="input" type="number" step="any" min="0.01" required name="quantity" placeholder="${escapeHtml(t('inv.move.qtyPh'))}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.move.date')}</label>
        <input class="input" type="date" name="movement_date" value="${new Date().toISOString().slice(0, 10)}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.modal.unitCost')}</label>
        <input class="input" type="number" step="any" min="0" name="unit_cost" value="${item.unit_cost}" />
      </div>
      <div class="form-field">
        <label class="form-label">${t('inv.move.usedOnSite')}</label>
        <select class="select" name="site_id">
          <option value="">${t('inv.move.warehouseOpt')}</option>
          ${siteOptions}
        </select>
      </div>
      <div class="form-field full-width">
        <label class="form-label">${t('inv.move.refNote')}</label>
        <input class="input" name="reference_note" placeholder="${escapeHtml(isIn ? t('inv.move.refInPh') : t('inv.move.refOutPh'))}" />
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="move-cancel-btn">${t('common.cancel')}</button>
        <button type="submit" class="btn btn-primary">${isIn ? t('inv.move.recordIn') : t('inv.move.recordOut')}</button>
      </div>
    </form>
    `,
    (bodyEl) => {
      bodyEl.querySelector('#move-cancel-btn').addEventListener('click', closeModal);
      bodyEl.querySelector('#inv-move-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await apiRequest(`/inventory/${item.id}/movements`, {
            method: 'POST',
            body: {
              movement_type: movementType,
              quantity: Number(fd.get('quantity')),
              unit_cost: Number(fd.get('unit_cost') || item.unit_cost),
              site_id: fd.get('site_id') || null,
              movement_date: fd.get('movement_date'),
              reference_note: fd.get('reference_note'),
            },
          });
          closeModal();
          notifySaveBackup(isIn ? t('inv.toast.stockInSaved') : t('inv.toast.stockOutSaved'), res);
          await renderInventory(container);
        } catch (err) {
          showToast(t('inv.toast.movementFailed'), err.message, true);
        }
      });
    }
  );
}

function openHistoryModal(item) {
  const rows = item.movements || [];
  openModal(
    t('inv.hist.title', { name: item.item_name }),
    rows.length === 0
      ? `<div class="empty-state">${t('inv.hist.empty', { qty: formatNumber(item.opening_qty), unit: escapeHtml(item.unit) })}</div>`
      : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${t('inv.hist.th.date')}</th>
                <th>${t('inv.hist.th.type')}</th>
                <th>${t('inv.hist.th.qty')}</th>
                <th>${t('inv.hist.th.siteNote')}</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (m) => `
                  <tr>
                    <td>${escapeHtml(m.movement_date)}</td>
                    <td>
                      <span class="badge ${m.movement_type === 'stock_in' ? 'badge-solid' : 'badge-outline'}">
                        ${m.movement_type === 'stock_in' ? t('inv.hist.typeIn') : t('inv.hist.typeOut')}
                      </span>
                    </td>
                    <td class="cell-main">${formatNumber(m.quantity)} ${escapeHtml(item.unit)}</td>
                    <td>
                      ${m.site_name ? `<div>${t('inv.hist.sitePrefix')} <strong>${escapeHtml(m.site_name)}</strong></div>` : ''}
                      <div class="cell-sub">${escapeHtml(m.reference_note || '—')}</div>
                    </td>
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
