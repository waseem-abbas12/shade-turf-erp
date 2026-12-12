const express = require('express');
const {
  listLeadsVisits,
  createLeadVisit,
  updateLeadVisit,
  deleteLeadVisit,
} = require('../controllers/leadsVisits.controller');

const router = express.Router();
router.get('/', listLeadsVisits);
router.post('/', createLeadVisit);
router.patch('/:id', updateLeadVisit);
router.delete('/:id', deleteLeadVisit);

module.exports = router;
