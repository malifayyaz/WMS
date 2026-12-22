import React, { useState, useEffect } from 'react';
import {
  Box, Button, TextField, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper,
  IconButton, DialogTitle, DialogContent, DialogActions, Snackbar, Alert, CircularProgress,
  FormControl, InputLabel, Select, MenuItem, Tabs, Tab, Card, CardContent, Typography, Grid, Chip,
  TablePagination,
  Stack,
  FormControlLabel,
  Switch,
  Collapse,
  Divider,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import { rawMaterialsAPI, suppliersAPI } from '../services/api';
import { formatCurrency, formatDate } from '../utils/formatters';
import ConfirmDialog from '../components/Common/ConfirmDialog';
import AccessDeniedSnackbar from '../components/Common/AccessDeniedSnackbar';
import ResponsiveDialog from '../components/Common/ResponsiveDialog';
import PageToolbar from '../components/Common/PageToolbar';
import StockLedgerView from '../components/StockLedger/StockLedgerView';
import { useIsMobile } from '../hooks/useBreakpoint';
import { usePermissions } from '../hooks/usePermissions';

const paymentMethods = ['Cash', 'Bank Transfer', 'Cheque'];
const COIL_CATEGORIES = ['Shiplet Coil', 'Patri Coil'];
const WIRE_NUMBERS = Array.from({ length: 20 }, (_, i) => i + 1);
const getLocalToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const toInputDate = (value) => {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value.trim())) return value.trim().slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
};

