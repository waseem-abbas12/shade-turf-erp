const express = require('express');
const {
  listAccounts,
  createAccount,
  updateAccount,
  deleteAccount,
  recordPayment,
} = require('../controllers/accounts.controller');

const router = express.Router();
router.get('/', listAccounts);
router.post('/', createAccount);
router.patch('/:id', updateAccount);
router.delete('/:id', deleteAccount);
router.post('/:id/payments', recordPayment);

module.exports = router;
