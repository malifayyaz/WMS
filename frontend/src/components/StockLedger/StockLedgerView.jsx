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
} from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import TableChartIcon from '@mui/icons-material/TableChart';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import { stockLedgerAPI } from '../../services/api';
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
import { useIsMobile } from '../../hooks/useBreakpoint';

const CATEGORY_CHIPS = [
  { key: 'all', label: 'All' },
  { key: 'Shiplet', label: 'Shiplet' },
  { key: 'Patri', label: 'Patri' },
];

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
 */
export default function StockLedgerView({ mode = 'purchases', scope = 'combined' }) {
  const isMobile = useIsMobile();
  const [month, setMonth] = useState(getCurrentMonthKey);
  const [coilCategory, setCoilCategory] = useState('all');
  const [ledgerData, setLedgerData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  const colCount = isPurchases ? 8 : 7;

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
    </Box>
  );
}