export default function RawMaterials() {
  const { isViewer } = usePermissions();
  const isMobile = useIsMobile();
  const [accessDenied, setAccessDenied] = useState(false);
  const [list, setList] = useState([]);
  const [summary, setSummary] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [scopeTab, setScopeTab] = useState('combined');
  const [regularView, setRegularView] = useState('ledger');
  const [tab, setTab] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState({
    purchaseType: 'Coil',
    wireNumber: '12',
    supplierId: '', coilCategory: 'Shiplet Coil', materialType: '', weightInKg: '', ratePerKg: '',
    amountPaid: 0, paymentMethod: 'Cash', paidBy: '', purchaseDate: '', notes: '',
    bundles: '',
    sendForAnnealing: false,
    annealingWeightKg: '',
    annealingBundles: '',
    annealingSentDate: '',
    annealingNotes: '',
  });
  const [editingId, setEditingId] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState({ open: false, id: null });
  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  const fetchList = async () => {
    setLoading(true);
    try {
      const params = {};
      if (tab === 1) params.coilCategory = 'Shiplet Coil';
      else if (tab === 2) params.coilCategory = 'Patri Coil';
      else if (tab === 3) params.purchaseType = 'Wire';

      const [res, supRes, sumRes] = await Promise.all([
        rawMaterialsAPI.getAll(params),
        suppliersAPI.getAll({ supplierType: 'Raw Material' }),
        rawMaterialsAPI.getStockSummary(),
      ]);
      setList(res.data.data || []);
      setSuppliers(supRes.data.data || []);
      setSummary(sumRes.data.data || []);
    } catch (err) {
      setSnack({ open: true, message: err.response?.data?.message || 'Failed to load', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { setPage(0); fetchList(); }, [tab]);

  const handleOpenAdd = (defaultType = 'Coil') => {
    const today = getLocalToday();
    const isWire = defaultType === 'Wire' || tab === 3;
    setForm({
      purchaseType: isWire ? 'Wire' : 'Coil',
      wireNumber: '12',
      supplierId: suppliers[0]?._id || '',
      coilCategory: defaultType === 'Patri Coil' ? 'Patri Coil' : 'Shiplet Coil',
      materialType: isWire ? 'Wire' : (defaultType === 'Patri Coil' ? 'Patri Coil' : 'Shiplet Coil'),
      weightInKg: '', ratePerKg: '', amountPaid: 0, paymentMethod: 'Cash', paidBy: '',
      purchaseDate: today, notes: '',
      bundles: '',
      sendForAnnealing: false,
      annealingWeightKg: '',
      annealingBundles: '',
      annealingSentDate: today,
      annealingNotes: '',
    });
    setEditingId(null);
    setDialogOpen(true);
  };

  const handleOpenEdit = (row) => {
    const isWire = row.purchaseType === 'Wire' || !!row.wireNumber;
    setForm({
      purchaseType: isWire ? 'Wire' : 'Coil',
      wireNumber: row.wireNumber ? String(row.wireNumber) : '12',
      supplierId: row.supplierId?._id || row.supplierId,
      coilCategory: row.coilCategory || 'Shiplet Coil',
      materialType: row.materialType,
      weightInKg: row.weightInKg,
      ratePerKg: row.ratePerKg,
      amountPaid: row.amountPaid || 0,
      paymentMethod: row.paymentMethod || 'Cash',
      paidBy: row.paidBy || '',
      purchaseDate: toInputDate(row.purchaseDate),
      notes: row.notes || '',
      bundles: row.bundles || '',
      sendForAnnealing: false,
      annealingWeightKg: '',
      annealingBundles: '',
      annealingSentDate: '',
      annealingNotes: '',
    });
    setEditingId(row._id);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    const isWire = form.purchaseType === 'Wire';
    if (!form.supplierId || !form.weightInKg || !form.ratePerKg) {
      setSnack({ open: true, message: 'Supplier, weight and rate are required', severity: 'error' });
      return;
    }
    if (isWire && (!form.wireNumber || Number(form.wireNumber) < 1 || Number(form.wireNumber) > 20)) {
      setSnack({ open: true, message: 'Please select a valid wire number (1–20)', severity: 'error' });
      return;
    }
    if (!isWire && !form.coilCategory) {
      setSnack({ open: true, message: 'Please select a coil category', severity: 'error' });
      return;
    }

    const payload = {
      ...form,
      purchaseType: form.purchaseType || 'Coil',
      materialType: isWire ? 'Wire' : (form.materialType || form.coilCategory),
      wireNumber: isWire ? Number(form.wireNumber) : undefined,
      wireLabel: isWire ? `Wire #${form.wireNumber}` : undefined,
      weightInKg: Number(form.weightInKg),
      ratePerKg: Number(form.ratePerKg),
      amountPaid: Number(form.amountPaid) || 0,
      bundles: Number(form.bundles) || 0,
      purchaseDate: form.purchaseDate || undefined,
    };
    if (!editingId && !isWire && form.sendForAnnealing) {
      payload.sendForAnnealing = true;
      payload.annealingWeightKg = Number(form.annealingWeightKg) || Number(form.weightInKg);
      payload.annealingBundles = Number(form.annealingBundles) || Number(form.bundles) || 0;
      payload.annealingSentDate = form.annealingSentDate || getLocalToday();
      payload.annealingNotes = form.annealingNotes || '';
    } else {
      delete payload.sendForAnnealing;
      delete payload.annealingWeightKg;
      delete payload.annealingBundles;
      delete payload.annealingSentDate;
      delete payload.annealingNotes;
    }
    try {
      let msg;
      if (editingId) {
        await rawMaterialsAPI.update(editingId, payload);
        msg = 'Stock recorded successfully';
      } else {
        const res = await rawMaterialsAPI.create(payload);
        if (payload.sendForAnnealing || res.data?.data?.annealingRecord) {
          msg = 'Stock recorded and sent for annealing successfully';
        } else if (isWire) {
          msg = 'Wire purchase recorded and added to finished wire stock (Ready Stock)';
        } else {
          msg = 'Stock recorded successfully';
        }
      }
      setSnack({ open: true, message: msg, severity: 'success' });
      setDialogOpen(false);
      fetchList();
    } catch (err) {
      setSnack({ open: true, message: err.response?.data?.message || 'Error', severity: 'error' });
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirm.id) return;
    try {
      await rawMaterialsAPI.delete(deleteConfirm.id);
      setSnack({ open: true, message: 'Deleted', severity: 'success' });
      setDeleteConfirm({ open: false, id: null });
      fetchList();
    } catch (err) {
      setSnack({ open: true, message: err.response?.data?.message || 'Error', severity: 'error' });
    }
  };

  return (
    <Box>
      {/* Top-level Scope Tabs: Combined | Regular | Processing */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
          mb: 2,
        }}
      >
        <Tabs
          value={scopeTab}
          onChange={(_, v) => setScopeTab(v)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
        >
          <Tab value="combined" label="Combined" sx={{ fontWeight: 700 }} />
          <Tab value="regular" label="Regular" sx={{ fontWeight: 700 }} />
          <Tab value="processing" label="Processing" sx={{ fontWeight: 700 }} />
        </Tabs>

        {scopeTab === 'regular' && (
          <ToggleButtonGroup
            value={regularView}
            exclusive
            size="small"
            onChange={(_, v) => v && setRegularView(v)}
            sx={{ mb: 0.75 }}
          >
            <ToggleButton value="ledger" sx={{ px: 2, fontWeight: 600 }}>Ledger</ToggleButton>
            <ToggleButton value="entries" sx={{ px: 2, fontWeight: 600 }}>Entries</ToggleButton>
          </ToggleButtonGroup>
        )}
      </Box>

      {scopeTab !== 'regular' || regularView === 'ledger' ? (
        <StockLedgerView mode="purchases" scope={scopeTab} onDataChanged={fetchList} />
      ) : (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            {summary.map((s) => (
              <Grid item xs={12} sm={6} key={s.coilCategory}>
                <Card>
                  <CardContent>
                    <Typography variant="subtitle2" color="text.secondary">{s.coilCategory}</Typography>
                    <Typography variant="h5" fontWeight={700}>{s.totalStock} kg</Typography>
                    <Typography variant="caption" display="block" sx={{ mt: 0.5 }}>
                      Serves: {Array.isArray(s.wiresServed) ? s.wiresServed.join(', ') : s.wiresServed}
                    </Typography>
                    {s.lowStock && <Chip label="Low stock" color="warning" size="small" sx={{ mt: 1 }} />}
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>

          <Tabs
            value={tab}
            onChange={(_, v) => setTab(v)}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            sx={{ mb: 2 }}
          >
            <Tab label="All Purchases" />
            <Tab label="Shiplet Coil (#1–#19)" />
            <Tab label="Patri Coil (#20 Binding)" />
            <Tab label="Finished Wire Purchases" />
          </Tabs>

          <PageToolbar sx={{ justifyContent: 'flex-end' }}>
        <Button
          variant="outlined"
          color="warning"
          fullWidth={isMobile}
          onClick={async () => {
            if (isViewer) { setAccessDenied(true); return; }
            try {
              const res = await rawMaterialsAPI.reconcilePending();
              const d = res.data.data;
              const total = (d.shiplet?.fulfilled || 0) + (d.patri?.fulfilled || 0);
              setSnack({
                open: true,
                message: total > 0
                  ? `Reconciled: ${total} pending order(s) fulfilled from current stock`
                  : 'No pending orders to reconcile — all orders are up to date',
                severity: total > 0 ? 'success' : 'info',
              });
              fetchList();
            } catch {
              setSnack({ open: true, message: 'Reconciliation failed', severity: 'error' });
            }
          }}
        >
          Reconcile Pending Orders
        </Button>
        <Button
          variant="contained"
          fullWidth={isMobile}
          startIcon={<AddIcon />}
          onClick={() => {
            if (isViewer) { setAccessDenied(true); return; }
            handleOpenAdd(tab === 3 ? 'Wire' : tab === 2 ? 'Patri Coil' : 'Coil');
          }}
        >
          Add Purchase
        </Button>
      </PageToolbar>

      {loading ? (
        <Box display="flex" justifyContent="center" p={4}><CircularProgress /></Box>
      ) : isMobile ? (
        <Stack spacing={1.5}>
          {list.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>No purchases found.</Typography>
          )}
          {list.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((row) => (
            <Paper key={row._id} variant="outlined" sx={{ p: 1.5 }}>
              <Typography fontWeight={700}>{row.supplierName || row.supplierId?.name}</Typography>
              <Box display="flex" alignItems="center" gap={1} mt={0.5}>
                <Typography variant="body2" color="text.secondary">{formatDate(row.purchaseDate)} ·</Typography>
                {row.purchaseType === 'Wire' || row.wireNumber ? (
                  <Chip size="small" label={`Wire #${row.wireNumber || ''}`} color="secondary" sx={{ height: 20, fontSize: '0.72rem', fontWeight: 600 }} />
                ) : (
                  <Typography variant="body2" color="text.secondary">{row.coilCategory}</Typography>
                )}
              </Box>
              <Box display="flex" justifyContent="space-between" mt={1} flexWrap="wrap" gap={0.5}>
                <Typography variant="caption">Weight: <strong>{row.weightInKg} kg</strong></Typography>
                <Typography variant="caption">Rate: <strong>{formatCurrency(row.ratePerKg)}</strong></Typography>
                <Typography variant="caption">Total: <strong>{formatCurrency(row.totalAmount)}</strong></Typography>
                <Typography variant="caption">Stock: <strong>{row.purchaseType === 'Wire' ? 'Ready Stock' : row.currentStock}</strong></Typography>
              </Box>
              <Stack direction="row" spacing={0.5} justifyContent="flex-end" mt={1}>
                <IconButton size="small" onClick={() => { if (isViewer) { setAccessDenied(true); return; } handleOpenEdit(row); }}><EditIcon /></IconButton>
                <IconButton size="small" color="error" onClick={() => { if (isViewer) { setAccessDenied(true); return; } setDeleteConfirm({ open: true, id: row._id }); }}><DeleteIcon /></IconButton>
              </Stack>
            </Paper>
          ))}
          <TablePagination
            component="div"
            count={list.length}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
            rowsPerPageOptions={[25, 50, 100]}
          />
        </Stack>
      ) : (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Date</TableCell>
                <TableCell>Supplier</TableCell>
                <TableCell>Category / Material</TableCell>
                <TableCell align="right">Weight (kg)</TableCell>
                <TableCell align="right">Rate</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell align="right">Stock Pool</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {list.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8}>
                    <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>No purchases found.</Typography>
                  </TableCell>
                </TableRow>
              )}
              {list.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((row) => (
                <TableRow key={row._id}>
                  <TableCell>{formatDate(row.purchaseDate)}</TableCell>
                  <TableCell>
                    <Box display="flex" alignItems="center" gap={1}>
                      <span>{row.supplierName || row.supplierId?.name}</span>
                      {row.isOpeningBalance && (
                        <Chip
                          label="Opening Balance"
                          size="small"
                          color="info"
                          variant="outlined"
                          sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700 }}
                        />
                      )}
                    </Box>
                  </TableCell>
                  <TableCell>
                    {row.purchaseType === 'Wire' || row.wireNumber ? (
                      <Box display="flex" alignItems="center" gap={0.75}>
                        <Chip label={`Wire #${row.wireNumber}`} size="small" color="secondary" sx={{ fontWeight: 700, height: 22 }} />
                        <Typography variant="caption" color="text.secondary">Finished Wire</Typography>
                      </Box>
                    ) : (
                      row.coilCategory
                    )}
                  </TableCell>
                  <TableCell align="right">{row.weightInKg}</TableCell>
                  <TableCell align="right">{formatCurrency(row.ratePerKg)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.totalAmount)}</TableCell>
                  <TableCell align="right">
                    {row.purchaseType === 'Wire' || row.wireNumber ? (
                      <Chip label="Ready Stock" size="small" variant="outlined" color="success" sx={{ height: 20, fontSize: '0.68rem' }} />
                    ) : (
                      row.currentStock
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <IconButton
                      size="small"
                      onClick={() => {
                        if (isViewer) { setAccessDenied(true); return; }
                        handleOpenEdit(row);
                      }}
                    >
                      <EditIcon />
                    </IconButton>
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => {
                        if (isViewer) { setAccessDenied(true); return; }
                        setDeleteConfirm({ open: true, id: row._id });
                      }}
                    >
                      <DeleteIcon />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePagination
            component="div"
            count={list.length}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
            rowsPerPageOptions={[25, 50, 100]}
          />
        </TableContainer>
      )}
        </>
      )}

      <ResponsiveDialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editingId ? 'Edit Purchase' : form.purchaseType === 'Wire' ? 'Record Finished Wire Purchase' : 'Record Coil Purchase'}</DialogTitle>
        <DialogContent>
          <Box sx={{ my: 1 }}>
            <Typography variant="caption" color="text.secondary" sx={{ mb: 0.5, display: 'block', fontWeight: 600 }}>Purchase Material Type</Typography>
            <ToggleButtonGroup
              value={form.purchaseType}
              exclusive
              onChange={(_, val) => val && setForm((f) => ({ ...f, purchaseType: val, materialType: val === 'Wire' ? 'Wire' : f.coilCategory }))}
              size="small"
              fullWidth
            >
              <ToggleButton value="Coil" sx={{ fontWeight: 600 }}>Raw Coil (Shiplet / Patri)</ToggleButton>
              <ToggleButton value="Wire" sx={{ fontWeight: 600 }}>Finished Wire (Ready Stock)</ToggleButton>
            </ToggleButtonGroup>
          </Box>

          {form.purchaseType === 'Wire' ? (
            <>
              <FormControl fullWidth margin="dense" required>
                <InputLabel>Wire Size / Number</InputLabel>
                <Select
                  value={form.wireNumber}
                  onChange={(e) => setForm((f) => ({ ...f, wireNumber: e.target.value }))}
                  label="Wire Size / Number"
                >
                  {WIRE_NUMBERS.map((n) => (
                    <MenuItem key={n} value={String(n)}>Wire #{n}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Alert severity="info" sx={{ mt: 1, mb: 1 }}>
                Direct wire purchase: adds stock into finished WIRE stock (Ready Stock inventory pool).
              </Alert>
            </>
          ) : (
            <>
              <FormControl fullWidth margin="dense">
                <InputLabel>Coil Category</InputLabel>
                <Select value={form.coilCategory} onChange={(e) => setForm((f) => ({ ...f, coilCategory: e.target.value, materialType: e.target.value }))} label="Coil Category">
                  {COIL_CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                </Select>
              </FormControl>
              <Alert severity="info" sx={{ mt: 1, mb: 1 }}>
                {form.coilCategory === 'Patri Coil' ? 'Used for Binding Wire #20 only' : 'Used for Wire #1 through #19'}
              </Alert>
            </>
          )}

          <FormControl fullWidth margin="dense">
            <InputLabel>Supplier</InputLabel>
            <Select value={form.supplierId} onChange={(e) => setForm((f) => ({ ...f, supplierId: e.target.value }))} label="Supplier">
              {suppliers.map((s) => (<MenuItem key={s._id} value={s._id}>{s.name}</MenuItem>))}
            </Select>
          </FormControl>
          <TextField fullWidth type="number" label="Weight (kg)" value={form.weightInKg} onChange={(e) => setForm((f) => ({ ...f, weightInKg: e.target.value }))} margin="dense" required />
          <TextField fullWidth type="number" label="Rate per kg" value={form.ratePerKg} onChange={(e) => setForm((f) => ({ ...f, ratePerKg: e.target.value }))} margin="dense" required />
          <TextField fullWidth type="number" label="Bundles (optional)" value={form.bundles} onChange={(e) => setForm((f) => ({ ...f, bundles: e.target.value }))} margin="dense" />
          <TextField fullWidth type="number" label="Amount Paid" value={form.amountPaid} onChange={(e) => setForm((f) => ({ ...f, amountPaid: e.target.value }))} margin="dense" />
          <TextField fullWidth type="date" label="Purchase Date" value={form.purchaseDate} onChange={(e) => setForm((f) => ({ ...f, purchaseDate: e.target.value }))} margin="dense" InputLabelProps={{ shrink: true }} />
          <FormControl fullWidth margin="dense">
            <InputLabel>Payment Method</InputLabel>
            <Select value={form.paymentMethod} onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))} label="Payment Method">
              {paymentMethods.map((m) => (<MenuItem key={m} value={m}>{m}</MenuItem>))}
            </Select>
          </FormControl>
          <TextField fullWidth label="Paid By" value={form.paidBy} onChange={(e) => setForm((f) => ({ ...f, paidBy: e.target.value }))} margin="dense" />
          <TextField fullWidth label="Notes" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} margin="dense" />

          {!editingId && form.purchaseType === 'Coil' && (
            <Box sx={{ mt: 2, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
              <FormControlLabel
                control={
                  <Switch
                    checked={form.sendForAnnealing}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setForm((f) => ({
                        ...f,
                        sendForAnnealing: checked,
                        annealingWeightKg: checked && !f.annealingWeightKg ? f.weightInKg : f.annealingWeightKg,
                        annealingBundles: checked && !f.annealingBundles ? f.bundles : f.annealingBundles,
                        annealingSentDate: f.annealingSentDate || getLocalToday(),
                      }));
                    }}
                    color="primary"
                  />
                }
                label="Send for Annealing immediately after arrival"
              />
              <Collapse in={form.sendForAnnealing}>
                <Box sx={{ mt: 1, p: 2, borderRadius: 1, bgcolor: 'action.hover', border: '1px solid', borderColor: 'divider' }}>
                  <TextField
                    fullWidth
                    type="number"
                    label="Weight to send for annealing (kg)"
                    value={form.annealingWeightKg !== '' ? form.annealingWeightKg : form.weightInKg}
                    onChange={(e) => setForm((f) => ({ ...f, annealingWeightKg: e.target.value }))}
                    margin="dense"
                    helperText="Default: same as arrival weight. Change if sending partial stock."
                  />
                  <TextField
                    fullWidth
                    type="number"
                    label="Number of bundles"
                    value={form.annealingBundles !== '' ? form.annealingBundles : form.bundles}
                    onChange={(e) => setForm((f) => ({ ...f, annealingBundles: e.target.value }))}
                    margin="dense"
                  />
                  <TextField
                    fullWidth
                    type="date"
                    label="Sent date"
                    value={form.annealingSentDate || getLocalToday()}
                    onChange={(e) => setForm((f) => ({ ...f, annealingSentDate: e.target.value }))}
                    margin="dense"
                    InputLabelProps={{ shrink: true }}
                  />
                  <TextField
                    fullWidth
                    label="Notes (optional)"
                    placeholder="Any notes about this annealing batch"
                    value={form.annealingNotes}
                    onChange={(e) => setForm((f) => ({ ...f, annealingNotes: e.target.value }))}
                    margin="dense"
                  />
                  <Alert severity="info" sx={{ mt: 1.5 }}>
                    This will automatically create an annealing send record. You can track it in the Bhatti / Heating section.
                  </Alert>
                </Box>
              </Collapse>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave}>Save</Button>
        </DialogActions>
      </ResponsiveDialog>
      <ConfirmDialog open={deleteConfirm.open} title="Delete Purchase" message="Are you sure?" onConfirm={handleDelete} onCancel={() => setDeleteConfirm({ open: false, id: null })} />
      <Snackbar open={snack.open} autoHideDuration={6000} onClose={() => setSnack((p) => ({ ...p, open: false }))}>
        <Alert severity={snack.severity}>{snack.message}</Alert>
      </Snackbar>
      <AccessDeniedSnackbar
        open={accessDenied}
        onClose={() => setAccessDenied(false)}
        message="Access Denied: Viewers cannot perform this action. Please contact the admin."
      />
    </Box>
  );
}
