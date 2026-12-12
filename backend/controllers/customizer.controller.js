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

const VALID_ENTITIES = ['leads_visits', 'work_sites', 'inventory_items', 'account_entries', 'employees'];
const VALID_FIELD_TYPES = ['text', 'number', 'currency', 'date', 'select', 'checkbox', 'textarea'];

function formatField(row) {
  return {
    ...row,
    options: parseJsonSafe(row.options_json, []),
    is_required: Boolean(row.is_required),
  };
}

function formatModule(row) {
  return {
    ...row,
    checklist_template: parseJsonSafe(row.checklist_template_json, []),
    is_active: Boolean(row.is_active),
  };
}

function formatModuleRecord(row) {
  return {
    ...row,
    checklist_state: parseJsonSafe(row.checklist_state_json, []),
    record_data: parseJsonSafe(row.record_data_json, {}),
  };
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const getSchema = asyncHandler(async (_req, res) => {
  const db = getDb();
  const fields = db.prepare('SELECT * FROM custom_fields ORDER BY target_entity, sort_order, id').all().map(formatField);
  const statuses = db.prepare('SELECT * FROM custom_statuses ORDER BY target_entity, sort_order, id').all();
  const modules = db.prepare('SELECT * FROM custom_modules ORDER BY id ASC').all().map(formatModule);

  res.json({ fields, statuses, modules });
});

const createField = asyncHandler(async (req, res) => {
  const {
    target_entity,
    vertical_code = 'all',
    field_key,
    field_label,
    field_type = 'text',
    options = [],
    is_required = false,
    sort_order = 0,
  } = req.body;

  if (!VALID_ENTITIES.includes(target_entity)) {
    throw createHttpError(400, `target_entity must be one of: ${VALID_ENTITIES.join(', ')}`);
  }
  if (!isValidVertical(vertical_code, true)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }
  if (!field_label || !String(field_label).trim()) {
    throw createHttpError(400, 'field_label is required.');
  }
  if (!VALID_FIELD_TYPES.includes(field_type)) {
    throw createHttpError(400, `field_type must be one of: ${VALID_FIELD_TYPES.join(', ')}`);
  }

  const normalizedKey = (field_key ? String(field_key) : slugify(field_label)).replace(/-/g, '_');
  if (!normalizedKey) {
    throw createHttpError(400, 'Could not derive a valid field_key.');
  }

  const optionsArr = Array.isArray(options)
    ? options.map((o) => String(o).trim()).filter(Boolean)
    : String(options || '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

  const db = getDb();
  try {
    const resInsert = db.prepare(`
      INSERT INTO custom_fields (
        target_entity, vertical_code, field_key, field_label, field_type, options_json, is_required, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      target_entity,
      vertical_code,
      normalizedKey,
      String(field_label).trim(),
      field_type,
      JSON.stringify(optionsArr),
      is_required ? 1 : 0,
      Math.round(toNumber(sort_order, 0))
    );

    const created = db.prepare('SELECT * FROM custom_fields WHERE id = ?').get(resInsert.lastInsertRowid);
    const backup = await triggerInstantSaveBackup(`create_custom_field:${normalizedKey}`);
    res.status(201).json({ item: formatField(created), backup });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      throw createHttpError(409, `Custom field "${normalizedKey}" already exists on ${target_entity}.`);
    }
    throw err;
  }
});

const deleteField = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM custom_fields WHERE id = ?').get(id);
  if (!existing) throw createHttpError(404, 'Custom field not found.');
  db.prepare('DELETE FROM custom_fields WHERE id = ?').run(id);
  const backup = await triggerInstantSaveBackup(`delete_custom_field:${id}`);
  res.json({ deletedId: id, backup });
});

const createStatus = asyncHandler(async (req, res) => {
  const { target_entity, status_key, status_label, color_token = 'primary', sort_order = 0 } = req.body;
  if (!VALID_ENTITIES.includes(target_entity)) {
    throw createHttpError(400, `target_entity must be one of: ${VALID_ENTITIES.join(', ')}`);
  }
  if (!status_label || !String(status_label).trim()) {
    throw createHttpError(400, 'status_label is required.');
  }

  const normalizedKey = (status_key ? String(status_key) : slugify(status_label)).replace(/-/g, '_');
  if (!normalizedKey) {
    throw createHttpError(400, 'Invalid status_key.');
  }

  const db = getDb();
  const resInsert = db.prepare(`
    INSERT INTO custom_statuses (target_entity, status_key, status_label, color_token, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    target_entity,
    normalizedKey,
    String(status_label).trim(),
    color_token === 'secondary' ? 'secondary' : 'primary',
    Math.round(toNumber(sort_order, 0))
  );

  const created = db.prepare('SELECT * FROM custom_statuses WHERE id = ?').get(resInsert.lastInsertRowid);
  const backup = await triggerInstantSaveBackup(`create_custom_status:${normalizedKey}`);
  res.status(201).json({ item: created, backup });
});

const deleteStatus = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM custom_statuses WHERE id = ?').get(id);
  if (!existing) throw createHttpError(404, 'Custom status not found.');
  db.prepare('DELETE FROM custom_statuses WHERE id = ?').run(id);
  const backup = await triggerInstantSaveBackup(`delete_custom_status:${id}`);
  res.json({ deletedId: id, backup });
});

const createModule = asyncHandler(async (req, res) => {
  const {
    module_name,
    module_slug,
    vertical_code = 'all',
    description = '',
    checklist_template = [],
    is_active = true,
  } = req.body;

  if (!module_name || !String(module_name).trim()) {
    throw createHttpError(400, 'module_name is required.');
  }
  if (!isValidVertical(vertical_code, true)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }

  const slug = slugify(module_slug || module_name);
  if (!slug) {
    throw createHttpError(400, 'Could not derive a valid module_slug.');
  }

  const checklist = Array.isArray(checklist_template)
    ? checklist_template.map((x) => String(x).trim()).filter(Boolean)
    : String(checklist_template || '')
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean);

  const db = getDb();
  try {
    const resInsert = db.prepare(`
      INSERT INTO custom_modules (module_slug, module_name, vertical_code, description, checklist_template_json, is_active)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      slug,
      String(module_name).trim(),
      vertical_code,
      String(description || ''),
      JSON.stringify(checklist),
      is_active ? 1 : 0
    );

    const created = db.prepare('SELECT * FROM custom_modules WHERE id = ?').get(resInsert.lastInsertRowid);
    const backup = await triggerInstantSaveBackup(`create_custom_module:${slug}`);
    res.status(201).json({ item: formatModule(created), backup });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      throw createHttpError(409, `Custom module "${slug}" already exists.`);
    }
    throw err;
  }
});

const updateModule = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const db = getDb();
  const existing = db.prepare('SELECT * FROM custom_modules WHERE module_slug = ?').get(slug);
  if (!existing) throw createHttpError(404, 'Custom module not found.');

  const body = req.body || {};
  const vertical_code = body.vertical_code ?? existing.vertical_code;
  if (!isValidVertical(vertical_code, true)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }

  const checklistJson =
    body.checklist_template !== undefined
      ? JSON.stringify(
          Array.isArray(body.checklist_template)
            ? body.checklist_template.map((x) => String(x).trim()).filter(Boolean)
            : String(body.checklist_template || '')
                .split('\n')
                .map((x) => x.trim())
                .filter(Boolean)
        )
      : existing.checklist_template_json;

  db.prepare(`
    UPDATE custom_modules SET
      module_name = ?,
      vertical_code = ?,
      description = ?,
      checklist_template_json = ?,
      is_active = ?
    WHERE module_slug = ?
  `).run(
    body.module_name !== undefined ? String(body.module_name).trim() : existing.module_name,
    vertical_code,
    body.description !== undefined ? String(body.description || '') : existing.description,
    checklistJson,
    body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active,
    slug
  );

  const updated = db.prepare('SELECT * FROM custom_modules WHERE module_slug = ?').get(slug);
  const backup = await triggerInstantSaveBackup(`update_custom_module:${slug}`);
  res.json({ item: formatModule(updated), backup });
});

const deleteModule = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const db = getDb();
  const existing = db.prepare('SELECT id FROM custom_modules WHERE module_slug = ?').get(slug);
  if (!existing) throw createHttpError(404, 'Custom module not found.');
  db.prepare('DELETE FROM custom_modules WHERE module_slug = ?').run(slug);
  const backup = await triggerInstantSaveBackup(`delete_custom_module:${slug}`);
  res.json({ deletedSlug: slug, backup });
});

const listModuleRecords = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const { vertical = 'all' } = req.query;
  if (!isValidVertical(vertical, true)) {
    throw createHttpError(400, 'Invalid vertical parameter.');
  }

  const db = getDb();
  const mod = db.prepare('SELECT * FROM custom_modules WHERE module_slug = ?').get(slug);
  if (!mod) throw createHttpError(404, 'Custom module not found.');

  const rows =
    vertical === 'all'
      ? db.prepare('SELECT * FROM custom_module_records WHERE module_slug = ? ORDER BY updated_at DESC, id DESC').all(slug)
      : db
          .prepare('SELECT * FROM custom_module_records WHERE module_slug = ? AND vertical_code = ? ORDER BY updated_at DESC, id DESC')
          .all(slug, vertical);

  res.json(rows.map(formatModuleRecord));
});

const createModuleRecord = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const db = getDb();
  const mod = db.prepare('SELECT * FROM custom_modules WHERE module_slug = ?').get(slug);
  if (!mod) throw createHttpError(404, 'Custom module not found.');

  const {
    vertical_code = 'tensile_shades',
    title,
    status_label = 'Active',
    checklist_state = null,
    record_data = {},
  } = req.body;

  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }
  if (!title || !String(title).trim()) {
    throw createHttpError(400, 'title is required.');
  }

  const templateItems = parseJsonSafe(mod.checklist_template_json, []);
  const finalChecklist = Array.isArray(checklist_state)
    ? checklist_state
    : templateItems.map((label) => ({ label, done: false }));

  const resInsert = db.prepare(`
    INSERT INTO custom_module_records (
      module_slug, vertical_code, title, status_label, checklist_state_json, record_data_json
    ) VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    slug,
    vertical_code,
    String(title).trim(),
    String(status_label || 'Active').trim(),
    JSON.stringify(finalChecklist),
    serializeCustomData(record_data)
  );

  const created = db.prepare('SELECT * FROM custom_module_records WHERE id = ?').get(resInsert.lastInsertRowid);
  const backup = await triggerInstantSaveBackup(`create_custom_record:${slug}:${created.id}`);
  res.status(201).json({ item: formatModuleRecord(created), backup });
});

const updateModuleRecord = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const id = Number(req.params.id);
  const db = getDb();

  const existing = db.prepare('SELECT * FROM custom_module_records WHERE id = ? AND module_slug = ?').get(id, slug);
  if (!existing) throw createHttpError(404, 'Custom module record not found.');

  const body = req.body || {};
  const vertical_code = body.vertical_code ?? existing.vertical_code;
  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }

  const title = body.title !== undefined ? String(body.title).trim() : existing.title;
  if (!title) throw createHttpError(400, 'title cannot be empty.');

  const checklistJson =
    body.checklist_state !== undefined
      ? JSON.stringify(Array.isArray(body.checklist_state) ? body.checklist_state : [])
      : existing.checklist_state_json;

  const recordDataJson =
    body.record_data !== undefined
      ? serializeCustomData(body.record_data)
      : existing.record_data_json;

  db.prepare(`
    UPDATE custom_module_records SET
      vertical_code = ?,
      title = ?,
      status_label = ?,
      checklist_state_json = ?,
      record_data_json = ?,
      updated_at = datetime('now')
    WHERE id = ? AND module_slug = ?
  `).run(
    vertical_code,
    title,
    body.status_label !== undefined ? String(body.status_label).trim() : existing.status_label,
    checklistJson,
    recordDataJson,
    id,
    slug
  );

  const updated = db.prepare('SELECT * FROM custom_module_records WHERE id = ?').get(id);
  const backup = await triggerInstantSaveBackup(`update_custom_record:${slug}:${id}`);
  res.json({ item: formatModuleRecord(updated), backup });
});

const deleteModuleRecord = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM custom_module_records WHERE id = ? AND module_slug = ?').get(id, slug);
  if (!existing) throw createHttpError(404, 'Custom module record not found.');

  db.prepare('DELETE FROM custom_module_records WHERE id = ? AND module_slug = ?').run(id, slug);
  const backup = await triggerInstantSaveBackup(`delete_custom_record:${slug}:${id}`);
  res.json({ deletedId: id, backup });
});

module.exports = {
  getSchema,
  createField,
  deleteField,
  createStatus,
  deleteStatus,
  createModule,
  updateModule,
  deleteModule,
  listModuleRecords,
  createModuleRecord,
  updateModuleRecord,
  deleteModuleRecord,
};
