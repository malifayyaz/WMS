const RawMaterial = require('../models/RawMaterial');
const Order = require('../models/Order');
const JobWork = require('../models/JobWork');
const PeriodClose = require('../models/PeriodClose');
const OpeningBalance = require('../models/OpeningBalance');
const { COIL_CATEGORIES } = require('./wireConfig');

const VALID_SCOPES = ['combined', 'regular', 'processing'];
const VALID_CATEGORIES = ['all', 'Shiplet', 'Patri'];

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const round4 = (n) => Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;

/**
 * Normalize coilCategory filter input ('all' | 'Shiplet' | 'Patri' | 'Shiplet Coil' | 'Patri Coil').
 * Returns { key: 'all' | 'Shiplet' | 'Patri', dbValue: null | 'Shiplet Coil' | 'Patri Coil' }.
 */
function normalizeCategoryFilter(raw) {
  if (!raw || String(raw).trim().toLowerCase() === 'all') {
    return { key: 'all', dbValue: null };
  }
  const s = String(raw).trim().toLowerCase();
  if (s === 'shiplet' || s === 'shiplet coil') {
    return { key: 'Shiplet', dbValue: COIL_CATEGORIES.SHIPLET };
  }
  if (s === 'patri' || s === 'patri coil') {
    return { key: 'Patri', dbValue: COIL_CATEGORIES.PATRI };
  }
  return null;
}

/**
 * Normalize a stored record's coilCategory string strictly from the record's own field
 * (never inferred from wireNumber).
 */
function normalizeRecordCategory(value) {
  if (!value) return '';
  const s = String(value).trim().toLowerCase();
  if (s === 'shiplet' || s === 'shiplet coil') return COIL_CATEGORIES.SHIPLET;
  if (s === 'patri' || s === 'patri coil') return COIL_CATEGORIES.PATRI;
  return String(value).trim();
}

function matchesCategoryFilter(recordCategory, categoryFilter) {
  if (!categoryFilter || !categoryFilter.dbValue) return true;
  return normalizeRecordCategory(recordCategory) === categoryFilter.dbValue;
}

/**
 * Parse 'YYYY-MM' into { year, month (1-12), key: 'YYYY-MM' } or null if invalid.
 */
function parseMonthParam(monthStr) {
  if (!monthStr || typeof monthStr !== 'string') return null;
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthStr.trim());
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]), key: `${m[1]}-${m[2]}` };
}

function formatMonthKey(date) {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date.trim())) {
    return date.trim().slice(0, 7);
  }
  const d = new Date(date);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getMonthBoundaries(year, month) {
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  return { start, end };
}

function getNextMonth(year, month) {
  if (month === 12) return { year: year + 1, month: 1, key: `${year + 1}-01` };
  const nextM = month + 1;
  return { year, month: nextM, key: `${year}-${String(nextM).padStart(2, '0')}` };
}

function enumerateMonths(startKey, endKey) {
  const start = parseMonthParam(startKey);
  const end = parseMonthParam(endKey);
  if (!start || !end) return [];
  if (start.key > end.key) return [];
  const result = [];
  let cur = start;
  while (cur.key <= end.key) {
    result.push(cur);
    cur = getNextMonth(cur.year, cur.month);
  }
  return result;
}

function compareByDateAsc(a, b) {
  const ta = new Date(a.date).getTime();
  const tb = new Date(b.date).getTime();
  if (ta !== tb) return ta - tb;
  const ca = a._sortTime != null ? a._sortTime : 0;
  const cb = b._sortTime != null ? b._sortTime : 0;
  if (ca !== cb) return ca - cb;
  return String(a._sortId || '').localeCompare(String(b._sortId || ''));
}

/**
 * Pure builder: Coil Purchase Ledger for a single calendar month.
 *
 * @param {object} opening - { weightKg, amount, ratePerKg? }
 * @param {Array<object>} arrivalEvents - unsorted month events:
 *   {
 *     rowType: 'purchase' | 'coil_return' | 'processing_arrival',
 *     date: Date | string,
 *     supplierName: string,
 *     coilCategory: string,
 *     weightKg: number,       // negative for coil_return
 *     ratePerKg: number,      // 0 or null on processing_arrival => uses running average at that moment
 *     amount?: number,        // optional override; otherwise computed as weightKg * effectiveRate
 *     tag?: 'Processing' | null,
 *     isReturn?: boolean,
 *     sourceId?: string,
 *     sourceModel?: string,
 *     _sortTime?: number,
 *     _sortId?: string,
 *   }
 */
