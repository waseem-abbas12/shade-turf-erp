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

const VALID_WORK_STATUS = ['planned', 'in_progress', 'on_hold', 'completed'];

function formatSiteRow(row) {
  if (!row) return null;
  return {
    ...row,
    custom_data: parseJsonSafe(row.custom_data_json, {}),
  };
}

const listSites = asyncHandler(async (req, res) => {
  const { vertical = 'all', work_status, search } = req.query;
  if (!isValidVertical(vertical, true)) {
    throw createHttpError(400, 'Invalid vertical parameter.');
  }

  const conditions = [];
  const params = [];

  if (vertical !== 'all') {
    conditions.push('ws.vertical_code = ?');
    params.push(vertical);
  }
  if (work_status && work_status !== 'all') {
    conditions.push('ws.work_status = ?');
    params.push(work_status);
  }
  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push('(ws.site_name LIKE ? OR ws.location_address LIKE ? OR ws.client_name LIKE ? OR ws.notes LIKE ?)');
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const db = getDb();
  const rows = db.prepare(`
    SELECT ws.*, lv.contact_name AS lead_contact_name
    FROM work_sites ws
    LEFT JOIN leads_visits lv ON lv.id = ws.lead_visit_id
    ${whereClause}
    ORDER BY ws.updated_at DESC, ws.id DESC
  `).all(...params);

  res.json(rows.map(formatSiteRow));
});

const createSite = asyncHandler(async (req, res) => {
  const {
    vertical_code = 'tensile_shades',
    site_name,
    location_address,
    client_name = '',
    work_status = 'in_progress',
    progress_percent = 0,
    lead_visit_id = null,
    notes = '',
    custom_data = {},
  } = req.body;

  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }
  if (!site_name || !String(site_name).trim()) {
    throw createHttpError(400, 'site_name is required.');
  }
  if (!location_address || !String(location_address).trim()) {
    throw createHttpError(400, 'location_address is required.');
  }
  if (!VALID_WORK_STATUS.includes(work_status)) {
    throw createHttpError(400, 'Invalid work_status.');
  }

  const progress = Math.max(0, Math.min(100, Math.round(toNumber(progress_percent, 0))));
  const db = getDb();

  const leadId = lead_visit_id ? Number(lead_visit_id) : null;
  if (leadId) {
    const lead = db.prepare('SELECT id FROM leads_visits WHERE id = ?').get(leadId);
    if (!lead) throw createHttpError(400, 'Linked lead_visit_id not found.');
  }

  const result = db.prepare(`
    INSERT INTO work_sites (
      vertical_code, site_name, location_address, client_name,
      work_status, progress_percent, lead_visit_id, notes, custom_data_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    vertical_code,
    String(site_name).trim(),
    String(location_address).trim(),
    String(client_name || '').trim(),
    work_status,
    progress,
    leadId,
    String(notes || ''),
    serializeCustomData(custom_data)
  );

  const created = db.prepare(`
    SELECT ws.*, lv.contact_name AS lead_contact_name
    FROM work_sites ws
    LEFT JOIN leads_visits lv ON lv.id = ws.lead_visit_id
    WHERE ws.id = ?
  `).get(result.lastInsertRowid);

  const backup = await triggerInstantSaveBackup(`create_site:${created.id}`);
  res.status(201).json({ item: formatSiteRow(created), backup });
});

const updateSite = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM work_sites WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Work site not found.');
  }

  const body = req.body || {};
  const vertical_code = body.vertical_code ?? existing.vertical_code;
  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }

  const work_status = body.work_status ?? existing.work_status;
  if (!VALID_WORK_STATUS.includes(work_status)) {
    throw createHttpError(400, 'Invalid work_status.');
  }

  const site_name = body.site_name !== undefined ? String(body.site_name).trim() : existing.site_name;
  const location_address =
    body.location_address !== undefined ? String(body.location_address).trim() : existing.location_address;
  if (!site_name || !location_address) {
    throw createHttpError(400, 'site_name and location_address cannot be empty.');
  }

  let progress_percent =
    body.progress_percent !== undefined
      ? Math.max(0, Math.min(100, Math.round(toNumber(body.progress_percent, existing.progress_percent))))
      : existing.progress_percent;
  if (work_status === 'completed' && body.progress_percent === undefined) {
    progress_percent = 100;
  }

  const lead_visit_id =
    body.lead_visit_id !== undefined
      ? (body.lead_visit_id ? Number(body.lead_visit_id) : null)
      : existing.lead_visit_id;

  const customDataJson =
    body.custom_data !== undefined
      ? serializeCustomData(body.custom_data)
      : existing.custom_data_json;

  db.prepare(`
    UPDATE work_sites SET
      vertical_code = ?,
      site_name = ?,
      location_address = ?,
      client_name = ?,
      work_status = ?,
      progress_percent = ?,
      lead_visit_id = ?,
      notes = ?,
      custom_data_json = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    vertical_code,
    site_name,
    location_address,
    body.client_name !== undefined ? String(body.client_name || '') : existing.client_name,
    work_status,
    progress_percent,
    lead_visit_id,
    body.notes !== undefined ? String(body.notes || '') : existing.notes,
    customDataJson,
    id
  );

  const updated = db.prepare(`
    SELECT ws.*, lv.contact_name AS lead_contact_name
    FROM work_sites ws
    LEFT JOIN leads_visits lv ON lv.id = ws.lead_visit_id
    WHERE ws.id = ?
  `).get(id);

  const backup = await triggerInstantSaveBackup(`update_site:${id}`);
  res.json({ item: formatSiteRow(updated), backup });
});

const deleteSite = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM work_sites WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Work site not found.');
  }
  db.prepare('DELETE FROM work_sites WHERE id = ?').run(id);
  const backup = await triggerInstantSaveBackup(`delete_site:${id}`);
  res.json({ deletedId: id, backup });
});

module.exports = {
  listSites,
  createSite,
  updateSite,
  deleteSite,
};
