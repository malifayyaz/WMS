import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Paper,
  Typography,
  IconButton,
  Chip,
  Button,
  ButtonGroup,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableFooter,
  Skeleton,
  Alert,
  Grid,
  Divider,
  TextField,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Snackbar,
  Tooltip,
} from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import TableChartIcon from '@mui/icons-material/TableChart';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import {
  stockLedgerAPI,
  rawMaterialsAPI,
  ordersAPI,
  jobWorkAPI,
} from '../../services/api';
import {
  formatLedgerWeight,
  formatLedgerAmount,
  formatLedgerAverage,
  formatKhataDate,
  formatMonthHeading,
  formatNextMonthLabel,
  exportStockLedgerExcel,
  exportStockLedgerPdf,
} from '../../utils/stockLedgerExport';
import ResponsiveDialog from '../Common/ResponsiveDialog';
import ConfirmDialog from '../Common/ConfirmDialog';
import { useIsMobile } from '../../hooks/useBreakpoint';
import { usePermissions } from '../../hooks/usePermissions';

const CATEGORY_CHIPS = [
  { key: 'all', label: 'All' },
  { key: 'Shiplet', label: 'Shiplet' },
  { key: 'Patri', label: 'Patri' },
];

const COIL_CATEGORY_OPTIONS = ['Shiplet Coil', 'Patri Coil'];
const PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'Cheque'];
const WIRE_NUMBERS = Array.from({ length: 20 }, (_, i) => i + 1);

const getCurrentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const shiftMonthKey = (monthKey, delta) => {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const shortCategory = (cat) => {
  if (!cat) return '';
  if (cat === 'Shiplet Coil') return 'Shiplet';
  if (cat === 'Patri Coil') return 'Patri';
  return cat;
};

const toDateInput = (val) => {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val.trim())) {
    return val.trim().slice(0, 10);
  }
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const DATE_COL_W = 74;
const NAME_COL_MIN_W = 175;
const GRID_BORDER = '1px solid #E2E8F0';
const EMPHASIS_BORDER = '2px solid #CBD5E1';
const OPENING_BG = '#EFF4F9';
const EMPHASIS_BG = '#F7FAFC';
const HEADER_BG = '#354656';
const FOOTER_BG = '#F1F5F9';

const baseCellSx = {
  py: 0.7,
  px: 1.15,
  fontSize: '0.82rem',
  lineHeight: 1.35,
  borderRight: GRID_BORDER,
  borderBottom: GRID_BORDER,
  whiteSpace: 'nowrap',
  '&:last-of-type': { borderRight: 'none' },
};

const numCellSx = {
  ...baseCellSx,
  fontVariantNumeric: 'tabular-nums',
  textAlign: 'right',
};

const headCellSx = {
  ...baseCellSx,
  bgcolor: HEADER_BG,
  color: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.78rem',
  letterSpacing: '0.01em',
  borderRight: '1px solid rgba(255,255,255,0.14)',
  borderBottom: '1px solid rgba(255,255,255,0.2)',
  py: 0.9,
};

function MonthEndSectionCard({ title, section, nextMonthLabel, accentColor, isCombined }) {
  const openingKg = section?.opening?.weightKg ?? 0;
  const purchasesKg = section?.purchases?.weightKg ?? 0;
  const availableKg = section?.available?.weightKg ?? 0;
  const soldKg = section?.sold?.weightKg ?? 0;
  const closingKg = section?.closing?.weightKg ?? 0;
  const closingRate = section?.closing?.ratePerKg ?? 0;
  const closingAmount = section?.closing?.amount ?? 0;

  return (
    <Box
      sx={{
        p: 1.5,
        height: '100%',
        border: '1px solid',
        borderColor: isCombined ? '#94A3B8' : '#E2E8F0',
        borderTop: `3px solid ${accentColor}`,
        borderRadius: 1,
        bgcolor: isCombined ? '#F8FAFC' : '#FFFFFF',
      }}
    >
      <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#1E293B', mb: 1 }}>
        {title}
      </Typography>

      {/* Compact Khata Equation */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: '1fr auto',
          rowGap: 0.45,
          columnGap: 1.5,
          fontSize: '0.8rem',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem' }}>
          Opening kg
        </Typography>
        <Typography variant="body2" align="right" sx={{ fontSize: '0.8rem', fontWeight: 500 }}>
          {formatLedgerWeight(openingKg)} kg
        </Typography>

        <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem' }}>
          + Purchases kg
        </Typography>
        <Typography variant="body2" align="right" sx={{ fontSize: '0.8rem', fontWeight: 500 }}>
          {formatLedgerWeight(purchasesKg)} kg
        </Typography>

        <Box sx={{ gridColumn: '1 / -1', borderTop: '1px dashed #CBD5E1', my: 0.2 }} />

        <Typography variant="body2" sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
          = Available kg
        </Typography>
        <Typography variant="body2" align="right" sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
          {formatLedgerWeight(availableKg)} kg
        </Typography>

        <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem' }}>
          − Sold kg
        </Typography>
        <Typography variant="body2" align="right" sx={{ fontSize: '0.8rem', fontWeight: 500 }}>
          {formatLedgerWeight(soldKg)} kg
        </Typography>

        <Box sx={{ gridColumn: '1 / -1', borderTop: '1.5px solid #94A3B8', my: 0.25 }} />

        <Typography variant="body2" sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A' }}>
          = Closing kg
        </Typography>
        <Typography variant="body2" align="right" sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A' }}>
          {formatLedgerWeight(closingKg)} kg
        </Typography>
      </Box>

      <Divider sx={{ my: 1 }} />

      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          mb: 0.35,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <Typography variant="caption" color="text.secondary">
          Closing rate
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 700, fontSize: '0.84rem' }}>
          {formatLedgerAverage(closingRate)} /kg
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          mb: 0.9,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <Typography variant="caption" color="text.secondary">
          Closing amount
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 700, fontSize: '0.86rem', color: '#0F172A' }}>
          Rs. {formatLedgerAmount(closingAmount)}
        </Typography>
      </Box>

      <Typography
        variant="caption"
        sx={{
          display: 'block',
          color: '#475569',
          fontStyle: 'italic',
          bgcolor: '#F1F5F9',
          px: 1,
          py: 0.45,
          borderRadius: 0.75,
        }}
      >
        Carried to {nextMonthLabel} opening
      </Typography>
    </Box>
  );
}

