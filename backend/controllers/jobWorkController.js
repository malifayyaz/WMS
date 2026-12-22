const mongoose = require('mongoose');
const JobWork = require('../models/JobWork');
const Customer = require('../models/Customer');
const RawMaterial = require('../models/RawMaterial');
const { recalcCustomerTotals } = require('../utils/transactionSyncService');
const { restoreStockByCategory, deductStockByCategory, refreshLowStockAlerts } = require('../utils/stockService');

const createJobWork = async (req, res, next) => {
  try {
    const body = req.body;
    const customer = await Customer.findById(body.customerId);
    if (!customer) return res.status(404).json({ success: false, message: 'Customer not found' });
    const arrivedWeightKg = Number(body.arrivedWeightKg);
    if (!arrivedWeightKg || arrivedWeightKg <= 0) {
      return res.status(400).json({ success: false, message: 'Valid arrived weight required' });
    }
    const inputMaterialType = body.inputMaterialType || 'Coil';
    const doc = await JobWork.create({
      customerId: body.customerId,
      customerName: customer.name,
      coilCategory: body.coilCategory || 'Shiplet Coil',
      inputMaterialType,
      arrivedWeightKg,
      coilRatePerKg: Number(body.coilRatePerKg) || 0,
      // Labour rate is set at delivery time (varies by wire)
      labourRatePerKg: Number(body.labourRatePerKg) || 0,
      arrivalDate: body.arrivalDate ? new Date(body.arrivalDate) : new Date(),
      notes: body.notes || '',
    });
    const msg = inputMaterialType === 'Wire'
      ? 'Job work wire arrival recorded'
      : 'Job work coil arrival recorded';
    res.status(201).json({ success: true, data: doc, message: msg });
  } catch (error) {
    next(error);
  }
};

const getJobWorks = async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.customerId) filter.customerId = req.query.customerId;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.startDate || req.query.endDate) {
      const clauses = [];
      const range = {};
      if (req.query.startDate) range.$gte = new Date(req.query.startDate);
      if (req.query.endDate) {
        const end = new Date(req.query.endDate);
        end.setHours(23, 59, 59, 999);
        range.$lte = end;
      }
      clauses.push({ arrivalDate: range });
      clauses.push({ 'deliveries.deliveredDate': range });
      clauses.push({ 'excessDeliveries.deliveryDate': range });
      clauses.push({ 'returns.returnDate': range });
      filter.$or = clauses;
    }
    const list = await JobWork.find(filter).sort({ arrivalDate: -1 });
    res.json({ success: true, data: list, total: list.length });
  } catch (error) {
    next(error);
  }
};

/** Deliver manufactured wire and charge labour (weight × labour rate at delivery). */
const addDelivery = async (req, res, next) => {
  try {
    const doc = await JobWork.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Job work record not found' });
    const totalDelivery = Number(req.body.weightKg);
    if (!totalDelivery || totalDelivery <= 0) {
      return res.status(400).json({ success: false, message: 'Valid delivered weight required' });
    }
    const labourRatePerKg = Number(req.body.labourRatePerKg) || Number(doc.labourRatePerKg) || 0;
    if (!labourRatePerKg || labourRatePerKg <= 0) {
      return res.status(400).json({ success: false, message: 'Labour rate per kg required at delivery' });
    }

    const availableInPool = Math.max(0, doc.arrivedWeightKg - doc.deliveredWeightKg);
    let normalDeliveryKg = totalDelivery;
    let excessKg = 0;

    if (totalDelivery > availableInPool) {
      normalDeliveryKg = availableInPool;
      excessKg = totalDelivery - availableInPool;
    }

    // Process normal portion if any
    let labourAmount = 0;
    if (normalDeliveryKg > 0) {
      labourAmount = Math.round(normalDeliveryKg * labourRatePerKg * 100) / 100;
      const coilRatePerKg = Number(req.body.coilRatePerKg) > 0
        ? Number(req.body.coilRatePerKg)
        : (doc.coilRatePerKg || 0);
      const sellingRatePerKg = Math.round((coilRatePerKg + labourRatePerKg) * 100) / 100;
      const deliveryGroupId = new mongoose.Types.ObjectId();
      doc.deliveries.push({
        weightKg: normalDeliveryKg,
        labourRatePerKg,
        labourAmount,
        coilRatePerKg,
        sellingRatePerKg,
        wireNumber: req.body.wireNumber != null ? Number(req.body.wireNumber) : undefined,
        bundles: Number(req.body.bundles) || 0,
        deliveredDate: req.body.deliveredDate ? new Date(req.body.deliveredDate) : new Date(),
        notes: req.body.notes || '',
        deliveryGroupId,
        isGroupPrimary: true,
      });
    }

    // Process excess portion
    let totalSaleAmount = 0;
    let totalProfit = 0;
    let foundLotId = null;
    let remainingStock = 0;

    if (excessKg > 0) {
      const { excessSaleRatePerKg, excessNote, deliveredBy } = req.body;
      if (!excessSaleRatePerKg) {
        return res.status(400).json({ success: false, message: 'Excess sale rate required for excess delivery' });
      }

      // Find the raw material lot to deduct from (FIFO)
      const foundLot = await RawMaterial.findOne({
        coilCategory: doc.coilCategory,
        currentStock: { $gte: excessKg },
        isReturn: false
      }).sort({ purchaseDate: 1 });

      if (!foundLot) {
        // Just return available aggregate to help user
        const aggr = await RawMaterial.aggregate([
          { $match: { coilCategory: doc.coilCategory, isReturn: false } },
          { $group: { _id: null, total: { $sum: "$currentStock" } } }
        ]);
        const available = aggr[0]?.total || 0;
        return res.status(400).json({
          success: false,
          message: `Insufficient raw material stock for excess delivery. Available stock: ${available} kg. Excess needed: ${excessKg} kg. Please check your raw material inventory.`
        });
      }

      const rawMaterialRatePerKg = foundLot.ratePerKg || 0;
      totalSaleAmount = Math.round(excessKg * Number(excessSaleRatePerKg) * 100) / 100;
      const profitPerKg = Math.round((Number(excessSaleRatePerKg) - rawMaterialRatePerKg) * 100) / 100;
      totalProfit = Math.round(profitPerKg * excessKg * 100) / 100;

      foundLot.currentStock -= excessKg;
      await foundLot.save();

      foundLotId = foundLot._id;
      remainingStock = foundLot.currentStock;

      doc.excessDeliveries.push({
        weightKg: excessKg,
        coilCategory: doc.coilCategory,
        rawMaterialRatePerKg,
        saleRatePerKg: Number(excessSaleRatePerKg),
        totalSaleAmount,
        profitPerKg,
        totalProfit,
        rawMaterialDeducted: true,
        rawMaterialLotId: foundLot._id,
        deliveryDate: req.body.deliveredDate ? new Date(req.body.deliveredDate) : new Date(),
        deliveredBy: deliveredBy || '',
        note: excessNote || ''
      });

      // NOTE: Customer balance is updated by recalcCustomerTotals below via collectRawEntries.
      // Direct mutation removed (G2 fix) — it was overwritten by recalc immediately.
    }

    await doc.save();
    await recalcCustomerTotals(doc.customerId);

    const message = excessKg > 0
      ? `Delivery complete. ${normalDeliveryKg}kg from processing pool. ${excessKg}kg excess from our stock (Rs.${totalSaleAmount} added to customer balance).`
      : `Delivery recorded — labour charge ${labourAmount}`;

    res.json({
      success: true,
      data: {
        jobWork: doc,
        deliverySummary: excessKg > 0 ? {
          totalRequested: totalDelivery,
          fromProcessingPool: normalDeliveryKg,
          fromOurStock: excessKg,
          excessSaleAmount: totalSaleAmount,
          excessProfitAmount: totalProfit,
          addedToCustomerBalance: totalSaleAmount,
          rawMaterialLotDeducted: foundLotId,
          rawMaterialLotRemaining: remainingStock
        } : null
      },
      message
    });
  } catch (error) {
    next(error);
  }
};

