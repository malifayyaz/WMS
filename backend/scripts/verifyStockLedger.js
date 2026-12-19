/**
 * Verification script for stockLedgerService.js
 * Feeds the exact worked examples from sections A, B, C, and D and asserts every figure.
 *
 * Run: node scripts/verifyStockLedger.js
 */
const assert = require('assert');
const {
  buildMonthPurchaseLedger,
  buildMonthSalesLedger,
  computeMonthClosing,
  walkMonths,
} = require('../utils/stockLedgerService');

const fmt = (n) => Number(n).toLocaleString('en-US');

console.log('===================================================================');
console.log('1. WORKED EXAMPLE A — COIL PURCHASE LEDGER (December)');
console.log('===================================================================');

const decPurchaseLedger = buildMonthPurchaseLedger(
  { weightKg: 64606, amount: 15792419 },
  [
    {
      rowType: 'purchase',
      date: '2026-12-02',
      supplierName: 'Abid Saeed',
      coilCategory: 'Shiplet Coil',
      weightKg: 9082,
      ratePerKg: 244,
    },
    {
      rowType: 'purchase',
      date: '2026-12-05',
      supplierName: 'Farooq Steel',
      coilCategory: 'Patri Coil',
      weightKg: 9870,
      ratePerKg: 210,
    },
  ]
);

console.table(
  decPurchaseLedger.rows.map((r) => ({
    Type: r.rowType,
    Date: r.date || 'OPENING',
    Supplier: r.supplierName,
    Category: r.coilCategory || '-',
    WeightKg: fmt(r.weightKg),
    Rate: r.ratePerKg,
    Amount: fmt(r.amount),
    TotalWeight: fmt(r.totalWeight),
    TotalAmount: fmt(r.totalAmount),
    Average4dp: r.average,
  }))
);

assert.strictEqual(decPurchaseLedger.rows[0].totalWeight, 64606);
assert.strictEqual(decPurchaseLedger.rows[0].totalAmount, 15792419);
assert.strictEqual(decPurchaseLedger.rows[0].average, 244.442);

assert.strictEqual(decPurchaseLedger.rows[1].amount, 2216008);
assert.strictEqual(decPurchaseLedger.rows[1].totalWeight, 73688);
assert.strictEqual(decPurchaseLedger.rows[1].totalAmount, 18008427);
assert.strictEqual(decPurchaseLedger.rows[1].average, 244.3875);

assert.strictEqual(decPurchaseLedger.rows[2].amount, 2072700);
assert.strictEqual(decPurchaseLedger.rows[2].totalWeight, 83558);
assert.strictEqual(decPurchaseLedger.rows[2].totalAmount, 20081127);
assert.strictEqual(decPurchaseLedger.rows[2].average, 240.3256);

console.log('PASS: Example A matches exact weights, amounts, and 4-decimal averages.\n');

console.log('===================================================================');
console.log('2. WORKED EXAMPLE B — WIRE SOLD LEDGER (December)');
console.log('===================================================================');

const decSalesLedger = buildMonthSalesLedger([
  {
    rowType: 'sale',
    date: '2026-12-01',
    partyName: 'Amir Shahdra',
    wireNumber: 19,
    coilCategory: 'Shiplet Coil',
    weightKg: 2070,
    ratePerKg: 310,
    _sortId: '1',
  },
  {
    rowType: 'sale',
    date: '2026-12-01',
    partyName: 'Abdul Wahid',
    wireNumber: 18,
    coilCategory: 'Shiplet Coil',
    weightKg: 310,
    ratePerKg: 300,
    _sortId: '2',
  },
]);

console.table(
  decSalesLedger.rows.map((r) => ({
    Date: r.date,
    Party: r.partyName,
    Wire: r.wireNumber,
    WeightKg: fmt(r.weightKg),
    TotalWeight: fmt(r.totalWeight),
    Rate: r.ratePerKg,
    Amount: fmt(r.amount),
    TotalAmount: fmt(r.totalAmount),
  }))
);

assert.strictEqual(decSalesLedger.rows[0].amount, 641700);
assert.strictEqual(decSalesLedger.rows[0].totalWeight, 2070);
assert.strictEqual(decSalesLedger.rows[0].totalAmount, 641700);

assert.strictEqual(decSalesLedger.rows[1].amount, 93000);
assert.strictEqual(decSalesLedger.rows[1].totalWeight, 2380);
assert.strictEqual(decSalesLedger.rows[1].totalAmount, 734700);

console.log('PASS: Example B matches exact weights, amounts, and running totals.\n');

console.log('===================================================================');
console.log('3. WORKED EXAMPLE C — MONTH-TO-MONTH CHAIN (Nov -> Dec)');
console.log('===================================================================');

