PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS verticals (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vertical_code TEXT NOT NULL REFERENCES verticals(code),
    full_name TEXT NOT NULL,
    phone_number TEXT,
    role_title TEXT,
    monthly_salary REAL NOT NULL DEFAULT 0,
    total_taken REAL NOT NULL DEFAULT 0,
    total_given REAL NOT NULL DEFAULT 0,
    current_balance REAL NOT NULL DEFAULT 0,
    active_status TEXT NOT NULL DEFAULT 'active',
    notes TEXT,
    custom_data_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leads_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vertical_code TEXT NOT NULL REFERENCES verticals(code),
    contact_name TEXT NOT NULL,
    phone_number TEXT NOT NULL,
    location_area TEXT,
    contact_status TEXT NOT NULL DEFAULT 'not_contacted', -- 'contacted' | 'not_contacted'
    last_contacted_at TEXT,
    visit_status TEXT NOT NULL DEFAULT 'pending_visit',   -- 'pending_visit' | 'visited'
    visit_scheduled_date TEXT,
    visited_at TEXT,
    outcome TEXT NOT NULL DEFAULT 'follow_up',            -- 'ok' | 'not_ok' | 'follow_up'
    assigned_employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
    notes TEXT,
    custom_data_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS work_sites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vertical_code TEXT NOT NULL REFERENCES verticals(code),
    site_name TEXT NOT NULL,
    location_address TEXT NOT NULL,
    client_name TEXT,
    work_status TEXT NOT NULL DEFAULT 'in_progress', -- 'planned' | 'in_progress' | 'on_hold' | 'completed'
    progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
    lead_visit_id INTEGER REFERENCES leads_visits(id) ON DELETE SET NULL,
    notes TEXT,
    custom_data_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS inventory_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vertical_code TEXT NOT NULL REFERENCES verticals(code),
    item_name TEXT NOT NULL,
    sku TEXT,
    category TEXT,
    unit TEXT NOT NULL DEFAULT 'unit',
    opening_qty REAL NOT NULL DEFAULT 0,
    available_qty REAL NOT NULL DEFAULT 0,
    reorder_level REAL NOT NULL DEFAULT 0,
    unit_cost REAL NOT NULL DEFAULT 0,
    custom_data_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    movement_type TEXT NOT NULL CHECK (movement_type IN ('stock_in', 'stock_out')),
    quantity REAL NOT NULL CHECK (quantity > 0),
    unit_cost REAL,
    reference_note TEXT,
    site_id INTEGER REFERENCES work_sites(id) ON DELETE SET NULL,
    movement_date TEXT NOT NULL DEFAULT (date('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS account_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vertical_code TEXT NOT NULL REFERENCES verticals(code),
    entry_type TEXT NOT NULL CHECK (entry_type IN ('receivable', 'payable')),
    party_name TEXT NOT NULL,
    party_phone TEXT,
    reference_title TEXT,
    total_amount REAL NOT NULL DEFAULT 0,
    settled_amount REAL NOT NULL DEFAULT 0,
    balance_amount REAL NOT NULL DEFAULT 0,
    due_date TEXT,
    status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'partial' | 'settled'
    notes TEXT,
    custom_data_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS account_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_entry_id INTEGER NOT NULL REFERENCES account_entries(id) ON DELETE CASCADE,
    amount REAL NOT NULL CHECK (amount > 0),
    payment_method TEXT,
    transaction_date TEXT NOT NULL DEFAULT (date('now')),
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employee_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    entry_kind TEXT NOT NULL CHECK (entry_kind IN ('salary_accrual', 'money_taken', 'money_given', 'adjustment')),
    amount REAL NOT NULL CHECK (amount > 0),
    entry_date TEXT NOT NULL DEFAULT (date('now')),
    notes TEXT,
    custom_data_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS custom_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_entity TEXT NOT NULL,
    vertical_code TEXT NOT NULL DEFAULT 'all',
    field_key TEXT NOT NULL,
    field_label TEXT NOT NULL,
    field_type TEXT NOT NULL, -- 'text' | 'number' | 'currency' | 'date' | 'select' | 'checkbox' | 'textarea'
    options_json TEXT NOT NULL DEFAULT '[]',
    is_required INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (target_entity, field_key)
);

CREATE TABLE IF NOT EXISTS custom_statuses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_entity TEXT NOT NULL,
    status_key TEXT NOT NULL,
    status_label TEXT NOT NULL,
    color_token TEXT NOT NULL DEFAULT 'primary',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS custom_modules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    module_slug TEXT UNIQUE NOT NULL,
    module_name TEXT NOT NULL,
    vertical_code TEXT NOT NULL DEFAULT 'all',
    description TEXT,
    checklist_template_json TEXT NOT NULL DEFAULT '[]',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS custom_module_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    module_slug TEXT NOT NULL REFERENCES custom_modules(module_slug) ON DELETE CASCADE,
    vertical_code TEXT NOT NULL DEFAULT 'tensile_shades',
    title TEXT NOT NULL,
    status_label TEXT NOT NULL DEFAULT 'Active',
    checklist_state_json TEXT NOT NULL DEFAULT '[]',
    record_data_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_leads_visits_vertical ON leads_visits(vertical_code);
CREATE INDEX IF NOT EXISTS idx_work_sites_vertical ON work_sites(vertical_code);
CREATE INDEX IF NOT EXISTS idx_inventory_vertical ON inventory_items(vertical_code);
CREATE INDEX IF NOT EXISTS idx_accounts_vertical_type ON account_entries(vertical_code, entry_type);
CREATE INDEX IF NOT EXISTS idx_employees_vertical ON employees(vertical_code);
CREATE INDEX IF NOT EXISTS idx_custom_module_records_slug ON custom_module_records(module_slug);