function buildMonthPurchaseLedger(opening, arrivalEvents) {
  const openingWeight = Number(opening?.weightKg) || 0;
  const openingAmount = Number(opening?.amount) || 0;
  const openingAvg =
    openingWeight > 0
      ? round4(openingAmount / openingWeight)
      : round4(Number(opening?.ratePerKg) || 0);

  let runningWeight = openingWeight;
  let runningAmount = openingAmount;
  let runningAverage = openingAvg;

  const openingRow = {
    rowType: 'opening',
    date: null,
    supplierName: 'Opening Balance',
    coilCategory: '',
    weightKg: round2(openingWeight),
    ratePerKg: openingAvg,
    amount: round2(openingAmount),
    totalWeight: round2(runningWeight),
    totalAmount: round2(runningAmount),
    average: runningAverage,
    tag: null,
    isReturn: false,
  };

  const rows = [openingRow];
  const sorted = [...(arrivalEvents || [])].sort(compareByDateAsc);

  let purchasesWeightKg = 0;
  let purchasesAmount = 0;

  for (const ev of sorted) {
    const weightKg = Number(ev.weightKg) || 0;
    let effectiveRate = Number(ev.ratePerKg) || 0;

    // Rule D: Processing coil arrival uses entered coil rate;
    // if 0 or empty, use the running average at that moment so it adds weight without moving the average.
    if (ev.rowType === 'processing_arrival' && effectiveRate <= 0) {
      effectiveRate = runningAverage;
    }

    const amount =
      ev.amount != null && ev.rowType !== 'processing_arrival'
        ? Number(ev.amount)
        : weightKg * effectiveRate;

    runningWeight += weightKg;
    runningAmount += amount;

    if (runningWeight > 0) {
      runningAverage = round4(runningAmount / runningWeight);
    }

    purchasesWeightKg += weightKg;
    purchasesAmount += amount;

    rows.push({
      rowType: ev.rowType,
      date: ev.date,
      supplierName: ev.supplierName || '',
      coilCategory: ev.coilCategory || '',
      weightKg: round2(weightKg),
      ratePerKg: round4(effectiveRate),
      amount: round2(amount),
      totalWeight: round2(runningWeight),
      totalAmount: round2(runningAmount),
      average: runningAverage,
      tag: ev.tag || null,
      isReturn: Boolean(ev.isReturn),
      sourceId: ev.sourceId || null,
      sourceModel: ev.sourceModel || null,
      jobWorkId: ev.jobWorkId || null,
      rawFields: ev.rawFields || null,
    });
  }

  return {
    opening: {
      weightKg: round2(openingWeight),
      ratePerKg: openingAvg,
      amount: round2(openingAmount),
    },
    purchases: {
      count: sorted.length,
      weightKg: round2(purchasesWeightKg),
      amount: round2(purchasesAmount),
    },
    available: {
      weightKg: round2(runningWeight),
      ratePerKg: runningAverage,
      amount: round2(runningAmount),
    },
    // Internal full-precision state for chaining to closing & next month
    _internal: {
      availableWeightKg: runningWeight,
      availableAmount: runningAmount,
      lastAverage: runningAverage,
    },
    rows,
  };
}

/**
 * Pure builder: Wire Sold Ledger for a single calendar month (running totals restart at 0).
 *
 * @param {Array<object>} saleEvents - unsorted month events:
 *   {
 *     rowType: 'sale' | 'wire_return' | 'processing_delivery' | 'processing_excess' | 'processing_return',
 *     date: Date | string,
 *     partyName: string,
 *     wireNumber: number | null,
 *     coilCategory: string,
 *     weightKg: number,      // negative for wire_return & processing_return
 *     ratePerKg: number,
 *     amount?: number,
 *     tag?: 'Processing' | null,
 *     isReturn?: boolean,
 *     sourceId?: string,
 *     sourceModel?: string,
 *     _sortTime?: number,
 *     _sortId?: string,
 *   }
 */
function buildMonthSalesLedger(saleEvents) {
  const sorted = [...(saleEvents || [])].sort(compareByDateAsc);

  let runningWeight = 0;
  let runningAmount = 0;
  const rows = [];

  for (const ev of sorted) {
    const weightKg = Number(ev.weightKg) || 0;
    const ratePerKg = Number(ev.ratePerKg) || 0;
    const amount = ev.amount != null ? Number(ev.amount) : weightKg * ratePerKg;

    runningWeight += weightKg;
    runningAmount += amount;

    rows.push({
      rowType: ev.rowType,
      date: ev.date,
      partyName: ev.partyName || '',
      wireNumber: ev.wireNumber != null ? Number(ev.wireNumber) : null,
      coilCategory: ev.coilCategory || '',
      weightKg: round2(weightKg),
      totalWeight: round2(runningWeight),
      ratePerKg: round4(ratePerKg),
      amount: round2(amount),
      totalAmount: round2(runningAmount),
      tag: ev.tag || null,
      isReturn: Boolean(ev.isReturn),
      sourceId: ev.sourceId || null,
      sourceModel: ev.sourceModel || null,
      jobWorkId: ev.jobWorkId || null,
      deliveryId: ev.deliveryId || null,
      isGroupedMultiLot: Boolean(ev.isGroupedMultiLot),
      rawFields: ev.rawFields || null,
    });
  }

  return {
    sold: {
      count: sorted.length,
      weightKg: round2(runningWeight),
      amount: round2(runningAmount),
    },
    _internal: {
      soldWeightKg: runningWeight,
      soldAmount: runningAmount,
    },
    rows,
  };
}

