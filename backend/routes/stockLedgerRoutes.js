const express = require('express');
const router = express.Router();
const stockLedgerController = require('../controllers/stockLedgerController');

// Read-only routes: authenticated via authMiddleware in server.js; viewers allowed.
router.get('/purchases', stockLedgerController.getPurchases);
router.get('/sales', stockLedgerController.getSales);
router.get('/summary', stockLedgerController.getSummary);

module.exports = router;