/** Edit one delivery within a processing lot and recalculate all derived totals.
 *  When the delivery is part of a pool-split group, rate/date/wire/notes sync to every fragment.
 *  Weight edits apply only to this fragment (pool stock math stays on each lot).
 */
const updateDelivery = async (req, res, next) => {
  try {
    const doc = await JobWork.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Job work record not found' });
    const delivery = doc.deliveries.id(req.params.deliveryId);
    if (!delivery) return res.status(404).json({ success: false, message: 'Delivery not found' });

    const weightKg = Number(req.body.weightKg);
    const labourRatePerKg = Number(req.body.labourRatePerKg);
    if (!weightKg || weightKg <= 0) {
      return res.status(400).json({ success: false, message: 'Valid delivered weight required' });
    }
    if (!labourRatePerKg || labourRatePerKg <= 0) {
      return res.status(400).json({ success: false, message: 'Labour rate per kg required' });
    }

    const deliveredByOthers = (doc.deliveredWeightKg || 0) - (delivery.weightKg || 0);
    const maxWeight = Math.max(0, (doc.arrivedWeightKg || 0) - deliveredByOthers);
    if (weightKg > maxWeight + 0.001) {
      return res.status(400).json({
        success: false,
        message: `Only ${maxWeight.toFixed(2)} kg available for this delivery`,
      });
    }

    // Keep the coil rate that was charged when this delivery was made
    const coilRatePerKg = Number(req.body.coilRatePerKg) > 0
      ? Number(req.body.coilRatePerKg)
      : (Number(delivery.coilRatePerKg) || Number(doc.coilRatePerKg) || 0);

    delivery.weightKg = weightKg;
    delivery.labourRatePerKg = labourRatePerKg;
    delivery.labourAmount = Math.round(weightKg * labourRatePerKg * 100) / 100;
    delivery.coilRatePerKg = coilRatePerKg;
    delivery.sellingRatePerKg = Math.round((coilRatePerKg + labourRatePerKg) * 100) / 100;
    delivery.wireNumber = req.body.wireNumber ? Number(req.body.wireNumber) : undefined;
    delivery.bundles = Number(req.body.bundles) || 0;
    if (req.body.deliveredDate) delivery.deliveredDate = new Date(req.body.deliveredDate);
    delivery.notes = req.body.notes || '';

    await doc.save();

    // Sync shared fields across other FIFO fragments of the same delivery group
    if (delivery.deliveryGroupId) {
      const siblings = await JobWork.find({
        customerId: doc.customerId,
        'deliveries.deliveryGroupId': delivery.deliveryGroupId,
        _id: { $ne: doc._id },
      });
      for (const lot of siblings) {
        let changed = false;
        (lot.deliveries || []).forEach((d) => {
          if (String(d.deliveryGroupId) !== String(delivery.deliveryGroupId)) return;
          d.labourRatePerKg = labourRatePerKg;
          d.labourAmount = Math.round((d.weightKg || 0) * labourRatePerKg * 100) / 100;
          d.coilRatePerKg = coilRatePerKg;
          d.sellingRatePerKg = Math.round((coilRatePerKg + labourRatePerKg) * 100) / 100;
          d.wireNumber = delivery.wireNumber;
          if (req.body.deliveredDate) d.deliveredDate = new Date(req.body.deliveredDate);
          if (req.body.notes !== undefined) d.notes = req.body.notes || '';
          changed = true;
        });
        if (changed) await lot.save();
      }
    }
    
    // Sync Annealing pool deduction if this was an Annealed delivery
    if (delivery.sourceType === 'Annealing' && delivery.deliveryGroupId && delivery.sourceAnnealingId) {
      const AnnealingRecord = require('../models/AnnealingRecord');
      const sourceAnn = await AnnealingRecord.findById(delivery.sourceAnnealingId);
      
      if (sourceAnn) {
        // Calculate the difference in weight for this delivery group
        const oldWeight = delivery.weightKg || 0;
        const allLots = await JobWork.find({ customerId: doc.customerId, 'deliveries.deliveryGroupId': delivery.deliveryGroupId });
        let newTotalWeight = 0;
        let oldTotalWeight = 0; // We need the previous total weight to compute diff
        
        // Wait, instead of recalculating oldTotalWeight complexly, let's just find the diff of THIS edited fragment
        const diff = weightKg - oldWeight;

        if (sourceAnn.entryType === 'Arrival') {
          sourceAnn.remainingWeightKg -= diff;
          await sourceAnn.save();
        } else if (sourceAnn.entryType === 'Send') {
          const annRecord = await AnnealingRecord.findOne({ entryType: 'Sold', jobWorkDeliveryId: delivery.deliveryGroupId });
          if (annRecord) {
            annRecord.weightKg = (annRecord.weightKg || 0) + diff;
            if (req.body.deliveredDate) annRecord.date = new Date(req.body.deliveredDate);
            annRecord.bundles = Number(req.body.bundles) || 0;
            annRecord.wireNumber = req.body.wireNumber ? Number(req.body.wireNumber) : undefined;
            await annRecord.save();
          }
        }
      }
    }

    await recalcCustomerTotals(doc.customerId);
    res.json({ success: true, data: doc, message: 'Processing delivery updated' });
  } catch (error) {
    next(error);
  }
};

