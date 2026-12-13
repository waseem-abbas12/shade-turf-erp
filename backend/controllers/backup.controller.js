const path = require('path');
const backupService = require('../services/backupService');
const cloudStorage = require('../services/cloudStorageService');
const { asyncHandler, createHttpError } = require('./helpers');

const getBackups = asyncHandler(async (_req, res) => {
  const data = await backupService.listBackupsWithCloud();
  res.json(data);
});

const runBackupNow = asyncHandler(async (req, res) => {
  const { mode = 'both' } = req.body || {};
  const results = {};

  if (mode === 'daily' || mode === 'both') {
    results.daily = await backupService.ensureDailyBackup(true, 'manual_daily_run');
  }
  if (mode === 'instant' || mode === 'both') {
    results.instant = await backupService.createInstantBackup('manual_instant_run');
  }

  const list = await backupService.listBackupsWithCloud();
  res.status(201).json({ results, ...list });
});

const restoreFromBackup = asyncHandler(async (req, res) => {
  const { type, filename, jsonData, dbBase64 } = req.body || {};

  if (!jsonData && !dbBase64 && (!type || !filename)) {
    throw createHttpError(
      400,
      'Provide either (type + filename) of an existing backup or an uploaded jsonData / dbBase64 payload.'
    );
  }

  const outcome = await backupService.restoreBackup({ type, filename, jsonData, dbBase64 });
  const list = await backupService.listBackupsWithCloud();
  res.json({
    message: 'Full database & customizer restore completed successfully.',
    outcome,
    ...list,
  });
});

const exportJsonBackup = asyncHandler(async (_req, res) => {
  const payload = backupService.exportFullJsonData({
    backupType: 'export',
    reason: 'User downloaded JSON backup',
  });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="erp-crm-backup-${stamp}.json"`);
  res.send(JSON.stringify(payload, null, 2));
});

const downloadBackupFile = asyncHandler(async (req, res) => {
  const { type, filename } = req.params;
  try {
    const resolved = backupService.resolveSafeBackupPath(type, filename);
    return res.download(resolved, filename);
  } catch (err) {
    const cleanName = path.basename(String(filename || ''));
    if (cloudStorage.isCloudEnabled() && ['daily', 'pre_restore', 'instant'].includes(type) && cleanName.endsWith('.json')) {
      const payload = await cloudStorage.fetchCloudBackupJson(type, cleanName);
      if (payload) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${cleanName}"`);
        return res.send(JSON.stringify(payload, null, 2));
      }
    }
    throw err;
  }
});

module.exports = {
  getBackups,
  runBackupNow,
  restoreFromBackup,
  exportJsonBackup,
  downloadBackupFile,
};
