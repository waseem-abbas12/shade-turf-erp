const { getDb } = require('../config/db');
const {
  isValidVertical,
  parseJsonSafe,
  serializeCustomData,
  toNumber,
  triggerInstantSaveBackup,
  asyncHandler,
  createHttpError,
} = require('./helpers');

function formatItemRow(row, movements = []) {
  if (!row) return null;
  const isLowStock = Number(row.available_qty) <= Number(row.reorder_level);
  const totalIn = movements
    .filter((m) => m.movement_type === 'stock_in')
    .reduce((acc, m) => acc + Number(m.quantity), 0);
  const totalOut = movements
    .filter((m) => m.movement_type === 'stock_out')
    .reduce((acc, m) => acc + Number(m.quantity), 0);

  return {
    ...row,
    is_low_stock: isLowStock,
    stock_value: Number(row.available_qty) * Number(row.unit_cost),
    total_stock_in: totalIn,
    total_stock_out: totalOut,
    custom_data: parseJsonSafe(row.custom_data_json, {}),
    movements,
  };
}

const listInventory = asyncHandler(async (req, res) => {
  const { vertical = 'all', low_stock, search } = req.query;
  if (!isValidVertical(vertical, true)) {
    throw createHttpError(400, 'Invalid vertical parameter.');
  }

  const conditions = [];
  const params = [];

  if (vertical !== 'all') {
    conditions.push('vertical_code = ?');
    params.push(vertical);
  }
  if (low_stock === 'true' || low_stock === '1') {
    conditions.push('available_qty <= reorder_level');
  }
  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push('(item_name LIKE ? OR sku LIKE ? OR category LIKE ?)');
    params.push(q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const db = getDb();
  const items = db.prepare(`
    SELECT * FROM inventory_items
    ${whereClause}
    ORDER BY (available_qty <= reorder_level) DESC, updated_at DESC, id DESC
  `).all(...params);

  const movements = db.prepare(`
    SELECT sm.*, ws.site_name
    FROM stock_movements sm
    LEFT JOIN work_sites ws ON ws.id = sm.site_id
    ORDER BY sm.movement_date DESC, sm.id DESC
  `).all();

  const movementMap = new Map();
  for (const m of movements) {
    if (!movementMap.has(m.inventory_item_id)) {
      movementMap.set(m.inventory_item_id, []);
    }
    movementMap.get(m.inventory_item_id).push(m);
  }

  res.json(items.map((item) => formatItemRow(item, movementMap.get(item.id) || [])));
});

const createInventoryItem = asyncHandler(async (req, res) => {
  const {
    vertical_code = 'tensile_shades',
    item_name,
    sku = '',
    category = '',
    unit = 'unit',
    opening_qty = 0,
    reorder_level = 0,
    unit_cost = 0,
    custom_data = {},
  } = req.body;

  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }
  if (!item_name || !String(item_name).trim()) {
    throw createHttpError(400, 'item_name is required.');
  }

  const opening = Math.max(0, toNumber(opening_qty, 0));
  const reorder = Math.max(0, toNumber(reorder_level, 0));
  const cost = Math.max(0, toNumber(unit_cost, 0));

  const db = getDb();
  const result = db.prepare(`
    INSERT INTO inventory_items (
      vertical_code, item_name, sku, category, unit,
      opening_qty, available_qty, reorder_level, unit_cost, custom_data_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    vertical_code,
    String(item_name).trim(),
    String(sku || '').trim(),
    String(category || '').trim(),
    String(unit || 'unit').trim(),
    opening,
    opening,
    reorder,
    cost,
    serializeCustomData(custom_data)
  );

  const created = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(result.lastInsertRowid);
  const backup = await triggerInstantSaveBackup(`create_inventory_item:${created.id}`);
  res.status(201).json({ item: formatItemRow(created, []), backup });
});

const updateInventoryItem = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Inventory item not found.');
  }

  const body = req.body || {};
  const vertical_code = body.vertical_code ?? existing.vertical_code;
  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }

  const item_name = body.item_name !== undefined ? String(body.item_name).trim() : existing.item_name;
  if (!item_name) {
    throw createHttpError(400, 'item_name cannot be empty.');
  }

  const opening_qty = body.opening_qty !== undefined ? Math.max(0, toNumber(body.opening_qty, existing.opening_qty)) : existing.opening_qty;
  const reorder_level = body.reorder_level !== undefined ? Math.max(0, toNumber(body.reorder_level, existing.reorder_level)) : existing.reorder_level;
  const unit_cost = body.unit_cost !== undefined ? Math.max(0, toNumber(body.unit_cost, existing.unit_cost)) : existing.unit_cost;

  const customDataJson =
    body.custom_data !== undefined
      ? serializeCustomData(body.custom_data)
      : existing.custom_data_json;

  // Recompute available_qty atomically from opening_qty + movements
  const updateTx = db.transaction(() => {
    const sums = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN movement_type = 'stock_in' THEN quantity ELSE 0 END), 0) AS total_in,
        COALESCE(SUM(CASE WHEN movement_type = 'stock_out' THEN quantity ELSE 0 END), 0) AS total_out
      FROM stock_movements
      WHERE inventory_item_id = ?
    `).get(id);

    const recalculatedAvailable = opening_qty + sums.total_in - sums.total_out;
    if (recalculatedAvailable < 0) {
      throw createHttpError(400, 'Opening quantity reduction would make available stock negative.');
    }

    db.prepare(`
      UPDATE inventory_items SET
        vertical_code = ?,
        item_name = ?,
        sku = ?,
        category = ?,
        unit = ?,
        opening_qty = ?,
        available_qty = ?,
        reorder_level = ?,
        unit_cost = ?,
        custom_data_json = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      vertical_code,
      item_name,
      body.sku !== undefined ? String(body.sku || '').trim() : existing.sku,
      body.category !== undefined ? String(body.category || '').trim() : existing.category,
      body.unit !== undefined ? String(body.unit || 'unit').trim() : existing.unit,
      opening_qty,
      recalculatedAvailable,
      reorder_level,
      unit_cost,
      customDataJson,
      id
    );
  });

  updateTx();

  const updated = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  const movements = db.prepare(`
    SELECT sm.*, ws.site_name
    FROM stock_movements sm
    LEFT JOIN work_sites ws ON ws.id = sm.site_id
    WHERE sm.inventory_item_id = ?
    ORDER BY sm.movement_date DESC, sm.id DESC
  `).all(id);

  const backup = await triggerInstantSaveBackup(`update_inventory_item:${id}`);
  res.json({ item: formatItemRow(updated, movements), backup });
});

const deleteInventoryItem = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM inventory_items WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Inventory item not found.');
  }
  db.prepare('DELETE FROM inventory_items WHERE id = ?').run(id);
  const backup = await triggerInstantSaveBackup(`delete_inventory_item:${id}`);
  res.json({ deletedId: id, backup });
});

const addStockMovement = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const {
    movement_type,
    quantity,
    unit_cost = null,
    reference_note = '',
    site_id = null,
    movement_date = null,
  } = req.body;

  if (!['stock_in', 'stock_out'].includes(movement_type)) {
    throw createHttpError(400, 'movement_type must be stock_in or stock_out.');
  }
  const qty = toNumber(quantity, 0);
  if (qty <= 0) {
    throw createHttpError(400, 'quantity must be greater than 0.');
  }

  const db = getDb();
  const siteIdNum = site_id ? Number(site_id) : null;
  if (siteIdNum) {
    const site = db.prepare('SELECT id FROM work_sites WHERE id = ?').get(siteIdNum);
    if (!site) throw createHttpError(400, 'Referenced site_id not found.');
  }

  const movementTx = db.transaction(() => {
    const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
    if (!item) {
      throw createHttpError(404, 'Inventory item not found.');
    }

    if (movement_type === 'stock_out' && item.available_qty < qty) {
      throw createHttpError(
        400,
        `Insufficient stock for "${item.item_name}". Available: ${item.available_qty} ${item.unit}, requested out: ${qty}.`
      );
    }

    const effectiveDate = movement_date || new Date().toISOString().slice(0, 10);
    const effectiveCost = unit_cost !== null && unit_cost !== '' ? toNumber(unit_cost, item.unit_cost) : item.unit_cost;

    const insertRes = db.prepare(`
      INSERT INTO stock_movements (
        inventory_item_id, movement_type, quantity, unit_cost, reference_note, site_id, movement_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, movement_type, qty, effectiveCost, String(reference_note || ''), siteIdNum, effectiveDate);

    // Atomic stock recalculation from opening_qty + all movements
    const sums = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN movement_type = 'stock_in' THEN quantity ELSE 0 END), 0) AS total_in,
        COALESCE(SUM(CASE WHEN movement_type = 'stock_out' THEN quantity ELSE 0 END), 0) AS total_out
      FROM stock_movements
      WHERE inventory_item_id = ?
    `).get(id);

    const newAvailable = Number(item.opening_qty) + Number(sums.total_in) - Number(sums.total_out);
    db.prepare(`
      UPDATE inventory_items
      SET available_qty = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(newAvailable, id);

    return insertRes.lastInsertRowid;
  });

  const movementId = movementTx();
  const updatedItem = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  const movements = db.prepare(`
    SELECT sm.*, ws.site_name
    FROM stock_movements sm
    LEFT JOIN work_sites ws ON ws.id = sm.site_id
    WHERE sm.inventory_item_id = ?
    ORDER BY sm.movement_date DESC, sm.id DESC
  `).all(id);

  const backup = await triggerInstantSaveBackup(`stock_movement:${movement_type}:item:${id}`);
  res.status(201).json({
    movementId,
    item: formatItemRow(updatedItem, movements),
    backup,
  });
});

module.exports = {
  listInventory,
  createInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
  addStockMovement,
};
