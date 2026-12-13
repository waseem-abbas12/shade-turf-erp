const { app } = require('../backend/server');
const backupService = require('../backend/services/backupService');

let initialized = false;

module.exports = async (req, res) => {
  if (!initialized) {
    initialized = true;
    try {
      await backupService.ensureCloudSynced(false);
      await backupService.ensureDailyBackup(false, 'serverless_cold_start');
    } catch (err) {
      console.error('[Vercel Init] Cold start sync/backup warning:', err.message);
    }
  }
  return app(req, res);
};
