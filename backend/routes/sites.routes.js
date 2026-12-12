const express = require('express');
const {
  listSites,
  createSite,
  updateSite,
  deleteSite,
} = require('../controllers/sites.controller');

const router = express.Router();
router.get('/', listSites);
router.post('/', createSite);
router.patch('/:id', updateSite);
router.delete('/:id', deleteSite);

module.exports = router;
