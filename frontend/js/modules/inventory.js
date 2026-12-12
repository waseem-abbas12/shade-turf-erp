import { apiRequest, escapeHtml, formatCurrency, formatNumber, formatVertical } from '../config.js';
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
        <div class="kpi-label">Inventory SKUs</div>
        <div class="kpi-value">${items.length}</div>
        <div class="kpi-meta">${lowCount} low-stock alerts</div>
      </div>
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">Total Stock Value (مال پڑا ہے)</div>
        <div class="kpi-value">${formatCurrency(totalValue)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Stock In Units (مال آیا)</div>
        <div class="kpi-value">${formatNumber(totalIn)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Stock Used Units (استعمال ہوا)</div>
        <div class="kpi-value">${formatNumber(totalOut)}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="filter-group">
          <input class="input" style="width:230px;" id="inv-search" placeholder="Search item, SKU, category..." value="${escapeHtml(invFilters.search)}" />
          <select class="select" style="width:180px;" id="inv-low-filter">
            <option value="all" ${invFilters.low_stock === 'all' ? 'selected' : ''}>All Stock Levels</option>
            <option value="true" ${invFilters.low_stock === 'true' ? 'selected' : ''}>Low Stock Alerts Only</option>
          </select>
        </div>
        <button class="btn btn-primary" id="btn-add-item">+ Add Inventory Item</button>
      </div>

      ${
        items.length === 0
          ? `<div class="empty-state">No inventory items found for this filter.</div>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Item &amp; Category</th>
                    <th>Vertical</th>
                    <th>Stock In (آیا)</th>
                    <th>Used (استعمال)</th>
                    <th>Available (پڑا ہے)</th>
                    <th>Unit Cost &amp; Value</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${items
                    .map(
                      (item) => `
                      <tr>
                        <td>
                          <div class="cell-main">${escapeHtml(item.item_name)}</div>
                          <div class="cell-sub">${escapeHtml(item.sku || 'No SKU')} • ${escapeHtml(item.category || 'General')}</div>
                          ${renderCustomDataSummary('inventory_items', item.custom_data)}
                        </td>
                        <td><span class="badge badge-outline">${formatVertical(item.vertical_code)}</span></td>
                        <td>${formatNumber(item.total_stock_in)} ${escapeHtml(item.unit)}</td>
                        <td>${formatNumber(item.total_stock_out)} ${escapeHtml(item.unit)}</td>
                        <td>
                          <span class="badge ${item.is_low_stock ? 'badge-alert' : 'badge-solid'}">
                            ${formatNumber(item.available_qty)} ${escapeHtml(item.unit)}
                          </span>
                          <div class="cell-sub">Reorder at: ${formatNumber(item.reorder_level)} ${item.is_low_stock ? '• LOW STOCK' : ''}</div>
                        </td>
                        <td>
                          <div class="cell-main">${formatCurrency(item.stock_value)}</div>
                          <div class="cell-sub">${formatCurrency(item.unit_cost)} / ${escapeHtml(item.unit)}</div>
                        </td>
                        <td>
                          <div class="actions-cell">
                            <button class="btn btn-soft btn-sm" data-move-in="${item.id}">+ Stock In</button>
                            <button class="btn btn-outline btn-sm" data-move-out="${item.id}">- Stock Out</button>
                            <button class="btn btn-outline btn-sm" data-history-item="${item.id}">History</button>
                            <button class="btn btn-outline btn-sm" data-edit-item="${item.id}">Edit</button>
                            <button class="btn btn-danger-outline btn-sm" data-del-item="${item.id}">Delete</button>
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
      const ok = await confirmAction('Delete Inventory Item', 'Delete this item and all its stock movement history?', 'Delete');
      if (!ok) return;
      try {
        const res = await apiRequest(`/inventory/${id}`, { method: 'DELETE' });
        notifySaveBackup('Inventory item deleted', res);
        await renderInventory(container);
      } catch (err) {
        showToast('Delete Failed', err.message, true);
      }
    });
  });
}