/**
 * Shared paper-style monthly stock ledger view for Coil Stock (purchases) and Orders (sales).
 *
 * @param {'purchases'|'sales'} mode
 * @param {'combined'|'regular'|'processing'} scope
 * @param {Function} [onDataChanged] optional callback after an edit or delete
 */
export default function StockLedgerView({ mode = 'purchases', scope = 'combined', onDataChanged }) {
  const isMobile = useIsMobile();
  const { isViewer } = usePermissions();
  const canEdit = !isViewer;

  const [month, setMonth] = useState(getCurrentMonthKey);
  const [coilCategory, setCoilCategory] = useState('all');
  const [ledgerData, setLedgerData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Edit / Delete state
  const [editDialog, setEditDialog] = useState({ open: false, row: null, form: {} });
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, row: null });
  const [deleting, setDeleting] = useState(false);
  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });

  const isPurchases = mode === 'purchases';

  const fetchLedger = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const ledgerCall = isPurchases
        ? stockLedgerAPI.getPurchases({ month, scope, coilCategory })
        : stockLedgerAPI.getSales({ month, scope, coilCategory });

      const [ledgerRes, summaryRes] = await Promise.all([
        ledgerCall,
        stockLedgerAPI.getSummary({ month, scope }),
      ]);
      setLedgerData(ledgerRes.data?.data || null);
      setSummaryData(summaryRes.data?.data || null);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load stock ledger');
      setLedgerData(null);
      setSummaryData(null);
    } finally {
      setLoading(false);
    }
  }, [isPurchases, month, scope, coilCategory]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!active) return;
      await fetchLedger();
    };
    run();
    return () => {
      active = false;
    };
  }, [fetchLedger]);

  // --- Open Edit Dialog ---
  const handleOpenEdit = (row) => {
    const rf = row.rawFields || {};
    const model = row.sourceModel;

    if (model === 'RawMaterial') {
      setEditDialog({
        open: true,
        row,
        form: {
          purchaseDate: toDateInput(rf.purchaseDate || row.date),
          coilCategory: rf.coilCategory || row.coilCategory || 'Shiplet Coil',
          weightInKg: String(rf.weightInKg ?? Math.abs(row.weightKg || 0)),
          ratePerKg: String(rf.ratePerKg ?? row.ratePerKg ?? 0),
          amountPaid: String(rf.amountPaid ?? 0),
          paymentMethod: rf.paymentMethod || 'Cash',
          bundles: rf.bundles ? String(rf.bundles) : '',
          notes: rf.notes || '',
        },
      });
    } else if (model === 'JobWork') {
      setEditDialog({
        open: true,
        row,
        form: {
          arrivalDate: toDateInput(rf.arrivalDate || row.date),
          coilCategory: rf.coilCategory || row.coilCategory || 'Shiplet Coil',
          arrivedWeightKg: String(rf.arrivedWeightKg ?? Math.abs(row.weightKg || 0)),
          coilRatePerKg: String(rf.coilRatePerKg ?? 0),
          notes: rf.notes || '',
        },
      });
    } else if (model === 'Order') {
      setEditDialog({
        open: true,
        row,
        form: {
          orderDate: toDateInput(rf.orderDate || row.date),
          wireNumber: rf.wireNumber ? String(rf.wireNumber) : (row.wireNumber ? String(row.wireNumber) : ''),
          coilCategory: rf.coilCategory || row.coilCategory || 'Shiplet Coil',
          weightKg: String(rf.weightKg ?? Math.abs(row.weightKg || 0)),
          ratePerKg: String(rf.ratePerKg ?? row.ratePerKg ?? 0),
          amountPaid: String(rf.amountPaid ?? 0),
          paymentMethod: rf.paymentMethod || 'Cash',
          notes: rf.notes || '',
        },
      });
    } else if (model === 'JobWorkDelivery') {
      setEditDialog({
        open: true,
        row,
        form: {
          deliveredDate: toDateInput(rf.deliveredDate || row.date),
          wireNumber: rf.wireNumber ? String(rf.wireNumber) : (row.wireNumber ? String(row.wireNumber) : ''),
          weightKg: String(rf.weightKg ?? Math.abs(row.weightKg || 0)),
          labourRatePerKg: String(rf.labourRatePerKg ?? row.ratePerKg ?? 0),
          bundles: rf.bundles ? String(rf.bundles) : '',
          notes: rf.notes || '',
        },
      });
    } else if (model === 'JobWorkExcessDelivery') {
      setEditDialog({
        open: true,
        row,
        form: {
          deliveryDate: toDateInput(rf.deliveryDate || row.date),
          weightKg: String(rf.weightKg ?? Math.abs(row.weightKg || 0)),
          saleRatePerKg: String(rf.saleRatePerKg ?? row.ratePerKg ?? 0),
          note: rf.note || '',
        },
      });
    } else if (model === 'JobWorkReturn') {
      setEditDialog({
        open: true,
        row,
        form: {
          returnDate: toDateInput(rf.returnDate || row.date),
          coilType: rf.coilType || row.coilCategory || 'Shiplet Coil',
          weightKg: String(rf.weightKg ?? Math.abs(row.weightKg || 0)),
          reason: rf.reason || '',
          note: rf.note || '',
        },
      });
    }
  };

  // --- Submit Edit ---
  const handleSaveEdit = async () => {
    const { row, form } = editDialog;
    if (!row || savingEdit) return;
    const model = row.sourceModel;
    const rf = row.rawFields || {};

    setSavingEdit(true);
    try {
      if (model === 'RawMaterial') {
        const w = Number(form.weightInKg);
        const r = Number(form.ratePerKg);
        if (!w || w <= 0 || Number.isNaN(r) || r < 0) {
          setSnack({ open: true, message: 'Valid weight (> 0) and rate (>= 0) are required', severity: 'error' });
          setSavingEdit(false);
          return;
        }
        await rawMaterialsAPI.update(row.sourceId, {
          coilCategory: form.coilCategory,
          materialType: form.coilCategory,
          weightInKg: w,
          ratePerKg: r,
          amountPaid: rf.isReturn ? 0 : (Number(form.amountPaid) || 0),
          paymentMethod: form.paymentMethod,
          bundles: Number(form.bundles) || 0,
          purchaseDate: form.purchaseDate || undefined,
          notes: form.notes,
        });
      } else if (model === 'JobWork') {
        const w = Number(form.arrivedWeightKg);
        const r = Number(form.coilRatePerKg) || 0;
        if (!w || w <= 0 || r < 0) {
          setSnack({ open: true, message: 'Valid arrived weight (> 0) is required', severity: 'error' });
          setSavingEdit(false);
          return;
        }
        await jobWorkAPI.update(row.sourceId, {
          coilCategory: form.coilCategory,
          arrivedWeightKg: w,
          coilRatePerKg: r,
          arrivalDate: form.arrivalDate || undefined,
          notes: form.notes,
        });
      } else if (model === 'Order') {
        const w = Number(form.weightKg);
        const r = Number(form.ratePerKg);
        if (!w || w <= 0 || Number.isNaN(r) || r < 0) {
          setSnack({ open: true, message: 'Valid weight (> 0) and rate (>= 0) are required', severity: 'error' });
          setSavingEdit(false);
          return;
        }
        const payload = {
          coilCategory: form.coilCategory,
          ratePerKg: r,
          orderDate: form.orderDate || undefined,
          notes: form.notes,
        };
        if (form.wireNumber) payload.wireNumber = Number(form.wireNumber);
        if (rf.finalWeightKg != null && Number(rf.finalWeightKg) > 0) {
          payload.finalWeightKg = w;
        } else {
          payload.initialWeightKg = w;
        }
        if (!rf.isReturn) {
          payload.amountPaid = Number(form.amountPaid) || 0;
          payload.paymentMethod = form.paymentMethod;
        }
        await ordersAPI.update(row.sourceId, payload);
      } else if (model === 'JobWorkDelivery') {
        const w = Number(form.weightKg);
        const r = Number(form.labourRatePerKg) || 0;
        if (!w || w <= 0 || r < 0) {
          setSnack({ open: true, message: 'Valid delivery weight (> 0) is required', severity: 'error' });
          setSavingEdit(false);
          return;
        }
        await jobWorkAPI.updateDelivery(row.jobWorkId, row.deliveryId || row.sourceId, {
          weightKg: w,
          labourRatePerKg: r,
          wireNumber: form.wireNumber ? Number(form.wireNumber) : undefined,
          bundles: Number(form.bundles) || 0,
          deliveredDate: form.deliveredDate || undefined,
          notes: form.notes,
        });
      } else if (model === 'JobWorkExcessDelivery') {
        const w = Number(form.weightKg);
        const r = Number(form.saleRatePerKg);
        if (!w || w <= 0 || Number.isNaN(r) || r < 0) {
          setSnack({ open: true, message: 'Valid weight (> 0) and sale rate (>= 0) are required', severity: 'error' });
          setSavingEdit(false);
          return;
        }
        await jobWorkAPI.updateExcessDelivery(row.jobWorkId, row.sourceId, {
          weightKg: w,
          saleRatePerKg: r,
          deliveryDate: form.deliveryDate || undefined,
          note: form.note,
        });
      } else if (model === 'JobWorkReturn') {
        const w = Number(form.weightKg);
        if (!w || w <= 0) {
          setSnack({ open: true, message: 'Valid return weight (> 0) is required', severity: 'error' });
          setSavingEdit(false);
          return;
        }
        await jobWorkAPI.updateReturn(row.jobWorkId, row.sourceId, {
          weightKg: w,
          coilType: form.coilType,
          returnDate: form.returnDate || undefined,
          reason: form.reason,
          note: form.note,
        });
      }

      setEditDialog({ open: false, row: null, form: {} });
      setSnack({ open: true, message: 'Entry updated — all ledgers and stock recalculated', severity: 'success' });
      await fetchLedger();
      if (onDataChanged) onDataChanged();
    } catch (err) {
      setSnack({
        open: true,
        message: err.response?.data?.message || 'Failed to update entry',
        severity: 'error',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  // --- Confirm Delete ---
  const handleConfirmDelete = async () => {
    const { row } = deleteDialog;
    if (!row || deleting) return;
    const model = row.sourceModel;

    setDeleting(true);
    try {
      if (model === 'RawMaterial') {
        await rawMaterialsAPI.delete(row.sourceId);
      } else if (model === 'JobWork') {
        await jobWorkAPI.delete(row.sourceId);
      } else if (model === 'Order') {
        await ordersAPI.delete(row.sourceId);
      } else if (model === 'JobWorkDelivery') {
        await jobWorkAPI.deleteDelivery(row.jobWorkId, row.deliveryId || row.sourceId);
      } else if (model === 'JobWorkExcessDelivery') {
        await jobWorkAPI.deleteExcessDelivery(row.jobWorkId, row.sourceId);
      } else if (model === 'JobWorkReturn') {
        await jobWorkAPI.deleteReturn(row.jobWorkId, row.sourceId);
      }

      setDeleteDialog({ open: false, row: null });
      setSnack({ open: true, message: 'Entry deleted — all ledgers and stock recalculated', severity: 'success' });
      await fetchLedger();
      if (onDataChanged) onDataChanged();
    } catch (err) {
      setSnack({
        open: true,
        message: err.response?.data?.message || 'Failed to delete entry',
        severity: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  const rows = ledgerData?.rows || [];
  const openingRow = isPurchases ? rows.find((r) => r.rowType === 'opening') : null;
  const entryRows = isPurchases ? rows.filter((r) => r.rowType !== 'opening') : rows;
  const soldTotals = ledgerData?.sold || { weightKg: 0, amount: 0, count: 0 };

  const monthHeading = formatMonthHeading(month);
  const nextMonthLabel = formatNextMonthLabel(month);

  // Sticky cell helper for mobile horizontal scroll
  const stickyDateSx = (bg, zIndex = 2) =>
    isMobile
      ? {
          position: 'sticky',
          left: 0,
          zIndex,
          minWidth: DATE_COL_W,
          maxWidth: DATE_COL_W,
          bgcolor: bg,
        }
      : { width: 82 };

  const stickyNameSx = (bg, zIndex = 2) =>
    isMobile
      ? {
          position: 'sticky',
          left: DATE_COL_W,
          zIndex,
          minWidth: NAME_COL_MIN_W,
          bgcolor: bg,
          boxShadow: '2px 0 4px -2px rgba(15, 23, 42, 0.14)',
        }
      : { minWidth: 210 };

  const handleExportExcel = () => {
    exportStockLedgerExcel({
      mode,
      month,
      scope,
      coilCategory,
      rows,
      soldTotals,
      summary: summaryData,
    });
  };

  const handleExportPdf = () => {
    exportStockLedgerPdf({
      mode,
      month,
      scope,
      coilCategory,
      rows,
      soldTotals,
      summary: summaryData,
    });
  };

  const colCount = (isPurchases ? 8 : 7) + (canEdit ? 1 : 0);

  const getEditTitle = (row) => {
    if (!row) return 'Edit Entry';
    const party = row.supplierName || row.partyName || '';
    switch (row.sourceModel) {
      case 'RawMaterial':
        return `${row.isReturn ? 'Edit Coil Return' : 'Edit Coil Purchase'} — ${party}`;
      case 'JobWork':
        return `Edit Processing Arrival — ${party}`;
      case 'Order':
        return `${row.isReturn ? 'Edit Wire Return' : 'Edit Wire Sale'} — ${party}`;
      case 'JobWorkDelivery':
        return `Edit Processing Delivery — ${party}`;
      case 'JobWorkExcessDelivery':
        return `Edit Excess Delivery — ${party}`;
      case 'JobWorkReturn':
        return `Edit Processing Return — ${party}`;
      default:
        return 'Edit Entry';
    }
  };

  const getDeleteMessage = (row) => {
    if (!row) return '';
    const party = row.supplierName || row.partyName || 'this party';
    const dt = formatKhataDate(row.date);
    const wt = formatLedgerWeight(Math.abs(row.weightKg || 0));
    const amt = formatLedgerAmount(Math.abs(row.amount || 0));
    return `Delete entry for ${party} (${dt}, ${wt} kg, Rs. ${amt})? This will automatically reverse stock, party ledger balances, linked transactions, and month-end totals.`;
  };

  const editModel = editDialog.row?.sourceModel;
  const editRf = editDialog.row?.rawFields || {};
  const livePreviewAmount = (() => {
    const f = editDialog.form || {};
    if (editModel === 'RawMaterial') return (Number(f.weightInKg) || 0) * (Number(f.ratePerKg) || 0);
    if (editModel === 'Order') return (Number(f.weightKg) || 0) * (Number(f.ratePerKg) || 0);
    if (editModel === 'JobWork') return (Number(f.arrivedWeightKg) || 0) * (Number(f.coilRatePerKg) || 0);
    if (editModel === 'JobWorkDelivery') return (Number(f.weightKg) || 0) * (Number(f.labourRatePerKg) || 0);
    if (editModel === 'JobWorkExcessDelivery') return (Number(f.weightKg) || 0) * (Number(f.saleRatePerKg) || 0);
    return null;
  })();

  return (
    <Box>
      {/* Top Controls: Month Stepper + Heading + Category Chips + Export */}
      <Paper
        variant="outlined"
        sx={{
          p: { xs: 1.25, sm: 1.5 },
          mb: 1.75,
          borderColor: '#E2E8F0',
          bgcolor: '#FFFFFF',
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.25}
          alignItems={{ xs: 'stretch', md: 'center' }}
          justifyContent="space-between"
        >
          {/* Month Stepper & Heading */}
          <Stack direction="row" alignItems="center" spacing={0.75} flexWrap="wrap" useFlexGap>
            <IconButton
              size="small"
              aria-label="Previous month"
              onClick={() => setMonth((m) => shiftMonthKey(m, -1))}
              sx={{ border: '1px solid #CBD5E1', borderRadius: 1 }}
            >
              <ChevronLeftIcon fontSize="small" />
            </IconButton>

            <Typography
              variant="h6"
              sx={{
                fontWeight: 700,
                fontSize: { xs: '1.05rem', sm: '1.15rem' },
                color: '#1E293B',
                minWidth: { xs: 138, sm: 155 },
                textAlign: 'center',
              }}
            >
              {monthHeading}
            </Typography>

            <IconButton
              size="small"
              aria-label="Next month"
              onClick={() => setMonth((m) => shiftMonthKey(m, 1))}
              sx={{ border: '1px solid #CBD5E1', borderRadius: 1 }}
            >
              <ChevronRightIcon fontSize="small" />
            </IconButton>

            <TextField
              type="month"
              size="small"
              value={month}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value);
              }}
              aria-label="Select month"
              sx={{
                ml: { xs: 0, sm: 0.75 },
                width: 146,
                '& .MuiInputBase-input': { py: 0.55, fontSize: '0.8rem' },
              }}
            />
          </Stack>

          {/* Category Filter Chips + Export Buttons */}
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            justifyContent="flex-end"
          >
            <Stack direction="row" spacing={0.75} alignItems="center">
              {CATEGORY_CHIPS.map((c) => {
                const selected = coilCategory === c.key;
                return (
                  <Chip
                    key={c.key}
                    label={c.label}
                    size="small"
                    clickable
                    color={selected ? 'primary' : 'default'}
                    variant={selected ? 'filled' : 'outlined'}
                    onClick={() => setCoilCategory(c.key)}
                    sx={{
                      fontWeight: selected ? 700 : 500,
                      borderColor: selected ? 'primary.main' : '#CBD5E1',
                    }}
                  />
                );
              })}
            </Stack>

            <ButtonGroup size="small" fullWidth={isMobile} variant="outlined">
              <Button
                startIcon={<TableChartIcon />}
                onClick={handleExportExcel}
                disabled={loading || !ledgerData}
              >
                Excel
              </Button>
              <Button
                startIcon={<PictureAsPdfIcon />}
                onClick={handleExportPdf}
                disabled={loading || !ledgerData}
              >
                PDF
              </Button>
            </ButtonGroup>
          </Stack>
        </Stack>
      </Paper>

      {error && (
        <Alert severity="error" sx={{ mb: 1.75 }}>
          {error}
        </Alert>
      )}

      {/* Khata Paper-Style Ledger Table */}
      <TableContainer
        component={Paper}
        variant="outlined"
        sx={{
          borderColor: '#CBD5E1',
          borderRadius: 1,
          maxHeight: { xs: '62vh', md: '66vh' },
          overflowX: 'auto',
          bgcolor: '#FFFFFF',
        }}
      >
        <Table stickyHeader size="small" sx={{ borderCollapse: 'separate', borderSpacing: 0 }}>
          {isPurchases ? (
            <>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ ...headCellSx, ...stickyDateSx(HEADER_BG, 4) }}>Date</TableCell>
                  <TableCell sx={{ ...headCellSx, ...stickyNameSx(HEADER_BG, 4) }}>Name</TableCell>
                  <TableCell align="right" sx={headCellSx}>Weight</TableCell>
                  <TableCell align="right" sx={headCellSx}>Rate per kg</TableCell>
                  <TableCell align="right" sx={headCellSx}>Amount</TableCell>
                  <TableCell align="right" sx={{ ...headCellSx, borderLeft: '2px solid rgba(255,255,255,0.28)' }}>
                    Total Amount
                  </TableCell>
                  <TableCell align="right" sx={headCellSx}>Total Weight</TableCell>
                  <TableCell align="right" sx={headCellSx}>Average</TableCell>
                  {canEdit && (
                    <TableCell align="center" sx={{ ...headCellSx, width: 78 }}>
                      Actions
                    </TableCell>
                  )}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <TableRow key={`sk-${idx}`}>
                      {Array.from({ length: colCount }).map((__, ci) => (
                        <TableCell key={ci} sx={baseCellSx}>
                          <Skeleton variant="text" height={20} />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <>
                    {/* OPENING ROW — always shown first */}
                    <TableRow sx={{ bgcolor: OPENING_BG }}>
                      <TableCell sx={{ ...baseCellSx, bgcolor: OPENING_BG, ...stickyDateSx(OPENING_BG, 2) }} />
                      <TableCell
                        sx={{
                          ...baseCellSx,
                          bgcolor: OPENING_BG,
                          fontWeight: 700,
                          color: '#334155',
                          fontStyle: 'italic',
                          ...stickyNameSx(OPENING_BG, 2),
                        }}
                      >
                        Last month ending stock
                      </TableCell>
                      <TableCell align="right" sx={{ ...numCellSx, bgcolor: OPENING_BG }} />
                      <TableCell align="right" sx={{ ...numCellSx, bgcolor: OPENING_BG }} />
                      <TableCell align="right" sx={{ ...numCellSx, bgcolor: OPENING_BG }} />
                      <TableCell
                        align="right"
                        sx={{
                          ...numCellSx,
                          bgcolor: OPENING_BG,
                          borderLeft: EMPHASIS_BORDER,
                          fontWeight: 600,
                          color: '#0F172A',
                        }}
                      >
                        {formatLedgerAmount(openingRow?.totalAmount ?? 0)}
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ ...numCellSx, bgcolor: OPENING_BG, fontWeight: 600, color: '#0F172A' }}
                      >
                        {formatLedgerWeight(openingRow?.totalWeight ?? 0)}
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ ...numCellSx, bgcolor: OPENING_BG, fontWeight: 700, color: '#0F172A' }}
                      >
                        {formatLedgerAverage(openingRow?.average ?? 0)}
                      </TableCell>
                      {canEdit && <TableCell sx={{ ...baseCellSx, bgcolor: OPENING_BG }} />}
                    </TableRow>

                    {entryRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={colCount} sx={{ py: 3, textAlign: 'center', color: 'text.secondary' }}>
                          No entries this month
                        </TableCell>
                      </TableRow>
                    ) : (
                      entryRows.map((row, idx) => {
                        const isReturn = Boolean(row.isReturn) || Number(row.weightKg) < 0;
                        const rowBg = idx % 2 === 1 ? '#FCFDFE' : '#FFFFFF';
                        const emphasisBg = idx % 2 === 1 ? '#F3F7FB' : EMPHASIS_BG;
                        const textColor = isReturn ? '#C62828' : '#1E293B';
                        const catShort = shortCategory(row.coilCategory);
                        const displayName = catShort
                          ? `${row.supplierName || '—'} (${catShort})`
                          : row.supplierName || '—';

                        return (
                          <TableRow key={row.sourceId ? `${row.sourceId}-${idx}` : idx} sx={{ bgcolor: rowBg }}>
                            <TableCell
                              sx={{
                                ...baseCellSx,
                                color: isReturn ? '#C62828' : '#475569',
                                ...stickyDateSx(rowBg, 2),
                              }}
                            >
                              {formatKhataDate(row.date)}
                            </TableCell>
                            <TableCell
                              sx={{
                                ...baseCellSx,
                                color: textColor,
                                fontWeight: 500,
                                ...stickyNameSx(rowBg, 2),
                              }}
                            >
                              <Stack direction="row" spacing={0.75} alignItems="center">
                                <span>{displayName}</span>
                                {row.tag === 'Processing' && (
                                  <Chip
                                    label="Processing"
                                    size="small"
                                    sx={{
                                      height: 18,
                                      fontSize: '0.66rem',
                                      fontWeight: 600,
                                      bgcolor: '#E0F2FE',
                                      color: '#0369A1',
                                    }}
                                  />
                                )}
                              </Stack>
                            </TableCell>
                            <TableCell align="right" sx={{ ...numCellSx, color: textColor }}>
                              {formatLedgerWeight(row.weightKg)}
                            </TableCell>
                            <TableCell align="right" sx={{ ...numCellSx, color: textColor }}>
                              {formatLedgerAmount(row.ratePerKg)}
                            </TableCell>
                            <TableCell align="right" sx={{ ...numCellSx, color: textColor }}>
                              {formatLedgerAmount(row.amount)}
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                ...numCellSx,
                                bgcolor: emphasisBg,
                                borderLeft: EMPHASIS_BORDER,
                                fontWeight: 600,
                                color: '#0F172A',
                              }}
                            >
                              {formatLedgerAmount(row.totalAmount)}
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{ ...numCellSx, bgcolor: emphasisBg, fontWeight: 600, color: '#0F172A' }}
                            >
                              {formatLedgerWeight(row.totalWeight)}
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{ ...numCellSx, bgcolor: emphasisBg, fontWeight: 700, color: '#0F172A' }}
                            >
                              {formatLedgerAverage(row.average)}
                            </TableCell>
                            {canEdit && (
                              <TableCell align="center" sx={{ ...baseCellSx, px: 0.5 }}>
                                {row.sourceId && (
                                  <Stack direction="row" spacing={0.25} justifyContent="center">
                                    <Tooltip title="Edit entry">
                                      <IconButton
                                        size="small"
                                        onClick={() => handleOpenEdit(row)}
                                        sx={{ p: 0.4 }}
                                      >
                                        <EditIcon sx={{ fontSize: 16 }} />
                                      </IconButton>
                                    </Tooltip>
                                    <Tooltip title="Delete entry">
                                      <IconButton
                                        size="small"
                                        color="error"
                                        onClick={() => setDeleteDialog({ open: true, row })}
                                        sx={{ p: 0.4 }}
                                      >
                                        <DeleteIcon sx={{ fontSize: 16 }} />
                                      </IconButton>
                                    </Tooltip>
                                  </Stack>
                                )}
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })
                    )}
                  </>
                )}
              </TableBody>
            </>
          ) : (
            <>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ ...headCellSx, ...stickyDateSx(HEADER_BG, 4) }}>Date</TableCell>
                  <TableCell sx={{ ...headCellSx, ...stickyNameSx(HEADER_BG, 4) }}>Name (party)</TableCell>
                  <TableCell align="right" sx={headCellSx}>Weight</TableCell>
                  <TableCell align="right" sx={{ ...headCellSx, borderLeft: '2px solid rgba(255,255,255,0.28)' }}>
                    Total weight
                  </TableCell>
                  <TableCell align="right" sx={headCellSx}>Rate per kg</TableCell>
                  <TableCell align="right" sx={headCellSx}>Amount</TableCell>
                  <TableCell align="right" sx={{ ...headCellSx, borderLeft: '2px solid rgba(255,255,255,0.28)' }}>
                    Total amount
                  </TableCell>
                  {canEdit && (
                    <TableCell align="center" sx={{ ...headCellSx, width: 78 }}>
                      Actions
                    </TableCell>
                  )}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <TableRow key={`sk-${idx}`}>
                      {Array.from({ length: colCount }).map((__, ci) => (
                        <TableCell key={ci} sx={baseCellSx}>
                          <Skeleton variant="text" height={20} />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : entryRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={colCount} sx={{ py: 3, textAlign: 'center', color: 'text.secondary' }}>
                      No entries this month
                    </TableCell>
                  </TableRow>
                ) : (
                  entryRows.map((row, idx) => {
                    const isReturn = Boolean(row.isReturn) || Number(row.weightKg) < 0;
                    const rowBg = idx % 2 === 1 ? '#FCFDFE' : '#FFFFFF';
                    const emphasisBg = idx % 2 === 1 ? '#F3F7FB' : EMPHASIS_BG;
                    const textColor = isReturn ? '#C62828' : '#1E293B';
                    const subLabel =
                      row.wireNumber != null
                        ? `Wire no ${row.wireNumber}`
                        : row.rowType === 'processing_excess'
                          ? 'Excess delivery'
                          : row.rowType === 'processing_return'
                            ? 'Coil return'
                            : shortCategory(row.coilCategory);

                    return (
                      <TableRow key={row.sourceId ? `${row.sourceId}-${idx}` : idx} sx={{ bgcolor: rowBg }}>
                        <TableCell
                          sx={{
                            ...baseCellSx,
                            color: isReturn ? '#C62828' : '#475569',
                            verticalAlign: 'top',
                            ...stickyDateSx(rowBg, 2),
                          }}
                        >
                          {formatKhataDate(row.date)}
                        </TableCell>
                        <TableCell
                          sx={{
                            ...baseCellSx,
                            color: textColor,
                            ...stickyNameSx(rowBg, 2),
                          }}
                        >
                          <Box>
                            <Stack direction="row" spacing={0.75} alignItems="center">
                              <Typography
                                component="span"
                                sx={{ fontSize: '0.82rem', fontWeight: 600, color: textColor, lineHeight: 1.25 }}
                              >
                                {row.partyName || '—'}
                              </Typography>
                              {row.tag === 'Processing' && (
                                <Chip
                                  label="Processing"
                                  size="small"
                                  sx={{
                                    height: 17,
                                    fontSize: '0.65rem',
                                    fontWeight: 600,
                                    bgcolor: '#E0F2FE',
                                    color: '#0369A1',
                                  }}
                                />
                              )}
                            </Stack>
                            {subLabel && (
                              <Typography
                                variant="caption"
                                sx={{
                                  display: 'block',
                                  fontSize: '0.72rem',
                                  color: isReturn ? '#B71C1C' : '#64748B',
                                  lineHeight: 1.2,
                                  mt: 0.15,
                                }}
                              >
                                {subLabel}
                              </Typography>
                            )}
                          </Box>
                        </TableCell>
                        <TableCell align="right" sx={{ ...numCellSx, color: textColor }}>
                          {formatLedgerWeight(row.weightKg)}
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            ...numCellSx,
                            bgcolor: emphasisBg,
                            borderLeft: EMPHASIS_BORDER,
                            fontWeight: 600,
                            color: '#0F172A',
                          }}
                        >
                          {formatLedgerWeight(row.totalWeight)}
                        </TableCell>
                        <TableCell align="right" sx={{ ...numCellSx, color: textColor }}>
                          {formatLedgerAmount(row.ratePerKg)}
                        </TableCell>
                        <TableCell align="right" sx={{ ...numCellSx, color: textColor }}>
                          {formatLedgerAmount(row.amount)}
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            ...numCellSx,
                            bgcolor: emphasisBg,
                            borderLeft: EMPHASIS_BORDER,
                            fontWeight: 700,
                            color: '#0F172A',
                          }}
                        >
                          {formatLedgerAmount(row.totalAmount)}
                        </TableCell>
                        {canEdit && (
                          <TableCell align="center" sx={{ ...baseCellSx, px: 0.5 }}>
                            {row.sourceId && (
                              <Stack direction="row" spacing={0.25} justifyContent="center">
                                <Tooltip title="Edit entry">
                                  <IconButton
                                    size="small"
                                    onClick={() => handleOpenEdit(row)}
                                    sx={{ p: 0.4 }}
                                  >
                                    <EditIcon sx={{ fontSize: 16 }} />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Delete entry">
                                  <IconButton
                                    size="small"
                                    color="error"
                                    onClick={() => setDeleteDialog({ open: true, row })}
                                    sx={{ p: 0.4 }}
                                  >
                                    <DeleteIcon sx={{ fontSize: 16 }} />
                                  </IconButton>
                                </Tooltip>
                              </Stack>
                            )}
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
              {!loading && (
                <TableFooter>
                  <TableRow sx={{ bgcolor: FOOTER_BG }}>
                    <TableCell
                      sx={{
                        ...baseCellSx,
                        bgcolor: FOOTER_BG,
                        fontWeight: 700,
                        borderTop: '2px solid #94A3B8',
                        ...stickyDateSx(FOOTER_BG, 2),
                      }}
                    />
                    <TableCell
                      sx={{
                        ...baseCellSx,
                        bgcolor: FOOTER_BG,
                        fontWeight: 700,
                        color: '#0F172A',
                        borderTop: '2px solid #94A3B8',
                        ...stickyNameSx(FOOTER_BG, 2),
                      }}
                    >
                      Month Total
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        ...numCellSx,
                        bgcolor: FOOTER_BG,
                        fontWeight: 700,
                        color: '#0F172A',
                        borderTop: '2px solid #94A3B8',
                      }}
                    >
                      {formatLedgerWeight(soldTotals.weightKg)}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        ...numCellSx,
                        bgcolor: FOOTER_BG,
                        borderLeft: EMPHASIS_BORDER,
                        fontWeight: 700,
                        color: '#0F172A',
                        borderTop: '2px solid #94A3B8',
                      }}
                    >
                      {formatLedgerWeight(soldTotals.weightKg)}
                    </TableCell>
                    <TableCell sx={{ ...numCellSx, bgcolor: FOOTER_BG, borderTop: '2px solid #94A3B8' }} />
                    <TableCell
                      align="right"
                      sx={{
                        ...numCellSx,
                        bgcolor: FOOTER_BG,
                        fontWeight: 700,
                        color: '#0F172A',
                        borderTop: '2px solid #94A3B8',
                      }}
                    >
                      {formatLedgerAmount(soldTotals.amount)}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        ...numCellSx,
                        bgcolor: FOOTER_BG,
                        borderLeft: EMPHASIS_BORDER,
                        fontWeight: 700,
                        color: '#0F172A',
                        borderTop: '2px solid #94A3B8',
                      }}
                    >
                      {formatLedgerAmount(soldTotals.amount)}
                    </TableCell>
                    {canEdit && (
                      <TableCell sx={{ ...baseCellSx, bgcolor: FOOTER_BG, borderTop: '2px solid #94A3B8' }} />
                    )}
                  </TableRow>
                </TableFooter>
              )}
            </>
          )}
        </Table>
      </TableContainer>

      {/* MONTH-END CARD (Shiplet | Patri | Combined side by side) */}
      <Paper
        variant="outlined"
        sx={{
          mt: 2,
          p: { xs: 1.5, sm: 2 },
          borderColor: '#CBD5E1',
          bgcolor: '#FFFFFF',
        }}
      >
        <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#1E293B', mb: 1.5 }}>
          Month-End Stock Closing — {monthHeading}
        </Typography>

        {loading ? (
          <Grid container spacing={1.5}>
            {[0, 1, 2].map((i) => (
              <Grid item xs={12} md={4} key={i}>
                <Skeleton variant="rounded" height={175} />
              </Grid>
            ))}
          </Grid>
        ) : (
          <Grid container spacing={1.5}>
            <Grid item xs={12} md={4}>
              <MonthEndSectionCard
                title="Shiplet Coil"
                section={summaryData?.shiplet}
                nextMonthLabel={nextMonthLabel}
                accentColor="#3B82F6"
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <MonthEndSectionCard
                title="Patri Coil"
                section={summaryData?.patri}
                nextMonthLabel={nextMonthLabel}
                accentColor="#F59E0B"
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <MonthEndSectionCard
                title="Combined (All Coils)"
                section={summaryData?.combined}
                nextMonthLabel={nextMonthLabel}
                accentColor="#354656"
                isCombined
              />
            </Grid>
          </Grid>
        )}
      </Paper>

      {/* Edit Entry Dialog */}
      <ResponsiveDialog
        open={editDialog.open}
        onClose={() => !savingEdit && setEditDialog({ open: false, row: null, form: {} })}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ pb: 1 }}>{getEditTitle(editDialog.row)}</DialogTitle>
        <DialogContent dividers>
          {editModel === 'RawMaterial' && (
            <Stack spacing={1.5} sx={{ mt: 0.5 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Date"
                value={editDialog.form.purchaseDate || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, purchaseDate: e.target.value } }))}
                InputLabelProps={{ shrink: true }}
              />
              <FormControl fullWidth size="small">
                <InputLabel>Coil Category</InputLabel>
                <Select
                  label="Coil Category"
                  value={editDialog.form.coilCategory || 'Shiplet Coil'}
                  onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, coilCategory: e.target.value } }))}
                >
                  {COIL_CATEGORY_OPTIONS.map((c) => (
                    <MenuItem key={c} value={c}>{c}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Weight (kg)"
                value={editDialog.form.weightInKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, weightInKg: e.target.value } }))}
                required
              />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Rate per kg"
                value={editDialog.form.ratePerKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, ratePerKg: e.target.value } }))}
                required
              />
              {!editRf.isReturn && (
                <>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    label="Amount Paid"
                    value={editDialog.form.amountPaid ?? ''}
                    onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, amountPaid: e.target.value } }))}
                  />
                  <FormControl fullWidth size="small">
                    <InputLabel>Payment Method</InputLabel>
                    <Select
                      label="Payment Method"
                      value={editDialog.form.paymentMethod || 'Cash'}
                      onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, paymentMethod: e.target.value } }))}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <MenuItem key={m} value={m}>{m}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </>
              )}
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Bundles (optional)"
                value={editDialog.form.bundles ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, bundles: e.target.value } }))}
              />
              <TextField
                fullWidth
                size="small"
                label="Notes"
                value={editDialog.form.notes || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, notes: e.target.value } }))}
              />
            </Stack>
          )}

          {editModel === 'JobWork' && (
            <Stack spacing={1.5} sx={{ mt: 0.5 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Arrival Date"
                value={editDialog.form.arrivalDate || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, arrivalDate: e.target.value } }))}
                InputLabelProps={{ shrink: true }}
              />
              <FormControl fullWidth size="small">
                <InputLabel>Coil Category</InputLabel>
                <Select
                  label="Coil Category"
                  value={editDialog.form.coilCategory || 'Shiplet Coil'}
                  onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, coilCategory: e.target.value } }))}
                >
                  {COIL_CATEGORY_OPTIONS.map((c) => (
                    <MenuItem key={c} value={c}>{c}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Arrived Weight (kg)"
                value={editDialog.form.arrivedWeightKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, arrivedWeightKg: e.target.value } }))}
                required
              />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Coil Rate per kg (0 = running avg)"
                value={editDialog.form.coilRatePerKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, coilRatePerKg: e.target.value } }))}
              />
              <TextField
                fullWidth
                size="small"
                label="Notes"
                value={editDialog.form.notes || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, notes: e.target.value } }))}
              />
            </Stack>
          )}

          {editModel === 'Order' && (
            <Stack spacing={1.5} sx={{ mt: 0.5 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Order Date"
                value={editDialog.form.orderDate || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, orderDate: e.target.value } }))}
                InputLabelProps={{ shrink: true }}
              />
              <FormControl fullWidth size="small">
                <InputLabel>Wire Number</InputLabel>
                <Select
                  label="Wire Number"
                  value={editDialog.form.wireNumber || ''}
                  onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, wireNumber: e.target.value } }))}
                >
                  {WIRE_NUMBERS.map((n) => (
                    <MenuItem key={n} value={String(n)}>Wire #{n}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth size="small">
                <InputLabel>Coil Category</InputLabel>
                <Select
                  label="Coil Category"
                  value={editDialog.form.coilCategory || 'Shiplet Coil'}
                  onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, coilCategory: e.target.value } }))}
                >
                  {COIL_CATEGORY_OPTIONS.map((c) => (
                    <MenuItem key={c} value={c}>{c}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                fullWidth
                size="small"
                type="number"
                label={editRf.finalWeightKg > 0 ? 'Final Weight (kg)' : 'Weight (kg)'}
                value={editDialog.form.weightKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, weightKg: e.target.value } }))}
                required
              />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Rate per kg"
                value={editDialog.form.ratePerKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, ratePerKg: e.target.value } }))}
                required
              />
              {!editRf.isReturn && (
                <>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    label="Amount Paid"
                    value={editDialog.form.amountPaid ?? ''}
                    onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, amountPaid: e.target.value } }))}
                  />
                  <FormControl fullWidth size="small">
                    <InputLabel>Payment Method</InputLabel>
                    <Select
                      label="Payment Method"
                      value={editDialog.form.paymentMethod || 'Cash'}
                      onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, paymentMethod: e.target.value } }))}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <MenuItem key={m} value={m}>{m}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </>
              )}
              <TextField
                fullWidth
                size="small"
                label="Notes"
                value={editDialog.form.notes || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, notes: e.target.value } }))}
              />
            </Stack>
          )}

          {editModel === 'JobWorkDelivery' && (
            <Stack spacing={1.5} sx={{ mt: 0.5 }}>
              {editDialog.row?.isGroupedMultiLot && (
                <Alert severity="info" sx={{ py: 0.5 }}>
                  This delivery was split across multiple coil lots. To change weight cleanly, delete it and re-record.
                </Alert>
              )}
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Delivered Date"
                value={editDialog.form.deliveredDate || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, deliveredDate: e.target.value } }))}
                InputLabelProps={{ shrink: true }}
              />
              <FormControl fullWidth size="small">
                <InputLabel>Wire Number</InputLabel>
                <Select
                  label="Wire Number"
                  value={editDialog.form.wireNumber || ''}
                  onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, wireNumber: e.target.value } }))}
                >
                  <MenuItem value="">—</MenuItem>
                  {WIRE_NUMBERS.map((n) => (
                    <MenuItem key={n} value={String(n)}>Wire #{n}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Weight (kg)"
                value={editDialog.form.weightKg ?? ''}
                disabled={Boolean(editDialog.row?.isGroupedMultiLot)}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, weightKg: e.target.value } }))}
                required
              />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Labour Rate per kg"
                value={editDialog.form.labourRatePerKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, labourRatePerKg: e.target.value } }))}
              />
              <TextField
                fullWidth
                size="small"
                label="Notes"
                value={editDialog.form.notes || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, notes: e.target.value } }))}
              />
            </Stack>
          )}

          {editModel === 'JobWorkExcessDelivery' && (
            <Stack spacing={1.5} sx={{ mt: 0.5 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Delivery Date"
                value={editDialog.form.deliveryDate || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, deliveryDate: e.target.value } }))}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Excess Weight (kg)"
                value={editDialog.form.weightKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, weightKg: e.target.value } }))}
                required
              />
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Sale Rate per kg"
                value={editDialog.form.saleRatePerKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, saleRatePerKg: e.target.value } }))}
                required
              />
              <TextField
                fullWidth
                size="small"
                label="Note"
                value={editDialog.form.note || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, note: e.target.value } }))}
              />
            </Stack>
          )}

          {editModel === 'JobWorkReturn' && (
            <Stack spacing={1.5} sx={{ mt: 0.5 }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Return Date"
                value={editDialog.form.returnDate || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, returnDate: e.target.value } }))}
                InputLabelProps={{ shrink: true }}
              />
              <FormControl fullWidth size="small">
                <InputLabel>Coil Type</InputLabel>
                <Select
                  label="Coil Type"
                  value={editDialog.form.coilType || 'Shiplet Coil'}
                  onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, coilType: e.target.value } }))}
                >
                  {COIL_CATEGORY_OPTIONS.map((c) => (
                    <MenuItem key={c} value={c}>{c}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Returned Weight (kg)"
                value={editDialog.form.weightKg ?? ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, weightKg: e.target.value } }))}
                required
              />
              <TextField
                fullWidth
                size="small"
                label="Reason"
                value={editDialog.form.reason || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, reason: e.target.value } }))}
              />
              <TextField
                fullWidth
                size="small"
                label="Note"
                value={editDialog.form.note || ''}
                onChange={(e) => setEditDialog((p) => ({ ...p, form: { ...p.form, note: e.target.value } }))}
              />
            </Stack>
          )}

          {livePreviewAmount != null && (
            <Box
              sx={{
                mt: 2,
                p: 1.25,
                borderRadius: 1,
                bgcolor: '#F1F5F9',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Typography variant="caption" color="text.secondary" fontWeight={600}>
                Calculated Amount
              </Typography>
              <Typography variant="subtitle2" fontWeight={700} color="#0F172A">
                Rs. {formatLedgerAmount(livePreviewAmount)}
              </Typography>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setEditDialog({ open: false, row: null, form: {} })}
            disabled={savingEdit}
          >
            Cancel
          </Button>
          <Button variant="contained" onClick={handleSaveEdit} disabled={savingEdit}>
            {savingEdit ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogActions>
      </ResponsiveDialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialog.open}
        title="Delete Ledger Entry"
        message={getDeleteMessage(deleteDialog.row)}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deleting && setDeleteDialog({ open: false, row: null })}
      />

      <Snackbar
        open={snack.open}
        autoHideDuration={5000}
        onClose={() => setSnack((p) => ({ ...p, open: false }))}
      >
        <Alert
          severity={snack.severity}
          onClose={() => setSnack((p) => ({ ...p, open: false }))}
        >
          {snack.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
