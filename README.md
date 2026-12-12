# Shade & Turf ERP — Field CRM & Auto-Backup System

100% free, local, self-hosted ERP, Field CRM, and Zero-Data-Loss Backup System built for **Tensile Shades** and **Landscaping** businesses.

## Free Tech Stack
- **Frontend:** Vanilla HTML5, CSS3, and ES Modules JavaScript (minimalist two-color Porcelain White & Cobalt Blue UI)
- **Backend:** Node.js + Express REST API
- **Database:** Local SQLite (`database/app.db`) using Node's built-in `node:sqlite` (`PRAGMA journal_mode = WAL`)
- **Backup Engine:** Built-in two-layer snapshot engine (`backups/instant/`, `backups/daily/`, `backups/pre_restore/`)

## Quick Start
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   npm start
   ```
3. Open in your browser:
   `http://localhost:3000`

## Key Capabilities
- **Dual Verticals:** Filter everything by `All Verticals`, `Tensile Shades`, or `Landscaping`.
- **Inventory & Stock:** Track `Stock In`, `Stock Out / Used`, `Available Stock`, site allocations, and low-stock alerts.
- **Receivables & Payables:** Manage client receivables and vendor payables with partial/full settlements and automatic balance recalculation.
- **Employees & Ledger:** Track monthly salaries, advances taken, payments given, net balances, and lead assignments.
- **Leads, Calls & Visits:** Track `Contacted` vs `Not Contacted`, `Pending Visit` vs `Visited`, and `OK` / `Not OK` / `Follow-up` outcomes, with one-click conversion to Active Work Sites.
- **System Customizer:** Add custom fields (`text`, `number`, `currency`, `date`, `select`, `checkbox`, `textarea`), custom statuses, and custom checklist modules anytime.
- **Two-Layer Auto-Backup & Full Restore:**
  - **Layer A (Instant Save Backup):** Every `POST`, `PATCH`, `PUT`, or `DELETE` automatically writes an atomic `.db` + `.json` snapshot into `backups/instant/`.
  - **Layer B (Daily Backup):** Automatically creates a daily `.db` + `.json` snapshot into `backups/daily/` on startup and every 24 hours.
  - **Full Restore:** One-click restore from any Daily, Instant, Pre-Restore, or uploaded `.json`/`.db` backup, always creating a `backups/pre_restore/` safety snapshot first.