/** Delete one delivery and return its weight to the customer's processing pool.
 *  Pool-split groups: deletes every fragment that shares deliveryGroupId.
 */
const deleteDelivery = async (req, res, next) => {
  try {
    const doc = await JobWork.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Job work record not found' });
    const delivery = doc.deliveries.id(req.params.deliveryId);
    if (!delivery) return res.status(404).json({ success: false, message: 'Delivery not found' });

    const groupId = delivery.deliveryGroupId ? String(delivery.deliveryGroupId) : null;
    const customerId = doc.customerId;
    let totalDeletedWeight = 0;

    if (groupId) {
      const lots = await JobWork.find({
        customerId,
        'deliveries.deliveryGroupId': delivery.deliveryGroupId,
      });
      for (const lot of lots) {
        (lot.deliveries || []).forEach(d => {
          if (String(d.deliveryGroupId || '') === groupId) {
            totalDeletedWeight += (d.weightKg || 0);
          }
        });
        lot.deliveries = (lot.deliveries || []).filter(
          (d) => String(d.deliveryGroupId || '') !== groupId
        );
        await lot.save();
      }
    } else {
      totalDeletedWeight = delivery.weightKg || 0;
      delivery.deleteOne();
      await doc.save();
    }

    if (delivery.sourceType === 'Annealing' && delivery.deliveryGroupId && delivery.sourceAnnealingId) {
      const AnnealingRecord = require('../models/AnnealingRecord');
      const sourceAnn = await AnnealingRecord.findById(delivery.sourceAnnealingId);
      if (sourceAnn) {
        if (sourceAnn.entryType === 'Arrival') {
          sourceAnn.remainingWeightKg += totalDeletedWeight;
          await sourceAnn.save();
        } else if (sourceAnn.entryType === 'Send') {
          const annRecord = await AnnealingRecord.findOne({ entryType: 'Sold', jobWorkDeliveryId: delivery.deliveryGroupId });
          if (annRecord) {
            await annRecord.deleteOne();
          }
        }
      }
    }

    await recalcCustomerTotals(customerId);
    res.json({
      success: true,
      data: doc,
      message: groupId
        ? 'Processing delivery deleted (all pool shares); weight returned to processing stock'
        : 'Processing delivery deleted; weight returned to processing stock',
    });
  } catch (error) {
    next(error);
  }
};