/**
 * Pure builder: Month-end closing from purchase ledger + sales ledger.
 *
 *   Available      = last Total Weight of the purchase ledger
 *   Sold           = last Total Weight of the sold ledger (net of returns)
 *   Closing kg     = Available - Sold
 *   Closing rate   = last Average of the purchase ledger (opening average if no purchases)
 *   Closing amount = Closing kg x Closing rate
 */
function computeMonthClosing(purchaseLedger, salesLedger) {
  const availableKg = purchaseLedger._internal.availableWeightKg;
  const soldKg = salesLedger._internal.soldWeightKg;
  const closingKg = availableKg - soldKg;
  const closingRate = purchaseLedger._internal.lastAverage;
  const closingAmount = closingKg * closingRate;

  return {
    weightKg: round2(closingKg),
    ratePerKg: closingRate,
    amount: round2(closingAmount),
    _internal: {
      weightKg: closingKg,
      ratePerKg: closingRate,
      amount: closingAmount,
    },
  };
}

/**
 * Pure multi-month walker (DB-free, directly testable with synthetic month buckets).
 *
 * @param {object} params
 * @param {string} params.startMonth - 'YYYY-MM'
 * @param {string} params.targetMonth - 'YYYY-MM'
 * @param {object} params.initialOpening - { weightKg, amount, ratePerKg? }
 * @param {Map<string, Array>|Object} params.purchasesByMonth - map of 'YYYY-MM' -> arrivalEvents[]
 * @param {Map<string, Array>|Object} params.salesByMonth - map of 'YYYY-MM' -> saleEvents[]
 */
function walkMonths({
  startMonth,
  targetMonth,
  initialOpening = { weightKg: 0, amount: 0, ratePerKg: 0 },
  purchasesByMonth = new Map(),
  salesByMonth = new Map(),
}) {
  const getBucket = (container, key) => {
    if (container instanceof Map) return container.get(key) || [];
    return (container && container[key]) || [];
  };

  const months = enumerateMonths(startMonth, targetMonth);
  if (months.length === 0) {
    // Requested month is before the chain's start month
    const emptyPurchase = buildMonthPurchaseLedger({ weightKg: 0, amount: 0, ratePerKg: 0 }, []);
    const emptySales = buildMonthSalesLedger([]);
    const emptyClosing = computeMonthClosing(emptyPurchase, emptySales);
    return {
      month: targetMonth,
      purchaseLedger: emptyPurchase,
      salesLedger: emptySales,
      closing: emptyClosing,
      history: [],
    };
  }

  let currentOpening = {
    weightKg: Number(initialOpening?.weightKg) || 0,
    amount: Number(initialOpening?.amount) || 0,
    ratePerKg: Number(initialOpening?.ratePerKg) || 0,
  };

  let lastPurchaseLedger = null;
  let lastSalesLedger = null;
  let lastClosing = null;
  const history = [];

  for (const m of months) {
    const pEvents = getBucket(purchasesByMonth, m.key);
    const sEvents = getBucket(salesByMonth, m.key);

    lastPurchaseLedger = buildMonthPurchaseLedger(currentOpening, pEvents);
    lastSalesLedger = buildMonthSalesLedger(sEvents);
    lastClosing = computeMonthClosing(lastPurchaseLedger, lastSalesLedger);

    history.push({
      month: m.key,
      opening: lastPurchaseLedger.opening,
      purchases: lastPurchaseLedger.purchases,
      available: lastPurchaseLedger.available,
      sold: lastSalesLedger.sold,
      closing: {
        weightKg: lastClosing.weightKg,
        ratePerKg: lastClosing.ratePerKg,
        amount: lastClosing.amount,
      },
    });

    currentOpening = {
      weightKg: lastClosing._internal.weightKg,
      amount: lastClosing._internal.amount,
      ratePerKg: lastClosing._internal.ratePerKg,
    };
  }

  return {
    month: targetMonth,
    purchaseLedger: lastPurchaseLedger,
    salesLedger: lastSalesLedger,
    closing: {
      weightKg: lastClosing.weightKg,
      ratePerKg: lastClosing.ratePerKg,
      amount: lastClosing.amount,
    },
    history,
  };
}

/**
 * Determine the chain start boundary:
 * - If a completed PeriodClose exists with closeDate <= targetEnd, start at that closeDate's month.
 * - Else if any RawMaterial opening-balance lot exists with purchaseDate <= targetEnd, start at its month.
 * - Else start at the earliest month among RawMaterial, Order, and JobWork records up to targetEnd.
 */
