import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

const shortCategory = (cat) => {
  if (!cat) return '';
  if (cat === 'Shiplet Coil') return 'Shiplet';
  if (cat === 'Patri Coil') return 'Patri';
  return cat;
};

export function formatLedgerWeight(val) {
  if (val == null || Number.isNaN(Number(val))) return '';
  const n = Number(val);
  const isWhole = Math.abs(n - Math.round(n)) < 0.0005;
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: isWhole ? 0 : 2,
  });
}

export function formatLedgerAmount(val) {
  if (val == null || Number.isNaN(Number(val))) return '';
  const n = Number(val);
  const isWhole = Math.abs(n - Math.round(n)) < 0.005;
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: isWhole ? 0 : 2,
  });
}

export function formatLedgerAverage(val) {
  if (val == null || Number.isNaN(Number(val))) return '';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

export function formatKhataDate(dateVal) {
  if (!dateVal) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (typeof dateVal === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateVal.trim())) {
    const [, m, day] = dateVal.trim().slice(0, 10).split('-').map(Number);
    if (m >= 1 && m <= 12 && day >= 1 && day <= 31) {
      return `${day}-${months[m - 1]}`;
    }
  }
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCDate()}-${months[d.getUTCMonth()]}`;
}

export function formatMonthHeading(monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return monthKey || '';
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function formatNextMonthLabel(monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return 'next month';
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m, 1); // next month
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function buildPurchaseExportRows(rows) {
  return (rows || []).map((r) => {
    if (r.rowType === 'opening') {
      return {
        Date: '',
        Name: 'Last month ending stock',
        Weight: '',
        'Rate per kg': '',
        Amount: '',
        'Total Amount': formatLedgerAmount(r.totalAmount),
        'Total Weight': formatLedgerWeight(r.totalWeight),
        Average: formatLedgerAverage(r.average),
      };
    }
    const catShort = shortCategory(r.coilCategory);
    const baseName = catShort ? `${r.supplierName} (${catShort})` : r.supplierName;
    const displayName = r.tag === 'Processing' ? `${baseName} [Processing]` : baseName;
    return {
      Date: formatKhataDate(r.date),
      Name: displayName,
      Weight: formatLedgerWeight(r.weightKg),
      'Rate per kg': formatLedgerAmount(r.ratePerKg),
      Amount: formatLedgerAmount(r.amount),
      'Total Amount': formatLedgerAmount(r.totalAmount),
      'Total Weight': formatLedgerWeight(r.totalWeight),
      Average: formatLedgerAverage(r.average),
    };
  });
}

function buildSalesExportRows(rows, soldTotals) {
  const mapped = (rows || []).map((r) => {
    const sub = r.wireNumber != null
      ? `Wire no ${r.wireNumber}`
      : r.rowType === 'processing_excess'
        ? 'Excess delivery'
        : r.rowType === 'processing_return'
          ? 'Coil return'
          : '';
    const nameParts = [r.partyName || ''];
    if (sub) nameParts.push(`(${sub})`);
    if (r.tag === 'Processing') nameParts.push('[Processing]');
    return {
      Date: formatKhataDate(r.date),
      'Name (party)': nameParts.join(' '),
      Weight: formatLedgerWeight(r.weightKg),
      'Total weight': formatLedgerWeight(r.totalWeight),
      'Rate per kg': formatLedgerAmount(r.ratePerKg),
      Amount: formatLedgerAmount(r.amount),
      'Total amount': formatLedgerAmount(r.totalAmount),
    };
  });

  mapped.push({
    Date: '',
    'Name (party)': 'Month Total',
    Weight: formatLedgerWeight(soldTotals?.weightKg || 0),
    'Total weight': formatLedgerWeight(soldTotals?.weightKg || 0),
    'Rate per kg': '',
    Amount: formatLedgerAmount(soldTotals?.amount || 0),
    'Total amount': formatLedgerAmount(soldTotals?.amount || 0),
  });

  return mapped;
}

function buildSummaryExportRows(summary, monthKey) {
  if (!summary) return [];
  const nextLabel = formatNextMonthLabel(monthKey);
  const sections = [
    ['Shiplet Coil', summary.shiplet],
    ['Patri Coil', summary.patri],
    ['Combined', summary.combined],
  ];
  return sections.map(([label, sec]) => ({
    Category: label,
    'Opening kg': formatLedgerWeight(sec?.opening?.weightKg || 0),
    'Purchases kg': formatLedgerWeight(sec?.purchases?.weightKg || 0),
    'Available kg': formatLedgerWeight(sec?.available?.weightKg || 0),
    'Sold kg': formatLedgerWeight(sec?.sold?.weightKg || 0),
    'Closing kg': formatLedgerWeight(sec?.closing?.weightKg || 0),
    'Closing Rate': formatLedgerAverage(sec?.closing?.ratePerKg || 0),
    'Closing Amount': formatLedgerAmount(sec?.closing?.amount || 0),
    CarryForward: `Carried to ${nextLabel} opening`,
  }));
}

export function exportStockLedgerExcel({ mode, month, scope, coilCategory, rows, soldTotals, summary }) {
  const wb = XLSX.utils.book_new();
  const isPurchases = mode === 'purchases';

  const ledgerRows = isPurchases
    ? buildPurchaseExportRows(rows)
    : buildSalesExportRows(rows, soldTotals);

  const wsLedger = XLSX.utils.json_to_sheet(ledgerRows);
  XLSX.utils.book_append_sheet(wb, wsLedger, isPurchases ? 'Coil Stock Ledger' : 'Wire Sold Ledger');

  if (summary) {
    const wsSummary = XLSX.utils.json_to_sheet(buildSummaryExportRows(summary, month));
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Month-End Summary');
  }

  const prefix = isPurchases ? 'Coil_Stock_Ledger' : 'Wire_Sold_Ledger';
  XLSX.writeFile(wb, `${prefix}_${month}_${scope}_${coilCategory}.xlsx`);
}

export function exportStockLedgerPdf({ mode, month, scope, coilCategory, rows, soldTotals, summary }) {
  const isPurchases = mode === 'purchases';
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const heading = isPurchases ? 'Coil Stock Ledger' : 'Wire Sold Ledger';
  const monthLabel = formatMonthHeading(month);
  const scopeLabel = scope.charAt(0).toUpperCase() + scope.slice(1);

  doc.setFontSize(14);
  doc.text(`${heading} - ${monthLabel}`, 36, 36);
  doc.setFontSize(9.5);
  doc.setTextColor(90);
  doc.text(`Scope: ${scopeLabel}   |   Category: ${coilCategory}`, 36, 52);
  doc.setTextColor(0);

  const ledgerRows = isPurchases
    ? buildPurchaseExportRows(rows)
    : buildSalesExportRows(rows, soldTotals);

  const columns = isPurchases
    ? ['Date', 'Name', 'Weight', 'Rate per kg', 'Amount', 'Total Amount', 'Total Weight', 'Average']
    : ['Date', 'Name (party)', 'Weight', 'Total weight', 'Rate per kg', 'Amount', 'Total amount'];

  const body = ledgerRows.map((row) => columns.map((col) => row[col] ?? ''));
  const colStyles = isPurchases
    ? {
        0: { cellWidth: 62 },
        1: { cellWidth: 'auto' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right', fontStyle: 'bold' },
      }
    : {
        0: { cellWidth: 62 },
        1: { cellWidth: 'auto' },
        2: { halign: 'right' },
        3: { halign: 'right', fontStyle: 'bold' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
      };

  doc.autoTable({
    startY: 64,
    head: [columns],
    body,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 4, lineColor: [215, 222, 230], lineWidth: 0.5 },
    headStyles: { fillColor: [53, 70, 86], textColor: 255, fontStyle: 'bold' },
    columnStyles: colStyles,
  });

  if (summary) {
    const startY = (doc.lastAutoTable?.finalY || 120) + 18;
    const nextLabel = formatNextMonthLabel(month);
    doc.setFontSize(11);
    doc.text(`Month-End Summary (Carried to ${nextLabel} opening)`, 36, startY);

    const sumCols = ['Category', 'Opening kg', 'Purchases kg', 'Available kg', 'Sold kg', 'Closing kg', 'Closing Rate', 'Closing Amount'];
    const sumData = buildSummaryExportRows(summary, month).map((r) => sumCols.map((c) => r[c] ?? ''));

    doc.autoTable({
      startY: startY + 8,
      head: [sumCols],
      body: sumData,
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 4, lineColor: [215, 222, 230], lineWidth: 0.5 },
      headStyles: { fillColor: [74, 96, 117], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  const prefix = isPurchases ? 'Coil_Stock_Ledger' : 'Wire_Sold_Ledger';
  doc.save(`${prefix}_${month}_${scope}_${coilCategory}.pdf`);
}