const updateJobWork = async (req, res, next) => {
  try {
    const doc = await JobWork.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Record not found' });
    const oldCustomerId = doc.customerId;
    const body = req.body;
    if (body.customerId && String(body.customerId) !== String(doc.customerId)) {
      const customer = await Customer.findById(body.customerId);
      if (!customer) return res.status(404).json({ success: false, message: 'Customer not found' });
      doc.customerId = body.customerId;
      doc.customerName = customer.name;
    }
    if (body.coilCategory !== undefined) doc.coilCategory = body.coilCategory;
    if (body.inputMaterialType !== undefined) doc.inputMaterialType = body.inputMaterialType;
    if (body.arrivedWeightKg !== undefined) doc.arrivedWeightKg = Number(body.arrivedWeightKg);
    if (body.coilRatePerKg !== undefined) doc.coilRatePerKg = Number(body.coilRatePerKg) || 0;
    if (body.labourRatePerKg !== undefined) doc.labourRatePerKg = Number(body.labourRatePerKg);
    if (body.arrivalDate) doc.arrivalDate = new Date(body.arrivalDate);
    if (body.notes !== undefined) doc.notes = body.notes;
    const totalOutKg = (doc.deliveredWeightKg || 0) + (doc.returnedWeightKg || 0);
    if (doc.arrivedWeightKg < totalOutKg) {
      return res.status(400).json({ success: false, message: 'Arrived weight cannot be less than already delivered/returned weight' });
    }
    await doc.save();
    if (oldCustomerId) await recalcCustomerTotals(oldCustomerId);
    if (doc.customerId && String(doc.customerId) !== String(oldCustomerId)) {
      await recalcCustomerTotals(doc.customerId);
    }
    res.json({ success: true, data: doc, message: 'Job work record updated' });
  } catch (error) {
    next(error);
  }
};

const deleteJobWork = async (req, res, next) => {
  try {
    const doc = await JobWork.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Record not found' });

    // Restore factory stock for any excess deliveries on this lot
    for (const ex of doc.excessDeliveries || []) {
      const cat = ex.coilCategory || doc.coilCategory;
      if (ex.weightKg > 0 && cat) {
        await restoreStockByCategory(cat, ex.weightKg);
      }
    }
    // Reverse raw stock restoration for any coil returns on this lot
    for (const ret of doc.returns || []) {
      const cat = ret.coilType || doc.coilCategory;
      if (ret.weightKg > 0 && cat) {
        await deductStockByCategory(cat, ret.weightKg);
      }
    }

    await JobWork.findByIdAndDelete(req.params.id);
    if (doc.customerId) await recalcCustomerTotals(doc.customerId);
    if (doc.coilCategory) await refreshLowStockAlerts(doc.coilCategory);
    res.json({ success: true, message: 'Job work record deleted' });
  } catch (error) {
    next(error);
  }
};

/**
 * Coil rate to charge on a delivery: the customer's most recent arrival rate.
 * Lots must be ordered oldest first. Older arrivals are never blended in, so a
 * fresh coil at a new rate immediately governs the next delivery.
 */
const latestArrivalCoilRate = (lots) => {
  let latestWithStock = 0;
  let latestAny = 0;
  lots.forEach((lot) => {
    const rate = Number(lot.coilRatePerKg) || 0;
    if (!rate) return;
    latestAny = rate;
    const remaining = Math.max(0, (lot.arrivedWeightKg || 0) - (lot.deliveredWeightKg || 0));
    if (remaining > 0.001) latestWithStock = rate;
  });
  return latestWithStock || latestAny;
};

/**
 * Pool summary per customer — all time (no date filter).
 * Returns remaining kg in pool for each customer that has any stock.
 */
const getJobWorkPools = async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.customerId) filter.customerId = req.query.customerId;
    const all = await JobWork.find(filter).sort({ arrivalDate: 1, createdAt: 1 });
    const map = new Map();
    all.forEach((j) => {
      const key = String(j.customerId);
      if (!map.has(key)) {
        map.set(key, {
          customerId: key,
          customerName: j.customerName,
          totalArrivedKg: 0,
          totalDeliveredKg: 0,
          remainingKg: 0,
          totalReturnedKg: 0,
          totalLabourCharged: 0,
          lots: 0,
          // Weighted by remaining kg — arrival coil rate put at coil arrival time
          remainingRateWeight: 0,
          nextFifoCoilRatePerKg: 0,
          latestCoilRatePerKg: 0,
          latestArrivalDate: null,
          lotDocs: [],
        });
      }
      const pool = map.get(key);
      const returned = j.returnedWeightKg || 0;
      const remaining = Math.max(0, (j.arrivedWeightKg || 0) - (j.deliveredWeightKg || 0) - returned);
      pool.totalArrivedKg += j.arrivedWeightKg || 0;
      pool.totalDeliveredKg += j.deliveredWeightKg || 0;
      pool.totalReturnedKg += returned;
      pool.remainingKg = pool.totalArrivedKg - pool.totalDeliveredKg - pool.totalReturnedKg;
      pool.totalLabourCharged += j.labourTotal || 0;
      pool.lots += 1;
      pool.lotDocs.push(j);
      if (remaining > 0) {
        pool.remainingRateWeight += remaining * (j.coilRatePerKg || 0);
        if (!pool.nextFifoCoilRatePerKg) {
          pool.nextFifoCoilRatePerKg = j.coilRatePerKg || 0;
        }
        pool.latestArrivalDate = j.arrivalDate;
      }
    });
    const data = Array.from(map.values()).map((p) => {
      const avgCoilRatePerKg = p.remainingKg > 0
        ? Math.round((p.remainingRateWeight / p.remainingKg) * 100) / 100
        : 0;
      const { remainingRateWeight, lotDocs, ...rest } = p;
      const latestCoilRatePerKg = latestArrivalCoilRate(lotDocs);
      return {
        ...rest,
        avgCoilRatePerKg,
        latestCoilRatePerKg,
        // Delivery pricing uses the latest incoming rate, not a blended average
        coilRatePerKg: latestCoilRatePerKg || avgCoilRatePerKg || 0,
      };
    });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

