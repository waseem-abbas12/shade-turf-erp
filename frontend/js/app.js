import { formatVertical } from './config.js';
import { initLanguage, setLang, applyStaticTranslations, t } from './i18n.js';
import {
  state,
  loadSchemaAndHealth,
  registerRefreshHandler,
  updateBackupIndicators,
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

const VIEW_KEY_MAP = {
  dashboard: 'view.dashboard',
  'leads-visits': 'view.leads',
  sites: 'view.sites',
  inventory: 'view.inventory',
  accounts: 'view.accounts',
  employees: 'view.employees',
  customizer: 'view.customizer',
  backups: 'view.backups',
};

function updateHeaderAndNav() {
  const titleEl = document.getElementById('page-title');
  const subtitleEl = document.getElementById('page-subtitle');

  if (state.activeView === 'custom-module') {
    const mod = (state.schema.modules || []).find((m) => m.module_slug === state.activeCustomModuleSlug);
    titleEl.textContent = mod ? mod.module_name : t('view.customModule.defaultTitle');
    subtitleEl.textContent = mod?.description || `${t('view.customModule.defaultSubtitle')} • ${formatVertical(state.vertical)}`;
  } else {
    const prefix = VIEW_KEY_MAP[state.activeView] || VIEW_KEY_MAP.dashboard;
    titleEl.textContent = t(`${prefix}.title`);
    subtitleEl.textContent = `${t(`${prefix}.subtitle`)} • ${t('filter.label')}: ${formatVertical(state.vertical)}`;
  }

  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === state.activeView);
  });

  const bottomViews = new Set(['dashboard', 'leads-visits', 'sites', 'accounts']);
  document.querySelectorAll('#mobile-bottom-nav .mobile-nav-btn[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === state.activeView);
  });
  document.getElementById('mobile-nav-more')?.classList.toggle('active', !bottomViews.has(state.activeView));

  renderSidebarCustomModules((slug) => navigateTo('custom-module', slug));
}

function setMobileSidebarOpen(isOpen) {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  sidebar?.classList.toggle('open', isOpen);
  backdrop?.classList.toggle('open', isOpen);
  document.body.classList.toggle('sidebar-open', isOpen);
}

function enhanceMobileTables(root) {
  if (!root) return;
  root.querySelectorAll('table').forEach((table) => {
    const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
    if (!headers.length) return;
    table.classList.add('mobile-cards');
    table.querySelectorAll('tbody tr').forEach((row) => {
      Array.from(row.children).forEach((cell, idx) => {
        if (cell.tagName !== 'TD' || cell.dataset.mobileReady === '1') return;
        cell.dataset.mobileReady = '1';
        if (cell.hasAttribute('colspan')) {
          cell.classList.add('mobile-full-cell');
          return;
        }
        cell.setAttribute('data-label', headers[idx] || '');
        if (cell.querySelector('.actions-cell')) {
          cell.classList.add('mobile-actions-cell');
          return;
        }
        const valWrap = document.createElement('div');
        valWrap.className = 'mobile-cell-val';
        while (cell.firstChild) {
          valWrap.appendChild(cell.firstChild);
        }
        cell.appendChild(valWrap);
      });
    });
  });
}

async function renderCurrentView() {
  const container = document.getElementById('main-content');
  updateHeaderAndNav();
  container.innerHTML = `<div class="loading-box">${t('common.loadingShort')}</div>`;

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
    container.innerHTML = `<div class="empty-state">${t('common.errorLoading', { error: err.message })}</div>`;
    showToast(t('common.loadError'), err.message, true);
  } finally {
    enhanceMobileTables(container);
  }
}

async function navigateTo(view, customSlug = null) {
  state.activeView = view;
  state.activeCustomModuleSlug = customSlug;
  setMobileSidebarOpen(false);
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

  // Language switcher (English / اردو / Roman Urdu)
  document.querySelectorAll('#lang-switcher .switcher-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const lang = btn.getAttribute('data-lang');
      setLang(lang);
      updateBackupIndicators();
      await renderCurrentView();
    });
  });

  // Backup header pill
  document.getElementById('header-backup-pill')?.addEventListener('click', () => {
    navigateTo('backups');
  });

  // Mobile menu & bottom nav handlers
  document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
    const isOpen = document.getElementById('sidebar')?.classList.contains('open');
    setMobileSidebarOpen(!isOpen);
  });
  document.getElementById('mobile-sidebar-close')?.addEventListener('click', () => setMobileSidebarOpen(false));
  document.getElementById('sidebar-backdrop')?.addEventListener('click', () => setMobileSidebarOpen(false));

  document.querySelectorAll('#mobile-bottom-nav .mobile-nav-btn[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateTo(btn.getAttribute('data-view'));
    });
  });
  document.getElementById('mobile-nav-more')?.addEventListener('click', () => {
    const isOpen = document.getElementById('sidebar')?.classList.contains('open');
    setMobileSidebarOpen(!isOpen);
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
      setMobileSidebarOpen(false);
    }
  });

  // Keep dynamic tables mobile-card friendly across sub-tabs and modals
  ['main-content', 'app-modal-body'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => enhanceMobileTables(el));
    observer.observe(el, { childList: true, subtree: true });
  });
}

async function bootstrap() {
  initLanguage();
  applyStaticTranslations();
  registerRefreshHandler(renderCurrentView);
  bindGlobalEvents();
  try {
    await loadSchemaAndHealth();
  } catch (err) {
    showToast(t('common.startupWarning'), err.message, true);
  }
  await renderCurrentView();
}

bootstrap();

if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
