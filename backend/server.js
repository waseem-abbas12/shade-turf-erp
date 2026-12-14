const path = require('path');
const express = require('express');
const cors = require('cors');

const { getDb, DB_PATH } = require('./config/db');
const backupService = require('./services/backupService');

const dashboardRoutes = require('./routes/dashboard.routes');
const leadsVisitsRoutes = require('./routes/leadsVisits.routes');
const sitesRoutes = require('./routes/sites.routes');
const inventoryRoutes = require('./routes/inventory.routes');
const accountsRoutes = require('./routes/accounts.routes');
const employeesRoutes = require('./routes/employees.routes');
const customizerRoutes = require('./routes/customizer.routes');
const backupRoutes = require('./routes/backup.routes');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const FRONTEND_DIR = path.resolve(__dirname, '../frontend');

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Initialize SQLite database on boot
getDb();

// Ensure permanent cloud state is hydrated/synced before serving any API request
app.use('/api', async (req, _res, next) => {
  try {
    const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (req.path === '/backups/restore') {
      return next();
    }
    await backupService.ensureCloudSynced(isMutation);
    return next();
  } catch (err) {
    return next(err);
  }
});

app.get('/api/health', (_req, res) => {
  try {
    const db = getDb();
    const row = db.prepare('SELECT 1 AS ok').get();
    const journalRow = db.prepare('PRAGMA journal_mode').get();
    const backupData = backupService.listBackups();

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: {
        connected: row && row.ok === 1,
        path: DB_PATH,
        journalMode: journalRow ? Object.values(journalRow)[0] : 'unknown',
        ...backupService.getCloudStatus(),
      },
      backups: backupData.health,
    });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

app.use('/api/dashboard', dashboardRoutes);
app.use('/api/leads-visits', leadsVisitsRoutes);
app.use('/api/sites', sitesRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/accounts', accountsRoutes);
app.use('/api/employees', employeesRoutes);
app.use('/api/customizer', customizerRoutes);
app.use('/api/backups', backupRoutes);

// Serve static Vanilla HTML/CSS/JS frontend (allow .well-known for Android TWA assetlinks)
app.use(express.static(FRONTEND_DIR, { dotfiles: 'allow' }));

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
});

// Global error handler
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) {
    console.error('[Server Error]', err);
  }
  res.status(status).json({
    error: err.message || 'Internal Server Error',
  });
});

function startServer(port = PORT) {
  backupService.initBackupScheduler();
  return app.listen(port, () => {
    console.log(`Tensile Shades & Landscaping ERP/CRM running at http://localhost:${port}`);
    console.log(`SQLite DB (WAL mode): ${DB_PATH}`);
    console.log(`Backups Directory: ${backupService.BACKUPS_ROOT}`);
  });
}

if (require.main === module) {
  startServer();
}

module.exports = {
  app,
  startServer,
};