/**
 * Pool-based delivery: FIFO across all undelivered lots for a customer.
 * Labour rate is set at delivery time (varies by wire type).
 */
const poolDeliver = async (req, res, next) => {
  try {
    const {
      customerId,
      weightKg: wRaw,
      labourRatePerKg: rateRaw,
      deliveredDate,
      notes,
      wireNumber,
      bundles,
      excessSaleRatePerKg,
      excessNote,
      deliveredBy,
      sourceType,
      sourceAnnealingId
    } = req.body;
    if (!customerId) return res.status(400).json({ success: false, message: 'Customer required' });
    const totalDelivery = Number(wRaw);
    if (!totalDelivery || totalDelivery <= 0) {
      return res.status(400).json({ success: false, message: 'Valid delivery weight required' });
    }
    const labourRatePerKg = Number(rateRaw);
    if (!labourRatePerKg || labourRatePerKg <= 0) {
      return res.status(400).json({ success: false, message: 'Labour rate per kg required at delivery' });
    }
    const lots = await JobWork.find({ customerId, status: { $ne: 'Delivered' } })
      .sort({ arrivalDate: 1, createdAt: 1 });
    const poolRemaining = lots.reduce((s, j) => s + Math.max(0, (j.arrivedWeightKg || 0) - (j.deliveredWeightKg || 0) - (j.returnedWeightKg || 0)), 0);
    
    let normalDeliveryKg = totalDelivery;
    let excessKg = 0;
    if (totalDelivery > poolRemaining) {
      normalDeliveryKg = poolRemaining;
      excessKg = totalDelivery - poolRemaining;
    }
    
    let targetAnnealing = null;
    const AnnealingRecord = require('../models/AnnealingRecord');
    if (sourceType === 'Annealing' && sourceAnnealingId && normalDeliveryKg > 0) {
      targetAnnealing = await AnnealingRecord.findById(sourceAnnealingId);
      if (!targetAnnealing) {
        return res.status(400).json({ success: false, message: 'Selected annealing batch not found.' });
      }

      let availableKg = 0;
      if (targetAnnealing.entryType === 'Arrival') {
        availableKg = targetAnnealing.remainingWeightKg || 0;
      } else if (targetAnnealing.entryType === 'Send') {
        const { remainingOnSend } = require('./annealingController');
        const rem = await remainingOnSend(targetAnnealing);
        availableKg = rem.remKg;
      }

      if (availableKg < normalDeliveryKg) {
        return res.status(400).json({ success: false, message: `Insufficient remaining weight in the selected annealing batch. Available: ${availableKg} kg` });
      }
    }

    const deliveryCoilRate = Number(req.body.coilRatePerKg) > 0
      ? Number(req.body.coilRatePerKg)
      : latestArrivalCoilRate(lots);
    const sellingRatePerKg = Math.round((deliveryCoilRate + labourRatePerKg) * 100) / 100;
    const delivDate = deliveredDate ? new Date(deliveredDate) : new Date();
    const wn = wireNumber != null && wireNumber !== '' ? Number(wireNumber) : undefined;
    const bund = Number(bundles) || 0;
    
    let totalLabour = 0;
    const updatedLots = [];
    const deliveryGroupId = new mongoose.Types.ObjectId();

    if (normalDeliveryKg > 0) {
      let remaining = normalDeliveryKg;
      let firstLot = true;
      for (const lot of lots) {
        if (remaining <= 0.001) break;
        const lotRemaining = Math.max(0, (lot.arrivedWeightKg || 0) - (lot.deliveredWeightKg || 0) - (lot.returnedWeightKg || 0));
        if (lotRemaining <= 0) continue;
        const toDeduct = Math.min(lotRemaining, remaining);
        const labourAmount = Math.round(toDeduct * labourRatePerKg * 100) / 100;
        lot.deliveries.push({
          weightKg: toDeduct,
          labourRatePerKg,
          labourAmount,
          coilRatePerKg: deliveryCoilRate,
          sellingRatePerKg,
          wireNumber: wn,
          bundles: firstLot ? bund : 0,
          deliveredDate: delivDate,
          notes: notes || '',
          deliveryGroupId,
          isGroupPrimary: firstLot,
          sourceType: sourceType || 'Processing',
          sourceAnnealingId: sourceAnnealingId || undefined,
        });
        firstLot = false;
        await lot.save();
        updatedLots.push({
          lotId: lot._id,
          deducted: toDeduct,
          labourAmount,
          labourRatePerKg,
          sellingRatePerKg,
          coilRatePerKg: deliveryCoilRate,
          lotCoilRatePerKg: lot.coilRatePerKg || 0,
          wireNumber: wn,
          bundles: bund,
          deliveryGroupId,
        });
        totalLabour += labourAmount;
        remaining -= toDeduct;
      }

      if (sourceType === 'Annealing' && sourceAnnealingId) {
        if (targetAnnealing.entryType === 'Arrival') {
          targetAnnealing.remainingWeightKg -= totalDelivery;
          await targetAnnealing.save();
        }
        
        let customerName = '';
        if (lots.length > 0) customerName = lots[0].customerName;
        else {
          const cust = await require('../models/Customer').findById(customerId);
          customerName = cust?.name || '';
        }

        if (targetAnnealing.entryType === 'Send') {
          await AnnealingRecord.create({
            entryType: 'Sold',
            partyType: targetAnnealing.partyType || 'None',
            partyId: targetAnnealing.partyId,
            partyName: targetAnnealing.partyName || '',
            materialType: 'Wire',
            weightKg: totalDelivery,
            bundles: bund,
            wireNumber: wn,
            date: delivDate,
            sourceSendId: sourceAnnealingId,
            jobWorkDeliveryId: deliveryGroupId,
            notes: `Delivered annealed stock to processing customer ${customerName}. Job Work group: ${deliveryGroupId}`
          });
        }
      }
    }

    let totalSaleAmount = 0;
    let totalProfit = 0;
    let foundLotId = null;
    let remainingRawStock = 0;

    if (excessKg > 0) {
      let targetLot = lots.length > 0 ? lots[lots.length - 1] : await JobWork.findOne({ customerId }).sort({ createdAt: -1 });
      if (!targetLot) return res.status(400).json({ success: false, message: 'No job work history found for this customer to attach excess delivery' });

      let rawMaterialRatePerKg = 0;

      const RawMaterial = require('../models/RawMaterial');
      const foundLot = await RawMaterial.findOne({
        coilCategory: targetLot.coilCategory,
        currentStock: { $gte: excessKg },
        isReturn: false
      }).sort({ purchaseDate: 1 });

        if (!foundLot) {
          const aggr = await RawMaterial.aggregate([
            { $match: { coilCategory: targetLot.coilCategory, isReturn: false } },
            { $group: { _id: null, total: { $sum: "$currentStock" } } }
          ]);
          const available = aggr[0]?.total || 0;
          return res.status(400).json({
            success: false,
            message: `Insufficient raw material stock for excess delivery. Available stock: ${available} kg. Excess needed: ${excessKg} kg.`
          });
        }

        rawMaterialRatePerKg = foundLot.ratePerKg || 0;
        foundLot.currentStock -= excessKg;
        await foundLot.save();

        foundLotId = foundLot._id;
        remainingRawStock = foundLot.currentStock;
      totalSaleAmount = Math.round(excessKg * sellingRatePerKg * 100) / 100;
      const profitPerKg = Math.round((sellingRatePerKg - rawMaterialRatePerKg) * 100) / 100;
      totalProfit = Math.round(profitPerKg * excessKg * 100) / 100;

      targetLot.excessDeliveries.push({
        weightKg: excessKg,
        coilCategory: targetLot.coilCategory,
        rawMaterialRatePerKg,
        saleRatePerKg: sellingRatePerKg,
        totalSaleAmount,
        profitPerKg,
        totalProfit,
        rawMaterialDeducted: foundLotId ? true : false,
        rawMaterialLotId: foundLotId,
        deliveryDate: delivDate,
        deliveredBy: deliveredBy || '',
        note: excessNote || ''
      });
      await targetLot.save();

      // NOTE: Customer balance is updated by recalcCustomerTotals below via collectRawEntries.
      // Direct mutation removed (G2 fix) — it was overwritten by recalc immediately.
    }

    await recalcCustomerTotals(customerId);
    
    const message = excessKg > 0
      ? `Delivery complete. ${normalDeliveryKg}kg from processing pool. ${excessKg}kg excess from our stock (Rs.${totalSaleAmount} added to customer balance).`
      : `${totalDelivery} kg delivered @ ${labourRatePerKg}/kg — labour charge Rs. ${totalLabour.toFixed(2)}`;

    res.json({
      success: true,
      data: {
        updatedLots,
        totalLabourCharged: totalLabour,
        labourRatePerKg,
        coilRatePerKg: deliveryCoilRate,
        sellingRatePerKg,
        wireNumber: wn,
        bundles: bund,
        deliverySummary: excessKg > 0 ? {
          totalRequested: totalDelivery,
          fromProcessingPool: normalDeliveryKg,
          fromOurStock: excessKg,
          excessSaleAmount: totalSaleAmount,
          excessProfitAmount: totalProfit,
          addedToCustomerBalance: totalSaleAmount,
          rawMaterialLotDeducted: foundLotId,
          rawMaterialLotRemaining: remainingRawStock
        } : null
      },
      message
    });
  } catch (error) {
    next(error);
  }
};

