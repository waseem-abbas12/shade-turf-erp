import { apiRequest, escapeHtml, formatCurrency, formatNumber, formatVertical, formatDateTime } from '../config.js';
import { state } from '../state.js';

export async function renderDashboard(container, onNavigate) {
  const data = await apiRequest(`/dashboard?vertical=${state.vertical}`);
  const { inventory, accounts, employees, leadsVisits, sites, upcomingVisits, backupHealth } = data;

  const netPosLabel = accounts.netPosition >= 0 ? 'Net Positive Cashflow Due' : 'Net Payable Outflow Due';

  container.innerHTML = `
    <!-- Top KPIs -->
    <div class="kpi-grid">
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">Receivables Due (لینے ہیں)</div>
        <div class="kpi-value">${formatCurrency(accounts.receivablesDue)}</div>
        <div class="kpi-meta">${accounts.receivablesOpenCount} open client accounts • Settled: ${formatCurrency(accounts.receivablesSettled)}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Payables Due (دینے ہیں)</div>
        <div class="kpi-value">${formatCurrency(accounts.payablesDue)}</div>
        <div class="kpi-meta">${accounts.payablesOpenCount} open supplier bills • ${netPosLabel}: ${formatCurrency(Math.abs(accounts.netPosition))}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Available Stock Value (مال پڑا ہے)</div>
        <div class="kpi-value">${formatCurrency(inventory.totalStockValue)}</div>
        <div class="kpi-meta">${inventory.totalItems} SKUs • In: ${formatNumber(inventory.totalStockIn)} • Used: ${formatNumber(inventory.totalStockOut)}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Active Work Sites</div>
        <div class="kpi-value">${sites.activeSitesCount} Active</div>
        <div class="kpi-meta">${sites.plannedCount} planned • ${sites.completedCount} completed • Avg ${sites.avgProgress}%</div>
      </div>
    </div>

    <!-- Second Row KPIs: Leads, Visits & Employees -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Calls &amp; Contact Status</div>
        <div class="kpi-value">${leadsVisits.contactedCount} / ${leadsVisits.totalLeads}</div>
        <div class="kpi-meta">${leadsVisits.notContactedCount} Not Contacted yet</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Site Visits Pipeline</div>
        <div class="kpi-value">${leadsVisits.pendingVisitCount} Pending</div>
        <div class="kpi-meta">${leadsVisits.visitedCount} Visited • ${leadsVisits.okCount} OK • ${leadsVisits.notOkCount} Not OK • ${leadsVisits.followUpCount} Follow-up</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Employee Net Balances</div>
        <div class="kpi-value">${formatCurrency(employees.netBalance)}</div>
        <div class="kpi-meta">Taken: ${formatCurrency(employees.totalTaken)} • Given: ${formatCurrency(employees.totalGiven)}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Zero Data Loss Backup Shield</div>
        <div class="kpi-value">${backupHealth?.totalSnapshots ?? 0} Snapshots</div>
        <div class="kpi-meta">Daily: ${backupHealth?.lastDailyBackup ? formatDateTime(backupHealth.lastDailyBackup.createdAt) : 'Active'}</div>
      </div>
    </div>

    <!-- Operational Panels -->
    <div class="two-col-grid">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Low Stock Alerts (کم مال)</h2>
            <p class="card-subtitle">Items at or below reorder threshold</p>
          </div>
          <button class="btn btn-outline btn-sm" data-goto="inventory">Open Inventory</button>
        </div>
        ${
          inventory.lowStockItems.length === 0
            ? `<div class="empty-state">All inventory items are comfortably above reorder levels.</div>`
            : `
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Vertical</th>
                      <th>Available</th>
                      <th>Reorder Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${inventory.lowStockItems
                      .map(
                        (item) => `
                        <tr>
                          <td>
                            <div class="cell-main">${escapeHtml(item.item_name)}</div>
                            <div class="cell-sub">${escapeHtml(item.sku || 'No SKU')}</div>
                          </td>
                          <td><span class="badge badge-outline">${formatVertical(item.vertical_code)}</span></td>
                          <td><span class="badge badge-alert">${formatNumber(item.available_qty)} ${escapeHtml(item.unit)}</span></td>
                          <td>${formatNumber(item.reorder_level)} ${escapeHtml(item.unit)}</td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
        }
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Pending Site Visits</h2>
            <p class="card-subtitle">Leads waiting for field survey or visit</p>
          </div>
          <button class="btn btn-outline btn-sm" data-goto="leads-visits">Manage Visits</button>
        </div>
        ${
          upcomingVisits.length === 0
            ? `<div class="empty-state">No pending visits right now.</div>`
            : `
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Client / Number</th>
                      <th>Area</th>
                      <th>Scheduled</th>
                      <th>Assignee</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${upcomingVisits
                      .map(
                        (v) => `
                        <tr>
                          <td>
                            <div class="cell-main">${escapeHtml(v.contact_name)}</div>
                            <div class="cell-sub">${escapeHtml(v.phone_number)}</div>
                          </td>
                          <td>${escapeHtml(v.location_area || '—')}</td>
                          <td>${escapeHtml(v.visit_scheduled_date || 'Unscheduled')}</td>
                          <td>${escapeHtml(v.assigned_employee_name || 'Unassigned')}</td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
        }
      </section>
    </div>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Running &amp; Planned Work Sites</h2>
          <p class="card-subtitle">Live execution progress across Tensile Shades &amp; Landscaping</p>
        </div>
        <button class="btn btn-outline btn-sm" data-goto="sites">View All Sites</button>
      </div>
      ${
        sites.activeSites.length === 0
          ? `<div class="empty-state">No active or planned sites match this vertical filter.</div>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Site Name</th>
                    <th>Client &amp; Location</th>
                    <th>Vertical</th>
                    <th>Status</th>
                    <th style="width:200px;">Progress</th>
                  </tr>
                </thead>
                <tbody>
                  ${sites.activeSites
                    .map(
                      (s) => `
                      <tr>
                        <td class="cell-main">${escapeHtml(s.site_name)}</td>
                        <td>
                          <div>${escapeHtml(s.client_name || '—')}</div>
                          <div class="cell-sub">${escapeHtml(s.location_address)}</div>
                        </td>
                        <td><span class="badge badge-outline">${formatVertical(s.vertical_code)}</span></td>
                        <td><span class="badge badge-soft">${escapeHtml(s.work_status.replace('_', ' '))}</span></td>
                        <td>
                          <div class="cell-sub" style="margin-top:0;">${s.progress_percent}% complete</div>
                          <div class="progress-track"><div class="progress-fill" style="width:${s.progress_percent}%"></div></div>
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
    </section>
  `;

  container.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      onNavigate(btn.getAttribute('data-goto'));
    });
  });
}