async function resolveChainAnchor(targetEndDate) {
  const [latestClose, processingOpeningDocs] = await Promise.all([
    PeriodClose.findOne({ status: 'Completed', closeDate: { $lte: targetEndDate } })
      .sort({ closeDate: -1, executedAt: -1 })
      .lean(),
    OpeningBalance.find({ section: 'ProcessingCustomer', isApplied: true, appliedDocumentId: { $ne: null } })
      .select('appliedDocumentId periodCloseId')
      .lean(),
  ]);

  const processingOpeningJobWorkIds = new Set(
    processingOpeningDocs
      .filter((d) => !latestClose || !d.periodCloseId || String(d.periodCloseId) === String(latestClose._id))
      .map((d) => String(d.appliedDocumentId))
  );

  if (latestClose && latestClose.closeDate) {
    const closeDate = new Date(latestClose.closeDate);
    const startMonth = formatMonthKey(closeDate);
    const parsed = parseMonthParam(startMonth);
    const { start } = getMonthBoundaries(parsed.year, parsed.month);
    return {
      anchorDate: start,
      closeDate,
      startMonth,
      hasPeriodClose: true,
      processingOpeningJobWorkIds,
    };
  }

  // Check if any opening-balance RawMaterial lot exists without a PeriodClose
  const earliestOpeningRaw = await RawMaterial.findOne({
    isOpeningBalance: true,
    purchaseType: { $ne: 'Wire' },
    purchaseDate: { $lte: targetEndDate },
  })
    .sort({ purchaseDate: 1 })
    .select('purchaseDate')
    .lean();

  if (earliestOpeningRaw && earliestOpeningRaw.purchaseDate) {
    const startMonth = formatMonthKey(earliestOpeningRaw.purchaseDate);
    const parsed = parseMonthParam(startMonth);
    const { start } = getMonthBoundaries(parsed.year, parsed.month);
    return {
      anchorDate: start,
      closeDate: new Date(earliestOpeningRaw.purchaseDate),
      startMonth,
      hasPeriodClose: false,
      processingOpeningJobWorkIds,
    };
  }

  // Otherwise find earliest month across RawMaterial, Order, JobWork
  const [firstRaw, firstOrder, firstJob] = await Promise.all([
    RawMaterial.findOne({ purchaseType: { $ne: 'Wire' }, purchaseDate: { $lte: targetEndDate } })
      .sort({ purchaseDate: 1 })
      .select('purchaseDate')
      .lean(),
    Order.findOne({ orderDate: { $lte: targetEndDate } })
      .sort({ orderDate: 1 })
      .select('orderDate')
      .lean(),
    JobWork.findOne({ arrivalDate: { $lte: targetEndDate } })
      .sort({ arrivalDate: 1 })
      .select('arrivalDate')
      .lean(),
  ]);

  const candidateDates = [firstRaw?.purchaseDate, firstOrder?.orderDate, firstJob?.arrivalDate]
    .filter(Boolean)
    .map((d) => new Date(d));

  if (candidateDates.length === 0) {
    return {
      anchorDate: null,
      closeDate: null,
      startMonth: null,
      hasPeriodClose: false,
      processingOpeningJobWorkIds,
    };
  }

  const minDate = new Date(Math.min(...candidateDates.map((d) => d.getTime())));
  const startMonth = formatMonthKey(minDate);
  const parsed = parseMonthParam(startMonth);
  const { start } = getMonthBoundaries(parsed.year, parsed.month);

  return {
    anchorDate: start,
    closeDate: null,
    startMonth,
    hasPeriodClose: false,
    processingOpeningJobWorkIds,
  };
}

/**
 * Load all raw DB records once for [anchorDate .. targetEndDate] so multiple category slices
 * (Shiplet, Patri, combined) can be computed in memory without redundant DB round-trips.
 */
async function loadRecordsForChain(targetMonthStr) {
  const parsedTarget = parseMonthParam(targetMonthStr);
  if (!parsedTarget) {
    throw Object.assign(new Error('Invalid month parameter. Expected YYYY-MM.'), { statusCode: 400 });
  }

  const { end: targetEnd } = getMonthBoundaries(parsedTarget.year, parsedTarget.month);
  const anchor = await resolveChainAnchor(targetEnd);

  if (!anchor.startMonth || !anchor.anchorDate || anchor.startMonth > parsedTarget.key) {
    return {
      targetMonth: parsedTarget.key,
      anchor,
      rawMaterials: [],
      orders: [],
      jobWorks: [],
    };
  }

  // Cutoff date: if a PeriodClose exists, ignore any pre-closeDate non-opening records
  const queryStartDate = anchor.anchorDate;

  const [rawMaterials, orders, jobWorks] = await Promise.all([
    RawMaterial.find({
      purchaseType: { $ne: 'Wire' },
      purchaseDate: { $gte: queryStartDate, $lte: targetEnd },
    })
      .select(
        'supplierId supplierName coilCategory purchaseType weightInKg ratePerKg totalAmount amountPaid paymentMethod paidBy bundles notes purchaseDate isReturn isOpeningBalance createdAt'
      )
      .lean(),

    Order.find({
      orderDate: { $gte: queryStartDate, $lte: targetEnd },
    })
      .select(
        'customerId customerName wireNumber wireSize coilCategory initialWeightKg finalWeightKg ratePerKg totalAmount amountPaid paymentMethod soldBy notes orderDate isReturn isAnnealed createdAt'
      )
      .lean(),

    JobWork.find({
      $or: [
        { arrivalDate: { $gte: queryStartDate, $lte: targetEnd } },
        { 'deliveries.deliveredDate': { $gte: queryStartDate, $lte: targetEnd } },
        { 'excessDeliveries.deliveryDate': { $gte: queryStartDate, $lte: targetEnd } },
        { 'returns.returnDate': { $gte: queryStartDate, $lte: targetEnd } },
      ],
    })
      .select(
        'customerId customerName coilCategory inputMaterialType arrivedWeightKg coilRatePerKg labourRatePerKg arrivalDate notes deliveries excessDeliveries returns createdAt'
      )
      .lean(),
  ]);

  return {
    targetMonth: parsedTarget.key,
    anchor,
    rawMaterials,
    orders,
    jobWorks,
  };
}

