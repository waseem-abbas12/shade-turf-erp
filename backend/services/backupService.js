const fs = require('fs');
const path = require('path');
const { WRITABLE_ROOT, IS_VERCEL, DB_PATH, SCHEMA_PATH, DatabaseSync, getDb, closeDb, reopenDb } = require('../config/db');
const cloudStorage = require('./cloudStorageService');

const BACKUPS_ROOT = path.join(WRITABLE_ROOT, 'backups');
const BACKUP_DIRS = {
  instant: path.join(BACKUPS_ROOT, 'instant'),
  daily: path.join(BACKUPS_ROOT, 'daily'),
  pre_restore: path.join(BACKUPS_ROOT, 'pre_restore'),
};

const RETENTION_LIMITS = {
  instant: 100, // Keep last 100 instant snapshots (.db + .json pairs)
  daily: 60,    // Keep last 60 daily backups
  pre_restore: 30,
};

// Dependency-ordered tables for consistent JSON export and restore
const TABLE_ORDER = [
  'verticals',
  'employees',
  'employee_ledger',
  'leads_visits',
  'work_sites',
  'inventory_items',
  'stock_movements',
  'account_entries',
  'account_transactions',
  'custom_fields',
  'custom_statuses',
  'custom_modules',
  'custom_module_records',
];

let schedulerTimer = null;
let lastSchedulerCheck = null;
let lastBackupError = null;

