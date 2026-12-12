-- Seed data for Tensile Shades & Landscaping ERP / Field CRM
-- Idempotent seed script (runs only if verticals table is empty)

INSERT OR IGNORE INTO verticals (code, name, description, is_active) VALUES
('tensile_shades', 'Tensile Shades', 'Car parking shades, architectural canopies, pergola tensile membranes & steel structures', 1),
('landscaping', 'Landscaping', 'Garden design, turf installation, irrigation systems, hardscaping & outdoor maintenance', 1);

-- Employees
INSERT INTO employees (id, vertical_code, full_name, phone_number, role_title, monthly_salary, total_taken, total_given, current_balance, active_status, notes) VALUES
(1, 'tensile_shades', 'Tariq Mahmood', '0300-4128901', 'Senior Steel Fabricator & Installer', 65000, 10000, 35000, 20000, 'active', 'Lead site installer for cantilever car parking shades'),
(2, 'tensile_shades', 'Bilal Ahmed', '0321-7845120', 'Field Surveyor & Sales Supervisor', 55000, 5000, 40000, 10000, 'active', 'Handles site measurements and client visits'),
(3, 'landscaping', 'Kamran Raza', '0333-9102345', 'Lead Horticulturist', 50000, 15000, 38000, -3000, 'active', 'Took extra advance for family event; recovering next month'),
(4, 'landscaping', 'Usman Ali', '0345-6612098', 'Irrigation & Turf Technician', 42000, 4000, 20000, 18000, 'active', 'Expert in drip irrigation and Bermuda turf');

-- Employee Ledger (matches employee totals: current_balance = salary_accrual + adjustment - money_taken - money_given)
INSERT INTO employee_ledger (employee_id, entry_kind, amount, entry_date, notes) VALUES
(1, 'salary_accrual', 65000, date('now', '-10 days'), 'Monthly salary accrued'),
(1, 'money_taken', 10000, date('now', '-7 days'), 'Mid-month cash advance'),
(1, 'money_given', 35000, date('now', '-2 days'), 'Partial salary transfer'),
(2, 'salary_accrual', 55000, date('now', '-10 days'), 'Monthly salary accrued'),
(2, 'money_taken', 5000, date('now', '-6 days'), 'Fuel & site advance'),
(2, 'money_given', 40000, date('now', '-1 days'), 'Bank transfer payment'),
(3, 'salary_accrual', 50000, date('now', '-10 days'), 'Monthly salary accrued'),
(3, 'money_taken', 15000, date('now', '-8 days'), 'Emergency advance taken'),
(3, 'money_given', 38000, date('now', '-3 days'), 'Monthly payout'),
(4, 'salary_accrual', 42000, date('now', '-10 days'), 'Monthly salary accrued'),
(4, 'money_taken', 4000, date('now', '-5 days'), 'Site allowance advance'),
(4, 'money_given', 20000, date('now', '-2 days'), 'First installment paid');

-- Leads & Visits
INSERT INTO leads_visits (id, vertical_code, contact_name, phone_number, location_area, contact_status, last_contacted_at, visit_status, visit_scheduled_date, visited_at, outcome, assigned_employee_id, notes) VALUES
(1, 'tensile_shades', 'Al-Noor Motors Showroom', '0301-8899100', 'Gulberg III', 'contacted', datetime('now', '-3 days'), 'visited', date('now', '-2 days'), datetime('now', '-2 days'), 'ok', 2, 'Approved 6-bay cantilever car parking shade'),
(2, 'tensile_shades', 'Crescent School Campus', '0322-4411223', 'Model Town', 'contacted', datetime('now', '-1 days'), 'pending_visit', date('now', '+1 days'), NULL, 'follow_up', 2, 'Needs courtyard assembly area shade quote'),
(3, 'tensile_shades', 'Zafar Residency', '0334-5522119', 'DHA Phase 6', 'not_contacted', NULL, 'pending_visit', date('now', '+2 days'), NULL, 'follow_up', 1, 'Inbound WhatsApp inquiry for rooftop pergola'),
(4, 'landscaping', 'Greenview Villa #14', '0302-9911882', 'Bahria Town Sector C', 'contacted', datetime('now', '-4 days'), 'visited', date('now', '-3 days'), datetime('now', '-3 days'), 'ok', 3, 'Full front lawn turf + automated drip system approved'),
(5, 'landscaping', 'Pearl Café Courtyard', '0311-7733445', 'Johar Town', 'contacted', datetime('now', '-2 days'), 'visited', date('now', '-1 days'), datetime('now', '-1 days'), 'not_ok', 3, 'Budget mismatch on imported planters'),
(6, 'landscaping', 'Metro Logistics Office', '0346-2200991', 'Sundar Industrial Estate', 'not_contacted', NULL, 'pending_visit', date('now', '+3 days'), NULL, 'follow_up', 4, 'Requested boundary hedge & grass leveling');

