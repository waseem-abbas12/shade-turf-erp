const { getDb } = require('../config/db');
const {
  isValidVertical,
  parseJsonSafe,
  serializeCustomData,
  triggerInstantSaveBackup,
  asyncHandler,
  createHttpError,
} = require('./helpers');

const VALID_CONTACT_STATUS = ['contacted', 'not_contacted'];
const VALID_VISIT_STATUS = ['pending_visit', 'visited'];
const VALID_OUTCOME = ['ok', 'not_ok', 'follow_up'];

function formatLeadRow(row) {
  if (!row) return null;
  return {
    ...row,
    custom_data: parseJsonSafe(row.custom_data_json, {}),
  };
}

const listLeadsVisits = asyncHandler(async (req, res) => {
  const { vertical = 'all', contact_status, visit_status, outcome, search } = req.query;
  if (!isValidVertical(vertical, true)) {
    throw createHttpError(400, 'Invalid vertical parameter.');
  }

  const conditions = [];
  const params = [];

  if (vertical !== 'all') {
    conditions.push('lv.vertical_code = ?');
    params.push(vertical);
  }
  if (contact_status && contact_status !== 'all') {
    conditions.push('lv.contact_status = ?');
    params.push(contact_status);
  }
  if (visit_status && visit_status !== 'all') {
    conditions.push('lv.visit_status = ?');
    params.push(visit_status);
  }
  if (outcome && outcome !== 'all') {
    conditions.push('lv.outcome = ?');
    params.push(outcome);
  }
  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push('(lv.contact_name LIKE ? OR lv.phone_number LIKE ? OR lv.location_area LIKE ? OR lv.notes LIKE ?)');
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const db = getDb();
  const rows = db.prepare(`
    SELECT lv.*, e.full_name AS assigned_employee_name
    FROM leads_visits lv
    LEFT JOIN employees e ON e.id = lv.assigned_employee_id
    ${whereClause}
    ORDER BY lv.updated_at DESC, lv.id DESC
  `).all(...params);

  res.json(rows.map(formatLeadRow));
});