/** Stock summary: job work stock + main (own) stock + combined total. */
const getJobWorkStock = async (req, res, next) => {
  try {
    const jobWorks = await JobWork.find();
    const jobWorkStockKg = jobWorks.reduce(
      (s, j) => s + Math.max(0, (j.arrivedWeightKg || 0) - (j.deliveredWeightKg || 0) - (j.returnedWeightKg || 0)),
      0
    );
    const mainAgg = await RawMaterial.aggregate([
      { $group: { _id: null, total: { $sum: '$currentStock' } } },
    ]);
    const mainStockKg = mainAgg[0]?.total || 0;
    res.json({
      success: true,
      data: {
        jobWorkStockKg,
        mainStockKg,
        totalStockKg: jobWorkStockKg + mainStockKg,
      },
    });
  } catch (error) {
    next(error);
  }
};

/** Record returned coil from processing customer and add back to factory raw material stock. */
const addReturn = async (req, res, next) => {
  try {
    const jobWorkId = req.params.id;
    const { weightKg, returnDate, coilType, reason, returnedBy, note } = req.body;

    const parsedWeight = Number(weightKg);
    if (!parsedWeight || parsedWeight <= 0) {
      return res.status(400).json({ success: false, message: 'Valid returned weight is required and must be greater than 0' });
    }

    let jobWork = await JobWork.findById(jobWorkId).catch(() => null);
    if (!jobWork) {
      jobWork = await JobWork.findOne({ customerId: jobWorkId }).sort({ arrivalDate: -1, createdAt: -1 });
    }
    if (!jobWork) {
      return res.status(404).json({ success: false, message: 'No job work records found for this customer' });
    }

    const resolvedCoilType = coilType || jobWork.coilCategory || 'Shiplet Coil';
    const parsedReturnDate = returnDate ? new Date(returnDate) : new Date();

    jobWork.returns.push({
      weightKg: parsedWeight,
      returnDate: parsedReturnDate,
      coilType: resolvedCoilType,
      reason: reason || '',
      returnedBy: returnedBy || '',
      note: note || '',
      createdAt: new Date(),
    });

    await jobWork.save();

    // G1 FIX: Restore the returned coil weight back into our raw material stock.
    // The customer's coil is being returned, so it re-enters our factory inventory.
    await restoreStockByCategory(resolvedCoilType, parsedWeight);

    await recalcCustomerTotals(jobWork.customerId);

    const ActivityLog = require('../models/ActivityLog');
    await ActivityLog.create({
      userId: req.user?._id,
      userName: req.user?.username || 'System',
      action: 'Returned coil',
      details: `${parsedWeight} kg ${resolvedCoilType} returned from ${jobWork.customerName || 'Customer'} — added back to raw material stock`,
    });

    res.status(201).json({
      success: true,
      data: { jobWork },
      message: `Return recorded — ${parsedWeight} kg ${resolvedCoilType} added back to raw material stock`,
    });
  } catch (error) {
    next(error);
  }
};