const chainResult = walkMonths({
  startMonth: '2026-11',
  targetMonth: '2026-12',
  initialOpening: { weightKg: 20000, amount: 20000 * 244.442 },
  purchasesByMonth: {
    '2026-11': [
      {
        rowType: 'purchase',
        date: '2026-11-10',
        supplierName: 'Nov Supplier',
        coilCategory: 'Shiplet Coil',
        weightKg: 65000,
        ratePerKg: 244.442,
      },
    ],
    '2026-12': [
      {
        rowType: 'purchase',
        date: '2026-12-02',
        supplierName: 'Abid Saeed',
        coilCategory: 'Shiplet Coil',
        weightKg: 9082,
        ratePerKg: 244,
      },
      {
        rowType: 'purchase',
        date: '2026-12-05',
        supplierName: 'Farooq Steel',
        coilCategory: 'Patri Coil',
        weightKg: 9870,
        ratePerKg: 210,
      },
    ],
  },
  salesByMonth: {
    '2026-11': [
      {
        rowType: 'sale',
        date: '2026-11-20',
        partyName: 'Nov Customers',
        wireNumber: 18,
        coilCategory: 'Shiplet Coil',
        weightKg: 20394,
        ratePerKg: 300,
      },
    ],
    '2026-12': [
      {
        rowType: 'sale',
        date: '2026-12-01',
        partyName: 'Amir Shahdra',
        wireNumber: 19,
        coilCategory: 'Shiplet Coil',
        weightKg: 2070,
        ratePerKg: 310,
        _sortId: '1',
      },
      {
        rowType: 'sale',
        date: '2026-12-01',
        partyName: 'Abdul Wahid',
        wireNumber: 18,
        coilCategory: 'Shiplet Coil',
        weightKg: 310,
        ratePerKg: 300,
        _sortId: '2',
      },
    ],
  },
});

console.table(
  chainResult.history.map((h) => ({
    Month: h.month,
    OpeningKg: fmt(h.opening.weightKg),
    PurchasesKg: fmt(h.purchases.weightKg),
    AvailableKg: fmt(h.available.weightKg),
    SoldKg: fmt(h.sold.weightKg),
    ClosingKg: fmt(h.closing.weightKg),
    ClosingRate: h.closing.ratePerKg,
    ClosingAmount: fmt(h.closing.amount),
  }))
);

assert.strictEqual(chainResult.history[0].available.weightKg, 85000);
assert.strictEqual(chainResult.history[0].sold.weightKg, 20394);
assert.strictEqual(chainResult.history[0].closing.weightKg, 64606);
assert.strictEqual(chainResult.history[1].opening.weightKg, 64606);
assert.strictEqual(chainResult.history[1].available.weightKg, 83558);
assert.strictEqual(chainResult.history[1].sold.weightKg, 2380);
assert.strictEqual(chainResult.history[1].closing.weightKg, 81178);

console.log('PASS: Example C (20,000 + 65,000 = 85,000 - 20,394 = 64,606 kg) chains cleanly into Dec.\n');

console.log('===================================================================');
console.log('4. RULE D CHECKS — ZERO-RATE PROCESSING ARRIVAL, RETURNS & TAGS');
console.log('===================================================================');

const ruleDPurchases = buildMonthPurchaseLedger(
  { weightKg: 10000, amount: 2400000 }, // avg = 240.0000
  [
    {
      rowType: 'processing_arrival',
      date: '2026-12-03',
      supplierName: 'Imran Processing',
      coilCategory: 'Shiplet Coil',
      weightKg: 5000,
      ratePerKg: 0, // must use running avg 240 so average stays 240
      tag: 'Processing',
    },
    {
      rowType: 'coil_return',
      date: '2026-12-06',
      supplierName: 'Abid Saeed',
      coilCategory: 'Shiplet Coil',
      weightKg: -1000,
      ratePerKg: 244,
      amount: -244000,
      isReturn: true,
    },
  ]
);

assert.strictEqual(ruleDPurchases.rows[1].ratePerKg, 240);
assert.strictEqual(ruleDPurchases.rows[1].average, 240);
assert.strictEqual(ruleDPurchases.rows[1].tag, 'Processing');
assert.strictEqual(ruleDPurchases.rows[2].weightKg, -1000);
assert.strictEqual(ruleDPurchases.rows[2].amount, -244000);
assert.strictEqual(ruleDPurchases.available.weightKg, 14000);

const ruleDSales = buildMonthSalesLedger([
  {
    rowType: 'processing_delivery',
    date: '2026-12-07',
    partyName: 'Imran Processing',
    wireNumber: 18,
    coilCategory: 'Shiplet Coil',
    weightKg: 3000,
    ratePerKg: 18, // labour rate
    amount: 54000,
    tag: 'Processing',
  },
  {
    rowType: 'processing_excess',
    date: '2026-12-08',
    partyName: 'Imran Processing',
    wireNumber: null,
    coilCategory: 'Shiplet Coil',
    weightKg: 500,
    ratePerKg: 305, // excess sale rate
    amount: 152500,
    tag: 'Processing',
  },
  {
    rowType: 'wire_return',
    date: '2026-12-09',
    partyName: 'Amir Shahdra',
    wireNumber: 19,
    coilCategory: 'Shiplet Coil',
    weightKg: -200,
    ratePerKg: 310,
    amount: -62000,
    isReturn: true,
  },
]);

assert.strictEqual(ruleDSales.sold.weightKg, 3300);
assert.strictEqual(ruleDSales.sold.amount, 144500);
assert.strictEqual(ruleDSales.rows[0].tag, 'Processing');
assert.strictEqual(ruleDSales.rows[1].tag, 'Processing');

const ruleDClosing = computeMonthClosing(ruleDPurchases, ruleDSales);
assert.strictEqual(ruleDClosing.weightKg, 10700);

console.log('PASS: Zero-rate processing arrival preserves running avg (240.0000); returns & Processing tags verified.');
console.log('\nALL VERIFICATION CHECKS PASSED!');
