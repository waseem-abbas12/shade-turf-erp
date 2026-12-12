import { apiRequest, escapeHtml, formatCurrency, formatNumber, formatVertical, formatDateTime } from '../config.js';
import { t } from '../i18n.js';
import { state } from '../state.js';

export async function renderDashboard(container, onNavigate) {
  const data = await apiRequest(`/dashboard?vertical=${state.vertical}`);
  const { inventory, accounts, employees, leadsVisits, sites, upcomingVisits, backupHealth } = data;

  const netPosLabel = accounts.netPosition >= 0 ? t('dash.netPositive') : t('dash.netOutflow');

  container.innerHTML = `
    <!-- Top KPIs -->
    <div class="kpi-grid">
      <div class="kpi-card kpi-highlight">
        <div class="kpi-label">${t('dash.receivablesDue')}</div>
        <div class="kpi-value">${formatCurrency(accounts.receivablesDue)}</div>
        <div class="kpi-meta">${t('dash.receivablesMeta', { openCount: accounts.receivablesOpenCount, settled: formatCurrency(accounts.receivablesSettled) })}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${t('dash.payablesDue')}</div>
        <div class="kpi-value">${formatCurrency(accounts.payablesDue)}</div>
        <div class="kpi-meta">${t('dash.payablesMeta', { openCount: accounts.payablesOpenCount, netLabel: netPosLabel, netAmount: formatCurrency(Math.abs(accounts.netPosition)) })}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${t('dash.stockValue')}</div>
        <div class="kpi-value">${formatCurrency(inventory.totalStockValue)}</div>
        <div class="kpi-meta">${t('dash.stockMeta', { items: inventory.totalItems, inQty: formatNumber(inventory.totalStockIn), outQty: formatNumber(inventory.totalStockOut) })}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${t('dash.activeSites')}</div>
        <div class="kpi-value">${t('dash.activeSitesValue', { count: sites.activeSitesCount })}</div>
        <div class="kpi-meta">${t('dash.activeSitesMeta', { planned: sites.plannedCount, completed: sites.completedCount, avg: sites.avgProgress })}</div>
      </div>
    </div>

    <!-- Second Row KPIs: Leads, Visits & Employees -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${t('dash.callsStatus')}</div>
        <div class="kpi-value">${leadsVisits.contactedCount} / ${leadsVisits.totalLeads}</div>
        <div class="kpi-meta">${t('dash.callsMeta', { count: leadsVisits.notContactedCount })}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${t('dash.visitsPipeline')}</div>
        <div class="kpi-value">${t('dash.visitsValue', { count: leadsVisits.pendingVisitCount })}</div>
        <div class="kpi-meta">${t('dash.visitsMeta', { visited: leadsVisits.visitedCount, ok: leadsVisits.okCount, notOk: leadsVisits.notOkCount, followUp: leadsVisits.followUpCount })}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${t('dash.empNetBalances')}</div>
        <div class="kpi-value">${formatCurrency(employees.netBalance)}</div>
        <div class="kpi-meta">${t('dash.empMeta', { taken: formatCurrency(employees.totalTaken), given: formatCurrency(employees.totalGiven) })}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${t('dash.backupShield')}</div>
        <div class="kpi-value">${t('dash.snapshotsValue', { count: backupHealth?.totalSnapshots ?? 0 })}</div>
        <div class="kpi-meta">${t('dash.backupMeta', { time: backupHealth?.lastDailyBackup ? formatDateTime(backupHealth.lastDailyBackup.createdAt) : t('common.active') })}</div>
      </div>
    </div>

    <!-- Operational Panels -->
    <div class="two-col-grid">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${t('dash.lowStockTitle')}</h2>
            <p class="card-subtitle">${t('dash.lowStockSubtitle')}</p>
          </div>
          <button class="btn btn-outline btn-sm" data-goto="inventory">${t('dash.openInventory')}</button>
        </div>
        ${
          inventory.lowStockItems.length === 0
            ? `<div class="empty-state">${t('dash.lowStockEmpty')}</div>`
            : `
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>${t('dash.th.item')}</th>
                      <th>${t('dash.th.vertical')}</th>
                      <th>${t('dash.th.available')}</th>
                      <th>${t('dash.th.reorderLevel')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${inventory.lowStockItems
                      .map(
                        (item) => `
                        <tr>
                          <td>
                            <div class="cell-main">${escapeHtml(item.item_name)}</div>
                            <div class="cell-sub">${escapeHtml(item.sku || t('common.noSku'))}</div>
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
            <h2 class="card-title">${t('dash.pendingVisitsTitle')}</h2>
            <p class="card-subtitle">${t('dash.pendingVisitsSubtitle')}</p>
          </div>
          <button class="btn btn-outline btn-sm" data-goto="leads-visits">${t('dash.manageVisits')}</button>
        </div>
        ${
          upcomingVisits.length === 0
            ? `<div class="empty-state">${t('dash.pendingVisitsEmpty')}</div>`
            : `
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>${t('dash.th.clientNumber')}</th>
                      <th>${t('dash.th.area')}</th>
                      <th>${t('dash.th.scheduled')}</th>
                      <th>${t('dash.th.assignee')}</th>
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
                          <td>${escapeHtml(v.visit_scheduled_date || t('common.unscheduled'))}</td>
                          <td>${escapeHtml(v.assigned_employee_name || t('common.unassigned'))}</td>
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
          <h2 class="card-title">${t('dash.runningSitesTitle')}</h2>
          <p class="card-subtitle">${t('dash.runningSitesSubtitle')}</p>
        </div>
        <button class="btn btn-outline btn-sm" data-goto="sites">${t('dash.viewAllSites')}</button>
      </div>
      ${
        sites.activeSites.length === 0
          ? `<div class="empty-state">${t('dash.runningSitesEmpty')}</div>`
          : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>${t('dash.th.siteName')}</th>
                    <th>${t('dash.th.clientLocation')}</th>
                    <th>${t('dash.th.vertical')}</th>
                    <th>${t('dash.th.status')}</th>
                    <th style="width:200px;">${t('dash.th.progress')}</th>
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
                        <td><span class="badge badge-soft">${escapeHtml(t(`sites.status.${s.work_status}`))}</span></td>
                        <td>
                          <div class="cell-sub" style="margin-top:0;">${t('dash.pctComplete', { pct: s.progress_percent })}</div>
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
