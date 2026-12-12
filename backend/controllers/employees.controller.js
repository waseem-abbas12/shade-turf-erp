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

function formatEmployeeRow(row, ledger = [], assignedCount = 0) {
  if (!row) return null;
  const totalAccrued = ledger
    .filter((l) => l.entry_kind === 'salary_accrual' || l.entry_kind === 'adjustment')
    .reduce((acc, l) => acc + Number(l.amount), 0);

  return {
    ...row,
    total_accrued: totalAccrued,
    assigned_leads_count: assignedCount,
    custom_data: parseJsonSafe(row.custom_data_json, {}),
    ledger,
  };
}

function recalculateEmployeeTotals(db, employeeId) {
  const sums = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN entry_kind IN ('salary_accrual', 'adjustment') THEN amount ELSE 0 END), 0) AS total_accrued,
      COALESCE(SUM(CASE WHEN entry_kind = 'money_taken' THEN amount ELSE 0 END), 0) AS total_taken,
      COALESCE(SUM(CASE WHEN entry_kind = 'money_given' THEN amount ELSE 0 END), 0) AS total_given
    FROM employee_ledger
    WHERE employee_id = ?
  `).get(employeeId);

  const totalTaken = Number(sums.total_taken);
  const totalGiven = Number(sums.total_given);
  const totalAccrued = Number(sums.total_accrued);
  const currentBalance = totalAccrued - totalTaken - totalGiven;

  db.prepare(`
    UPDATE employees
    SET total_taken = ?, total_given = ?, current_balance = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(totalTaken, totalGiven, currentBalance, employeeId);
}

const listEmployees = asyncHandler(async (req, res) => {
  const { vertical = 'all', active_status = 'all', search } = req.query;
  if (!isValidVertical(vertical, true)) {
    throw createHttpError(400, 'Invalid vertical parameter.');
  }

  const conditions = [];
  const params = [];

  if (vertical !== 'all') {
    conditions.push('vertical_code = ?');
    params.push(vertical);
  }
  if (active_status !== 'all') {
    conditions.push('active_status = ?');
    params.push(active_status);
  }
  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push('(full_name LIKE ? OR phone_number LIKE ? OR role_title LIKE ? OR notes LIKE ?)');
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const db = getDb();
  const rows = db.prepare(`
    SELECT * FROM employees
    ${whereClause}
    ORDER BY (active_status = 'active') DESC, updated_at DESC, id DESC
  `).all(...params);

  const ledgerRows = db.prepare(`
    SELECT * FROM employee_ledger
    ORDER BY entry_date DESC, id DESC
  `).all();

  const leadCounts = db.prepare(`
    SELECT assigned_employee_id, COUNT(*) AS cnt
    FROM leads_visits
    WHERE assigned_employee_id IS NOT NULL
    GROUP BY assigned_employee_id
  `).all();

  const ledgerMap = new Map();
  for (const l of ledgerRows) {
    if (!ledgerMap.has(l.employee_id)) {
      ledgerMap.set(l.employee_id, []);
    }
    ledgerMap.get(l.employee_id).push(l);
  }

  const countMap = new Map();
  for (const c of leadCounts) {
    countMap.set(c.assigned_employee_id, Number(c.cnt));
  }

  res.json(
    rows.map((emp) =>
      formatEmployeeRow(emp, ledgerMap.get(emp.id) || [], countMap.get(emp.id) || 0)
    )
  );
});

const createEmployee = asyncHandler(async (req, res) => {
  const {
    vertical_code = 'tensile_shades',
    full_name,
    phone_number = '',
    role_title = '',
    monthly_salary = 0,
    active_status = 'active',
    accrue_initial_salary = false,
    notes = '',
    custom_data = {},
  } = req.body;

  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }
  if (!full_name || !String(full_name).trim()) {
    throw createHttpError(400, 'full_name is required.');
  }

  const salary = Math.max(0, toNumber(monthly_salary, 0));
  const status = active_status === 'inactive' ? 'inactive' : 'active';

  const db = getDb();
  const createTx = db.transaction(() => {
    const insertRes = db.prepare(`
      INSERT INTO employees (
        vertical_code, full_name, phone_number, role_title,
        monthly_salary, total_taken, total_given, current_balance,
        active_status, notes, custom_data_json
      ) VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?)
    `).run(
      vertical_code,
      String(full_name).trim(),
      String(phone_number || '').trim(),
      String(role_title || '').trim(),
      salary,
      status,
      String(notes || ''),
      serializeCustomData(custom_data)
    );

    const newId = insertRes.lastInsertRowid;
    if (accrue_initial_salary && salary > 0) {
      db.prepare(`
        INSERT INTO employee_ledger (employee_id, entry_kind, amount, entry_date, notes)
        VALUES (?, 'salary_accrual', ?, date('now'), 'Initial monthly salary accrued')
      `).run(newId, salary);
      recalculateEmployeeTotals(db, newId);
    }
    return newId;
  });

  const empId = createTx();
  const created = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
  const ledger = db.prepare('SELECT * FROM employee_ledger WHERE employee_id = ? ORDER BY entry_date DESC, id DESC').all(empId);

  const backup = await triggerInstantSaveBackup(`create_employee:${empId}`);
  res.status(201).json({ item: formatEmployeeRow(created, ledger, 0), backup });
});

