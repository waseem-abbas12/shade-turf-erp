const { getDb } = require('../config/db');
const { listBackups } = require('../services/backupService');
const { isValidVertical, asyncHandler, createHttpError } = require('./helpers');

const getDashboard = asyncHandler(async (req, res) => {
  const vertical = req.query.vertical || 'all';
  if (!isValidVertical(vertical, true)) {
    throw createHttpError(400, 'Invalid vertical filter. Use all, tensile_shades, or landscaping.');
  }

  const db = getDb();
  const hasFilter = vertical !== 'all';
  const whereVertical = hasFilter ? 'WHERE vertical_code = ?' : '';
  const params = hasFilter ? [vertical] : [];

  // Inventory KPIs
  const invSummary = db.prepare(`
    SELECT
      COUNT(*) AS totalItems,
      COALESCE(SUM(available_qty), 0) AS totalStockQty,
      COALESCE(SUM(available_qty * unit_cost), 0) AS totalStockValue,
      COALESCE(SUM(CASE WHEN available_qty <= reorder_level THEN 1 ELSE 0 END), 0) AS lowStockCount
    FROM inventory_items
    ${whereVertical}
  `).get(...params);

  const lowStockItems = db.prepare(`
    SELECT id, vertical_code, item_name, sku, unit, available_qty, reorder_level
    FROM inventory_items
    ${hasFilter ? 'WHERE vertical_code = ? AND available_qty <= reorder_level' : 'WHERE available_qty <= reorder_level'}
    ORDER BY (available_qty - reorder_level) ASC
    LIMIT 10
  `).all(...params);

  // Stock In & Stock Out totals
  const movementWhere = hasFilter ? 'WHERE ii.vertical_code = ?' : '';
  const movementSummary = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN sm.movement_type = 'stock_in' THEN sm.quantity ELSE 0 END), 0) AS totalStockIn,
      COALESCE(SUM(CASE WHEN sm.movement_type = 'stock_out' THEN sm.quantity ELSE 0 END), 0) AS totalStockOut
    FROM stock_movements sm
    JOIN inventory_items ii ON ii.id = sm.inventory_item_id
    ${movementWhere}
  `).get(...params);

  // Receivables & Payables KPIs
  const recSummary = db.prepare(`
    SELECT
      COUNT(*) AS totalEntries,
      COALESCE(SUM(total_amount), 0) AS totalAmount,
      COALESCE(SUM(settled_amount), 0) AS settledAmount,
      COALESCE(SUM(balance_amount), 0) AS dueAmount,
      COALESCE(SUM(CASE WHEN status != 'settled' THEN 1 ELSE 0 END), 0) AS openCount
    FROM account_entries
    WHERE entry_type = 'receivable' ${hasFilter ? 'AND vertical_code = ?' : ''}
  `).get(...params);

  const paySummary = db.prepare(`
    SELECT
      COUNT(*) AS totalEntries,
      COALESCE(SUM(total_amount), 0) AS totalAmount,
      COALESCE(SUM(settled_amount), 0) AS settledAmount,
      COALESCE(SUM(balance_amount), 0) AS dueAmount,
      COALESCE(SUM(CASE WHEN status != 'settled' THEN 1 ELSE 0 END), 0) AS openCount
    FROM account_entries
    WHERE entry_type = 'payable' ${hasFilter ? 'AND vertical_code = ?' : ''}
  `).get(...params);

  // Employee KPIs
  const empSummary = db.prepare(`
    SELECT
      COUNT(*) AS totalEmployees,
      COALESCE(SUM(CASE WHEN active_status = 'active' THEN 1 ELSE 0 END), 0) AS activeEmployees,
      COALESCE(SUM(monthly_salary), 0) AS totalMonthlySalary,
      COALESCE(SUM(total_taken), 0) AS totalTaken,
      COALESCE(SUM(total_given), 0) AS totalGiven,
      COALESCE(SUM(current_balance), 0) AS netBalance,
      COALESCE(SUM(CASE WHEN current_balance > 0 THEN current_balance ELSE 0 END), 0) AS payableToEmployees,
      COALESCE(SUM(CASE WHEN current_balance < 0 THEN ABS(current_balance) ELSE 0 END), 0) AS recoverableFromEmployees
    FROM employees
    ${whereVertical}
  `).get(...params);

  // Leads & Visits KPIs
  const leadsSummary = db.prepare(`
    SELECT
      COUNT(*) AS totalLeads,
      COALESCE(SUM(CASE WHEN contact_status = 'contacted' THEN 1 ELSE 0 END), 0) AS contactedCount,
      COALESCE(SUM(CASE WHEN contact_status = 'not_contacted' THEN 1 ELSE 0 END), 0) AS notContactedCount,
      COALESCE(SUM(CASE WHEN visit_status = 'pending_visit' THEN 1 ELSE 0 END), 0) AS pendingVisitCount,
      COALESCE(SUM(CASE WHEN visit_status = 'visited' THEN 1 ELSE 0 END), 0) AS visitedCount,
      COALESCE(SUM(CASE WHEN outcome = 'ok' THEN 1 ELSE 0 END), 0) AS okCount,
      COALESCE(SUM(CASE WHEN outcome = 'not_ok' THEN 1 ELSE 0 END), 0) AS notOkCount,
      COALESCE(SUM(CASE WHEN outcome = 'follow_up' THEN 1 ELSE 0 END), 0) AS followUpCount
    FROM leads_visits
    ${whereVertical}
  `).get(...params);

  // Work Sites KPIs
  const sitesSummary = db.prepare(`
    SELECT
      COUNT(*) AS totalSites,
      COALESCE(SUM(CASE WHEN work_status = 'in_progress' THEN 1 ELSE 0 END), 0) AS activeSitesCount,
      COALESCE(SUM(CASE WHEN work_status = 'planned' THEN 1 ELSE 0 END), 0) AS plannedCount,
      COALESCE(SUM(CASE WHEN work_status = 'on_hold' THEN 1 ELSE 0 END), 0) AS onHoldCount,
      COALESCE(SUM(CASE WHEN work_status = 'completed' THEN 1 ELSE 0 END), 0) AS completedCount,
      COALESCE(ROUND(AVG(progress_percent), 1), 0) AS avgProgress
    FROM work_sites
    ${whereVertical}
  `).get(...params);

  const activeSites = db.prepare(`
    SELECT id, vertical_code, site_name, location_address, client_name, work_status, progress_percent
    FROM work_sites
    ${hasFilter ? "WHERE vertical_code = ? AND work_status IN ('in_progress', 'planned')" : "WHERE work_status IN ('in_progress', 'planned')"}
    ORDER BY updated_at DESC
    LIMIT 6
  `).all(...params);

  const upcomingVisits = db.prepare(`
    SELECT lv.id, lv.vertical_code, lv.contact_name, lv.phone_number, lv.location_area, lv.visit_status, lv.visit_scheduled_date, lv.outcome, e.full_name AS assigned_employee_name
    FROM leads_visits lv
    LEFT JOIN employees e ON e.id = lv.assigned_employee_id
    ${hasFilter ? "WHERE lv.vertical_code = ? AND lv.visit_status = 'pending_visit'" : "WHERE lv.visit_status = 'pending_visit'"}
    ORDER BY lv.visit_scheduled_date ASC, lv.id DESC
    LIMIT 6
  `).all(...params);

  const backupState = listBackups();

  res.json({
    vertical,
    inventory: {
      ...invSummary,
      ...movementSummary,
      lowStockItems,
    },
    accounts: {
      receivablesTotal: recSummary.totalAmount,
      receivablesSettled: recSummary.settledAmount,
      receivablesDue: recSummary.dueAmount,
      receivablesOpenCount: recSummary.openCount,
      payablesTotal: paySummary.totalAmount,
      payablesSettled: paySummary.settledAmount,
      payablesDue: paySummary.dueAmount,
      payablesOpenCount: paySummary.openCount,
      netPosition: recSummary.dueAmount - paySummary.dueAmount,
    },
    employees: empSummary,
    leadsVisits: leadsSummary,
    sites: {
      ...sitesSummary,
      activeSites,
    },
    upcomingVisits,
    backupHealth: backupState.health,
  });
});

module.exports = {
  getDashboard,
};