/**
 * Compute the ledger chain for a given (scope, categoryFilter) from preloaded DB records.
 */
function computeFromLoadedData(loaded, scope, categoryFilter) {
  const { targetMonth, anchor, rawMaterials, orders, jobWorks } = loaded;

  if (!anchor.startMonth || anchor.startMonth > targetMonth) {
    const empty = walkMonths({
      startMonth: targetMonth,
      targetMonth,
      initialOpening: { weightKg: 0, amount: 0, ratePerKg: 0 },
    });
    return empty;
  }

  const includeRegular = scope === 'combined' || scope === 'regular';
  const includeProcessing = scope === 'combined' || scope === 'processing';
  const startMonth = anchor.startMonth;
  const closeDateStart = anchor.hasPeriodClose && anchor.closeDate
    ? new Date(
        Date.UTC(
          anchor.closeDate.getUTCFullYear(),
          anchor.closeDate.getUTCMonth(),
          anchor.closeDate.getUTCDate(),
          0,
          0,
          0,
          0
        )
      )
    : null;

  const isBeforePeriodClose = (d) => {
    if (!closeDateStart || !d) return false;
    return new Date(d) < closeDateStart;
  };

  // 1. Seed initial OPENING row from opening-balance lots (never shown as purchases)
  let openingRegularWeight = 0;
  let openingRegularAmount = 0;
  let openingProcessingRatedWeight = 0;
  let openingProcessingRatedAmount = 0;
  let openingProcessingZeroRateWeight = 0;

  const purchasesByMonth = new Map();
  const salesByMonth = new Map();

  const pushBucket = (map, monthKey, item) => {
    if (!map.has(monthKey)) map.set(monthKey, []);
    map.get(monthKey).push(item);
  };

  // --- Regular RawMaterial (coils + coil returns + opening lots) ---
  if (includeRegular) {
    for (const rm of rawMaterials) {
      if (!matchesCategoryFilter(rm.coilCategory, categoryFilter)) continue;

      const weight = Math.abs(Number(rm.weightInKg) || 0);
      const rate = Number(rm.ratePerKg) || 0;
      const amt = weight * rate;

      if (rm.isOpeningBalance) {
        openingRegularWeight += weight;
        openingRegularAmount += amt;
        continue;
      }

      if (isBeforePeriodClose(rm.purchaseDate)) continue;
      const mKey = formatMonthKey(rm.purchaseDate);
      if (mKey < startMonth || mKey > targetMonth) continue;

      const isRet = Boolean(rm.isReturn);
      pushBucket(purchasesByMonth, mKey, {
        rowType: isRet ? 'coil_return' : 'purchase',
        date: rm.purchaseDate,
        supplierName: rm.supplierName || '',
        coilCategory: normalizeRecordCategory(rm.coilCategory),
        weightKg: isRet ? -weight : weight,
        ratePerKg: rate,
        amount: isRet ? -amt : amt,
        tag: null,
        isReturn: isRet,
        sourceId: String(rm._id),
        sourceModel: 'RawMaterial',
        rawFields: {
          supplierId: rm.supplierId ? String(rm.supplierId) : '',
          coilCategory: normalizeRecordCategory(rm.coilCategory),
          weightInKg: weight,
          ratePerKg: rate,
          amountPaid: Number(rm.amountPaid) || 0,
          paymentMethod: rm.paymentMethod || 'Cash',
          paidBy: rm.paidBy || '',
          bundles: Number(rm.bundles) || 0,
          purchaseDate: rm.purchaseDate,
          notes: rm.notes || '',
          isReturn: isRet,
        },
        _sortTime: rm.createdAt ? new Date(rm.createdAt).getTime() : 0,
        _sortId: String(rm._id),
      });
    }

    // --- Regular Orders (wire sold + customer wire returns) ---
    for (const ord of orders) {
      if (!matchesCategoryFilter(ord.coilCategory, categoryFilter)) continue;
      if (isBeforePeriodClose(ord.orderDate)) continue;

      const mKey = formatMonthKey(ord.orderDate);
      if (mKey < startMonth || mKey > targetMonth) continue;

      const finalW = Number(ord.finalWeightKg);
      const rawWeight = finalW > 0 ? finalW : Number(ord.initialWeightKg) || 0;
      const weight = Math.abs(rawWeight);
      const rate = Number(ord.ratePerKg) || 0;
      const amt = weight * rate;
      const isRet = Boolean(ord.isReturn);

      pushBucket(salesByMonth, mKey, {
        rowType: isRet ? 'wire_return' : 'sale',
        date: ord.orderDate,
        partyName: ord.customerName || '',
        wireNumber: ord.wireNumber != null ? Number(ord.wireNumber) : null,
        coilCategory: normalizeRecordCategory(ord.coilCategory),
        weightKg: isRet ? -weight : weight,
        ratePerKg: rate,
        amount: isRet ? -amt : amt,
        tag: null,
        isReturn: isRet,
        sourceId: String(ord._id),
        sourceModel: 'Order',
        rawFields: {
          customerId: ord.customerId ? String(ord.customerId) : '',
          wireNumber: ord.wireNumber != null ? Number(ord.wireNumber) : '',
          wireSize: ord.wireSize || '',
          coilCategory: normalizeRecordCategory(ord.coilCategory),
          initialWeightKg: Number(ord.initialWeightKg) || 0,
          finalWeightKg: ord.finalWeightKg != null && Number(ord.finalWeightKg) > 0 ? Number(ord.finalWeightKg) : null,
          weightKg: weight,
          ratePerKg: rate,
          amountPaid: Number(ord.amountPaid) || 0,
          paymentMethod: ord.paymentMethod || 'Cash',
          soldBy: ord.soldBy || '',
          orderDate: ord.orderDate,
          notes: ord.notes || '',
          isReturn: isRet,
          isAnnealed: Boolean(ord.isAnnealed),
        },
        _sortTime: ord.createdAt ? new Date(ord.createdAt).getTime() : 0,
        _sortId: String(ord._id),
      });
    }
  }

  // --- Processing JobWork (arrivals, deliveries, excess deliveries, returns) ---
  if (includeProcessing) {
    // Group FIFO-split deliveries sharing a deliveryGroupId within the same month & category
    const groupedDeliveries = new Map();

    for (const jw of jobWorks) {
      const jwCat = normalizeRecordCategory(jw.coilCategory);
      const isOpeningJob = anchor.processingOpeningJobWorkIds.has(String(jw._id));

      // A. Processing Coil Arrival (or opening processing lot)
      if (matchesCategoryFilter(jwCat, categoryFilter)) {
        const arrivedW = Math.abs(Number(jw.arrivedWeightKg) || 0);
        const coilRate = Number(jw.coilRatePerKg) || 0;

        if (isOpeningJob) {
          if (coilRate > 0) {
            openingProcessingRatedWeight += arrivedW;
            openingProcessingRatedAmount += arrivedW * coilRate;
          } else {
            openingProcessingZeroRateWeight += arrivedW;
          }
        } else if (jw.arrivalDate && !isBeforePeriodClose(jw.arrivalDate)) {
          const mKey = formatMonthKey(jw.arrivalDate);
          if (mKey >= startMonth && mKey <= targetMonth) {
            pushBucket(purchasesByMonth, mKey, {
              rowType: 'processing_arrival',
              date: jw.arrivalDate,
              supplierName: jw.customerName || '',
              coilCategory: jwCat,
              weightKg: arrivedW,
              ratePerKg: coilRate, // 0 => builder uses running average at that moment
              tag: 'Processing',
              isReturn: false,
              sourceId: String(jw._id),
              sourceModel: 'JobWork',
              jobWorkId: String(jw._id),
              rawFields: {
                customerId: jw.customerId ? String(jw.customerId) : '',
                coilCategory: jwCat,
                arrivedWeightKg: arrivedW,
                coilRatePerKg: coilRate,
                arrivalDate: jw.arrivalDate,
                notes: jw.notes || '',
              },
              _sortTime: jw.createdAt ? new Date(jw.createdAt).getTime() : 0,
              _sortId: String(jw._id),
            });
          }
        }
      }

      // B. Processing Wire Out: Deliveries
      if (matchesCategoryFilter(jwCat, categoryFilter)) {
        for (const del of jw.deliveries || []) {
          if (!del.deliveredDate || isBeforePeriodClose(del.deliveredDate)) continue;
          const mKey = formatMonthKey(del.deliveredDate);
          if (mKey < startMonth || mKey > targetMonth) continue;

          const w = Math.abs(Number(del.weightKg) || 0);
          const labourRate = Number(del.labourRatePerKg) || 0;
          const labourAmt =
            del.labourAmount != null && Number(del.labourAmount) !== 0
              ? Number(del.labourAmount)
              : w * labourRate;

          if (del.deliveryGroupId) {
            const gKey = `${mKey}::${jwCat}::${String(del.deliveryGroupId)}`;
            if (!groupedDeliveries.has(gKey)) {
              groupedDeliveries.set(gKey, {
                monthKey: mKey,
                rowType: 'processing_delivery',
                date: del.deliveredDate,
                partyName: jw.customerName || '',
                wireNumber: del.wireNumber != null ? Number(del.wireNumber) : null,
                coilCategory: jwCat,
                weightKg: 0,
                ratePerKg: labourRate,
                amount: 0,
                tag: 'Processing',
                isReturn: false,
                sourceId: String(del.deliveryGroupId),
                sourceModel: 'JobWorkDelivery',
                jobWorkId: String(jw._id),
                deliveryId: String(del._id),
                _fragmentCount: 0,
                isGroupedMultiLot: false,
                rawFields: {
                  deliveredDate: del.deliveredDate,
                  wireNumber: del.wireNumber != null ? Number(del.wireNumber) : '',
                  weightKg: 0,
                  labourRatePerKg: labourRate,
                  coilRatePerKg: Number(del.coilRatePerKg) || Number(jw.coilRatePerKg) || 0,
                  bundles: Number(del.bundles) || 0,
                  notes: del.notes || '',
                },
                _sortTime: new Date(del.deliveredDate).getTime(),
                _sortId: String(del.deliveryGroupId),
              });
            }
            const agg = groupedDeliveries.get(gKey);
            agg.weightKg += w;
            agg.amount += labourAmt;
            agg._fragmentCount += 1;
            agg.isGroupedMultiLot = agg._fragmentCount > 1;
            agg.rawFields.weightKg = agg.weightKg;
          } else {
            pushBucket(salesByMonth, mKey, {
              rowType: 'processing_delivery',
              date: del.deliveredDate,
              partyName: jw.customerName || '',
              wireNumber: del.wireNumber != null ? Number(del.wireNumber) : null,
              coilCategory: jwCat,
              weightKg: w,
              ratePerKg: labourRate,
              amount: labourAmt,
              tag: 'Processing',
              isReturn: false,
              sourceId: String(del._id || jw._id),
              sourceModel: 'JobWorkDelivery',
              jobWorkId: String(jw._id),
              deliveryId: String(del._id),
              isGroupedMultiLot: false,
              rawFields: {
                deliveredDate: del.deliveredDate,
                wireNumber: del.wireNumber != null ? Number(del.wireNumber) : '',
                weightKg: w,
                labourRatePerKg: labourRate,
                coilRatePerKg: Number(del.coilRatePerKg) || Number(jw.coilRatePerKg) || 0,
                bundles: Number(del.bundles) || 0,
                notes: del.notes || '',
              },
              _sortTime: new Date(del.deliveredDate).getTime(),
              _sortId: String(del._id || jw._id),
            });
          }
        }
      }

      // C. Processing Wire Out: Excess Deliveries (show sale rate / sale amount)
      for (const ex of jw.excessDeliveries || []) {
        const exCat = normalizeRecordCategory(ex.coilCategory || jwCat);
        if (!matchesCategoryFilter(exCat, categoryFilter)) continue;
        if (!ex.deliveryDate || isBeforePeriodClose(ex.deliveryDate)) continue;
        const mKey = formatMonthKey(ex.deliveryDate);
        if (mKey < startMonth || mKey > targetMonth) continue;

        const w = Math.abs(Number(ex.weightKg) || 0);
        const saleRate = Number(ex.saleRatePerKg) || 0;
        const saleAmt =
          ex.totalSaleAmount != null && Number(ex.totalSaleAmount) !== 0
            ? Number(ex.totalSaleAmount)
            : w * saleRate;

        pushBucket(salesByMonth, mKey, {
          rowType: 'processing_excess',
          date: ex.deliveryDate,
          partyName: jw.customerName || '',
          wireNumber: null,
          coilCategory: exCat,
          weightKg: w,
          ratePerKg: saleRate,
          amount: saleAmt,
          tag: 'Processing',
          isReturn: false,
          sourceId: String(ex._id || jw._id),
          sourceModel: 'JobWorkExcessDelivery',
          jobWorkId: String(jw._id),
          rawFields: {
            deliveryDate: ex.deliveryDate,
            weightKg: w,
            saleRatePerKg: saleRate,
            coilCategory: exCat,
            note: ex.note || '',
          },
          _sortTime: ex.createdAt ? new Date(ex.createdAt).getTime() : new Date(ex.deliveryDate).getTime(),
          _sortId: String(ex._id || jw._id),
        });
      }

      // D. Processing Coil Returns (negative stock-out rows per Rule D)
      for (const ret of jw.returns || []) {
        const retCat = normalizeRecordCategory(ret.coilType || jwCat);
        if (!matchesCategoryFilter(retCat, categoryFilter)) continue;
        if (!ret.returnDate || isBeforePeriodClose(ret.returnDate)) continue;
        const mKey = formatMonthKey(ret.returnDate);
        if (mKey < startMonth || mKey > targetMonth) continue;

        const w = Math.abs(Number(ret.weightKg) || 0);
        pushBucket(salesByMonth, mKey, {
          rowType: 'processing_return',
          date: ret.returnDate,
          partyName: jw.customerName || '',
          wireNumber: null,
          coilCategory: retCat,
          weightKg: -w,
          ratePerKg: 0,
          amount: 0,
          tag: 'Processing',
          isReturn: true,
          sourceId: String(ret._id || jw._id),
          sourceModel: 'JobWorkReturn',
          jobWorkId: String(jw._id),
          rawFields: {
            returnDate: ret.returnDate,
            weightKg: w,
            coilType: retCat,
            reason: ret.reason || '',
            note: ret.note || '',
          },
          _sortTime: ret.createdAt ? new Date(ret.createdAt).getTime() : new Date(ret.returnDate).getTime(),
          _sortId: String(ret._id || jw._id),
        });
      }
    }

    // Flush merged delivery groups into salesByMonth
    for (const agg of groupedDeliveries.values()) {
      const { monthKey, ...row } = agg;
      pushBucket(salesByMonth, monthKey, row);
    }
  }

  // Combine opening lots: zero-rate processing opening lots use the opening rated average
  // so they add weight without moving the opening average.
  const ratedOpeningWeight = openingRegularWeight + openingProcessingRatedWeight;
  const ratedOpeningAmount = openingRegularAmount + openingProcessingRatedAmount;
  const ratedOpeningAvg =
    ratedOpeningWeight > 0 ? round4(ratedOpeningAmount / ratedOpeningWeight) : 0;

  const initialOpeningWeight = ratedOpeningWeight + openingProcessingZeroRateWeight;
  const initialOpeningAmount =
    ratedOpeningAmount + openingProcessingZeroRateWeight * ratedOpeningAvg;

  return walkMonths({
    startMonth,
    targetMonth,
    initialOpening: {
      weightKg: initialOpeningWeight,
      amount: initialOpeningAmount,
      ratePerKg: ratedOpeningAvg,
    },
    purchasesByMonth,
    salesByMonth,
  });
}

