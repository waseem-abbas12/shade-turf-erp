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

function deriveAccountStatus(totalAmount, settledAmount) {
  if (totalAmount > 0 && settledAmount >= totalAmount) return 'settled';
  if (settledAmount > 0) return 'partial';
  return 'open';
}

function formatAccountRow(row, transactions = []) {
  if (!row) return null;
  return {
    ...row,
    custom_data: parseJsonSafe(row.custom_data_json, {}),
    transactions,
  };
}

const listAccounts = asyncHandler(async (req, res) => {
  const { vertical = 'all', entry_type = 'all', status = 'all', search } = req.query;
  if (!isValidVertical(vertical, true)) {
    throw createHttpError(400, 'Invalid vertical parameter.');
  }

  const conditions = [];
  const params = [];

  if (vertical !== 'all') {
    conditions.push('vertical_code = ?');
    params.push(vertical);
  }
  if (entry_type !== 'all') {
    if (!['receivable', 'payable'].includes(entry_type)) {
      throw createHttpError(400, 'Invalid entry_type.');
    }
    conditions.push('entry_type = ?');
    params.push(entry_type);
  }
  if (status !== 'all') {
    conditions.push('status = ?');
    params.push(status);
  }
  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push('(party_name LIKE ? OR party_phone LIKE ? OR reference_title LIKE ? OR notes LIKE ?)');
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const db = getDb();
  const entries = db.prepare(`
    SELECT * FROM account_entries
    ${whereClause}
    ORDER BY (status = 'settled') ASC, updated_at DESC, id DESC
  `).all(...params);

  const txRows = db.prepare(`
    SELECT * FROM account_transactions
    ORDER BY transaction_date DESC, id DESC
  `).all();

  const txMap = new Map();
  for (const tx of txRows) {
    if (!txMap.has(tx.account_entry_id)) {
      txMap.set(tx.account_entry_id, []);
    }
    txMap.get(tx.account_entry_id).push(tx);
  }

  res.json(entries.map((e) => formatAccountRow(e, txMap.get(e.id) || [])));
});

const createAccount = asyncHandler(async (req, res) => {
  const {
    vertical_code = 'tensile_shades',
    entry_type,
    party_name,
    party_phone = '',
    reference_title = '',
    total_amount,
    settled_amount = 0,
    due_date = null,
    notes = '',
    payment_method = 'Cash',
    custom_data = {},
  } = req.body;

  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }
  if (!['receivable', 'payable'].includes(entry_type)) {
    throw createHttpError(400, 'entry_type must be receivable or payable.');
  }
  if (!party_name || !String(party_name).trim()) {
    throw createHttpError(400, 'party_name is required.');
  }

  const total = Math.max(0, toNumber(total_amount, 0));
  const initialSettled = Math.max(0, toNumber(settled_amount, 0));
  if (total <= 0) {
    throw createHttpError(400, 'total_amount must be greater than 0.');
  }
  if (initialSettled > total) {
    throw createHttpError(400, 'Initial settled_amount cannot exceed total_amount.');
  }

  const balance = Math.max(0, total - initialSettled);
  const status = deriveAccountStatus(total, initialSettled);

  const db = getDb();
  const createTx = db.transaction(() => {
    const resInsert = db.prepare(`
      INSERT INTO account_entries (
        vertical_code, entry_type, party_name, party_phone, reference_title,
        total_amount, settled_amount, balance_amount, due_date, status, notes, custom_data_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      vertical_code,
      entry_type,
      String(party_name).trim(),
      String(party_phone || '').trim(),
      String(reference_title || '').trim(),
      total,
      initialSettled,
      balance,
      due_date || null,
      status,
      String(notes || ''),
      serializeCustomData(custom_data)
    );

    const newId = resInsert.lastInsertRowid;
    if (initialSettled > 0) {
      db.prepare(`
        INSERT INTO account_transactions (account_entry_id, amount, payment_method, transaction_date, notes)
        VALUES (?, ?, ?, date('now'), ?)
      `).run(newId, initialSettled, payment_method || 'Cash', 'Initial payment at entry creation');
    }
    return newId;
  });

  const entryId = createTx();
  const created = db.prepare('SELECT * FROM account_entries WHERE id = ?').get(entryId);
  const txs = db.prepare('SELECT * FROM account_transactions WHERE account_entry_id = ? ORDER BY id DESC').all(entryId);

  const backup = await triggerInstantSaveBackup(`create_account:${entryId}`);
  res.status(201).json({ item: formatAccountRow(created, txs), backup });
});

const updateAccount = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM account_entries WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Account entry not found.');
  }

  const body = req.body || {};
  const vertical_code = body.vertical_code ?? existing.vertical_code;
  if (!isValidVertical(vertical_code)) {
    throw createHttpError(400, 'Invalid vertical_code.');
  }

  const entry_type = body.entry_type ?? existing.entry_type;
  if (!['receivable', 'payable'].includes(entry_type)) {
    throw createHttpError(400, 'Invalid entry_type.');
  }

  const party_name = body.party_name !== undefined ? String(body.party_name).trim() : existing.party_name;
  if (!party_name) {
    throw createHttpError(400, 'party_name cannot be empty.');
  }

  const total_amount = body.total_amount !== undefined ? toNumber(body.total_amount, existing.total_amount) : existing.total_amount;
  if (total_amount <= 0) {
    throw createHttpError(400, 'total_amount must be greater than 0.');
  }
  if (total_amount < existing.settled_amount) {
    throw createHttpError(400, `total_amount cannot be less than already settled amount (${existing.settled_amount}).`);
  }

  const balance_amount = Math.max(0, total_amount - existing.settled_amount);
  const status = deriveAccountStatus(total_amount, existing.settled_amount);
  const customDataJson =
    body.custom_data !== undefined ? serializeCustomData(body.custom_data) : existing.custom_data_json;

  db.prepare(`
    UPDATE account_entries SET
      vertical_code = ?,
      entry_type = ?,
      party_name = ?,
      party_phone = ?,
      reference_title = ?,
      total_amount = ?,
      balance_amount = ?,
      due_date = ?,
      status = ?,
      notes = ?,
      custom_data_json = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    vertical_code,
    entry_type,
    party_name,
    body.party_phone !== undefined ? String(body.party_phone || '') : existing.party_phone,
    body.reference_title !== undefined ? String(body.reference_title || '') : existing.reference_title,
    total_amount,
    balance_amount,
    body.due_date !== undefined ? (body.due_date || null) : existing.due_date,
    status,
    body.notes !== undefined ? String(body.notes || '') : existing.notes,
    customDataJson,
    id
  );

  const updated = db.prepare('SELECT * FROM account_entries WHERE id = ?').get(id);
  const txs = db.prepare('SELECT * FROM account_transactions WHERE account_entry_id = ? ORDER BY transaction_date DESC, id DESC').all(id);

  const backup = await triggerInstantSaveBackup(`update_account:${id}`);
  res.json({ item: formatAccountRow(updated, txs), backup });
});

const deleteAccount = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM account_entries WHERE id = ?').get(id);
  if (!existing) {
    throw createHttpError(404, 'Account entry not found.');
  }
  db.prepare('DELETE FROM account_entries WHERE id = ?').run(id);
  const backup = await triggerInstantSaveBackup(`delete_account:${id}`);
  res.json({ deletedId: id, backup });
});

