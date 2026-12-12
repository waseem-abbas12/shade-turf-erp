const express = require('express');
const {
  getSchema,
  createField,
  deleteField,
  createStatus,
  deleteStatus,
  createModule,
  updateModule,
  deleteModule,
  listModuleRecords,
  createModuleRecord,
  updateModuleRecord,
  deleteModuleRecord,
} = require('../controllers/customizer.controller');

const router = express.Router();

router.get('/schema', getSchema);
router.post('/fields', createField);
router.delete('/fields/:id', deleteField);

router.post('/statuses', createStatus);
router.delete('/statuses/:id', deleteStatus);

router.post('/modules', createModule);
router.patch('/modules/:slug', updateModule);
router.delete('/modules/:slug', deleteModule);

router.get('/modules/:slug/records', listModuleRecords);
router.post('/modules/:slug/records', createModuleRecord);
router.patch('/modules/:slug/records/:id', updateModuleRecord);
router.delete('/modules/:slug/records/:id', deleteModuleRecord);

module.exports = router;
