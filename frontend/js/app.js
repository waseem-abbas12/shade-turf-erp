import { VERTICAL_LABELS } from './config.js';
import {
  state,
  loadSchemaAndHealth,
  registerRefreshHandler,
  closeModal,
  showToast,
} from './state.js';
import { renderSidebarCustomModules, renderCustomModuleWorkspace } from './dynamic-renderer.js';
import { renderDashboard } from './modules/dashboard.js';
import { renderLeadsVisits } from './modules/leads-visits.js';
import { renderSites } from './modules/sites.js';
import { renderInventory } from './modules/inventory.js';
import { renderAccounts } from './modules/accounts.js';
import { renderEmployees } from './modules/employees.js';
import { renderCustomizer } from './modules/customizer.js';
import { renderBackups } from './modules/backups.js';

const VIEW_META = {
  dashboard: {
    title: 'Dashboard Overview',
    subtitle: 'Live business pulse across stock, cashflow, staff, leads & active sites',
  },
  'leads-visits': {
    title: 'Leads, Calls & Site Visits',
    subtitle: 'Track contacted vs uncontacted numbers, pending visits, and OK/Not OK outcomes',
  },
  sites: {
    title: 'Active Work Sites',
    subtitle: 'Monitor running Tensile Shades & Landscaping installations and completion progress',
  },
  inventory: {
    title: 'Inventory & Stock Control',
    subtitle: 'Stock In (مال آیا), Stock Used (استعمال ہوا), Available Stock (مال پڑا ہے) & low-stock alerts',
  },
  accounts: {
    title: 'Receivables & Payables',
    subtitle: 'Clients to receive from (لینے ہیں) & suppliers to pay (دینے ہیں) with partial settlements',
  },
  employees: {
    title: 'Employees & Salary Ledger',
    subtitle: 'Agreed monthly salary, advances taken (لیا), payments given (دیا) & net balances',
  },
  customizer: {
    title: 'System Customizer',
    subtitle: 'Add custom fields, custom statuses, and custom checklist modules anytime',
  },
  backups: {
    title: 'Backup & Full Restore Center',
    subtitle: 'Instant save-triggered snapshots, daily automated backups & one-click safe restore',
  },
};

function updateHeaderAndNav() {
  const titleEl = document.getElementById('page-title');
  const subtitleEl = document.getElementById('page-subtitle');

  if (state.activeView === 'custom-module') {
    const mod = (state.schema.modules || []).find((m) => m.module_slug === state.activeCustomModuleSlug);
    titleEl.textContent = mod ? mod.module_name : 'Custom Module';
    subtitleEl.textContent = mod?.description || `Custom workspace • ${VERTICAL_LABELS[state.vertical]}`;
  } else {
    const meta = VIEW_META[state.activeView] || VIEW_META.dashboard;
    titleEl.textContent = meta.title;
    subtitleEl.textContent = `${meta.subtitle} • Filter: ${VERTICAL_LABELS[state.vertical]}`;
  }

  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === state.activeView);
  });

  renderSidebarCustomModules((slug) => navigateTo('custom-module', slug));
}

async function renderCurrentView() {
  const container = document.getElementById('main-content');
  updateHeaderAndNav();
  container.innerHTML = '<div class="loading-box">Loading...</div>';

  try {
    switch (state.activeView) {
      case 'dashboard':
        await renderDashboard(container, (view) => navigateTo(view));
        break;
      case 'leads-visits':
        await renderLeadsVisits(container);
        break;
      case 'sites':
        await renderSites(container);
        break;
      case 'inventory':
        await renderInventory(container);
        break;
      case 'accounts':
        await renderAccounts(container);
        break;
      case 'employees':
        await renderEmployees(container);
        break;
      case 'customizer':
        await renderCustomizer(container, () => updateHeaderAndNav());
        break;
      case 'backups':
        await renderBackups(container, () => updateHeaderAndNav());
        break;
      case 'custom-module':
        await renderCustomModuleWorkspace(container, state.activeCustomModuleSlug);
        break;
      default:
        await renderDashboard(container, (view) => navigateTo(view));
    }
  } catch (err) {
    container.innerHTML = `<div class="empty-state">Error loading view: ${err.message}</div>`;
    showToast('Load Error', err.message, true);
  }
}

async function navigateTo(view, customSlug = null) {
  state.activeView = view;
  state.activeCustomModuleSlug = customSlug;
  document.getElementById('sidebar')?.classList.remove('open');
  await renderCurrentView();
}

function bindGlobalEvents() {
  // Sidebar navigation
  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateTo(btn.getAttribute('data-view'));
    });
  });

  // Vertical switcher
  document.querySelectorAll('#vertical-switcher .switcher-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const vertical = btn.getAttribute('data-vertical');
      state.vertical = vertical;
      document.querySelectorAll('#vertical-switcher .switcher-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      await renderCurrentView();
    });
  });

  // Backup header pill
  document.getElementById('header-backup-pill')?.addEventListener('click', () => {
    navigateTo('backups');
  });

  // Mobile menu toggle
  document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.toggle('open');
  });

  // Modal close handlers
  document.getElementById('app-modal-close')?.addEventListener('click', closeModal);
  document.getElementById('app-modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'app-modal-backdrop') {
      closeModal();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
    }
  });
}

async function bootstrap() {
  registerRefreshHandler(renderCurrentView);
  bindGlobalEvents();
  try {
    await loadSchemaAndHealth();
  } catch (err) {
    showToast('Startup Warning', err.message, true);
  }
  await renderCurrentView();
}

bootstrap();
