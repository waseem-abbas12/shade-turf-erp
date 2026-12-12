const express = require('express');
const {
  getBackups,
  runBackupNow,
  restoreFromBackup,
  exportJsonBackup,
  downloadBackupFile,
} = require('../controllers/backup.controller');

const router = express.Router();

router.get('/', getBackups);
router.post('/run', runBackupNow);
router.post('/restore', restoreFromBackup);
router.get('/export-json', exportJsonBackup);
router.get('/download/:type/:filename', downloadBackupFile);

module.exports = router;
