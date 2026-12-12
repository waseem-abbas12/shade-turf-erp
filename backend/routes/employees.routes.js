const express = require('express');
const {
  listEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  addEmployeeLedgerEntry,
} = require('../controllers/employees.controller');

const router = express.Router();
router.get('/', listEmployees);
router.post('/', createEmployee);
router.patch('/:id', updateEmployee);
router.delete('/:id', deleteEmployee);
router.post('/:id/ledger', addEmployeeLedgerEntry);

module.exports = router;