const recordPayment = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const { amount, payment_method = 'Cash', transaction_date = null, notes = '' } = req.body;
  const payAmt = toNumber(amount, 0);
  if (payAmt <= 0) {
    throw createHttpError(400, 'Payment amount must be greater than 0.');
  }

  const db = getDb();
  const payTx = db.transaction(() => {
    const entry = db.prepare('SELECT * FROM account_entries WHERE id = ?').get(id);
    if (!entry) {
      throw createHttpError(404, 'Account entry not found.');
    }
    if (payAmt > entry.balance_amount) {
      throw createHttpError(
        400,
        `Payment amount (${payAmt}) exceeds remaining balance (${entry.balance_amount}).`
      );
    }

    const effectiveDate = transaction_date || new Date().toISOString().slice(0, 10);
    const txRes = db.prepare(`
      INSERT INTO account_transactions (account_entry_id, amount, payment_method, transaction_date, notes)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, payAmt, String(payment_method || 'Cash'), effectiveDate, String(notes || ''));

    // Atomic sum recalculation
    const sumRow = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS total_paid
      FROM account_transactions
      WHERE account_entry_id = ?
    `).get(id);

    const newSettled = Number(sumRow.total_paid);
    const newBalance = Math.max(0, Number(entry.total_amount) - newSettled);
    const newStatus = deriveAccountStatus(Number(entry.total_amount), newSettled);

    db.prepare(`
      UPDATE account_entries
      SET settled_amount = ?, balance_amount = ?, status = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(newSettled, newBalance, newStatus, id);

    return txRes.lastInsertRowid;
  });

  const transactionId = payTx();
  const updated = db.prepare('SELECT * FROM account_entries WHERE id = ?').get(id);
  const txs = db.prepare('SELECT * FROM account_transactions WHERE account_entry_id = ? ORDER BY transaction_date DESC, id DESC').all(id);

  const backup = await triggerInstantSaveBackup(`account_payment:${id}`);
  res.status(201).json({
    transactionId,
    item: formatAccountRow(updated, txs),
    backup,
  });
});

module.exports = {
  listAccounts,
  createAccount,
  updateAccount,
  deleteAccount,
  recordPayment,
};
