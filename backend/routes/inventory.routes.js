const express = require('express');
const {
  listInventory,
  createInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
  addStockMovement,
} = require('../controllers/inventory.controller');

const router = express.Router();
router.get('/', listInventory);
router.post('/', createInventoryItem);
router.patch('/:id', updateInventoryItem);
router.delete('/:id', deleteInventoryItem);
router.post('/:id/movements', addStockMovement);

module.exports = router;