const updateEmployee = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Employee not found.');
  }

  const body = req.body || {};
  const vertical_code = body.vertical_code ?? existing.vertical_code;
  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }

  const full_name = body.full_name !== undefined ? String(body.full_name).trim() : existing.full_name;
  if (!full_name) {
    throw createHttpError(400, 'full_name cannot be empty.');
  }

  const monthly_salary =
    body.monthly_salary !== undefined ? Math.max(0, toNumber(body.monthly_salary, existing.monthly_salary)) : existing.monthly_salary;

  const active_status =
    body.active_status !== undefined
      ? (body.active_status === 'inactive' ? 'inactive' : 'active')
      : existing.active_status;

  const customDataJson =
    body.custom_data !== undefined ? serializeCustomData(body.custom_data) : existing.custom_data_json;

  db.prepare(`
    UPDATE employees SET
      vertical_code = ?,
      full_name = ?,
      phone_number = ?,
      role_title = ?,
      monthly_salary = ?,
      active_status = ?,
      notes = ?,
      custom_data_json = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    vertical_code,
    full_name,
    body.phone_number !== undefined ? String(body.phone_number || '').trim() : existing.phone_number,
    body.role_title !== undefined ? String(body.role_title || '').trim() : existing.role_title,
    monthly_salary,
    active_status,
    body.notes !== undefined ? String(body.notes || '') : existing.notes,
    customDataJson,
    id
  );

  const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
  const ledger = db.prepare('SELECT * FROM employee_ledger WHERE employee_id = ? ORDER BY entry_date DESC, id DESC').all(id);
  const leadCount = db.prepare('SELECT COUNT(*) AS cnt FROM leads_visits WHERE assigned_employee_id = ?').get(id);

  const backup = await triggerInstantSaveBackup(`update_employee:${id}`);
  res.json({ item: formatEmployeeRow(updated, ledger, Number(leadCount?.cnt || 0)), backup });
});

const deleteEmployee = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM employees WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Employee not found.');
  }
  db.prepare('DELETE FROM employees WHERE id = ?').run(id);
  const backup = await triggerInstantSaveBackup(`delete_employee:${id}`);
  res.json({ deletedId: id, backup });
});

const addEmployeeLedgerEntry = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const { entry_kind, amount, entry_date = null, notes = '', custom_data = {} } = req.body;

  const VALID_KINDS = ['salary_accrual', 'money_taken', 'money_given', 'adjustment'];
  if (!VALID_KINDS.includes(entry_kind)) {
    throw createHttpError(400, 'entry_kind must be salary_accrual, money_taken, money_given, or adjustment.');
  }

  const amt = toNumber(amount, 0);
  if (amt <= 0) {
    throw createHttpError(400, 'amount must be greater than 0.');
  }

  const db = getDb();
  const ledgerTx = db.transaction(() => {
    const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
    if (!emp) {
      throw createHttpError(404, 'Employee not found.');
    }

    const effectiveDate = entry_date || new Date().toISOString().slice(0, 10);
    const insertRes = db.prepare(`
      INSERT INTO employee_ledger (employee_id, entry_kind, amount, entry_date, notes, custom_data_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, entry_kind, amt, effectiveDate, String(notes || ''), serializeCustomData(custom_data));

    recalculateEmployeeTotals(db, id);
    return insertRes.lastInsertRowid;
  });

  const ledgerId = ledgerTx();
  const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
  const ledger = db.prepare('SELECT * FROM employee_ledger WHERE employee_id = ? ORDER BY entry_date DESC, id DESC').all(id);
  const leadCount = db.prepare('SELECT COUNT(*) AS cnt FROM leads_visits WHERE assigned_employee_id = ?').get(id);

  const backup = await triggerInstantSaveBackup(`employee_ledger:${entry_kind}:emp:${id}`);
  res.status(201).json({
    ledgerId,
    item: formatEmployeeRow(updated, ledger, Number(leadCount?.cnt || 0)),
    backup,
  });
});

module.exports = {
  listEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  addEmployeeLedgerEntry,
};