-- Work Sites
INSERT INTO work_sites (id, vertical_code, site_name, location_address, client_name, work_status, progress_percent, lead_visit_id, notes) VALUES
(1, 'tensile_shades', 'Al-Noor Showroom Parking Bays', 'Plot 18, Main Boulevard, Gulberg III', 'Al-Noor Motors Showroom', 'in_progress', 65, 1, 'Steel columns erected, PVDF membrane tensioning tomorrow'),
(2, 'tensile_shades', 'Beacon Plaza Atrium Canopy', '42-B Commercial Zone, Cavalry Ground', 'Beacon Developers', 'planned', 15, NULL, 'Foundation plates welded in workshop'),
(3, 'landscaping', 'Greenview Villa #14 Lawn & Drip', 'Street 9, Bahria Town Sector C', 'Mr. Fawad Khan', 'in_progress', 75, 4, 'Turf laid, testing drip zones and garden lights'),
(4, 'landscaping', 'Horizon Farmhouse Walkway', 'Bedian Road KM 12', 'Horizon Estates', 'completed', 100, NULL, 'Completed and handed over to client');

-- Inventory Items
INSERT INTO inventory_items (id, vertical_code, item_name, sku, category, unit, opening_qty, available_qty, reorder_level, unit_cost) VALUES
(1, 'tensile_shades', 'PVDF Architectural Membrane 950 GSM (White)', 'TS-MEM-950', 'Membrane Fabric', 'sq.m', 300, 420, 150, 2400),
(2, 'tensile_shades', 'Galvanized MS Pipe 4-Inch Heavy', 'TS-PIP-04', 'Steel Structure', 'ft', 500, 180, 200, 850),
(3, 'tensile_shades', 'SS-316 Tension Wire Rope 8mm', 'TS-CBL-08', 'Hardware & Rigging', 'meter', 400, 310, 100, 320),
(4, 'landscaping', 'Fine Selection Bermuda Turf Rolls', 'LS-TRF-01', 'Turf & Plants', 'sq.ft', 2000, 1450, 800, 95),
(5, 'landscaping', 'Automated Drip Irrigation Emitter Kit', 'LS-IRR-25', 'Irrigation', 'set', 40, 12, 15, 4500),
(6, 'landscaping', 'Natural River Pebbles & Decorative Mulch', 'LS-HRD-09', 'Hardscape', 'bag', 120, 95, 30, 650);

-- Stock Movements (consistent with opening_qty -> available_qty)
INSERT INTO stock_movements (inventory_item_id, movement_type, quantity, unit_cost, reference_note, site_id, movement_date) VALUES
(1, 'stock_in', 200, 2400, 'New container shipment received', NULL, date('now', '-8 days')),
(1, 'stock_out', 80, 2400, 'Cut & welded for Al-Noor parking bays', 1, date('now', '-2 days')),
(2, 'stock_out', 320, 850, 'Fabrication for Gulberg & Beacon frames', 1, date('now', '-3 days')),
(3, 'stock_out', 90, 320, 'Perimeter tension cables installed', 1, date('now', '-1 days')),
(4, 'stock_out', 550, 95, 'Laid in Villa #14 front lawn', 3, date('now', '-2 days')),
(5, 'stock_out', 28, 4500, 'Installed across Villa #14 and Farmhouse', 3, date('now', '-4 days')),
(6, 'stock_out', 25, 650, 'Border beds finishing', 4, date('now', '-6 days'));