const updateReturn = async (req, res, next) => {
  try {
    const jobWork = await JobWork.findById(req.params.id);
    if (!jobWork) return res.status(404).json({ success: false, message: 'Job work not found' });
    const ret = jobWork.returns.id(req.params.returnId);
    if (!ret) return res.status(404).json({ success: false, message: 'Return record not found' });

    const oldWeight = Number(ret.weightKg) || 0;
    const oldCoilType = ret.coilType || jobWork.coilCategory || 'Shiplet Coil';

    if (req.body.weightKg !== undefined) ret.weightKg = Number(req.body.weightKg);
    if (req.body.returnDate) ret.returnDate = new Date(req.body.returnDate);
    if (req.body.coilType !== undefined) ret.coilType = req.body.coilType;
    if (req.body.reason !== undefined) ret.reason = req.body.reason;
    if (req.body.returnedBy !== undefined) ret.returnedBy = req.body.returnedBy;
    if (req.body.note !== undefined) ret.note = req.body.note;

    await jobWork.save();

    // G1 FIX: Adjust raw material stock by the weight delta.
    const newWeight = Number(ret.weightKg) || 0;
    const weightDelta = newWeight - oldWeight;
    const coilType = ret.coilType || oldCoilType;
    if (weightDelta > 0) {
      // More weight returned — restore extra to stock
      await restoreStockByCategory(coilType, weightDelta);
    } else if (weightDelta < 0) {
      // Less weight returned — deduct the difference back from stock
      await deductStockByCategory(coilType, Math.abs(weightDelta));
    }

    await recalcCustomerTotals(jobWork.customerId);
    res.json({ success: true, data: jobWork, message: 'Return record updated' });
  } catch (error) {
    next(error);
  }
};

const deleteReturn = async (req, res, next) => {
  try {
    const jobWork = await JobWork.findById(req.params.id);
    if (!jobWork) return res.status(404).json({ success: false, message: 'Job work not found' });
    const ret = jobWork.returns.id(req.params.returnId);
    if (!ret) return res.status(404).json({ success: false, message: 'Return record not found' });

    const weightToDeduct = Number(ret.weightKg) || 0;
    const coilType = ret.coilType || jobWork.coilCategory || 'Shiplet Coil';

    jobWork.returns.pull(req.params.returnId);
    await jobWork.save();

    // G1 FIX: Deleting a return means the stock that was restored must be deducted again.
    if (weightToDeduct > 0) {
      await deductStockByCategory(coilType, weightToDeduct);
    }

    await recalcCustomerTotals(jobWork.customerId);
    res.json({ success: true, message: 'Return record deleted — stock adjusted accordingly' });
  } catch (error) {
    next(error);
  }
};