const createLeadVisit = asyncHandler(async (req, res) => {
  const {
    vertical_code = 'tensile_shades',
    contact_name,
    phone_number,
    location_area = '',
    contact_status = 'not_contacted',
    last_contacted_at = null,
    visit_status = 'pending_visit',
    visit_scheduled_date = null,
    visited_at = null,
    outcome = 'follow_up',
    assigned_employee_id = null,
    notes = '',
    custom_data = {},
  } = req.body;

  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'vertical_code must be tensile_shades or landscaping.');
  }
  if (!contact_name || !String(contact_name).trim()) {
    throw createHttpError(400, 'contact_name is required.');
  }
  if (!phone_number || !String(phone_number).trim()) {
    throw createHttpError(400, 'phone_number is required.');
  }
  if (!VALID_CONTACT_STATUS.includes(contact_status)) {
    throw createHttpError(400, 'Invalid contact_status.');
  }
  if (!VALID_VISIT_STATUS.includes(visit_status)) {
    throw createHttpError(400, 'Invalid visit_status.');
  }
  if (!VALID_OUTCOME.includes(outcome)) {
    throw createHttpError(400, 'Invalid outcome.');
  }

  const finalContactedAt =
    last_contacted_at || (contact_status === 'contacted' ? new Date().toISOString() : null);
  const finalVisitedAt =
    visited_at || (visit_status === 'visited' ? new Date().toISOString() : null);

  const db = getDb();
  const empId = assigned_employee_id ? Number(assigned_employee_id) : null;
  if (empId) {
    const emp = db.prepare('SELECT id FROM employees WHERE id = ?').get(empId);
    if (!emp) throw createHttpError(400, 'Assigned employee not found.');
  }

  const result = db.prepare(`
    INSERT INTO leads_visits (
      vertical_code, contact_name, phone_number, location_area,
      contact_status, last_contacted_at, visit_status, visit_scheduled_date,
      visited_at, outcome, assigned_employee_id, notes, custom_data_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    vertical_code,
    String(contact_name).trim(),
    String(phone_number).trim(),
    String(location_area || '').trim(),
    contact_status,
    finalContactedAt,
    visit_status,
    visit_scheduled_date || null,
    finalVisitedAt,
    outcome,
    empId,
    String(notes || ''),
    serializeCustomData(custom_data)
  );

  const created = db.prepare(`
    SELECT lv.*, e.full_name AS assigned_employee_name
    FROM leads_visits lv
    LEFT JOIN employees e ON e.id = lv.assigned_employee_id
    WHERE lv.id = ?
  `).get(result.lastInsertRowid);

  const backup = await triggerInstantSaveBackup(`create_lead_visit:${created.id}`);
  res.status(201).json({ item: formatLeadRow(created), backup });
});

const updateLeadVisit = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM leads_visits WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Lead/Visit record not found.');
  }

  const body = req.body || {};
  const vertical_code = body.vertical_code ?? existing.vertical_code;
  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }

  const contact_status = body.contact_status ?? existing.contact_status;
  if (!VALID_CONTACT_STATUS.includes(contact_status)) {
    throw createHttpError(400, 'Invalid contact_status.');
  }

  const visit_status = body.visit_status ?? existing.visit_status;
  if (!VALID_VISIT_STATUS.includes(visit_status)) {
    throw createHttpError(400, 'Invalid visit_status.');
  }

  const outcome = body.outcome ?? existing.outcome;
  if (!VALID_OUTCOME.includes(outcome)) {
    throw createHttpError(400, 'Invalid outcome.');
  }

  const contact_name = body.contact_name !== undefined ? String(body.contact_name).trim() : existing.contact_name;
  const phone_number = body.phone_number !== undefined ? String(body.phone_number).trim() : existing.phone_number;
  if (!contact_name || !phone_number) {
    throw createHttpError(400, 'contact_name and phone_number cannot be empty.');
  }

  let last_contacted_at = body.last_contacted_at !== undefined ? body.last_contacted_at : existing.last_contacted_at;
  if (contact_status === 'contacted' && !last_contacted_at) {
    last_contacted_at = new Date().toISOString();
  }

  let visited_at = body.visited_at !== undefined ? body.visited_at : existing.visited_at;
  if (visit_status === 'visited' && !visited_at) {
    visited_at = new Date().toISOString();
  }

  const assigned_employee_id =
    body.assigned_employee_id !== undefined
      ? (body.assigned_employee_id ? Number(body.assigned_employee_id) : null)
      : existing.assigned_employee_id;

  if (assigned_employee_id) {
    const emp = db.prepare('SELECT id FROM employees WHERE id = ?').get(assigned_employee_id);
    if (!emp) throw createHttpError(400, 'Assigned employee not found.');
  }

  const customDataJson =
    body.custom_data !== undefined
      ? serializeCustomData(body.custom_data)
      : existing.custom_data_json;

  db.prepare(`
    UPDATE leads_visits SET
      vertical_code = ?,
      contact_name = ?,
      phone_number = ?,
      location_area = ?,
      contact_status = ?,
      last_contacted_at = ?,
      visit_status = ?,
      visit_scheduled_date = ?,
      visited_at = ?,
      outcome = ?,
      assigned_employee_id = ?,
      notes = ?,
      custom_data_json = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    vertical_code,
    contact_name,
    phone_number,
    body.location_area !== undefined ? String(body.location_area || '') : existing.location_area,
    contact_status,
    last_contacted_at,
    visit_status,
    body.visit_scheduled_date !== undefined ? (body.visit_scheduled_date || null) : existing.visit_scheduled_date,
    visited_at,
    outcome,
    assigned_employee_id,
    body.notes !== undefined ? String(body.notes || '') : existing.notes,
    customDataJson,
    id
  );

  const updated = db.prepare(`
    SELECT lv.*, e.full_name AS assigned_employee_name
    FROM leads_visits lv
    LEFT JOIN employees e ON e.id = lv.assigned_employee_id
    WHERE lv.id = ?
  `).get(id);

  const backup = await triggerInstantSaveBackup(`update_lead_visit:${id}`);
  res.json({ item: formatLeadRow(updated), backup });
});

const deleteLeadVisit = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM leads_visits WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Lead/Visit record not found.');
  }
  db.prepare('DELETE FROM leads_visits WHERE id = ?').run(id);
  const backup = await triggerInstantSaveBackup(`delete_lead_visit:${id}`);
  res.json({ deletedId: id, backup });
});

module.exports = {
  listLeadsVisits,
  createLeadVisit,
  updateLeadVisit,
  deleteLeadVisit,
};