-- Receivables & Payables
INSERT INTO account_entries (id, vertical_code, entry_type, party_name, party_phone, reference_title, total_amount, settled_amount, balance_amount, due_date, status, notes) VALUES
(1, 'tensile_shades', 'receivable', 'Al-Noor Motors Showroom', '0301-8899100', '6-Bay Parking Shade Contract', 680000, 350000, 330000, date('now', '+7 days'), 'partial', '50% advance received; balance on membrane install'),
(2, 'tensile_shades', 'receivable', 'Beacon Developers', '0300-5511220', 'Atrium Canopy Booking', 420000, 0, 420000, date('now', '+14 days'), 'open', 'Invoice #TS-108 issued'),
(3, 'landscaping', 'receivable', 'Mr. Fawad Khan (Villa #14)', '0302-9911882', 'Lawn Turf & Drip System', 245000, 150000, 95000, date('now', '+5 days'), 'partial', 'Final testing balance due'),
(4, 'landscaping', 'receivable', 'Horizon Estates', '0321-3344990', 'Farmhouse Walkway Hardscape', 310000, 310000, 0, date('now', '-2 days'), 'settled', 'Fully cleared via bank transfer'),
(5, 'tensile_shades', 'payable', 'Ravi Steel & Pipes Depot', '0300-8451122', 'Galvanized MS Pipes Batch', 275000, 150000, 125000, date('now', '+4 days'), 'partial', 'Remaining payment after cheque clearance'),
(6, 'landscaping', 'payable', 'Pattoki Nursery & Turf Farms', '0333-4499881', 'Bermuda Turf & Ornamental Plants', 140000, 0, 140000, date('now', '+6 days'), 'open', 'Supplier bill #PN-412');

INSERT INTO account_transactions (account_entry_id, amount, payment_method, transaction_date, notes) VALUES
(1, 350000, 'Bank Transfer', date('now', '-5 days'), 'Initial mobilization advance'),
(3, 150000, 'Cash', date('now', '-3 days'), 'First milestone received'),
(4, 310000, 'Bank Transfer', date('now', '-2 days'), 'Full & final settlement'),
(5, 150000, 'Cheque', date('now', '-4 days'), 'Part payment to steel supplier');

-- Customizer Seed Data (End-to-End Customizability)
INSERT OR IGNORE INTO custom_fields (target_entity, vertical_code, field_key, field_label, field_type, options_json, is_required, sort_order) VALUES
('leads_visits', 'all', 'estimated_area_sqft', 'Estimated Area (Sq. Ft.)', 'number', '[]', 0, 1),
('work_sites', 'tensile_shades', 'wind_load_kmh', 'Wind Load Rating (km/h)', 'number', '[]', 0, 1),
('inventory_items', 'all', 'supplier_name', 'Preferred Supplier', 'text', '[]', 0, 1);

INSERT INTO custom_statuses (target_entity, status_key, status_label, color_token, sort_order) VALUES
('leads_visits', 'vip_priority', 'VIP Priority', 'primary', 1),
('work_sites', 'awaiting_material', 'Awaiting Material', 'secondary', 1);

INSERT OR IGNORE INTO custom_modules (module_slug, module_name, vertical_code, description, checklist_template_json, is_active) VALUES
('site-quality-audit', 'Site Quality & Handover Checklist', 'all', 'Track pre-handover quality checks across Tensile Shades and Landscaping sites', '["Foundation / Soil Prep Verified","Material Grade Checked","Client Walkthrough Completed","Final Photos Archived"]', 1);

INSERT INTO custom_module_records (module_slug, vertical_code, title, status_label, checklist_state_json, record_data_json) VALUES
('site-quality-audit', 'tensile_shades', 'Al-Noor Parking Shade Pre-Handover', 'In Review', '[{"label":"Foundation / Soil Prep Verified","done":true},{"label":"Material Grade Checked","done":true},{"label":"Client Walkthrough Completed","done":false},{"label":"Final Photos Archived","done":false}]', '{"inspector":"Bilal Ahmed","bay_count":"6"}'),
('site-quality-audit', 'landscaping', 'Horizon Farmhouse Final Sign-off', 'Completed', '[{"label":"Foundation / Soil Prep Verified","done":true},{"label":"Material Grade Checked","done":true},{"label":"Client Walkthrough Completed","done":true},{"label":"Final Photos Archived","done":true}]', '{"inspector":"Kamran Raza","notes":"Client fully satisfied"}');