function ensureBackupDirs() {
  Object.values(BACKUP_DIRS).forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

function getFileSafeTimestamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function getTodayDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function atomicWriteFileSync(targetPath, content) {
  const dir = path.dirname(targetPath);
  const base = path.basename(targetPath);
  const tempPath = path.join(dir, `.tmp-${process.pid}-${Date.now()}-${base}`);
  fs.writeFileSync(tempPath, content, 'utf8');
  fs.renameSync(tempPath, targetPath);
}

function atomicCopyFileSync(sourcePath, targetPath) {
  const dir = path.dirname(targetPath);
  const base = path.basename(targetPath);
  const tempPath = path.join(dir, `.tmp-${process.pid}-${Date.now()}-${base}`);
  fs.copyFileSync(sourcePath, tempPath);
  fs.renameSync(tempPath, targetPath);
}

function exportFullJsonData(meta = {}) {
  const db = getDb();
  const tables = {};

  const readAll = db.transaction(() => {
    for (const tableName of TABLE_ORDER) {
      tables[tableName] = db.prepare(`SELECT * FROM ${tableName}`).all();
    }
  });
  readAll();

  return {
    format: 'tensile-landscaping-erp-backup-v1',
    createdAt: new Date().toISOString(),
    backupType: meta.backupType || 'manual',
    reason: meta.reason || 'Snapshot export',
    tables,
  };
}

async function createBackupSnapshot(type, baseName, reason = '') {
  ensureBackupDirs();
  const dir = BACKUP_DIRS[type];
  if (!dir) {
    throw new Error(`Invalid backup type: ${type}`);
  }

  const db = getDb();
  const dbTarget = path.join(dir, `${baseName}.db`);
  const jsonTarget = path.join(dir, `${baseName}.json`);
  const tempDbPath = path.join(dir, `.tmp-${process.pid}-${Date.now()}-${baseName}.db`);

  try {
    // 1. Safe SQLite online backup into temp file, then atomic rename
    await db.backup(tempDbPath);
    fs.renameSync(tempDbPath, dbTarget);

    // 2. Consistent JSON export bundle written atomically
    const payload = exportFullJsonData({ backupType: type, reason });
    atomicWriteFileSync(jsonTarget, JSON.stringify(payload, null, 2));

    // 3. Persist permanently to Private Vercel Blob when configured
    if (cloudStorage.isCloudEnabled()) {
      await cloudStorage.syncLiveStateToCloud(payload);
      if (type === 'daily' || type === 'pre_restore') {
        await cloudStorage.saveCloudBackupSnapshot(type, `${baseName}.json`, payload);
      }
    }

    lastBackupError = null;
    pruneBackups(type);

    const dbStat = fs.statSync(dbTarget);
    const jsonStat = fs.statSync(jsonTarget);

    return {
      type,
      baseName,
      dbFilename: `${baseName}.db`,
      jsonFilename: `${baseName}.json`,
      dbSizeBytes: dbStat.size,
      jsonSizeBytes: jsonStat.size,
      createdAt: payload.createdAt,
      reason,
    };
  } catch (err) {
    if (fs.existsSync(tempDbPath)) {
      try {
        fs.unlinkSync(tempDbPath);
      } catch (_cleanupErr) {
        // ignore
      }
    }
    lastBackupError = err.message;
    throw err;
  }
}

function pruneBackups(type) {
  const limit = RETENTION_LIMITS[type];
  const dir = BACKUP_DIRS[type];
  if (!limit || !dir || !fs.existsSync(dir)) return;

  const files = fs.readdirSync(dir).filter((f) => !f.startsWith('.tmp-'));
  const dbFiles = files
    .filter((f) => f.endsWith('.db'))
    .map((f) => {
      const fullPath = path.join(dir, f);
      return { name: f, mtimeMs: fs.statSync(fullPath).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  if (dbFiles.length > limit) {
    const toRemove = dbFiles.slice(limit);
    for (const item of toRemove) {
      const base = item.name.replace(/\.db$/, '');
      const dbPath = path.join(dir, `${base}.db`);
      const jsonPath = path.join(dir, `${base}.json`);
      if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
      if (fs.existsSync(jsonPath)) fs.unlinkSync(jsonPath);
    }
  }
}

async function createInstantBackup(reason = 'data_mutation') {
  const stamp = getFileSafeTimestamp();
  const baseName = `backup-instant-${stamp}`;
  return createBackupSnapshot('instant', baseName, reason);
}

async function ensureDailyBackup(force = false, reason = 'scheduled_daily') {
  ensureBackupDirs();
  const todayStr = getTodayDateString();
  const baseName = `backup-daily-${todayStr}`;
  const dailyDbPath = path.join(BACKUP_DIRS.daily, `${baseName}.db`);

  if (!force && fs.existsSync(dailyDbPath)) {
    return { skipped: true, reason: 'Daily backup already exists for today', dbFilename: `${baseName}.db` };
  }

  if (!force && cloudStorage.isCloudEnabled()) {
    const cloudItems = await cloudStorage.listCloudBackups();
    const existingCloudDaily = cloudItems.find((b) => b.type === 'daily' && b.filename === `${baseName}.json`);
    if (existingCloudDaily) {
      return { skipped: true, reason: 'Daily backup already exists in permanent cloud storage', dbFilename: `${baseName}.json` };
    }
  }

  return createBackupSnapshot('daily', baseName, reason);
}

async function createPreRestoreBackup(reason = 'pre_restore_safety') {
  const stamp = getFileSafeTimestamp();
  const baseName = `backup-pre-restore-${stamp}`;
  return createBackupSnapshot('pre_restore', baseName, reason);
}

function listFolderBackups(type) {
  ensureBackupDirs();
  const dir = BACKUP_DIRS[type];
  const entries = fs.readdirSync(dir).filter((f) => !f.startsWith('.tmp-') && (f.endsWith('.db') || f.endsWith('.json')));

  return entries
    .map((filename) => {
      const fullPath = path.join(dir, filename);
      const stat = fs.statSync(fullPath);
      const format = filename.endsWith('.db') ? 'db' : 'json';
      return {
        filename,
        type,
        format,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        mtimeMs: stat.mtimeMs,
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .map(({ mtimeMs, ...rest }) => rest);
}

function listBackups() {
  const daily = listFolderBackups('daily');
  const instant = listFolderBackups('instant');
  const pre_restore = listFolderBackups('pre_restore');

  const all = [...daily, ...instant, ...pre_restore];
  const totalSizeBytes = all.reduce((acc, item) => acc + item.sizeBytes, 0);

  return {
    daily,
    instant,
    pre_restore,
    health: {
      schedulerActive: Boolean(schedulerTimer),
      lastSchedulerCheck,
      lastBackupError,
      lastDailyBackup: daily.find((b) => b.format === 'db') || daily[0] || null,
      lastInstantBackup: instant.find((b) => b.format === 'db') || instant[0] || null,
      totalFiles: all.length,
      totalSnapshots: daily.filter((b) => b.format === 'db').length + instant.filter((b) => b.format === 'db').length + pre_restore.filter((b) => b.format === 'db').length,
      totalSizeBytes,
      retention: RETENTION_LIMITS,
      ...cloudStorage.getCloudStatus(),
    },
  };
}

async function listBackupsWithCloud() {
  const localData = listBackups();
  if (!cloudStorage.isCloudEnabled()) {
    return localData;
  }

  const cloudItems = await cloudStorage.listCloudBackups(true);
  const mergeGroup = (localItems, type) => {
    const seen = new Set(localItems.map((item) => item.filename));
    const additions = cloudItems.filter((item) => item.type === type && !seen.has(item.filename));
    return [...localItems, ...additions].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  };

  const daily = mergeGroup(localData.daily, 'daily');
  const instant = mergeGroup(localData.instant, 'instant');
  const pre_restore = mergeGroup(localData.pre_restore, 'pre_restore');
  const all = [...daily, ...instant, ...pre_restore];
  const totalSizeBytes = all.reduce((acc, item) => acc + item.sizeBytes, 0);

  return {
    daily,
    instant,
    pre_restore,
    health: {
      ...localData.health,
      lastDailyBackup: daily[0] || localData.health.lastDailyBackup,
      totalFiles: all.length,
      totalSizeBytes,
      ...cloudStorage.getCloudStatus(),
    },
  };
}

function resolveSafeBackupPath(type, filename) {
  if (!['instant', 'daily', 'pre_restore'].includes(type)) {
    throw new Error('Invalid backup type. Expected instant, daily, or pre_restore.');
  }
  const cleanName = path.basename(String(filename || ''));
  if (!cleanName || cleanName !== filename || !/^[a-zA-Z0-9._-]+\.(db|json)$/.test(cleanName)) {
    throw new Error('Invalid backup filename.');
  }
  const targetDir = BACKUP_DIRS[type];
  const resolved = path.resolve(targetDir, cleanName);
  if (!resolved.startsWith(path.resolve(targetDir) + path.sep)) {
    throw new Error('Unsafe backup path rejected.');
  }
  if (!fs.existsSync(resolved)) {
    throw new Error(`Backup file not found: ${type}/${cleanName}`);
  }
  return resolved;
}

function validateSqliteBackupFile(dbFilePath) {
  const dir = path.dirname(dbFilePath);
  const probePath = path.join(dir, `.tmp-probe-${process.pid}-${Date.now()}.db`);
  fs.copyFileSync(dbFilePath, probePath);
  try {
    const probeDb = new DatabaseSync(probePath, { readOnly: true });
    try {
      const tables = probeDb
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .all()
        .map((r) => r.name);
      const required = ['verticals', 'employees', 'leads_visits', 'work_sites', 'inventory_items', 'account_entries'];
      for (const reqTable of required) {
        if (!tables.includes(reqTable)) {
          throw new Error(`Invalid SQLite backup: missing table "${reqTable}"`);
        }
      }
    } finally {
      probeDb.close();
    }
  } finally {
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(probePath + suffix)) {
        try {
          fs.unlinkSync(probePath + suffix);
        } catch (_err) {
          // ignore
        }
      }
    }
  }
}

function restoreFromJsonPayload(payload) {
  if (!payload || typeof payload !== 'object' || !payload.tables || typeof payload.tables !== 'object') {
    throw new Error('Invalid JSON backup structure: missing "tables" object.');
  }

  const db = getDb();
  db.pragma('foreign_keys = OFF');
  try {
    const restoreTx = db.transaction(() => {
      // Clear tables in reverse dependency order
      for (const tableName of [...TABLE_ORDER].reverse()) {
        db.prepare(`DELETE FROM ${tableName}`).run();
      }
      // Reset autoincrement sequences if sqlite_sequence exists
      const hasSeq = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'").get();
      if (hasSeq) {
        db.prepare('DELETE FROM sqlite_sequence').run();
      }

      // Re-insert rows in dependency order
      for (const tableName of TABLE_ORDER) {
        const rows = Array.isArray(payload.tables[tableName]) ? payload.tables[tableName] : [];
        if (rows.length === 0) continue;

        const validCols = db
          .prepare(`PRAGMA table_info(${tableName})`)
          .all()
          .map((c) => c.name);

        const rowKeys = Object.keys(rows[0]).filter((k) => validCols.includes(k));
        if (rowKeys.length === 0) continue;

        const placeholders = rowKeys.map(() => '?').join(', ');
        const colList = rowKeys.map((k) => `"${k}"`).join(', ');
        const insertStmt = db.prepare(`INSERT INTO ${tableName} (${colList}) VALUES (${placeholders})`);

        for (const row of rows) {
          const values = rowKeys.map((k) => (row[k] === undefined ? null : row[k]));
          insertStmt.run(...values);
        }
      }
    });

    restoreTx();
  } finally {
    db.pragma('foreign_keys = ON');
  }

  const fkViolations = db.pragma('foreign_key_check');
  if (Array.isArray(fkViolations) && fkViolations.length > 0) {
    throw new Error(`Foreign key integrity check failed after JSON restore (${fkViolations.length} issues).`);
  }
}

async function restoreBackup({ type, filename, jsonData, dbBase64 }) {
  // Ensure pre-restore reads latest state before capturing safety snapshot
  if (cloudStorage.isCloudEnabled() && !jsonData && !dbBase64) {
    await ensureCloudSynced(true);
  }

  // Always take a pre-restore safety snapshot before changing anything
  const safetySnapshot = await createPreRestoreBackup(
    filename ? `before_restore_${type}_${filename}` : 'before_uploaded_restore'
  );

  const syncRestoredToCloud = async (sourceLabel) => {
    if (cloudStorage.isCloudEnabled()) {
      const payload = exportFullJsonData({
        backupType: 'restore',
        reason: `Restored from ${sourceLabel}`,
      });
      await cloudStorage.syncLiveStateToCloud(payload);
    }
  };

  if (jsonData) {
    const parsed = typeof jsonData === 'string' ? JSON.parse(jsonData) : jsonData;
    restoreFromJsonPayload(parsed);
    await syncRestoredToCloud('uploaded_json');
    return {
      restoredFrom: 'uploaded_json',
      safetySnapshot,
    };
  }

  if (dbBase64) {
    ensureBackupDirs();
    const tempUploadDb = path.join(BACKUP_DIRS.pre_restore, `.tmp-upload-${process.pid}-${Date.now()}.db`);
    try {
      const cleanBase64 = String(dbBase64).replace(/^data:[^;]+;base64,/, '');
      fs.writeFileSync(tempUploadDb, Buffer.from(cleanBase64, 'base64'));
      validateSqliteBackupFile(tempUploadDb);
      closeDb();
      for (const suffix of ['-wal', '-shm']) {
        if (fs.existsSync(DB_PATH + suffix)) {
          fs.unlinkSync(DB_PATH + suffix);
        }
      }
      atomicCopyFileSync(tempUploadDb, DB_PATH);
      const db = reopenDb();
      db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
      await syncRestoredToCloud('uploaded_db');
      return {
        restoredFrom: 'uploaded_db',
        safetySnapshot,
      };
    } finally {
      if (fs.existsSync(tempUploadDb)) fs.unlinkSync(tempUploadDb);
    }
  }

  let resolvedPath = null;
  try {
    resolvedPath = resolveSafeBackupPath(type, filename);
  } catch (err) {
    if (cloudStorage.isCloudEnabled() && String(filename || '').endsWith('.json')) {
      const cleanName = path.basename(String(filename || ''));
      const cloudPayload = await cloudStorage.fetchCloudBackupJson(type, cleanName);
      if (cloudPayload) {
        restoreFromJsonPayload(cloudPayload);
        await syncRestoredToCloud(`${type}/${cleanName} (cloud)`);
        return {
          restoredFrom: `${type}/${cleanName}`,
          format: 'json',
          safetySnapshot,
        };
      }
    }
    throw err;
  }

  if (resolvedPath.endsWith('.json')) {
    const raw = fs.readFileSync(resolvedPath, 'utf8');
    const parsed = JSON.parse(raw);
    restoreFromJsonPayload(parsed);
    await syncRestoredToCloud(`${type}/${filename}`);
    return {
      restoredFrom: `${type}/${filename}`,
      format: 'json',
      safetySnapshot,
    };
  }

  // .db file restore
  validateSqliteBackupFile(resolvedPath);
  closeDb();
  for (const suffix of ['-wal', '-shm']) {
    if (fs.existsSync(DB_PATH + suffix)) {
      fs.unlinkSync(DB_PATH + suffix);
    }
  }
  atomicCopyFileSync(resolvedPath, DB_PATH);
  const db = reopenDb();
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  await syncRestoredToCloud(`${type}/${filename}`);

  return {
    restoredFrom: `${type}/${filename}`,
    format: 'db',
    safetySnapshot,
  };
}

async function ensureCloudSynced(isMutation = false) {
  return cloudStorage.ensureSyncedFromCloud({
    isMutation,
    exportPayloadFn: exportFullJsonData,
    restorePayloadFn: restoreFromJsonPayload,
  });
}

function initBackupScheduler() {
  ensureBackupDirs();
  // Run daily check immediately on startup
  ensureDailyBackup(false, 'startup_daily_check')
    .then(() => {
      lastSchedulerCheck = new Date().toISOString();
    })
    .catch((err) => {
      lastBackupError = err.message;
      console.error('[BackupScheduler] Startup daily backup check failed:', err);
    });

  // Check every hour (skip persistent interval in serverless environments)
  if (IS_VERCEL) {
    return;
  }
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
  }
  const ONE_HOUR_MS = 60 * 60 * 1000;
  schedulerTimer = setInterval(() => {
    lastSchedulerCheck = new Date().toISOString();
    ensureDailyBackup(false, 'scheduled_daily').catch((err) => {
      lastBackupError = err.message;
      console.error('[BackupScheduler] Periodic daily backup failed:', err);
    });
  }, ONE_HOUR_MS);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}

module.exports = {
  BACKUPS_ROOT,
  BACKUP_DIRS,
  exportFullJsonData,
  createInstantBackup,
  ensureDailyBackup,
  createPreRestoreBackup,
  listBackups,
  listBackupsWithCloud,
  restoreBackup,
  resolveSafeBackupPath,
  initBackupScheduler,
  ensureCloudSynced,
  getCloudStatus: cloudStorage.getCloudStatus,
};