const previewExcessDelivery = async (req, res, next) => {
  try {
    let jobWork = await JobWork.findById(req.params.id);
    let availableInPool = 0;
    let coilCategory = '';
    
    if (jobWork) {
      availableInPool = Math.max(0, jobWork.arrivedWeightKg - jobWork.deliveredWeightKg - (jobWork.returnedWeightKg || 0));
      coilCategory = jobWork.coilCategory;
    } else {
      // Might be customerId
      const lots = await JobWork.find({ customerId: req.params.id, status: { $ne: 'Delivered' } }).sort({ arrivalDate: 1, createdAt: 1 });
      if (lots.length === 0) return res.status(404).json({ success: false, message: 'No active processing pool found' });
      availableInPool = lots.reduce((s, j) => s + Math.max(0, (j.arrivedWeightKg || 0) - (j.deliveredWeightKg || 0) - (j.returnedWeightKg || 0)), 0);
      coilCategory = lots[0].coilCategory;
    }
    
    const weightKg = Number(req.query.weightKg);
    
    if (!weightKg || weightKg <= 0) {
      return res.status(400).json({ success: false, message: 'Valid weightKg required' });
    }
    
    if (weightKg <= availableInPool) {
      return res.json({ success: true, data: { hasExcess: false, message: "No excess" } });
    }
    
    const normalKg = availableInPool;
    const excessKg = weightKg - availableInPool;
    
    const stockAggr = await RawMaterial.aggregate([
      { $match: { coilCategory: coilCategory, isReturn: false } },
      { $group: { _id: null, totalStock: { $sum: "$currentStock" } } }
    ]);
    const totalStock = stockAggr[0]?.totalStock || 0;
    
    const foundLot = await RawMaterial.findOne({
      coilCategory: coilCategory,
      currentStock: { $gte: excessKg },
      isReturn: false
    }).sort({ purchaseDate: 1 });
    
    res.json({
      success: true,
      data: {
        hasExcess: true,
        totalRequested: weightKg,
        fromProcessingPool: normalKg,
        fromOurStock: excessKg,
        coilCategory: coilCategory,
        availableRawStock: totalStock,
        suggestedRawMaterialRate: foundLot?.ratePerKg || null,
        canFulfill: totalStock >= excessKg,
        shortage: totalStock < excessKg ? excessKg - totalStock : 0
      }
    });
  } catch (error) {
    next(error);
  }
};

const updateExcessDelivery = async (req, res, next) => {
  try {
    const doc = await JobWork.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Job work not found' });
    const excess = doc.excessDeliveries.id(req.params.excessId);
    if (!excess) return res.status(404).json({ success: false, message: 'Excess delivery not found' });

    const newWeight = Number(req.body.weightKg);
    const newSaleRate = Number(req.body.saleRatePerKg);
    if (!newWeight || newWeight <= 0) return res.status(400).json({ success: false, message: 'Valid weight required' });
    if (!newSaleRate || newSaleRate <= 0) return res.status(400).json({ success: false, message: 'Valid sale rate required' });

    const oldWeight = excess.weightKg;
    const oldSaleAmount = excess.totalSaleAmount;
    
    const weightDiff = newWeight - oldWeight;
    
    if (excess.rawMaterialDeducted && excess.rawMaterialLotId) {
      const RawMaterial = require('../models/RawMaterial');
      const rm = await RawMaterial.findById(excess.rawMaterialLotId);
      if (rm) {
        if (rm.currentStock - weightDiff < 0) {
          return res.status(400).json({ success: false, message: 'Not enough raw material stock to increase this excess delivery' });
        }
        rm.currentStock -= weightDiff;
        await rm.save();
      }
    }

    const newSaleAmount = Math.round(newWeight * newSaleRate * 100) / 100;
    const amountDiff = newSaleAmount - oldSaleAmount;

    excess.weightKg = newWeight;
    excess.saleRatePerKg = newSaleRate;
    excess.totalSaleAmount = newSaleAmount;
    excess.profitPerKg = Math.round((newSaleRate - (excess.rawMaterialRatePerKg || 0)) * 100) / 100;
    excess.totalProfit = Math.round(excess.profitPerKg * newWeight * 100) / 100;
    
    if (req.body.deliveredBy !== undefined) excess.deliveredBy = req.body.deliveredBy;
    if (req.body.note !== undefined) excess.note = req.body.note;

    await doc.save();

    // NOTE: Customer balance is updated by recalcCustomerTotals below via collectRawEntries.
    // Direct mutation removed (G2 fix) — it was overwritten by recalc immediately.
    await recalcCustomerTotals(doc.customerId);

    res.json({ success: true, message: 'Excess delivery updated' });
  } catch (error) {
    next(error);
  }
};

const deleteExcessDelivery = async (req, res, next) => {
  try {
    const doc = await JobWork.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Job work not found' });
    const excess = doc.excessDeliveries.id(req.params.excessId);
    if (!excess) return res.status(404).json({ success: false, message: 'Excess delivery not found' });

    if (excess.rawMaterialDeducted && excess.rawMaterialLotId) {
      const RawMaterial = require('../models/RawMaterial');
      const rm = await RawMaterial.findById(excess.rawMaterialLotId);
      if (rm) {
        rm.currentStock += excess.weightKg;
        await rm.save();
      }
    }

    excess.deleteOne();
    await doc.save();

    // NOTE: Customer balance is updated by recalcCustomerTotals below via collectRawEntries.
    // Direct mutation removed (G2 fix) — it was overwritten by recalc immediately.
    await recalcCustomerTotals(doc.customerId);

    res.json({ success: true, message: 'Excess delivery deleted' });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createJobWork,
  getJobWorks,
  addDelivery,
  updateDelivery,
  deleteDelivery,
  poolDeliver,
  getJobWorkPools,
  updateJobWork,
  deleteJobWork,
  getJobWorkStock,
  addReturn,
  updateReturn,
  deleteReturn,
  previewExcessDelivery,
  updateExcessDelivery,
  deleteExcessDelivery,
};