function openItemModal(existing, container) {
  const isEdit = Boolean(existing);
  const verticalCode = existing?.vertical_code || (state.vertical !== 'all' ? state.vertical : 'tensile_shades');

  openModal(
    isEdit ? 'Edit Inventory Item' : 'Add Inventory Item',
    `
    <form id="inv-item-form" class="form-grid">
      <div class="form-field">
        <label class="form-label">Vertical *</label>
        <select class="select" name="vertical_code" required>
          <option value="tensile_shades" ${verticalCode === 'tensile_shades' ? 'selected' : ''}>Tensile Shades</option>
          <option value="landscaping" ${verticalCode === 'landscaping' ? 'selected' : ''}>Landscaping</option>
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Category</label>
        <input class="input" name="category" value="${escapeHtml(existing?.category || '')}" placeholder="e.g., Membrane Fabric, Turf, Pipes" />
      </div>
      <div class="form-field">
        <label class="form-label">Item Name *</label>
        <input class="input" name="item_name" required value="${escapeHtml(existing?.item_name || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">SKU / Code</label>
        <input class="input" name="sku" value="${escapeHtml(existing?.sku || '')}" />
      </div>
      <div class="form-field">
        <label class="form-label">Unit *</label>
        <input class="input" name="unit" required value="${escapeHtml(existing?.unit || 'unit')}" placeholder="sq.m, ft, roll, bag, set" />
      </div>
      <div class="form-field">
        <label class="form-label">Opening Qty</label>
        <input class="input" type="number" step="any" min="0" name="opening_qty" value="${existing?.opening_qty ?? 0}" />
      </div>
      <div class="form-field">
        <label class="form-label">Reorder Alert Level</label>
        <input class="input" type="number" step="any" min="0" name="reorder_level" value="${existing?.reorder_level ?? 0}" />
      </div>
      <div class="form-field">
        <label class="form-label">Unit Cost (PKR)</label>
        <input class="input" type="number" step="any" min="0" name="unit_cost" value="${existing?.unit_cost ?? 0}" />
      </div>
      ${renderCustomFieldInputs('inventory_items', existing?.custom_data || {}, verticalCode)}
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="inv-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Add Item'}</button>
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
          notifySaveBackup(isEdit ? 'Item updated' : 'Inventory item added', res);
          await renderInventory(container);
        } catch (err) {
          showToast('Save Failed', err.message, true);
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
    `${isIn ? 'Stock In (مال آیا)' : 'Stock Out / Used (استعمال ہوا)'}: ${item.item_name}`,
    `
    <form id="inv-move-form" class="form-grid">
      <div class="form-field full-width">
        <div class="backup-shield-card">
          <div class="shield-title">Current Available Stock: ${formatNumber(item.available_qty)} ${escapeHtml(item.unit)}</div>
          <div class="shield-meta">Opening: ${formatNumber(item.opening_qty)} • Total In: ${formatNumber(item.total_stock_in)} • Total Out: ${formatNumber(item.total_stock_out)}</div>
        </div>
      </div>
      <div class="form-field">
        <label class="form-label">Quantity (${escapeHtml(item.unit)}) *</label>
        <input class="input" type="number" step="any" min="0.01" required name="quantity" placeholder="Enter quantity" />
      </div>
      <div class="form-field">
        <label class="form-label">Movement Date</label>
        <input class="input" type="date" name="movement_date" value="${new Date().toISOString().slice(0, 10)}" />
      </div>
      <div class="form-field">
        <label class="form-label">Unit Cost (PKR)</label>
        <input class="input" type="number" step="any" min="0" name="unit_cost" value="${item.unit_cost}" />
      </div>
      <div class="form-field">
        <label class="form-label">Used On Site (Optional)</label>
        <select class="select" name="site_id">
          <option value="">-- Warehouse / General --</option>
          ${siteOptions}
        </select>
      </div>
      <div class="form-field full-width">
        <label class="form-label">Reference Note</label>
        <input class="input" name="reference_note" placeholder="${isIn ? 'Supplier delivery / invoice ref' : 'Site usage / cut batch note'}" />
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-outline" id="move-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">${isIn ? 'Record Stock In' : 'Record Stock Out'}</button>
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
          notifySaveBackup(isIn ? 'Stock In recorded' : 'Stock Out recorded', res);
          await renderInventory(container);
        } catch (err) {
          showToast('Movement Failed', err.message, true);
        }
      });
    }
  );
}

function openHistoryModal(item) {
  const rows = item.movements || [];
  openModal(
    `Stock Movement History: ${item.item_name}`,
    rows.length === 0
      ? `<div class="empty-state">No stock movements recorded yet for this item. Opening quantity is ${formatNumber(item.opening_qty)} ${escapeHtml(item.unit)}.</div>`
      : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Qty</th>
                <th>Site / Note</th>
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
                        ${m.movement_type === 'stock_in' ? 'Stock In (آیا)' : 'Stock Out (استعمال)'}
                      </span>
                    </td>
                    <td class="cell-main">${formatNumber(m.quantity)} ${escapeHtml(item.unit)}</td>
                    <td>
                      ${m.site_name ? `<div>Site: <strong>${escapeHtml(m.site_name)}</strong></div>` : ''}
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