function validateScopeAndCategory(scope, coilCategory) {
  const resolvedScope = scope ? String(scope).trim().toLowerCase() : 'combined';
  if (!VALID_SCOPES.includes(resolvedScope)) {
    throw Object.assign(
      new Error(`Invalid scope "${scope}". Allowed: ${VALID_SCOPES.join(', ')}.`),
      { statusCode: 400 }
    );
  }
  const cat = normalizeCategoryFilter(coilCategory || 'all');
  if (!cat) {
    throw Object.assign(
      new Error(`Invalid coilCategory "${coilCategory}". Allowed: ${VALID_CATEGORIES.join(', ')}.`),
      { statusCode: 400 }
    );
  }
  return { scope: resolvedScope, categoryFilter: cat };
}

/**
 * Public API: Coil Purchase Ledger for one calendar month.
 */
async function getPurchaseLedger({ month, scope = 'combined', coilCategory = 'all' }) {
  const { scope: validScope, categoryFilter } = validateScopeAndCategory(scope, coilCategory);
  const loaded = await loadRecordsForChain(month);
  const result = computeFromLoadedData(loaded, validScope, categoryFilter);

  return {
    month: result.month,
    scope: validScope,
    coilCategory: categoryFilter.key,
    chainStartMonth: loaded.anchor.startMonth,
    opening: result.purchaseLedger.opening,
    purchases: result.purchaseLedger.purchases,
    available: result.purchaseLedger.available,
    closing: result.closing,
    rows: result.purchaseLedger.rows,
  };
}

