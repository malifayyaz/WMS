const stockLedgerService = require('../utils/stockLedgerService');

function resolveDefaultMonth(rawMonth) {
  if (rawMonth) return String(rawMonth).trim();
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

const getPurchases = async (req, res, next) => {
  try {
    const month = resolveDefaultMonth(req.query.month);
    const scope = req.query.scope || 'combined';
    const coilCategory = req.query.coilCategory || 'all';

    const data = await stockLedgerService.getPurchaseLedger({ month, scope, coilCategory });
    res.json({ success: true, data });
  } catch (error) {
    if (error.statusCode === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    next(error);
  }
};

const getSales = async (req, res, next) => {
  try {
    const month = resolveDefaultMonth(req.query.month);
    const scope = req.query.scope || 'combined';
    const coilCategory = req.query.coilCategory || 'all';

    const data = await stockLedgerService.getSalesLedger({ month, scope, coilCategory });
    res.json({ success: true, data });
  } catch (error) {
    if (error.statusCode === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    next(error);
  }
};

const getSummary = async (req, res, next) => {
  try {
    const month = resolveDefaultMonth(req.query.month);
    const scope = req.query.scope || 'combined';

    const data = await stockLedgerService.getStockSummary({ month, scope });
    res.json({ success: true, data });
  } catch (error) {
    if (error.statusCode === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    next(error);
  }
};

module.exports = {
  getPurchases,
  getSales,
  getSummary,
};