/**
 * Public API: Wire Sold Ledger for one calendar month.
 */
async function getSalesLedger({ month, scope = 'combined', coilCategory = 'all' }) {
  const { scope: validScope, categoryFilter } = validateScopeAndCategory(scope, coilCategory);
  const loaded = await loadRecordsForChain(month);
  const result = computeFromLoadedData(loaded, validScope, categoryFilter);

  return {
    month: result.month,
    scope: validScope,
    coilCategory: categoryFilter.key,
    chainStartMonth: loaded.anchor.startMonth,
    sold: result.salesLedger.sold,
    rows: result.salesLedger.rows,
  };
}

/**
 * Public API: Month-end stock summary for Shiplet, Patri, and combined.
 */
async function getStockSummary({ month, scope = 'combined' }) {
  const { scope: validScope } = validateScopeAndCategory(scope, 'all');
  const loaded = await loadRecordsForChain(month);

  const buildSection = (catKey) => {
    const catFilter = normalizeCategoryFilter(catKey);
    const res = computeFromLoadedData(loaded, validScope, catFilter);
    return {
      opening: res.purchaseLedger.opening,
      purchases: res.purchaseLedger.purchases,
      available: res.purchaseLedger.available,
      sold: res.salesLedger.sold,
      closing: res.closing,
    };
  };

  return {
    month: loaded.targetMonth,
    scope: validScope,
    chainStartMonth: loaded.anchor.startMonth,
    shiplet: buildSection('Shiplet'),
    patri: buildSection('Patri'),
    combined: buildSection('all'),
  };
}

module.exports = {
  // Public service methods
  getPurchaseLedger,
  getSalesLedger,
  getStockSummary,
  // Pure calculation helpers (exported for verification script & unit tests)
  buildMonthPurchaseLedger,
  buildMonthSalesLedger,
  computeMonthClosing,
  walkMonths,
  normalizeCategoryFilter,
  parseMonthParam,
  getMonthBoundaries,
};
